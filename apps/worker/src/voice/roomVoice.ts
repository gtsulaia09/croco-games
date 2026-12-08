/**
 * Voice chat of one room, driven by RoomDO. The room's authenticated WebSocket carries the
 * signaling; this class checks every request (membership, room voice switch, spectators,
 * moderation, the monthly budget) and talks to Cloudflare Realtime on the member's behalf.
 *
 * Isolation: a browser never names an SFU session or track. It asks for "the microphone (or camera)
 * of room member X"; the room resolves that to the SFU track of X's session in THIS room, and only
 * while the communication zones (room/zones.ts) let the asker hear X: at night a citizen hears
 * nobody, the Mafia hear only each other, the living never hear the dead, breakout rooms are
 * closed to each other. When the zones change, `reroute` force-closes at the SFU every pull that is
 * no longer allowed, so a modified browser cannot keep listening. Every member receives its own
 * redacted view of the call (`state(viewer)`): who it cannot hear shows as silent. Leaving, being
 * kicked, being removed from voice, the room closing, voice being switched off and the budget
 * running out all end the session server-side: its tracks are force-closed at the SFU and its TURN
 * credential is revoked. Audio never passes through the Durable Object, D1 or HTTP.
 */
import { SlidingWindowCounter } from "@corpo/security";
import {
  estimateVideoBytes,
  estimateVoiceBytes,
  LIMITS,
  VOICE,
  type ClientRoomMessage,
  type PublicUser,
  type ServerRoomMessage,
  type VoiceEndReason,
  type VoiceRights,
  type VoiceRoomState,
} from "@corpo/shared";
import { appendAudit } from "../audit";
import type { Env } from "../env";
import { loadStaffAccess } from "../staff/access";
import { addVoiceUsage, markProviderBlocked, maybeRefreshMeasuredUsage, voiceGate, voiceSessionDelete, voiceSessionUpsert, type VoiceGate } from "./quota";
import { RealtimeClient, RealtimeError, voiceConfig, type VoiceConfig } from "./realtime";
import { publishOfferIssue, type MediaKind } from "./sdp";

export { isSingleAudioOffer } from "./sdp";

export interface VoiceMember {
  sessionId: string;
  turnUsername: string | null;
  joinedAt: number;
  /** Egress has been counted up to this moment. */
  accountedAt: number;
  publishMid: string | null;
  trackName: string | null;
  micOn: boolean;
  /** Increases with every publish (a re-published microphone is a new SFU track). */
  publishGen: number;
  /** The camera, like the microphone (missing in sessions saved before video existed). */
  camMid?: string | null;
  camTrackName?: string | null;
  camOn?: boolean;
  camGen?: number;
  /** Pulled transceiver mid → "<publisher userId>|<publisher sessionId>|<kind>|<gen>". */
  pulled: Record<string, string>;
  /** An SFU offer is waiting for the browser's answer. */
  pendingAnswer: boolean;
  /** When that offer was sent (an unanswered offer expires: see clearStalePending). */
  pendingAt?: number;
  /** Pulled mids of that offer (forgotten again if it is never answered). */
  pendingMids?: string[];
}

/** Persisted with the room (survives hibernation). */
export interface VoiceData {
  enabled: boolean;
  spectators: boolean;
  /** Cameras allowed at this table (missing in rooms created before video: off). */
  video?: boolean;
  members: Record<string, VoiceMember>;
  serverMuted: string[];
  removed: string[];
  pendingBytes: number;
  pendingSeconds: number;
  tickAt: number | null;
}

export function emptyVoiceData(): VoiceData {
  return { enabled: true, spectators: false, video: true, members: {}, serverMuted: [], removed: [], pendingBytes: 0, pendingSeconds: 0, tickAt: null };
}

export type VoiceClientMessage = Extract<ClientRoomMessage, { type: `voice.${string}` }>;
export const isVoiceMessage = (m: ClientRoomMessage): m is VoiceClientMessage => m.type.startsWith("voice.");
type WithoutSeq<T> = T extends unknown ? Omit<T, "seq"> : never;
type Outbound = WithoutSeq<ServerRoomMessage>;

export interface VoiceRoomView {
  id: string;
  gameType: string;
  hostId: string;
  closed: boolean;
  members: Record<string, { user: PublicUser; seat: number | null; spectator: boolean; departed?: boolean }>;
}

/** What RoomDO lends the voice controller. */
export interface VoiceHost {
  env: Env;
  waitUntil(p: Promise<unknown>): void;
  room(): VoiceRoomView | null;
  data(): VoiceData;
  save(): Promise<void>;
  sendTo(userId: string, msg: Outbound): void;
  broadcast(msg: Outbound): void;
  systemChat(key: string, params: Record<string, string | number>): void;
  scheduleAlarm(): Promise<void>;
  /** Whether a and b blocked each other (either direction): they never hear each other. */
  blocked(a: string, b: string): Promise<boolean>;
  /** Whether `listener` may receive `speaker`'s microphone and camera right now (communication zones). */
  canHear(listener: string, speaker: string): boolean;
  /** Where `userId`'s voice goes right now (a zone name), or null when nobody may hear them. */
  speakZone(userId: string): string | null;
}

/** Key of one published track in `VoiceMember.pulled`. */
function trackKey(owner: string, m: VoiceMember, kind: MediaKind): string {
  return `${owner}|${m.sessionId}|${kind}|${kind === "video" ? (m.camGen ?? 0) : m.publishGen}`;
}
const keyOwner = (key: string): string => key.slice(0, key.indexOf("|"));
const keyKind = (key: string): MediaKind => (key.split("|")[2] === "video" ? "video" : "audio");


interface StaffVoice extends VoiceRights {
  /** May join voice even as a spectator (voice.moderate). */
  join: boolean;
  isOwner: boolean;
}

const NO_RIGHTS: StaffVoice = { manageRoom: false, mute: false, remove: false, join: false, isOwner: false };
const GATE_CACHE_MS = 30_000;
/**
 * An SFU offer the browser has not answered by then is abandoned (lost socket, timed-out request):
 * the member must never stay blocked ("busy") for the rest of the call.
 */
const PENDING_ANSWER_TTL_MS = 20_000;
/** Every publication gets its own SFU track name (a re-published mic is a new track in the same session). */
const trackNameFor = (gen: number, kind: MediaKind = "audio") => `${kind === "video" ? "cam" : "mic"}${gen}`;

export class RoomVoice {
  private readonly cfg: VoiceConfig | null;
  private readonly client: RealtimeClient | null;
  private gate: { at: number; value: VoiceGate } | null = null;
  private staffCache = new Map<string, { at: number; value: StaffVoice }>();
  private locks = new Map<string, Promise<unknown>>();
  private limiter = new SlidingWindowCounter(LIMITS.ws.voiceOpsPerMinute, 60_000);
  /** Last voice state sent to each member (only changes are sent: no timing hints about other zones). */
  private sentState = new Map<string, string>();

  constructor(
    private readonly host: VoiceHost,
    fetcher?: typeof fetch,
  ) {
    this.cfg = voiceConfig(host.env);
    this.client = this.cfg ? new RealtimeClient(this.cfg, fetcher) : null;
  }

  get configured(): boolean {
    return this.client !== null;
  }

  // ───────────────────────────── state for clients ─────────────────────────────

  /** Refreshes the cached global gate (settings + monthly budget). */
  async refreshGate(force = false): Promise<VoiceGate | null> {
    if (!this.configured) return null;
    if (!force && this.gate && Date.now() - this.gate.at < GATE_CACHE_MS) return this.gate.value;
    // Forced refreshes (joins, the minute tick) also re-read the settings: the switch acts at once.
    const value = await voiceGate(this.host.env, Date.now(), force);
    this.gate = { at: Date.now(), value };
    return value;
  }

  /**
   * Room voice state as `viewer` may see it; null when voice is not set up on this server. Everyone
   * in the call is listed by name, but a participant the viewer cannot hear right now (another
   * zone) shows as silent: no microphone, no camera, no track versions.
   */
  state(viewer: string | null = null): VoiceRoomState | null {
    if (!this.configured) return null;
    const v = this.host.data();
    const gate = this.gate?.value ?? null;
    return {
      blocked: gate?.blocked ?? (v.enabled ? null : "room_disabled"),
      resetsAt: gate?.blocked === "quota" ? gate.resetsAt : null,
      roomEnabled: v.enabled,
      spectators: v.spectators,
      video: v.video === true,
      ...(viewer ? { self: { speak: this.host.speakZone(viewer) } } : {}),
      participants: Object.entries(v.members).flatMap(([userId, m]) => {
        const user = this.host.room()?.members[userId]?.user;
        if (!user) return [];
        const audible = viewer === null ? false : userId === viewer || this.host.canHear(viewer, userId);
        const cam = audible && v.video === true && Boolean(m.camMid);
        return [{
          userId,
          user,
          audible,
          publishing: audible && m.publishMid !== null,
          // Changes with every publication (rejoin = new joinedAt, re-publish = new gen): listeners re-pull.
          track: audible && m.publishMid !== null ? `${m.joinedAt.toString(36)}.${m.publishGen}` : null,
          micOn: audible && m.micOn && m.publishMid !== null,
          serverMuted: v.serverMuted.includes(userId),
          camera: cam && m.camOn === true,
          camTrack: cam ? `${m.joinedAt.toString(36)}.v${m.camGen ?? 0}` : null,
        }];
      }),
    };
  }

  /** Sends every member its own view of the call, when it changed. */
  broadcastState(): void {
    const room = this.host.room();
    if (!room || !this.configured) return;
    for (const userId of Object.keys(room.members)) {
      const voice = this.state(userId);
      if (!voice) continue;
      const json = JSON.stringify(voice);
      if (this.sentState.get(userId) === json) continue;
      this.sentState.set(userId, json);
      this.host.sendTo(userId, { type: "voice.state", voice });
    }
  }

  /** A member's socket (re)connected and got the full state in its hello: compare later states with that one. */
  stateSent(userId: string, voice: VoiceRoomState | null): void {
    if (voice) this.sentState.set(userId, JSON.stringify(voice));
    else this.sentState.delete(userId);
  }

  /**
   * The communication zones changed (a phase, a death, a breakout room, a member leaving): every
   * pull that is no longer allowed is closed at the SFU right away (the browser cannot keep it),
   * and every member gets its updated view (its browser drops what it may no longer receive and
   * pulls what it now may).
   */
  async reroute(): Promise<void> {
    if (!this.client) return;
    const v = this.host.data();
    let changed = false;
    this.accrue(Date.now());
    for (const [userId, m] of Object.entries(v.members)) {
      const revoked = Object.entries(m.pulled)
        .filter(([, key]) => !this.host.canHear(userId, keyOwner(key)))
        .map(([mid]) => mid);
      if (!revoked.length) continue;
      for (const mid of revoked) delete m.pulled[mid];
      if (m.pendingMids) m.pendingMids = m.pendingMids.filter((mid) => !revoked.includes(mid));
      this.host.waitUntil(this.client.forceClose(m.sessionId, revoked).catch(() => undefined));
      changed = true;
    }
    if (changed) await this.host.save();
    this.broadcastState();
  }

  /** Viewer's moderation rights (UI hints; every action is re-checked with fresh data). */
  async rightsFor(userId: string): Promise<VoiceRights> {
    const room = this.host.room();
    if (!room || !this.configured) return { manageRoom: false, mute: false, remove: false };
    if (room.hostId === userId) return { manageRoom: true, mute: true, remove: true };
    const s = await this.staffRights(userId, true);
    return { manageRoom: s.manageRoom, mute: s.mute, remove: s.remove };
  }

  private async staffRights(userId: string, cached: boolean): Promise<StaffVoice> {
    const room = this.host.room();
    const user = room?.members[userId]?.user;
    if (!room || !user || (!user.badges.admin && !user.badges.moderator)) return NO_RIGHTS;
    const hit = this.staffCache.get(userId);
    if (cached && hit && Date.now() - hit.at < 60_000) return hit.value;
    let value: StaffVoice;
    try {
      const access = await loadStaffAccess(this.host.env.DB, userId);
      const g = room.gameType;
      const moderate = access.can("voice.moderate", g);
      value = {
        manageRoom: moderate || access.can("voice.manage_settings", g),
        mute: access.can("voice.mute_players", g),
        remove: access.can("voice.remove_players", g),
        join: moderate,
        isOwner: access.isOwner,
      };
    } catch {
      value = NO_RIGHTS; // fail closed
    }
    this.staffCache.set(userId, { at: Date.now(), value });
    return value;
  }

  // ───────────────────────────── requests ─────────────────────────────

  /** Handles one voice message of a current member. Returns an error code or null. */
  async handle(userId: string, msg: VoiceClientMessage): Promise<string | null> {
    if (!this.client) return "voice_unavailable";
    if (msg.type !== "voice.leave") {
      if (this.limiter.isLimited(userId)) return "rate_limited";
      this.limiter.hit(userId);
    }
    // One voice operation per member at a time: the SFU needs each SDP exchange to finish first.
    const prev = this.locks.get(userId) ?? Promise.resolve();
    const run = prev.catch(() => undefined).then(() => this.dispatch(userId, msg));
    this.locks.set(userId, run);
    try {
      return await run;
    } finally {
      if (this.locks.get(userId) === run) this.locks.delete(userId);
    }
  }

  private member(userId: string) {
    const room = this.host.room();
    if (!room || room.closed) return null;
    const m = room.members[userId];
    return m && !m.departed ? m : null;
  }

  private async dispatch(userId: string, msg: VoiceClientMessage): Promise<string | null> {
    const client = this.client!;
    const v = this.host.data();
    if (!this.member(userId)) return "not_in_room";
    try {
      switch (msg.type) {
        case "voice.join":
          return await this.join(userId, msg.id, client);
        case "voice.leave":
          await this.end(userId, "left");
          return null;
        case "voice.publish": {
          const m = v.members[userId];
          if (!m) return "voice_not_joined";
          const kind: MediaKind = msg.kind ?? "audio";
          if (kind === "audio" && v.serverMuted.includes(userId)) return "voice_server_muted";
          if (kind === "video" && !v.video) return "voice_video_disabled";
          this.clearStalePending(m, Date.now());
          if (m.pendingAnswer) return "invalid_state";
          if (kind === "audio" ? m.publishMid !== null : Boolean(m.camMid)) return "invalid_state";
          const published = [m.publishMid, m.camMid ?? null].filter((x): x is string => x !== null);
          const issue = publishOfferIssue(msg.sdp, msg.mid, kind, published);
          if (issue) return issue;
          const gen = (kind === "audio" ? m.publishGen : (m.camGen ?? 0)) + 1;
          const trackName = trackNameFor(gen, kind);
          const answer = await client.publish(m.sessionId, msg.sdp, msg.mid, trackName);
          if (v.members[userId] !== m) return "voice_not_joined";
          this.accrue(Date.now());
          if (kind === "audio") {
            m.publishMid = msg.mid;
            m.trackName = trackName;
            m.publishGen = gen;
            m.micOn = true;
          } else {
            m.camMid = msg.mid;
            m.camTrackName = trackName;
            m.camGen = gen;
            m.camOn = true;
          }
          await this.host.save();
          this.host.sendTo(userId, { type: "voice.sdp", id: msg.id, sdpType: "answer", sdp: answer });
          this.broadcastState();
          return null;
        }
        case "voice.pull": {
          const m = v.members[userId];
          if (!m) return "voice_not_joined";
          this.clearStalePending(m, Date.now());
          if (m.pendingAnswer) return "voice_busy";
          const kind: MediaKind = msg.kind ?? "audio";
          if (kind === "video" && !v.video) return "voice_video_disabled";
          const nameOf = (t: string): string | null => {
            const p = v.members[t];
            if (!p) return null;
            return kind === "audio" ? (p.publishMid ? p.trackName : null) : p.camMid ? (p.camTrackName ?? null) : null;
          };
          const live = new Set<string>();
          for (const [t, p] of Object.entries(v.members)) {
            if (p.publishMid) live.add(trackKey(t, p, "audio"));
            if (p.camMid) live.add(trackKey(t, p, "video"));
          }
          // Forget pulls of tracks that no longer exist (their publisher left, was muted, re-published).
          for (const [mid, k] of Object.entries(m.pulled)) if (!live.has(k)) delete m.pulled[mid];
          // The browser asks for these publishers again, so it does not hold their tracks any more
          // (a failed or abandoned negotiation): forget them here and close them at the SFU, or the
          // re-pull would be refused as "already pulled" and that person would stay silent.
          const requested = new Set(msg.userIds.filter((t) => t !== userId));
          const stale = Object.entries(m.pulled)
            .filter(([, k]) => requested.has(keyOwner(k)) && keyKind(k) === kind)
            .map(([mid]) => mid);
          for (const mid of stale) delete m.pulled[mid];
          if (stale.length) this.host.waitUntil(client.forceClose(m.sessionId, stale).catch(() => undefined));
          const already = new Set(Object.values(m.pulled));
          // Each live track at most once per member (pulling twice would double its egress), and only
          // from members this one may hear right now (zones: night, the dead, breakout rooms).
          const candidates = [...new Set(msg.userIds)].filter((t) => t !== userId && nameOf(t) && !already.has(trackKey(t, v.members[t]!, kind)) && this.host.canHear(userId, t));
          // Blocks apply to voice: a blocked pair never hears each other.
          const targets: string[] = [];
          for (const t of candidates) if (!(await this.host.blocked(userId, t))) targets.push(t);
          if (targets.length === 0) return "voice_no_tracks";
          const bySession = new Map(targets.map((t) => [v.members[t]!.sessionId, t]));
          const res = await client.pull(
            m.sessionId,
            targets.map((t) => ({ sessionId: v.members[t]!.sessionId, trackName: nameOf(t)! })),
          );
          if (v.members[userId] !== m) return "voice_not_joined";
          if (!res.offer) return "voice_failed";
          const tracks: Array<{ userId: string; mid: string; kind: MediaKind }> = [];
          for (const t of res.mids) {
            const owner = bySession.get(t.sessionId);
            const p = owner ? v.members[owner] : undefined;
            if (!owner || !p) continue;
            m.pulled[t.mid] = trackKey(owner, p, kind);
            tracks.push({ userId: owner, mid: t.mid, kind });
          }
          // The zones may have changed while the SFU answered: never keep a track the member may no longer hear.
          const late = tracks.filter((t) => !this.host.canHear(userId, t.userId)).map((t) => t.mid);
          if (late.length) {
            for (const mid of late) delete m.pulled[mid];
            this.host.waitUntil(client.forceClose(m.sessionId, late).catch(() => undefined));
          }
          m.pendingAnswer = true;
          m.pendingAt = Date.now();
          m.pendingMids = tracks.map((t) => t.mid);
          await this.host.save();
          this.host.sendTo(userId, { type: "voice.sdp", id: msg.id, sdpType: "offer", sdp: res.offer, tracks });
          return null;
        }
        case "voice.answer": {
          const m = v.members[userId];
          if (!m) return "voice_not_joined";
          if (!m.pendingAnswer) return "invalid_state";
          try {
            await client.renegotiate(m.sessionId, msg.sdp);
          } catch (e) {
            // The SFU never got the answer: those tracks are not flowing, so the browser may pull again.
            for (const mid of m.pendingMids ?? []) delete m.pulled[mid];
            throw e;
          } finally {
            // Never leave the member blocked: the next pull / publish must be possible either way.
            m.pendingAnswer = false;
            delete m.pendingAt;
            delete m.pendingMids;
            await this.host.save();
          }
          return null;
        }
        case "voice.close": {
          const m = v.members[userId];
          if (!m) return "voice_not_joined";
          this.clearStalePending(m, Date.now());
          if (m.pendingAnswer) return "voice_busy";
          const mids = msg.mids.filter((mid) => mid in m.pulled);
          if (mids.length === 0) {
            // Already forgotten on the server (the publisher left): nothing to close at the SFU.
            this.host.sendTo(userId, { type: "voice.sdp", id: msg.id, sdpType: "answer", sdp: "" });
            return null;
          }
          const answer = await client.closeTracks(m.sessionId, mids, msg.sdp);
          if (v.members[userId] !== m) return "voice_not_joined";
          for (const mid of mids) delete m.pulled[mid];
          await this.host.save();
          if (answer) this.host.sendTo(userId, { type: "voice.sdp", id: msg.id, sdpType: "answer", sdp: answer });
          else return "voice_failed";
          return null;
        }
        case "voice.mic": {
          const m = v.members[userId];
          if (!m) return "voice_not_joined";
          if (msg.on && v.serverMuted.includes(userId)) return "voice_server_muted";
          m.micOn = msg.on;
          await this.host.save();
          this.broadcastState();
          return null;
        }
        case "voice.cam": {
          const m = v.members[userId];
          if (!m) return "voice_not_joined";
          if (msg.on && !v.video) return "voice_video_disabled";
          m.camOn = msg.on;
          await this.host.save();
          this.broadcastState();
          return null;
        }
        case "voice.moderate":
          return await this.moderate(userId, msg.userId, msg.action);
        case "voice.room":
          return await this.roomSwitch(userId, msg.enabled, msg.spectators, msg.video);
      }
    } catch (e) {
      return this.fail(userId, e);
    }
  }

  /**
   * An SFU offer the browser never answered (its socket dropped, its request timed out) expires after
   * PENDING_ANSWER_TTL_MS: the offered tracks are forgotten and closed so they can be pulled again.
   * Offers saved before pendingAt existed count as expired.
   */
  private clearStalePending(m: VoiceMember, now: number): void {
    if (!m.pendingAnswer) return;
    if (m.pendingAt !== undefined && now - m.pendingAt < PENDING_ANSWER_TTL_MS) return;
    const mids = m.pendingMids ?? [];
    for (const mid of mids) delete m.pulled[mid];
    if (mids.length && this.client) this.host.waitUntil(this.client.forceClose(m.sessionId, mids).catch(() => undefined));
    m.pendingAnswer = false;
    delete m.pendingAt;
    delete m.pendingMids;
  }

  private async fail(userId: string, e: unknown): Promise<string> {
    if (e instanceof RealtimeError) {
      console.warn(JSON.stringify({ level: "warn", msg: "voice_realtime_error", kind: e.kind, detail: e.detail, room: this.host.room()?.id }));
      if (e.kind === "quota") {
        // Cloudflare refused for billing / quota reasons: same as a used-up budget.
        await markProviderBlocked(this.host.env.DB, Date.now()).catch(() => undefined);
        await this.refreshGate(true).catch(() => undefined);
        await this.endAll("quota");
        return "voice_quota";
      }
      return "voice_failed";
    }
    console.error(JSON.stringify({ level: "error", msg: "voice_error", user: userId, error: String(e).slice(0, 200) }));
    return "voice_failed";
  }

  private async join(userId: string, requestId: string, client: RealtimeClient): Promise<string | null> {
    const v = this.host.data();
    const room = this.host.room()!;
    const member = room.members[userId]!;
    if (v.removed.includes(userId)) return "voice_removed";
    if (!v.enabled) return "voice_room_disabled";
    if ((member.spectator || member.seat === null) && !v.spectators && !(await this.staffRights(userId, false)).join) return "voice_not_allowed";
    // Voice needs someone to talk to: no relay credentials for a member alone at the table.
    const others = Object.entries(room.members).filter(([id, m]) => id !== userId && !m.departed).length;
    if (others === 0) return "voice_not_allowed";
    const gate = await this.refreshGate(true);
    if (!gate || gate.blocked) {
      this.broadcastState();
      return gate?.blocked === "quota" ? "voice_quota" : gate?.blocked === "disabled" ? "voice_disabled" : "voice_unavailable";
    }
    // A rejoin replaces the old session silently (the browser already dropped it).
    if (v.members[userId]) await this.end(userId, "replaced", { chat: false, notify: false });
    if (Object.keys(v.members).length >= VOICE.maxParticipants) return "voice_full";

    const sessionId = await client.newSession();
    // An SFU session without tracks costs nothing and expires on its own if this fails.
    const ice = await client.iceServers(VOICE.turnTtlSeconds);
    // The member may have left, been removed, or the room closed while Cloudflare answered.
    const still = this.member(userId);
    if (!still || v.removed.includes(userId) || !v.enabled || v.members[userId]) {
      if (ice.turnUsername) this.host.waitUntil(client.revokeTurn(ice.turnUsername).catch(() => undefined));
      return still ? "voice_not_allowed" : "not_in_room";
    }
    const now = Date.now();
    this.accrue(now);
    v.members[userId] = { sessionId, turnUsername: ice.turnUsername, joinedAt: now, accountedAt: now, publishMid: null, trackName: null, micOn: false, publishGen: 0, pulled: {}, pendingAnswer: false };
    if (v.tickAt === null) v.tickAt = now + VOICE.tickMs;
    this.host.systemChat("voice_joined", { name: member.user.username });
    await this.host.save();
    this.host.waitUntil(voiceSessionUpsert(this.host.env.DB, userId, room.id, now).run().catch(() => undefined));
    // Credentials go to this member's own socket only.
    this.host.sendTo(userId, { type: "voice.joined", id: requestId, iceServers: ice.iceServers, expiresAt: now + VOICE.turnTtlSeconds * 1000 });
    this.broadcastState();
    await this.host.scheduleAlarm();
    return null;
  }

  private async moderate(actorId: string, targetId: string, action: "mute" | "unmute" | "remove"): Promise<string | null> {
    const room = this.host.room()!;
    const v = this.host.data();
    const target = room.members[targetId];
    if (!target || targetId === actorId) return "invalid_target";
    const isHost = room.hostId === actorId;
    const staff = await this.staffRights(actorId, false);
    const allowed = action === "remove" ? staff.remove : staff.mute;
    if (!isHost && !allowed) return "forbidden";
    const targetStaff = target.user.badges.admin || target.user.badges.moderator;
    // A table host acts on players only; staff never on administrators (except the Owner).
    if (targetStaff && !allowed) return "forbidden";
    if (target.user.badges.admin && !staff.isOwner) return "forbidden";
    const name = target.user.username;
    if (action === "mute") {
      if (!v.serverMuted.includes(targetId)) v.serverMuted.push(targetId);
      const m = v.members[targetId];
      if (m?.publishMid) {
        this.accrue(Date.now());
        const mid = m.publishMid;
        m.publishMid = null;
        m.trackName = null;
        this.host.waitUntil(this.client!.forceClose(m.sessionId, [mid]).catch(() => undefined));
      }
      if (m) m.micOn = false;
      this.host.systemChat("voice_server_muted", { name });
    } else if (action === "unmute") {
      v.serverMuted = v.serverMuted.filter((u) => u !== targetId);
      this.host.systemChat("voice_server_unmuted", { name });
    } else {
      if (!v.removed.includes(targetId)) v.removed.push(targetId);
      await this.end(targetId, "removed", { chat: false });
      this.host.systemChat("voice_removed", { name });
    }
    await this.host.save();
    this.broadcastState();
    if (!isHost) this.host.waitUntil(appendAudit(this.host.env, { actorId, action: `voice.${action}`, targetType: "user", targetId, details: { roomId: room.id, game: room.gameType } }).catch(() => undefined));
    return null;
  }

  private async roomSwitch(actorId: string, enabled: boolean | undefined, spectators: boolean | undefined, video?: boolean): Promise<string | null> {
    const room = this.host.room()!;
    const v = this.host.data();
    const isHost = room.hostId === actorId;
    const staff = await this.staffRights(actorId, false);
    if (!isHost && !staff.manageRoom) return "forbidden";
    if (enabled !== undefined && enabled !== v.enabled) {
      v.enabled = enabled;
      this.host.systemChat(enabled ? "voice_room_on" : "voice_room_off", {});
      if (!enabled) await this.endAll("room_disabled");
    }
    if (video !== undefined && video !== (v.video === true)) {
      v.video = video;
      this.host.systemChat(video ? "voice_video_on" : "voice_video_off", {});
      if (!video) this.closeAllCameras();
    }
    if (spectators !== undefined && spectators !== v.spectators) {
      v.spectators = spectators;
      if (!spectators) {
        for (const uid of Object.keys(v.members)) {
          const m = room.members[uid];
          if (m && (m.spectator || m.seat === null) && !(await this.staffRights(uid, false)).join) await this.end(uid, "not_allowed");
        }
      }
    }
    await this.host.save();
    this.broadcastState();
    if (!isHost) this.host.waitUntil(appendAudit(this.host.env, { actorId, action: "voice.room_settings", targetType: "room", targetId: room.id, details: { enabled: enabled ?? null, spectators: spectators ?? null, video: video ?? null } }).catch(() => undefined));
    return null;
  }

  // ───────────────────────────── revocation ─────────────────────────────

  /** Video switched off for the table: every camera and every pulled camera is closed at the SFU. */
  private closeAllCameras(): void {
    const v = this.host.data();
    const client = this.client;
    this.accrue(Date.now());
    for (const m of Object.values(v.members)) {
      const mids = Object.entries(m.pulled).filter(([, k]) => keyKind(k) === "video").map(([mid]) => mid);
      for (const mid of mids) delete m.pulled[mid];
      if (m.camMid) mids.push(m.camMid);
      m.camMid = null;
      m.camTrackName = null;
      m.camOn = false;
      if (client && mids.length) this.host.waitUntil(client.forceClose(m.sessionId, mids).catch(() => undefined));
    }
  }

  /**
   * Ends a member's voice session: counts its usage, force-closes its SFU tracks, revokes its TURN
   * credential and tells the member. Safe to call for members without voice.
   */
  async end(userId: string, reason: VoiceEndReason, opts: { chat?: boolean; notify?: boolean } = {}): Promise<void> {
    const v = this.host.data();
    const m = v.members[userId];
    if (!m) return;
    const now = Date.now();
    this.accrue(now);
    delete v.members[userId];
    const client = this.client;
    if (client) {
      const mids = [...(m.publishMid ? [m.publishMid] : []), ...(m.camMid ? [m.camMid] : []), ...Object.keys(m.pulled)];
      this.host.waitUntil(client.forceClose(m.sessionId, mids).catch(() => undefined));
      if (m.turnUsername) this.host.waitUntil(client.revokeTurn(m.turnUsername).catch(() => undefined));
    }
    const room = this.host.room();
    if (room) this.host.waitUntil(voiceSessionDelete(this.host.env.DB, userId, room.id).run().catch(() => undefined));
    if (opts.notify !== false) this.host.sendTo(userId, { type: "voice.ended", reason });
    this.sentState.delete(userId);
    const name = room?.members[userId]?.user.username;
    if (opts.chat !== false && name) this.host.systemChat("voice_left", { name });
    if (Object.keys(v.members).length === 0) {
      v.tickAt = null;
      await this.flush(now);
    }
    await this.host.save();
    this.broadcastState();
  }

  async endAll(reason: VoiceEndReason): Promise<void> {
    for (const uid of Object.keys(this.host.data().members)) await this.end(uid, reason, { chat: false });
  }

  // ───────────────────────────── accounting ─────────────────────────────

  /**
   * Counts egress up to `now`: every member receives the microphone of every publishing member it
   * may hear, and the camera of every such member whose camera is on (counted whether or not the
   * browser actually pulled them, and while muted — conservative).
   */
  accrue(now: number): void {
    const v = this.host.data();
    const entries = Object.entries(v.members);
    const publishers = entries.filter(([, m]) => m.publishMid !== null).map(([u]) => u);
    const cameras = v.video ? entries.filter(([, m]) => m.camMid && m.camOn).map(([u]) => u) : [];
    for (const [uid, m] of entries) {
      const ms = Math.max(0, now - m.accountedAt);
      if (ms > 0) {
        const streams = publishers.filter((p) => p !== uid && this.host.canHear(uid, p)).length;
        const videos = cameras.filter((p) => p !== uid && this.host.canHear(uid, p)).length;
        v.pendingBytes += estimateVoiceBytes(streams, ms) + estimateVideoBytes(videos, ms);
        v.pendingSeconds += ms / 1000;
      }
      m.accountedAt = now;
    }
  }

  private async flush(now: number): Promise<void> {
    const v = this.host.data();
    if (v.pendingBytes <= 0 && v.pendingSeconds <= 0) return;
    const bytes = v.pendingBytes;
    const seconds = v.pendingSeconds;
    try {
      await addVoiceUsage(this.host.env.DB, now, bytes, seconds);
      v.pendingBytes = Math.max(0, v.pendingBytes - bytes);
      v.pendingSeconds = Math.max(0, v.pendingSeconds - seconds);
    } catch (e) {
      // Kept for the next tick; the gate fails closed if D1 is unreadable.
      console.error(JSON.stringify({ level: "error", msg: "voice_usage_flush_failed", error: String(e).slice(0, 200) }));
    }
  }

  /** Next alarm time for the voice tick (null = none needed). */
  nextTick(): number | null {
    const v = this.host.data();
    return Object.keys(v.members).length > 0 ? (v.tickAt ?? Date.now() + VOICE.tickMs) : null;
  }

  /**
   * The minute tick (from RoomDO.alarm): writes usage, refreshes the live-session list, re-checks
   * the global switch and the budget, and ends every session once voice must stop.
   */
  async tick(now = Date.now()): Promise<void> {
    const v = this.host.data();
    const room = this.host.room();
    if (!room || v.tickAt === null || v.tickAt > now) return;
    const uids = Object.keys(v.members);
    if (uids.length === 0) {
      v.tickAt = null;
      await this.flush(now);
      await this.host.save();
      return;
    }
    this.accrue(now);
    await this.flush(now);
    v.tickAt = now + VOICE.tickMs;
    this.host.waitUntil(this.host.env.DB.batch(uids.map((u) => voiceSessionUpsert(this.host.env.DB, u, room.id, now))).catch(() => undefined));
    if (this.cfg) this.host.waitUntil(maybeRefreshMeasuredUsage(this.host.env, this.cfg, now).catch(() => undefined));
    const before = this.gate?.value.blocked ?? null;
    const gate = await this.refreshGate(true);
    await this.host.save();
    // A D1 hiccup ("unavailable") blocks new joins but does not cut running calls.
    if (gate?.blocked === "quota" || gate?.blocked === "disabled") {
      await this.endAll(gate.blocked);
    } else if ((gate?.blocked ?? null) !== before) {
      this.broadcastState();
    }
  }
}
