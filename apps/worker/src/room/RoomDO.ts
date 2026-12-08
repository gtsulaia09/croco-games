/**
 * RoomDO — one Durable Object per room. It is the single authority for room membership, seat
 * ownership, chat, game state, turn timers, bot control and match finalisation.
 *
 * Security properties:
 *  - WebSockets are accepted only with a one-time, user-bound, 30-second ticket (subprotocol).
 *  - Every frame is size-limited, rate-limited, schema-validated and authorised.
 *  - Game actions must reference the current revision and carry a unique id (replay protection).
 *  - Each socket only ever receives `engine.view(state, itsSeat)`.
 */
import { DurableObject } from "cloudflare:workers";
import { allEngines, cryptoRng, shuffle, type ChatPolicy, type GameEngine, type PublicEvent } from "@corpo/game-engine";
import {
  isAllowedOrigin,
  pbkdf2Hash,
  pbkdf2Verify,
  randomId,
  randomToken,
  sha256Hex,
  SlidingWindowCounter,
  TokenBucket,
} from "@corpo/security";
import {
  botChatDelay,
  clientRoomMessageSchema,
  LIMITS,
  WS_CLOSE,
  WS_PROTOCOL,
  WS_TICKET_PREFIX,
  type BotDifficulty,
  type ChatMessage,
  type ClientRoomMessage,
  type ErrorCode,
  type GameFrame,
  type GameHostCommand,
  type GameType,
  type MatchResult,
  type PublicUser,
  type RoomSettings,
  type RoomSnapshot,
  type ServerRoomMessage,
  type VoiceRights,
  pickBotLine,
  utf8ByteLength,
} from "@corpo/shared";
import { securityEvent } from "../audit";
import { loadConfig, type Env } from "../env";
import { lobbyStub, notify } from "../notify";
import { finalizeMatch, type FinalizeResult } from "../ratings";
import { blockedPairsAmong, chatStanding, isAdminNow } from "../users";
import { emptyVoiceData, isVoiceMessage, RoomVoice } from "../voice/roomVoice";
import { passwordAttempt, passwordLocked, recordPasswordFailure } from "./password";
import { roomCommandDenied } from "./policy";
import {
  closeRoomRows,
  gameSessionStartStatement,
  insertMember,
  markMemberLeft,
  memberSeatStatement,
  setMemberSeat,
  updateRoomRow,
  voidActiveGameSession,
} from "./records";
import { matchParticipants, matchResult, placementsByLeaveOrder } from "./results";
import { emptySeat, type CreateRoomInput, type GameData, type MemberData, type RoomData, type RoomResult, type SeatData } from "./state";
import { clockInfo, schedulePhase, scheduleTurn } from "./turn";
import { roomSnapshot, spectatorCount, teamsFor } from "./view";
import { breakoutOf, dropMember, moveMember, planBreakouts } from "./breakouts";
import { canHear, chatRights, PUBLIC_ZONE, zoneOf, type Zone } from "./zones";

export type { CreateRoomInput, RoomResult } from "./state";

const MAX_EVENTS = 1000;
const ABANDON_AFTER_MS = 30 * 60_000;
/** A refused automatic move (bot / timeout) is tried again after this delay instead of freezing the table. */
const AUTO_MOVE_RETRY_MS = 5_000;
/** Recording a finished match: attempts per call, then retries from the alarm before giving up. */
const FINALIZE_TRIES_PER_CALL = 3;
const FINALIZE_MAX_CALLS = 5;
const FINALIZE_RETRY_MS = 60_000;
/** A host away this long (socket closed) hands the host role to the longest-seated connected player. */
const HOST_AWAY_MS = 45_000;
/** Reactions per member per 10 s. */
const REACTIONS_PER_10S = 8;

export class RoomDO extends DurableObject<Env> {
  private room: RoomData | null = null;
  private game: GameData | null = null;
  private chat: ChatMessage[] = [];
  private events: PublicEvent[] = [];
  private seq = 0;
  /** Last game frame sent to each socket (phase-timed games send only changed frames); lost on hibernation, which only means one extra frame. */
  private lastFrame = new WeakMap<WebSocket, string>();
  private buckets = new Map<WebSocket, TokenBucket>();
  private badFrames = new Map<WebSocket, number>();
  private chatLimiter = new SlidingWindowCounter(LIMITS.chat.burst, LIMITS.chat.perSeconds * 1000);
  private reactLimiter = new SlidingWindowCounter(REACTIONS_PER_10S, 10_000);
  private readonly voice: RoomVoice;
  /** Voice moderation rights per member, computed when their socket connects (UI hints only). */
  private voiceRights = new Map<string, VoiceRights>();
  /** True while the finished match is being recorded (D1 I/O lets other events run meanwhile). */
  private finishing = false;
  /** Blocked pairs among the members ("a|b"), loaded on demand; null = reload before use. */
  private blockPairs: Set<string> | null = null;
  /** Live admin checks for members whose cached badge says admin (userId → [isAdmin, checkedAt]). */
  private adminChecks = new Map<string, [boolean, number]>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.room = (await ctx.storage.get<RoomData>("room")) ?? null;
      this.game = (await ctx.storage.get<GameData>("game")) ?? null;
      this.chat = (await ctx.storage.get<ChatMessage[]>("chat")) ?? [];
      this.events = (await ctx.storage.get<PublicEvent[]>("events")) ?? [];
    });
    // Client heartbeats are answered without waking the object (no billing, no CPU).
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"type":"hb"}', '{"type":"hb_ack"}'));
    this.voice = new RoomVoice({
      env,
      waitUntil: (p) => ctx.waitUntil(p),
      room: () => this.room,
      data: () => {
        const room = this.room!;
        room.voice ??= emptyVoiceData();
        return room.voice;
      },
      save: () => this.save({ room: true, chat: true }),
      sendTo: (userId, msg) => {
        for (const ws of this.ctx.getWebSockets(userId)) this.send(ws, { ...msg, seq: ++this.seq } as ServerRoomMessage);
      },
      broadcast: (msg) => {
        for (const ws of this.ctx.getWebSockets()) this.send(ws, { ...msg, seq: ++this.seq } as ServerRoomMessage);
      },
      systemChat: (key, params) => this.systemChat(key, params),
      scheduleAlarm: () => this.scheduleAlarm(),
      blocked: async (a, b) => (await this.loadBlocks()).has(`${a}|${b}`),
      canHear: (listener, speaker) => {
        const l = this.zoneFor(listener);
        const sp = this.zoneFor(speaker);
        return l !== null && sp !== null && canHear(l, sp);
      },
      speakZone: (userId) => this.zoneFor(userId)?.speak ?? null,
    });
  }

  // ───────────────────────────── persistence ─────────────────────────────

  private async save(parts: { room?: boolean; game?: boolean; chat?: boolean; events?: boolean } = { room: true }): Promise<void> {
    const entries: Record<string, unknown> = {};
    if (parts.room && this.room) entries["room"] = this.room;
    if (parts.game) entries["game"] = this.game;
    if (parts.chat) entries["chat"] = this.chat;
    if (parts.events) entries["events"] = this.events;
    const deletions = Object.entries(entries).filter(([, v]) => v === null).map(([k]) => k);
    const puts = Object.fromEntries(Object.entries(entries).filter(([, v]) => v !== null));
    if (Object.keys(puts).length) await this.ctx.storage.put(puts);
    if (deletions.length) await this.ctx.storage.delete(deletions);
  }

  private engine(): GameEngine {
    return allEngines[this.room!.gameType];
  }

  // ───────────────────────────── RPC: lifecycle ─────────────────────────────

  async create(input: CreateRoomInput): Promise<RoomResult> {
    if (this.room) return { ok: false, error: "conflict" };
    const engine = allEngines[input.gameType];
    const configParse = engine.configSchema.safeParse(input.settings.gameConfig);
    if (!configParse.success) return { ok: false, error: "validation_failed" };
    const limits = engine.seatLimits(configParse.data);
    if (input.maxPlayers < limits.min || input.maxPlayers > limits.max) return { ok: false, error: "validation_failed" };
    if (input.bots > input.maxPlayers - 1) return { ok: false, error: "validation_failed" };
    const now = Date.now();
    const seats: SeatData[] = Array.from({ length: input.maxPlayers }, (_, seat) => emptySeat(seat));
    seats[0] = { ...emptySeat(0), kind: "human", userId: input.host.id, connected: false };
    this.room = {
      id: input.roomId,
      gameType: input.gameType,
      name: input.name,
      visibility: input.visibility,
      passwordHash: input.password ? await pbkdf2Hash(input.password) : null,
      hostId: input.host.id,
      createdAt: now,
      closed: false,
      phase: "waiting",
      settings: { ...input.settings, gameConfig: configParse.data as Record<string, unknown> },
      maxPlayers: input.maxPlayers,
      seats,
      members: { [input.host.id]: { user: input.host, seat: 0, spectator: false, muted: false, joinedAt: now } },
      banned: [],
      matchNumber: 0,
      botCounter: 0,
      lastResult: null,
      tickets: {},
      pwFails: {},
      lastHumanSeenAt: now,
    };
    for (let i = 0; i < input.bots; i++) this.addBot(input.settings.botDifficulty);
    await this.save({ room: true });
    this.systemChat("room_created", { name: input.name });
    await this.save({ chat: true });
    return { ok: true };
  }

  async snapshot(): Promise<RoomSnapshot | null> {
    return this.room ? this.buildSnapshot() : null;
  }

  /** Checks whether `userId` may invite others (and, when `requireHost`, whether they host). */
  async inviteCheck(userId: string, requireHost = false): Promise<RoomResult<{ name: string; gameType: GameType }>> {
    const room = this.room;
    if (!room || room.closed) return { ok: false, error: "room_closed" };
    const member = this.activeMember(userId);
    if (!member) return { ok: false, error: "not_in_room" };
    // "Host" rights: the table's creator, or a site admin sitting at the table.
    if (requireHost && room.hostId !== userId && !(await this.isSiteAdmin(member))) return { ok: false, error: "forbidden" };
    if (!room.settings.allowInvites && room.hostId !== userId) return { ok: false, error: "forbidden" };
    return { ok: true, name: room.name, gameType: room.gameType };
  }

  async join(
    user: PublicUser,
    opts: { password?: string; inviteGrant?: boolean; asSpectator?: boolean; ipHash?: string | null },
  ): Promise<RoomResult<{ seat: number | null }>> {
    const room = this.room;
    if (!room || room.closed) return { ok: false, error: "room_closed" };
    if (room.banned.includes(user.id)) return { ok: false, error: "forbidden" };
    const existing = room.members[user.id];
    // Leaving a running match is final for that match (the seat was forfeited).
    if (existing?.departed) return { ok: false, error: "forbidden" };
    if (existing) return { ok: true, seat: existing.seat };
    if (room.locked) return { ok: false, error: "room_locked" };
    if (room.visibility === "invite" && !opts.inviteGrant) return { ok: false, error: "forbidden" };

    if (room.passwordHash && !opts.inviteGrant) {
      const now = Date.now();
      const attempt = passwordAttempt(room, user.id, opts.ipHash, now);
      if (passwordLocked(attempt)) return { ok: false, error: "room_password_locked" };
      if (!opts.password || !(await pbkdf2Verify(opts.password, room.passwordHash))) {
        recordPasswordFailure(room, attempt, now);
        await this.save({ room: true });
        this.ctx.waitUntil(securityEvent(this.env, "room.password_failed", { userId: user.id, details: { roomId: room.id, attempts: attempt.userFails.length + 1 } }));
        return { ok: false, error: "room_password_invalid" };
      }
    }

    let seat: number | null = null;
    const spectator = Boolean(opts.asSpectator);
    if (spectator) {
      if (!room.settings.allowSpectators) return { ok: false, error: "forbidden" };
      if (spectatorCount(room) >= LIMITS.room.maxSpectators) return { ok: false, error: "room_full" };
    } else {
      if (room.phase === "playing") return { ok: false, error: "room_full" };
      const free = room.seats.find((s) => s.kind === "empty");
      if (!free) return { ok: false, error: "room_full" };
      seat = free.seat;
    }

    // The unique partial index in D1 enforces "one active room per user" globally.
    try {
      await insertMember(this.env.DB, room.id, user.id, spectator ? "spectator" : "player", seat, Date.now());
    } catch (e) {
      if (/UNIQUE/i.test(String(e))) return { ok: false, error: "already_in_room" };
      throw e;
    }
    // Only storage I/O holds a Durable Object's input gate: while D1 answered, other joins, a
    // match start or a close may have run. Check everything again before taking the seat.
    const joinedMeanwhile = room.members[user.id];
    if (joinedMeanwhile) return { ok: true, seat: joinedMeanwhile.seat };
    const requested = seat;
    let refused: ErrorCode | null = null;
    if (room.closed) refused = "room_closed";
    else if (room.locked) refused = "room_locked";
    else if (room.banned.includes(user.id)) refused = "forbidden";
    else if (spectator) {
      if (!room.settings.allowSpectators) refused = "forbidden";
      else if (spectatorCount(room) >= LIMITS.room.maxSpectators) refused = "room_full";
    } else if (room.phase !== "waiting") refused = "room_full";
    else if (room.seats[seat!]?.kind !== "empty") {
      const free = room.seats.find((s) => s.kind === "empty");
      if (free) seat = free.seat;
      else refused = "room_full";
    }
    if (refused) {
      await markMemberLeft(this.env.DB, room.id, user.id, Date.now());
      return { ok: false, error: refused };
    }
    if (seat !== null) room.seats[seat] = { ...emptySeat(seat), kind: "human", userId: user.id };
    if (seat !== requested) {
      this.ctx.waitUntil(setMemberSeat(this.env.DB, room.id, user.id, seat).then(() => undefined));
    }
    room.members[user.id] = { user, seat, spectator, muted: false, joinedAt: Date.now() };
    this.blockPairs = null;
    await this.save({ room: true });
    this.systemChat(spectator ? "spectator_joined" : "player_joined", { name: user.username });
    await this.save({ chat: true });
    this.broadcastRoom();
    await this.syncRoomRow();
    this.ctx.waitUntil(this.setActivity(user.id, false));
    // Let the host know someone joined (push-only notification).
    if (user.id !== room.hostId) this.ctx.waitUntil(notify(this.env, room.hostId, "room_joined", user, { roomId: room.id }));
    return { ok: true, seat };
  }

  async leave(userId: string, reason = "left"): Promise<RoomResult> {
    const room = this.room;
    if (!room) return { ok: false, error: "not_found" };
    const member = room.members[userId];
    if (!member) return { ok: false, error: "not_in_room" };
    await this.removeMember(userId, reason);
    return { ok: true };
  }

  async issueTicket(userId: string): Promise<RoomResult<{ ticket: string; expiresIn: number }>> {
    const room = this.room;
    if (!room || room.closed) return { ok: false, error: "room_closed" };
    // Kicked, banned or departed members get no new connection.
    if (!this.activeMember(userId)) return { ok: false, error: room.banned.includes(userId) ? "forbidden" : "not_in_room" };
    const now = Date.now();
    for (const [h, t] of Object.entries(room.tickets)) if (t.exp <= now) delete room.tickets[h];
    const outstanding = Object.values(room.tickets).filter((t) => t.userId === userId).length;
    if (outstanding >= 5) return { ok: false, error: "rate_limited" };
    const ticket = randomToken(32);
    room.tickets[await sha256Hex(ticket)] = { userId, exp: now + LIMITS.ws.ticketTtlMs };
    await this.save({ room: true });
    return { ok: true, ticket, expiresIn: LIMITS.ws.ticketTtlMs };
  }

  /** Copies a reported chat message for moderators (reporter must be a member; message must be the target's). */
  async chatSnapshot(reporterId: string, messageId: string, targetUserId: string): Promise<string | null> {
    if (!this.room?.members[reporterId]) return null;
    const msg = this.chat.find((m) => m.id === messageId && m.kind === "user" && m.user?.id === targetUserId);
    return msg ? msg.text.slice(0, 300) : null;
  }

  async adminKick(userId: string): Promise<RoomResult> {
    const member = this.room?.members[userId];
    if (!this.room || !member) return { ok: false, error: "not_in_room" };
    if (!this.room.banned.includes(userId)) this.room.banned.push(userId);
    if (member.departed) {
      await this.save({ room: true });
      this.closeSockets(userId, WS_CLOSE.kicked, "kicked");
      return { ok: true };
    }
    await this.removeMember(userId, "kicked");
    return { ok: true };
  }

  /**
   * Closes the user's sockets without changing membership (sessions revoked, account suspended):
   * a member with a valid session reconnects with a fresh ticket.
   */
  async disconnectUser(userId: string, code: number = WS_CLOSE.unauthorized, reason = "session ended"): Promise<void> {
    if (this.room?.voice?.members[userId]) await this.voice.end(userId, "left", { notify: false });
    this.closeSockets(userId, code, reason);
  }

  private closeSockets(userId: string, code: number, reason: string): void {
    for (const ws of this.ctx.getWebSockets(userId)) {
      try {
        ws.close(code, reason);
      } catch {
        /* already closed */
      }
    }
  }

  /** A member who still belongs to the room (not departed from a running match, not banned). */
  private activeMember(userId: string): MemberData | null {
    const room = this.room;
    const m = room?.members[userId];
    return m && !m.departed && !room!.banned.includes(userId) ? m : null;
  }

  /** Site-admin table rights: the cached badge, confirmed live (cached 30 s). */
  private async isSiteAdmin(member: MemberData): Promise<boolean> {
    if (!member.user.badges.admin) return false;
    const cached = this.adminChecks.get(member.user.id);
    if (cached && Date.now() - cached[1] < 30_000) return cached[0];
    const live = await isAdminNow(this.env.DB, member.user.id);
    this.adminChecks.set(member.user.id, [live, Date.now()]);
    if (!live) member.user = { ...member.user, badges: { ...member.user.badges, admin: false } };
    return live;
  }

  private async loadBlocks(): Promise<Set<string>> {
    if (!this.blockPairs) this.blockPairs = await blockedPairsAmong(this.env.DB, Object.keys(this.room?.members ?? {}));
    return this.blockPairs;
  }

  /**
   * Verified technical failure (staff decision, audited by the caller): the running match is
   * cancelled — no result, no ratings or statistics — and the table closes. There is no wallet:
   * nothing else was at stake. Idempotent: a second call finds no running match.
   */
  async adminVoidMatch(actorId: string, reason: string): Promise<RoomResult<{ matchId: string }>> {
    const room = this.room;
    if (!room || room.closed) return { ok: false, error: "room_closed" };
    const game = this.game;
    if (!game || room.phase !== "playing") return { ok: false, error: "conflict" };
    // The result is being written right now: a void would race it (the match counts as finished).
    if (this.finishing) return { ok: false, error: "conflict" };
    const matchId = game.matchId;
    this.systemChat("match_voided", { reason: reason.slice(0, 120) });
    await this.save({ chat: true });
    this.ctx.waitUntil(securityEvent(this.env, "room.match_voided", { userId: actorId, details: { roomId: room.id, matchId } }));
    // closeRoom marks the active game session 'void' (never finalised, never rated).
    await this.closeRoom("match_voided");
    return { ok: true, matchId };
  }

  async adminClose(): Promise<RoomResult> {
    if (!this.room) return { ok: false, error: "not_found" };
    await this.closeRoom("closed_by_admin");
    return { ok: true };
  }

  // ───────────────────────────── WebSocket entry ─────────────────────────────

  override async fetch(request: Request): Promise<Response> {
    const room = this.room;
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return new Response("Expected WebSocket", { status: 426 });
    // Defense in depth: the Worker already checked Origin; check again here.
    const config = loadConfig(this.env);
    if (!isAllowedOrigin(request.headers.get("Origin"), config.allowedOrigins)) {
      this.ctx.waitUntil(securityEvent(this.env, "ws.rejected", { details: { reason: "origin", room: room?.id } }));
      return new Response("Forbidden", { status: 403 });
    }
    if (!room || room.closed) return new Response("Gone", { status: 410 });
    const protocols = (request.headers.get("Sec-WebSocket-Protocol") ?? "").split(",").map((p) => p.trim());
    const ticket = protocols.find((p) => p.startsWith(WS_TICKET_PREFIX))?.slice(WS_TICKET_PREFIX.length);
    if (!protocols.includes(WS_PROTOCOL) || !ticket || !/^[A-Za-z0-9_-]{40,64}$/.test(ticket)) return new Response("Unauthorized", { status: 401 });
    const hash = await sha256Hex(ticket);
    const entry = room.tickets[hash];
    delete room.tickets[hash]; // single use, even when invalid/expired
    await this.save({ room: true });
    if (!entry || entry.exp <= Date.now() || !this.activeMember(entry.userId)) {
      this.ctx.waitUntil(securityEvent(this.env, "ws.rejected", { details: { reason: "ticket", room: room.id } }));
      return new Response("Unauthorized", { status: 401 });
    }
    if (this.ctx.getWebSockets().length >= LIMITS.ws.maxSocketsPerRoom) return new Response("Too many connections", { status: 429 });

    const userId = entry.userId;
    // One live socket per user: the newest authenticated connection owns the seat.
    for (const old of this.ctx.getWebSockets(userId)) {
      try {
        old.close(WS_CLOSE.superseded, "superseded");
      } catch {
        /* already closed */
      }
    }
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    this.ctx.acceptWebSocket(server, [userId]);
    server.serializeAttachment({ userId });

    const member = room.members[userId]!;
    room.lastHumanSeenAt = Date.now();
    if (member.seat !== null) {
      const seat = room.seats[member.seat]!;
      const wasAway = !seat.connected || seat.botControlled;
      seat.connected = true;
      seat.disconnectedAt = null;
      if (seat.botControlled && !seat.forfeited) {
        seat.botControlled = false; // the original owner takes the seat back from the bot
        this.systemChat("player_returned", { name: member.user.username });
        this.rescheduleTurn(true);
      } else if (wasAway && room.phase === "playing") {
        this.systemChat("player_reconnected", { name: member.user.username });
      }
    }
    await this.save({ room: true, chat: true, game: true });
    await this.voice.refreshGate();
    this.voiceRights.set(userId, await this.voice.rightsFor(userId));
    await this.loadBlocks();
    this.sendHello(server, userId);
    this.broadcastRoom();
    await this.scheduleAlarm();
    return new Response(null, { status: 101, webSocket: client, headers: { "Sec-WebSocket-Protocol": WS_PROTOCOL } });
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const { userId } = ws.deserializeAttachment() as { userId: string };
    if (typeof message !== "string") return ws.close(WS_CLOSE.policy, "binary frames are not accepted");
    // Voice signaling frames carry SDP and may be larger; everything else keeps the small limit.
    const limit = message.startsWith('{"type":"voice.') ? LIMITS.ws.voiceMaxFrameBytes : LIMITS.ws.maxFrameBytes;
    const bytes = message.length * 3 <= limit ? message.length : utf8ByteLength(message);
    if (bytes > limit) return ws.close(WS_CLOSE.tooLarge, "frame too large");
    let bucket = this.buckets.get(ws);
    if (!bucket) {
      bucket = new TokenBucket(LIMITS.ws.msgBurst, LIMITS.ws.msgPerSecond);
      this.buckets.set(ws, bucket);
    }
    if (!bucket.take()) {
      this.ctx.waitUntil(securityEvent(this.env, "ws.rejected", { userId, details: { reason: "flood", room: this.room?.id } }));
      return ws.close(WS_CLOSE.rateLimited, "rate limited");
    }
    let parsed: ClientRoomMessage;
    try {
      const result = clientRoomMessageSchema.safeParse(JSON.parse(message));
      if (!result.success) throw new Error("schema");
      parsed = result.data;
      if (bytes > LIMITS.ws.maxFrameBytes && !parsed.type.startsWith("voice.")) throw new Error("size");
    } catch {
      const bad = (this.badFrames.get(ws) ?? 0) + 1;
      this.badFrames.set(ws, bad);
      this.send(ws, { type: "error", seq: ++this.seq, code: "bad_message" });
      if (bad > 20) ws.close(WS_CLOSE.policy, "too many malformed messages");
      return;
    }
    const room = this.room;
    if (!room || room.closed || !this.activeMember(userId)) return ws.close(WS_CLOSE.roomClosed, "not a member");
    room.lastHumanSeenAt = Date.now();
    const result = await this.handle(userId, parsed);
    if (result) this.send(ws, { type: "error", seq: ++this.seq, id: parsed.id, code: result });
    else if (parsed.type !== "ping" && parsed.type !== "sync") this.send(ws, { type: "ack", seq: ++this.seq, id: parsed.id });
  }

  override async webSocketClose(ws: WebSocket): Promise<void> {
    await this.onSocketGone(ws);
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    await this.onSocketGone(ws);
  }

  private async onSocketGone(ws: WebSocket): Promise<void> {
    this.buckets.delete(ws);
    this.badFrames.delete(ws);
    const room = this.room;
    if (!room) return;
    const { userId } = ws.deserializeAttachment() as { userId: string };
    const stillConnected = this.ctx.getWebSockets(userId).some((s) => s !== ws && s.readyState === WebSocket.OPEN);
    if (stillConnected) return;
    // Voice needs a live signaling socket: the browser rejoins after it reconnects.
    if (room.voice?.members[userId]) await this.voice.end(userId, "left", { notify: false });
    const member = room.members[userId];
    if (member?.seat !== null && member?.seat !== undefined) {
      const seat = room.seats[member.seat]!;
      seat.connected = false;
      seat.disconnectedAt = Date.now();
      if (room.phase === "playing") this.systemChat("player_disconnected", { name: member.user.username });
      await this.save({ room: true, chat: true });
      this.broadcastRoom();
      await this.scheduleAlarm();
    }
  }

  // ───────────────────────────── message handling ─────────────────────────────

  private async handle(userId: string, msg: ClientRoomMessage): Promise<string | null> {
    const room = this.room!;
    const member = room.members[userId]!;
    const isHost = room.hostId === userId;
    // The table's creator (host) and site admins sitting at the table manage players and bots.
    const siteAdmin = await this.isSiteAdmin(member);
    if (isVoiceMessage(msg)) return this.voice.handle(userId, msg);
    const denied = roomCommandDenied(room, { userId, member, isHost, siteAdmin }, msg, this.game !== null);
    if (denied) return denied;
    switch (msg.type) {
      case "ping": {
        for (const ws of this.ctx.getWebSockets(userId)) this.send(ws, { type: "pong", seq: ++this.seq, id: msg.id, serverTime: Date.now() });
        return null;
      }
      case "sync": {
        await this.loadBlocks();
        for (const ws of this.ctx.getWebSockets(userId)) this.sendHello(ws, userId);
        return null;
      }
      case "chat.send": {
        // The limiter runs before any D1 read, so a flood cannot turn into database load.
        if (this.chatLimiter.isLimited(userId)) return "rate_limited";
        this.chatLimiter.hit(userId);
        // Platform-wide mute set by staff, and a suspension that happened while the socket was open.
        const standing = await chatStanding(this.env.DB, userId);
        if (!standing.active) {
          this.closeSockets(userId, WS_CLOSE.unauthorized, "account not active");
          return "forbidden";
        }
        if (standing.mutedUntil > Date.now()) return "muted";
        await this.loadBlocks();
        // Games with table chat rules (Mafia: night channels, the dead) and breakout rooms decide who may talk where.
        const policy = this.chatRightsFor(userId);
        if (policy && policy.send === null) return "chat_closed";
        const channel = policy && policy.send !== "public" ? policy.send! : undefined;
        const message: ChatMessage = { id: randomId("m", 16), ts: Date.now(), kind: "user", user: member.user, text: msg.text, ...(channel ? { channel } : {}) };
        this.pushChat(message);
        await this.save({ chat: true });
        return null;
      }
      case "room.ready": {
        room.seats[member.seat!]!.ready = msg.ready;
        await this.save({ room: true });
        this.broadcastRoom();
        await this.maybeAutoStart();
        return null;
      }
      case "room.start":
        return this.startMatch();
      case "room.addBot": {
        if (!this.addBot(msg.difficulty)) return "room_full";
        await this.save({ room: true });
        this.broadcastRoom();
        await this.syncRoomRow();
        await this.maybeAutoStart();
        return null;
      }
      case "room.removeBot": {
        room.seats[msg.seat] = emptySeat(msg.seat);
        await this.save({ room: true });
        this.broadcastRoom();
        await this.syncRoomRow();
        return null;
      }
      case "room.seat": {
        const from = member.seat!;
        room.seats[msg.seat] = { ...room.seats[from]!, seat: msg.seat, ready: false };
        room.seats[from] = emptySeat(from);
        member.seat = msg.seat;
        await setMemberSeat(this.env.DB, room.id, userId, msg.seat);
        await this.save({ room: true });
        for (const ws of this.ctx.getWebSockets(userId)) this.sendHello(ws, userId);
        this.broadcastRoom();
        return null;
      }
      case "room.kick": {
        room.banned.push(msg.userId);
        await this.removeMember(msg.userId, "kicked");
        return null;
      }
      case "room.mute": {
        room.members[msg.userId]!.muted = msg.muted;
        await this.save({ room: true });
        this.broadcastRoom();
        return null;
      }
      case "room.transferHost": {
        const target = room.members[msg.userId]!;
        room.hostId = msg.userId;
        this.systemChat("host_changed", { name: target.user.username });
        await this.save({ room: true, chat: true });
        this.broadcastRoom();
        await this.syncRoomRow();
        return null;
      }
      case "room.lock": {
        if (Boolean(room.locked) === msg.locked) return null;
        room.locked = msg.locked;
        this.systemChat(msg.locked ? "room_locked" : "room_unlocked", { name: member.user.username });
        await this.save({ room: true, chat: true });
        this.broadcastRoom();
        return null;
      }
      case "room.hand": {
        const target = msg.userId ?? userId;
        const hands = (room.hands ??= []);
        const raised = hands.some((h) => h.userId === target);
        if (msg.raised) {
          // Raising a hand speaks to the table: only for someone the table can hear right now.
          if (this.zoneFor(userId)?.speak !== PUBLIC_ZONE) return "chat_closed";
          if (raised) return null;
          hands.push({ userId: target, at: Date.now() });
        } else {
          if (!raised) return null;
          room.hands = hands.filter((h) => h.userId !== target);
        }
        await this.save({ room: true });
        this.broadcastRoom();
        return null;
      }
      case "room.react": {
        if (this.reactLimiter.isLimited(userId)) return "rate_limited";
        this.reactLimiter.hit(userId);
        const from = this.zoneFor(userId);
        if (!from?.speak) return "chat_closed";
        await this.loadBlocks();
        // Only the people who can hear the sender right now see it (no night signals, no ghost hints).
        for (const ws of this.ctx.getWebSockets()) {
          const { userId: to } = ws.deserializeAttachment() as { userId: string };
          const zone = this.zoneFor(to);
          if (to !== userId && (!zone || !canHear(zone, from) || this.blockPairs?.has(`${userId}|${to}`))) continue;
          this.send(ws, { type: "react", seq: ++this.seq, userId, reaction: msg.reaction });
        }
        return null;
      }
      case "breakout.open":
        return this.openBreakouts(member, msg.rooms, msg.capacity, msg.seconds, msg.assign);
      case "breakout.move": {
        const data = room.breakouts;
        if (!data) return "invalid_state";
        if (msg.room !== null && !this.breakoutEligible().includes(msg.userId)) return "invalid_target";
        const err = moveMember(data, msg.userId, msg.room);
        if (err) return err;
        await this.afterBreakoutChange();
        return null;
      }
      case "breakout.close": {
        if (!room.breakouts) return null;
        await this.closeBreakouts("breakout_closed");
        return null;
      }
      case "room.updateSettings": {
        const next = { ...room.settings, ...msg.settings } as RoomSettings;
        // Changed terms need everyone's consent again: nobody stays "ready" for different rules.
        for (const s of room.seats) s.ready = false;
        if (msg.settings.gameConfig) {
          const parsed = this.engine().configSchema.safeParse(msg.settings.gameConfig);
          if (!parsed.success) return "validation_failed";
          next.gameConfig = parsed.data as Record<string, unknown>;
        }
        room.settings = next;
        await this.save({ room: true });
        this.broadcastRoom();
        return null;
      }
      case "game.action": {
        if (!this.game) return "invalid_state";
        // Idempotency: a repeated action id is acknowledged without re-applying it.
        if (this.game.processed.includes(msg.id)) return null;
        // Phase-timed games: several seats act at once, so the revision moves under everyone's
        // feet; their actions carry the phase they belong to and the engine refuses stale ones.
        if (msg.rev !== this.game.rev && !this.phased()) {
          for (const ws of this.ctx.getWebSockets(userId)) this.sendGame(ws, userId, []);
          return "stale_revision";
        }
        return this.applyAction(member.seat!, msg.action, msg.id, "human");
      }
      case "game.host":
        return this.hostCommand(member, msg.command, msg.id);
      case "room.leave": {
        await this.removeMember(userId, "left");
        return null;
      }
    }
  }

  /** Whether the room's game is phase-timed (see `GameEngine.phaseDeadline`). */
  private phased(): boolean {
    return typeof this.engine().phaseDeadline === "function";
  }

  /** The running game's chat rights for a seat (null seat: spectators), or null when the game has none. */
  private seatPolicy(seat: number | null): ChatPolicy | null {
    const game = this.game;
    const engine = this.engine();
    if (!game || this.room?.phase !== "playing" || !engine.chatPolicy) return null;
    return engine.chatPolicy(game.state, seat);
  }

  /**
   * A member's communication zone right now (zones.ts): from the running game's rules, the
   * breakout rooms and whether they sit at the table. Null for someone who is not an active member.
   */
  private zoneFor(userId: string): Zone | null {
    const room = this.room;
    const member = room ? this.activeMember(userId) : null;
    if (!room || !member) return null;
    return zoneOf(
      {
        playing: room.phase === "playing" && this.game !== null,
        policy: (seat) => this.seatPolicy(seat),
        breakoutOf: (u) => breakoutOf(room.breakouts, u),
      },
      userId,
      { seat: member.seat, spectator: member.spectator },
    );
  }

  /**
   * A member's table chat rights when something restricts them (a game with chat rules, a breakout
   * room), or null for the plain public table chat (every other game keeps its old behaviour).
   */
  private chatRightsFor(userId: string): ChatPolicy | null {
    const room = this.room;
    if (!room) return null;
    const restricted = this.seatPolicy(null) !== null || breakoutOf(room.breakouts, userId) !== null;
    if (!restricted) return null;
    const zone = this.zoneFor(userId);
    return zone ? chatRights(zone) : { send: null, read: [] };
  }

  // ───────────────────────────── breakout rooms ─────────────────────────────

  /** Members who may be sent to a breakout room: seated players whom the table can hear right now. */
  private breakoutEligible(): string[] {
    const room = this.room!;
    return Object.entries(room.members)
      .filter(([uid, m]) => {
        if (m.departed || m.spectator || m.seat === null || room.banned.includes(uid)) return false;
        const policy = this.seatPolicy(m.seat);
        return !policy || policy.send === PUBLIC_ZONE;
      })
      .sort(([, a], [, b]) => a.joinedAt - b.joinedAt)
      .map(([uid]) => uid);
  }

  private async openBreakouts(member: MemberData, rooms: number, capacity: number, seconds: number, assign: "auto" | Array<{ userId: string; room: number }>): Promise<string | null> {
    const room = this.room!;
    if (room.breakouts) return "invalid_state";
    const rng = cryptoRng();
    const plan = planBreakouts(this.breakoutEligible(), rooms, capacity, assign, (list) => shuffle(list, rng));
    if (!plan.ok) return plan.error;
    room.breakouts = {
      rooms: plan.members.map((members) => ({ id: randomId("b", 10), members })),
      capacity,
      endsAt: Date.now() + seconds * 1000,
      stage: this.game ? this.engine().stage(this.game.state) : null,
    };
    room.hands = [];
    this.systemChat("breakout_opened", { name: member.user.username, rooms: plan.members.length, seconds });
    await this.afterBreakoutChange();
    return null;
  }

  /** Everyone returns to the main room. */
  private async closeBreakouts(reason: string): Promise<void> {
    const room = this.room!;
    if (!room.breakouts) return;
    room.breakouts = null;
    // The rooms' private talk ends with them.
    this.chat = this.chat.filter((m) => !m.channel?.startsWith("breakout:"));
    this.systemChat(reason, {});
    await this.afterBreakoutChange();
  }

  private async afterBreakoutChange(): Promise<void> {
    const room = this.room!;
    if (room.breakouts && room.breakouts.rooms.every((r) => r.members.length === 0)) room.breakouts = null;
    await this.save({ room: true, chat: true });
    this.broadcastRoom();
    await this.voice.reroute();
    await this.scheduleAlarm();
  }

  /**
   * After every game change: a new phase closes the breakout rooms and lowers every hand, and the
   * communication zones are re-applied (night falls, someone died: their pulls end at the SFU).
   */
  private async afterGameChange(): Promise<void> {
    const room = this.room;
    const game = this.game;
    if (!room || room.closed) return;
    const stage = game ? this.engine().stage(game.state) : null;
    const newPhase = game ? game.stage !== stage : true;
    if (game && stage !== null) game.stage = stage;
    if (newPhase) {
      let changed = false;
      if (room.hands?.length) {
        room.hands = [];
        changed = true;
      }
      if (room.breakouts && room.breakouts.stage !== stage) {
        await this.closeBreakouts("breakout_phase_closed");
        return;
      }
      if (changed) {
        await this.save({ room: true });
        this.broadcastRoom();
      }
    }
    await this.voice.reroute();
  }

  /** Host controls of a running match (pause, skip, restart …), for games that have them. */
  private async hostCommand(member: MemberData, command: GameHostCommand, id: string): Promise<string | null> {
    const game = this.game;
    const engine = this.engine();
    if (!game || !engine.hostCommand) return "invalid_state";
    if (game.processed.includes(id)) return null;
    const result = engine.hostCommand(game.state, command, { rng: cryptoRng(), now: Date.now() });
    if (!result.ok) return result.error;
    this.systemChat(`host_${command}`, { name: member.user.username });
    if (command === "restart") {
      // A new deal: the previous deal's team and graveyard talk must not carry over.
      this.chat = this.chat.filter((m) => !m.channel);
      await this.save({ chat: true });
      for (const ws of this.ctx.getWebSockets()) {
        const { userId } = ws.deserializeAttachment() as { userId: string };
        this.sendHello(ws, userId);
      }
    }
    return this.commitResult(result, id, "human");
  }

  // ───────────────────────────── host away ─────────────────────────────

  /** When an away host's role passes on (null: the host is here, or nobody could take over). */
  private hostAwayUntil(): number | null {
    const room = this.room!;
    const host = room.members[room.hostId];
    if (!host || host.seat === null) return null;
    const seat = room.seats[host.seat];
    if (!seat || seat.connected || seat.disconnectedAt === null) return null;
    return this.nextHost() ? seat.disconnectedAt + HOST_AWAY_MS : null;
  }

  /** Deterministic successor: the connected seated player who joined the table first. */
  private nextHost(): string | null {
    const room = this.room!;
    const candidates = Object.entries(room.members)
      .filter(([uid, m]) => uid !== room.hostId && !m.departed && !m.spectator && m.seat !== null && room.seats[m.seat]?.connected && !room.seats[m.seat]?.forfeited)
      .sort(([ua, a], [ub, b]) => a.joinedAt - b.joinedAt || (ua < ub ? -1 : 1));
    return candidates[0]?.[0] ?? null;
  }

  /** The host has been away for HOST_AWAY_MS: the table gets a new host (the match itself never waits for one). */
  private async maybeTransferHost(now: number): Promise<void> {
    const room = this.room!;
    const due = this.hostAwayUntil();
    if (due === null || due > now) return;
    const next = this.nextHost();
    if (!next) return;
    room.hostId = next;
    this.systemChat("host_away_changed", { name: room.members[next]!.user.username });
    await this.save({ room: true, chat: true });
    this.voiceRights.set(next, await this.voice.rightsFor(next));
    for (const ws of this.ctx.getWebSockets()) {
      const { userId } = ws.deserializeAttachment() as { userId: string };
      this.sendHello(ws, userId);
    }
    await this.syncRoomRow();
  }

  // ───────────────────────────── game flow ─────────────────────────────

  private addBot(difficulty: BotDifficulty): boolean {
    const room = this.room!;
    const free = room.seats.find((s) => s.kind === "empty");
    if (!free) return false;
    room.botCounter += 1;
    room.seats[free.seat] = { ...emptySeat(free.seat), kind: "bot", botName: `#${room.botCounter}`, difficulty, connected: true, ready: true };
    return true;
  }

  private async maybeAutoStart(): Promise<void> {
    const room = this.room!;
    if (!room.settings.autoStart || room.phase !== "waiting") return;
    const full = room.seats.every((s) => s.kind !== "empty");
    const ready = room.seats.every((s) => s.kind !== "human" || s.ready);
    if (full && ready) await this.startMatch();
  }

  private async startMatch(): Promise<string | null> {
    const room = this.room!;
    if (room.phase !== "waiting") return "invalid_state";
    const engine = this.engine();
    const parsedConfig = engine.configSchema.safeParse(room.settings.gameConfig);
    if (!parsedConfig.success) return "validation_failed";
    const config = parsedConfig.data;
    const occupied = room.seats.filter((s) => s.kind !== "empty");
    const limits = engine.seatLimits(config);
    if (occupied.length < limits.min || occupied.length > limits.max) return "not_enough_players";
    // Compact occupied seats to 0..n-1 so that engine seats equal room seats, then rotate the
    // table (keeping its circular order, so partners stay opposite) until the table creator sits
    // at seat 0: several games' rules name the creator (e.g. 5-Card Bura's colour choice).
    const hostAt = occupied.findIndex((s) => s.userId === room.hostId);
    const rotated = hostAt > 0 ? [...occupied.slice(hostAt), ...occupied.slice(0, hostAt)] : occupied;
    const now = Date.now();
    // A player who joined but has no live socket yet counts as disconnected from the start, so
    // the usual grace period hands the seat to a bot instead of waiting out every turn.
    room.seats = rotated.map((s, i) => ({
      ...s,
      seat: i,
      ready: false,
      disconnectedAt: s.kind === "human" && !s.connected ? (s.disconnectedAt ?? now) : s.disconnectedAt,
    }));
    for (const m of Object.values(room.members)) {
      if (m.seat === null) continue;
      const index = room.seats.findIndex((s) => s.userId === m.user.id);
      m.seat = index >= 0 ? index : null;
    }
    const issue = engine.startIssue?.(config, occupied.length) ?? null;
    if (issue) return issue;
    let state: unknown;
    try {
      state = engine.create(config, occupied.length, { rng: cryptoRng(), now });
    } catch {
      // e.g. a 3-player table of a game played only by 2 or 4 (5-Card Bura, Phurti).
      return "not_enough_players";
    }
    const clockRule = engine.clock?.(config) ?? null;
    room.phase = "playing";
    room.matchNumber += 1;
    const rng = cryptoRng();
    this.game = {
      matchId: randomId("m"),
      state,
      rev: 0,
      turnKey: "",
      deadline: null,
      botActAt: null,
      botChatAt: room.seats.some((s) => s.kind === "bot") ? now + botChatDelay((n) => rng.int(n)) : null,
      startedAt: now,
      processed: [],
      clock: clockRule
        ? { turnMs: clockRule.turnMs, banks: Array.from({ length: occupied.length }, () => clockRule.bankMs), actor: null, turnStartedAt: null }
        : null,
    };
    this.events = [];
    // A new match: the previous match's summary, team and graveyard talk, breakout rooms and hands are gone.
    delete room.summary;
    room.breakouts = null;
    room.hands = [];
    this.chat = this.chat.filter((m) => !m.channel);
    this.game.stage = engine.stage(state);
    this.rescheduleTurn(false);
    this.systemChat("match_started", { number: room.matchNumber });
    await this.save({ room: true, game: true, events: true, chat: true });
    const humans = room.seats.filter((s) => s.kind === "human" && s.userId);
    const matchId = this.game.matchId;
    try {
      await this.env.DB.batch([
        gameSessionStartStatement(this.env.DB, { matchId, roomId: room.id, gameType: room.gameType, players: occupied.length, humans: humans.length, startedAt: now }),
        ...room.seats.flatMap((s) => (s.userId ? [memberSeatStatement(this.env.DB, room.id, s.userId, s.seat)] : [])),
      ]);
      await this.syncRoomRow();
    } catch (e) {
      // The match is already running (its state is saved above): a failed bookkeeping write must
      // not leave it without timers or a first broadcast. The result is still recorded at the end.
      console.error(JSON.stringify({ level: "error", msg: "start_match_db_failed", room: room.id, error: String(e) }));
    }
    for (const h of humans) {
      this.ctx.waitUntil(this.setActivity(h.userId!, true));
      this.ctx.waitUntil(notify(this.env, h.userId!, "match_started", null, { roomId: room.id, gameType: room.gameType }));
    }
    this.broadcastRoom();
    this.broadcastGame([]);
    for (const ws of this.ctx.getWebSockets()) {
      // Channel history from before the match is gone for everyone (a fresh hello replaces it).
      const { userId } = ws.deserializeAttachment() as { userId: string };
      this.sendHello(ws, userId);
    }
    await this.voice.reroute();
    await this.scheduleAlarm();
    return null;
  }

  /** Sets turn deadline / bot timing whenever the acting seat changes (see `turn.ts`). */
  private rescheduleTurn(force: boolean): void {
    const game = this.game;
    if (!game || this.room!.phase !== "playing") return;
    const engine = this.engine();
    if (engine.phaseDeadline) {
      schedulePhase(this.room!, game, engine.isOver(game.state) ? [] : engine.actors(game.state), engine.isOver(game.state) ? null : engine.phaseDeadline(game.state), Date.now());
      return;
    }
    scheduleTurn(this.room!, game, engine.actors(game.state)[0], Date.now(), force);
  }

  private async applyAction(seat: number, rawAction: unknown, actionId: string | null, source: "human" | "bot" | "timeout"): Promise<string | null> {
    const room = this.room!;
    const game = this.game!;
    const engine = this.engine();
    if (!engine.phaseDeadline && !engine.actors(game.state).includes(seat)) return "not_your_turn";
    const parsed = engine.actionSchema.safeParse(rawAction);
    if (!parsed.success) return "invalid_action";
    const result = engine.apply(game.state, seat, parsed.data, { rng: cryptoRng(), now: Date.now() });
    if (!result.ok) {
      if (source === "human") this.ctx.waitUntil(securityEvent(this.env, "game.illegal_action", { userId: room.seats[seat]?.userId ?? null, details: { room: room.id, error: result.error } }));
      return result.error;
    }
    return this.commitResult(result, actionId, source);
  }

  /**
   * A seat used up its turn time and its whole time bank: the game's rule decides (e.g. the
   * player loses the match). Games without a forfeit rule play their conservative timeout action.
   */
  private async clockExpired(seat: number): Promise<void> {
    const game = this.game!;
    const engine = this.engine();
    if (game.clock) game.clock.banks[seat] = 0;
    if (engine.forfeit) {
      const result = engine.forfeit(game.state, seat, { rng: cryptoRng(), now: Date.now() });
      if (result.ok) {
        await this.commitResult(result, null, "timeout");
        return;
      }
    }
    await this.applyAction(seat, engine.timeoutAction(game.state, seat, { rng: cryptoRng(), now: Date.now() }), null, "timeout");
  }

  private async commitResult(result: { state: unknown; events: PublicEvent[] }, actionId: string | null, source: "human" | "bot" | "timeout"): Promise<string | null> {
    const game = this.game!;
    const engine = this.engine();
    game.state = result.state;
    game.rev += 1;
    if (actionId) {
      game.processed.push(actionId);
      if (game.processed.length > LIMITS.ws.processedActionIds) game.processed.splice(0, game.processed.length - LIMITS.ws.processedActionIds);
    }
    const events = result.events.map((e) => ({ ...e, by: source }));
    this.events.push(...events);
    if (this.events.length > MAX_EVENTS) this.events.splice(0, this.events.length - MAX_EVENTS);
    if (engine.isOver(game.state)) {
      // Persist the final position before recording the result: after a restart the alarm
      // finishes the match from it, and the last move can never be applied (and rated) twice.
      this.rescheduleTurn(false);
      await this.save({ game: true, events: true });
      this.broadcastGame(events);
      await this.afterGameChange();
      await this.finishMatch();
      return null;
    }
    this.rescheduleTurn(false);
    await this.save({ game: true, events: true });
    this.broadcastGame(events);
    await this.afterGameChange();
    if (game.rev % 25 === 0) this.ctx.waitUntil(this.syncRoomRow());
    await this.scheduleAlarm();
    return null;
  }

  private async finishMatch(): Promise<void> {
    // One recording at a time: the alarm and a move can both find the game over while D1 works.
    if (this.finishing || !this.game || !this.room || this.room.closed) return;
    this.finishing = true;
    try {
      await this.recordFinishedMatch(this.room, this.game);
    } finally {
      this.finishing = false;
    }
  }

  private async recordFinishedMatch(room: RoomData, game: GameData): Promise<void> {
    const participants = matchParticipants(room, game, () => this.engine().outcome(game.state));
    let finishedAt = Date.now();
    let recorded: FinalizeResult | null = null;
    for (let attempt = 1; attempt <= FINALIZE_TRIES_PER_CALL && !recorded; attempt++) {
      try {
        finishedAt = Date.now();
        recorded = await finalizeMatch(this.env.DB, {
          matchId: game.matchId,
          roomId: room.id,
          gameType: room.gameType,
          startedAt: game.startedAt,
          finishedAt,
          finalRev: game.rev,
          participants,
          eventsJson: JSON.stringify(this.events.slice(-500)),
          eventsTruncated: this.events.length > 500,
          teams: teamsFor(this.engine(), room),
        });
      } catch (e) {
        console.error(JSON.stringify({ level: "error", msg: "finalize_match_failed", room: room.id, attempt, error: String(e) }));
        if (attempt < FINALIZE_TRIES_PER_CALL) await new Promise((resolve) => setTimeout(resolve, 200 * attempt));
      }
    }
    if (this.game !== game || room.closed) return; // closed (e.g. voided) while D1 answered
    if (!recorded) {
      // Keep the finished game and try again from the alarm; give up only after several rounds.
      game.finalizeAttempts = (game.finalizeAttempts ?? 0) + 1;
      if (game.finalizeAttempts < FINALIZE_MAX_CALLS) {
        game.finalizeRetryAt = Date.now() + FINALIZE_RETRY_MS;
        await this.save({ game: true });
        await this.scheduleAlarm();
        return;
      }
      console.error(JSON.stringify({ level: "error", msg: "finalize_match_gave_up", room: room.id, match: game.matchId }));
    }
    const result = matchResult(room, game, participants, finishedAt, recorded);
    room.lastResult = result;
    if (this.engine().keepsTable) {
      const notified = recorded?.alreadyRecorded ? [] : participants.flatMap((p) => (p.userId ? [{ userId: p.userId, placement: p.placement }] : []));
      await this.reopenTable(game, result, notified);
      return;
    }
    this.game = null;
    await this.save({ room: true, game: true });
    // Everyone at the table (players and spectators) gets the final scores first …
    for (const ws of this.ctx.getWebSockets()) this.send(ws, { type: "match.end", seq: ++this.seq, result });
    for (const p of participants) {
      // A match already recorded before a restart was announced then.
      if (!p.userId || recorded?.alreadyRecorded) continue;
      this.ctx.waitUntil(notify(this.env, p.userId, "match_completed", null, { roomId: room.id, gameType: room.gameType, placement: p.placement }));
    }
    // … then the table closes: a finished game ends the table (the close frame follows the result).
    await this.closeRoom("match_finished");
  }

  /**
   * Social games keep the table after a match (`engine.keepsTable`): the room returns to its
   * waiting room with the same people, voice call and settings. Players who left the match free
   * their seats (and may join again); everyone else keeps their place and readies up for a rematch.
   * The finished match's public final view stays as the summary until the next match starts.
   */
  private async reopenTable(game: GameData, result: MatchResult, notified: Array<{ userId: string; placement: number }>): Promise<void> {
    const room = this.room!;
    const engine = this.engine();
    // Seats are compacted below: the summary keeps the match's own seat list for its names.
    room.summary = { view: engine.view(game.state, null), seats: roomSnapshot(room, null).seats };
    this.game = null;
    room.phase = "waiting";
    room.breakouts = null;
    room.hands = [];
    const seats: SeatData[] = [];
    for (const s of room.seats) {
      if (s.kind === "empty") continue;
      const member = s.userId ? room.members[s.userId] : undefined;
      if (s.kind === "human" && (s.forfeited || !member || member.departed)) continue;
      seats.push({ ...s, seat: seats.length, ready: s.kind === "bot", botControlled: false, forfeited: false, forfeitedAt: null });
    }
    while (seats.length < room.maxPlayers) seats.push(emptySeat(seats.length));
    room.seats = seats;
    for (const [uid, m] of Object.entries(room.members)) {
      if (m.departed) {
        delete room.members[uid];
        continue;
      }
      if (m.seat === null) continue;
      const index = seats.findIndex((x) => x.userId === uid);
      m.seat = index >= 0 ? index : null;
    }
    // Team and graveyard talk end with the match.
    this.chat = this.chat.filter((m) => !m.channel);
    this.events = [];
    this.blockPairs = null;
    this.systemChat("table_reopened", {});
    await this.save({ room: true, game: true, chat: true, events: true });
    try {
      await this.env.DB.batch(room.seats.flatMap((x) => (x.userId ? [memberSeatStatement(this.env.DB, room.id, x.userId, x.seat)] : [])));
    } catch (e) {
      console.error(JSON.stringify({ level: "error", msg: "reopen_table_db_failed", room: room.id, error: String(e) }));
    }
    await this.syncRoomRow();
    for (const ws of this.ctx.getWebSockets()) this.send(ws, { type: "match.end", seq: ++this.seq, result });
    for (const p of notified) {
      this.ctx.waitUntil(notify(this.env, p.userId, "match_completed", null, { roomId: room.id, gameType: room.gameType, placement: p.placement }));
    }
    for (const uid of Object.keys(room.members)) this.ctx.waitUntil(this.setActivity(uid, false));
    await this.loadBlocks();
    for (const ws of this.ctx.getWebSockets()) {
      const { userId } = ws.deserializeAttachment() as { userId: string };
      this.sendHello(ws, userId);
    }
    this.broadcastRoom();
    await this.voice.reroute();
    await this.scheduleAlarm();
  }

  /**
   * Every human left a running match. Humans are placed by leave order (whoever stayed longest
   * ranks highest, the first to leave last); bots come after them and never affect ratings.
   */
  private async finishForfeitedByAll(game: GameData): Promise<void> {
    game.forcedResult = { placements: placementsByLeaveOrder(this.room!.seats) };
    await this.save({ room: true, chat: true, game: true });
    await this.finishMatch();
  }

  private async removeMember(userId: string, reason: string): Promise<void> {
    const room = this.room!;
    const member = room.members[userId];
    if (!member) return;
    // Leaving or being kicked revokes voice first (tracks closed, TURN credential revoked).
    await this.voice.end(userId, reason === "kicked" ? "removed" : "left", { chat: false });
    this.voiceRights.delete(userId);
    if (room.breakouts) dropMember(room.breakouts, userId);
    if (room.hands) room.hands = room.hands.filter((h) => h.userId !== userId);
    const now = Date.now();
    if (member.seat !== null) {
      const seat = room.seats[member.seat]!;
      if (room.phase === "playing") {
        // Leaving a running match forfeits: a bot finishes the seat; the result counts as last place.
        seat.forfeited = true;
        seat.forfeitedAt = now;
        seat.botControlled = true;
        seat.connected = false;
        member.seat = null;
        this.rescheduleTurn(true);
      } else {
        room.seats[member.seat] = emptySeat(member.seat);
      }
    }
    if (room.phase !== "playing" || member.spectator) delete room.members[userId];
    else room.members[userId] = { ...member, seat: null, departed: true };
    for (const ws of this.ctx.getWebSockets(userId)) {
      try {
        ws.close(reason === "kicked" ? WS_CLOSE.kicked : WS_CLOSE.normal, reason);
      } catch {
        /* ignore */
      }
    }
    await markMemberLeft(this.env.DB, room.id, userId, now);
    this.systemChat(reason === "kicked" ? "player_kicked" : "player_left", { name: member.user.username });
    this.ctx.waitUntil(this.setActivity(userId, false, true));

    const humansLeft = room.seats.filter((s) => s.kind === "human" && !s.forfeited).length + spectatorCount(room);
    if (humansLeft === 0) {
      // Every player left a running match: record it (leave order decides) instead of voiding it,
      // so walking away after a forfeit can never erase the forfeit.
      if (room.phase === "playing" && this.game && room.seats.some((s) => s.kind === "human" && s.forfeited)) {
        // A result being recorded right now closes the room itself when it is done.
        if (!this.finishing) await this.finishForfeitedByAll(this.game);
        return;
      }
      await this.closeRoom("empty");
      return;
    }
    if (room.hostId === userId) {
      const next = room.seats.find((s) => s.kind === "human" && !s.forfeited && s.userId && room.members[s.userId]);
      if (next?.userId) {
        room.hostId = next.userId;
        this.systemChat("host_changed", { name: room.members[next.userId]!.user.username });
      }
    }
    await this.save({ room: true, chat: true, game: true });
    this.broadcastRoom();
    await this.syncRoomRow();
    await this.voice.reroute();
    await this.scheduleAlarm();
  }

  private async closeRoom(reason: string): Promise<void> {
    const room = this.room!;
    await this.voice.endAll("closed");
    room.closed = true;
    room.phase = "finished";
    if (this.game) {
      await voidActiveGameSession(this.env.DB, this.game.matchId, Date.now());
      this.game = null;
    }
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.close(WS_CLOSE.roomClosed, reason);
      } catch {
        /* ignore */
      }
    }
    await closeRoomRows(this.env.DB, room.id, Date.now());
    for (const uid of Object.keys(room.members)) this.ctx.waitUntil(this.setActivity(uid, false, true));
    room.members = {};
    room.tickets = {};
    this.chat = [];
    this.events = [];
    await this.save({ room: true, game: true, chat: true, events: true });
    await this.ctx.storage.deleteAlarm();
  }

  // ───────────────────────────── alarms ─────────────────────────────

  private async scheduleAlarm(): Promise<void> {
    const room = this.room;
    if (!room || room.closed) return;
    const times: number[] = [];
    const grace = room.settings.disconnectGraceMs;
    const idle = room.settings.disconnectMode === "idle";
    for (const s of room.seats) {
      if (!idle && s.kind === "human" && !s.connected && !s.botControlled && s.disconnectedAt !== null && room.phase === "playing") times.push(s.disconnectedAt + grace);
    }
    if (room.breakouts) times.push(room.breakouts.endsAt);
    const hostAway = this.hostAwayUntil();
    if (hostAway !== null) times.push(hostAway);
    if (this.game?.deadline) times.push(this.game.deadline);
    if (this.game?.botActAt) times.push(this.game.botActAt);
    if (this.game?.botChatAt && room.phase === "playing") times.push(this.game.botChatAt);
    if (room.phase === "playing") times.push(room.lastHumanSeenAt + ABANDON_AFTER_MS);
    // A finished game whose result is not recorded yet (restart, D1 failure) is recorded by the alarm.
    if (this.game && room.phase === "playing" && (this.game.forcedResult || this.engine().isOver(this.game.state))) times.push(this.game.finalizeRetryAt ?? Date.now());
    const voiceTick = this.voice.nextTick();
    if (voiceTick !== null) times.push(voiceTick);
    if (!times.length) {
      await this.ctx.storage.deleteAlarm();
      return;
    }
    await this.ctx.storage.setAlarm(Math.max(Date.now() + 50, Math.min(...times)));
  }

  override async alarm(): Promise<void> {
    const room = this.room;
    if (!room || room.closed) return;
    const now = Date.now();
    await this.voice.tick(now);
    if (room.breakouts && room.breakouts.endsAt <= now) await this.closeBreakouts("breakout_time_up");
    await this.maybeTransferHost(now);
    let changed = false;
    if (room.phase === "playing") {
      const anyoneConnected = room.seats.some((s) => s.kind === "human" && s.connected);
      if (!anyoneConnected && !this.game?.forcedResult && now - room.lastHumanSeenAt >= ABANDON_AFTER_MS) {
        await this.closeRoom("abandoned");
        return;
      }
      for (const s of room.seats) {
        if (room.settings.disconnectMode === "idle") break;
        if (s.kind === "human" && !s.connected && !s.botControlled && s.disconnectedAt !== null && now - s.disconnectedAt >= room.settings.disconnectGraceMs) {
          s.botControlled = true; // temporary: released as soon as the owner reconnects
          this.systemChat("bot_took_over", { name: (s.userId && room.members[s.userId]?.user.username) || "" });
          changed = true;
        }
      }
      if (changed) {
        this.rescheduleTurn(true);
        await this.save({ room: true, chat: true, game: true });
        this.broadcastRoom();
      }
    }
    const game = this.game;
    if (game && room.phase === "playing" && game.botChatAt && game.botChatAt <= now) {
      this.botTableTalk(game, now);
      await this.save({ chat: true, game: true });
    }
    if (game && room.phase === "playing") {
      const engine = this.engine();
      if (game.forcedResult || engine.isOver(game.state)) {
        // The final position is saved but its result is not recorded yet (restart or D1 failure).
        if ((game.finalizeRetryAt ?? 0) <= now) await this.finishMatch();
        else await this.scheduleAlarm();
        return;
      }
      if (engine.phaseDeadline) {
        await this.phaseAlarm(game, now);
        return;
      }
      const actor = engine.actors(game.state)[0];
      if (actor !== undefined) {
        const seat = room.seats[actor]!;
        const botTurn = seat.kind === "bot" || seat.botControlled;
        const rev = game.rev;
        if (botTurn && game.botActAt !== null && game.botActAt <= now) {
          const difficulty: BotDifficulty = seat.kind === "bot" ? (seat.difficulty ?? "medium") : "medium";
          const view = engine.botView ? engine.botView(game.state, actor) : engine.view(game.state, actor);
          const legal = engine.legalActions(game.state, actor);
          const action = engine.bot({ view, legal, seat: actor, difficulty, rng: cryptoRng() });
          const error = await this.applyAction(actor, action, null, "bot");
          if (error) {
            // Defensive fallback: a bot must never stall the table.
            const fallback = engine.timeoutAction(game.state, actor, { rng: cryptoRng(), now });
            await this.applyAction(actor, fallback, null, "bot");
          }
          await this.retryIfRefused(game, rev);
          return;
        }
        if (!botTurn && game.deadline !== null && game.deadline <= now) {
          const name = (seat.userId && room.members[seat.userId]?.user.username) || "";
          if (game.clock) {
            this.systemChat(engine.forfeit ? "clock_forfeit" : "clock_expired", { name });
            await this.save({ chat: true });
            await this.clockExpired(actor);
            await this.retryIfRefused(game, rev);
            return;
          }
          const action = engine.timeoutAction(game.state, actor, { rng: cryptoRng(), now });
          this.systemChat("turn_timeout", { name });
          await this.save({ chat: true });
          await this.applyAction(actor, action, null, "timeout");
          await this.retryIfRefused(game, rev);
          return;
        }
      }
    }
    await this.scheduleAlarm();
  }

  /**
   * The alarm of a phase-timed game. When the bots' time comes, every awaited bot seat acts (as
   * many actions as its role needs this phase); when the phase timer runs out, every seat still
   * awaited plays the timeout action. Either way the result is committed once.
   */
  private async phaseAlarm(game: GameData, now: number): Promise<void> {
    const room = this.room!;
    const engine = this.engine();
    const deadlineOf = (state: unknown) => engine.phaseDeadline!(state);
    const rev = game.rev;
    let state = game.state;
    const events: PublicEvent[] = [];
    const apply = (seat: number, action: unknown): boolean => {
      const parsed = engine.actionSchema.safeParse(action);
      if (!parsed.success) return false;
      const result = engine.apply(state, seat, parsed.data, { rng: cryptoRng(), now });
      if (!result.ok) return false;
      state = result.state;
      events.push(...result.events);
      return true;
    };
    let source: "bot" | "timeout" | null = null;
    if (game.botActAt !== null && game.botActAt <= now) {
      source = "bot";
      const phase = deadlineOf(state);
      const isBot = (a: number) => room.seats[a]?.kind === "bot" || room.seats[a]?.botControlled === true;
      const stuck = new Set<number>();
      // Each bot acts until its role is done for the phase; bounded so a bug can never spin.
      for (let i = 0; i < room.seats.length * 6 && deadlineOf(state) === phase && !engine.isOver(state); i++) {
        const seat = engine.actors(state).find((a) => isBot(a) && !stuck.has(a));
        if (seat === undefined) break;
        const s = room.seats[seat]!;
        const difficulty: BotDifficulty = s.kind === "bot" ? (s.difficulty ?? "medium") : "medium";
        const view = engine.botView ? engine.botView(state, seat) : engine.view(state, seat);
        const action = engine.bot({ view, legal: engine.legalActions(state, seat), seat, difficulty, rng: cryptoRng() });
        if (!apply(seat, action) && !apply(seat, engine.timeoutAction(state, seat, { rng: cryptoRng(), now }))) stuck.add(seat);
      }
      // The next phase's bots get their own delay (schedulePhase).
      game.botActAt = null;
    } else if (game.deadline !== null && game.deadline <= now) {
      source = "timeout";
      const phase = deadlineOf(state);
      if (engine.expire) {
        // The game ends the phase itself (also a phase held open until its timer, with nobody awaited).
        const result = engine.expire(state, { rng: cryptoRng(), now });
        if (result.ok) {
          state = result.state;
          events.push(...result.events);
        }
      } else {
        for (const seat of engine.actors(state)) {
          if (deadlineOf(state) !== phase || engine.isOver(state)) break;
          apply(seat, engine.timeoutAction(state, seat, { rng: cryptoRng(), now }));
        }
      }
    }
    if (source && state !== game.state) {
      await this.commitResult({ state, events }, null, source);
      return;
    }
    if (source === "timeout") {
      await this.retryIfRefused(game, rev);
      return;
    }
    this.rescheduleTurn(false);
    await this.save({ game: true });
    await this.scheduleAlarm();
  }

  /**
   * An automatic move (bot, fallback or timeout) was refused, so the game did not move on. That
   * should never happen; if it does, try again shortly instead of leaving the table without an
   * alarm (which would also stop the abandonment check).
   */
  private async retryIfRefused(game: GameData, rev: number): Promise<void> {
    if (this.game !== game || game.rev !== rev || this.room?.closed) return;
    const at = Date.now() + AUTO_MOVE_RETRY_MS;
    if (game.botActAt !== null) game.botActAt = at;
    if (game.deadline !== null) game.deadline = at;
    console.error(JSON.stringify({ level: "error", msg: "auto_move_refused", room: this.room?.id, rev }));
    await this.save({ game: true });
    await this.scheduleAlarm();
  }

  // ───────────────────────────── outbound ─────────────────────────────

  private send(ws: WebSocket, msg: ServerRoomMessage): void {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      /* socket closing */
    }
  }

  private seatOf(userId: string): number | null {
    return this.room?.members[userId]?.seat ?? null;
  }

  private gameFrame(userId: string): GameFrame | null {
    const game = this.game;
    if (!game) return null;
    // Spectators and seatless members receive the public view only.
    return { rev: game.rev, view: this.engine().view(game.state, this.seatOf(userId)), deadline: game.deadline, clock: clockInfo(game.clock) };
  }

  private sendHello(ws: WebSocket, userId: string): void {
    const room = this.room!;
    const member = room.members[userId];
    if (!member) return;
    const voice = this.voice.state(userId);
    this.voice.stateSent(userId, voice);
    this.send(ws, {
      type: "hello",
      seq: ++this.seq,
      you: {
        userId,
        seat: member.seat,
        spectator: member.spectator,
        isHost: room.hostId === userId,
        canManage: room.hostId === userId || member.user.badges.admin,
        muted: member.muted,
        ...(this.voice.configured ? { voice: this.voiceRights.get(userId) ?? { manageRoom: false, mute: false, remove: false } } : {}),
      },
      room: this.buildSnapshot(),
      chat: this.chat.filter((m) => !this.hiddenFrom(m, userId)).slice(-LIMITS.chat.restoreOnReconnect),
      game: this.gameFrame(userId),
      ...(room.summary !== undefined && !this.game ? { summary: room.summary } : {}),
      voice,
    });
  }

  private sendGame(ws: WebSocket, userId: string, events: PublicEvent[]): void {
    const frame = this.gameFrame(userId);
    if (!frame) return;
    this.send(ws, { type: "game", seq: ++this.seq, rev: frame.rev, view: frame.view, deadline: frame.deadline, clock: frame.clock ?? null, events });
  }

  private broadcastGame(events: PublicEvent[]): void {
    const game = this.game;
    if (!game) return;
    const cache = new Map<number | null, unknown>();
    const clock = clockInfo(game.clock);
    // Phase-timed games: a frame goes only to sockets whose view changed. Otherwise the bare
    // arrival of a frame would tell everyone that somebody acted (e.g. at night).
    const dedupe = this.phased();
    const json = new Map<number | null, string>();
    for (const ws of this.ctx.getWebSockets()) {
      const { userId } = ws.deserializeAttachment() as { userId: string };
      const seat = this.seatOf(userId);
      if (!cache.has(seat)) cache.set(seat, this.engine().view(game.state, seat));
      if (dedupe) {
        if (!json.has(seat)) json.set(seat, JSON.stringify([cache.get(seat), game.deadline]));
        const sent = json.get(seat)!;
        if (!events.length && this.lastFrame.get(ws) === sent) continue;
        this.lastFrame.set(ws, sent);
      }
      this.send(ws, { type: "game", seq: ++this.seq, rev: game.rev, view: cache.get(seat), deadline: game.deadline, clock, events });
    }
  }

  private broadcastRoom(): void {
    if (!this.room) return;
    const snapshot = this.buildSnapshot();
    for (const ws of this.ctx.getWebSockets()) this.send(ws, { type: "room", seq: ++this.seq, room: snapshot });
  }

  private pushChat(message: ChatMessage): void {
    this.chat.push(message);
    if (this.chat.length > LIMITS.chat.historySize) this.chat.splice(0, this.chat.length - LIMITS.chat.historySize);
    for (const ws of this.ctx.getWebSockets()) {
      const { userId } = ws.deserializeAttachment() as { userId: string };
      if (this.hiddenFrom(message, userId)) continue;
      this.send(ws, { type: "chat", seq: ++this.seq, message });
    }
  }

  /**
   * Blocks apply to table chat too: neither side sees the other's messages. A channel message
   * (Mafia team talk, the dead) reaches only the seats that read that channel right now.
   */
  private hiddenFrom(message: ChatMessage, userId: string): boolean {
    if (message.channel) {
      const policy = this.chatRightsFor(userId);
      if (!policy || !policy.read.includes(message.channel)) return true;
    }
    const sender = message.kind === "user" ? message.user?.id : undefined;
    return Boolean(sender && sender !== userId && this.blockPairs?.has(`${sender}|${userId}`));
  }

  /**
   * Bot table talk on the default timer: a random bot seat posts a random quote or joke (sent as
   * a line key, never free text). Only while the table chat is on and a human is connected.
   */
  private botTableTalk(game: GameData, now: number): void {
    const room = this.room!;
    const rng = cryptoRng();
    const bots = room.seats.filter((s) => s.kind === "bot");
    game.botChatAt = bots.length ? now + botChatDelay((n) => rng.int(n)) : null;
    const watched = room.seats.some((s) => s.kind === "human" && s.connected);
    if (!bots.length || !room.settings.chatEnabled || !watched) return;
    const bot = bots[rng.int(bots.length)]!;
    const policy = this.seatPolicy(bot.seat);
    if (policy && policy.send !== "public") return;
    this.pushChat({
      id: randomId("m", 16),
      ts: now,
      kind: "bot",
      bot: { seat: bot.seat, name: bot.botName ?? `#${bot.seat + 1}` },
      text: "",
      key: pickBotLine((n) => rng.int(n)),
    });
  }

  private systemChat(key: string, params: Record<string, string | number>): void {
    this.pushChat({ id: randomId("m", 16), ts: Date.now(), kind: "system", text: "", key, params });
  }

  private buildSnapshot(): RoomSnapshot {
    return roomSnapshot(this.room!, teamsFor(this.engine(), this.room!));
  }

  private async syncRoomRow(): Promise<void> {
    const room = this.room;
    if (!room || room.closed) return;
    await updateRoomRow(this.env.DB, {
      roomId: room.id,
      players: room.seats.filter((s) => s.kind !== "empty").length,
      spectators: spectatorCount(room),
      phase: room.phase,
      stage: this.game ? this.engine().stage(this.game.state).slice(0, 60) : null,
      hostId: room.hostId,
      maxPlayers: room.maxPlayers,
      now: Date.now(),
    });
  }

  private async setActivity(userId: string, playing: boolean, left = false): Promise<void> {
    try {
      await lobbyStub(this.env).setActivity(userId, left ? null : { roomId: this.room!.id, gameType: this.room!.gameType, playing });
    } catch {
      /* presence is best-effort */
    }
  }
}
