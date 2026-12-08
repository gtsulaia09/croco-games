/**
 * Room voice chat (Cloudflare Realtime SFU + TURN): shared constants, quota math and DTOs.
 * Browser-safe: no zod, no runtime dependencies. The schemas live in protocol.ts.
 *
 * Cost model (docs/architecture/VOICE.md): Cloudflare bills SFU + TURN egress together, the first
 * 1,000 GB each month free, then $0.05/GB. Ingress (what players publish) is free. We estimate the
 * egress every voice session causes on the server and stop voice before the free allowance runs out.
 */
import type { PublicUser } from "./user";

export const VOICE = {
  /** Opus target bitrate the browser is asked to send (bits/s). */
  targetBitrate: 32_000,
  /**
   * Bits/s counted per received stream: Opus payload + RTP/SRTP/UDP/IP headers (~50 packets/s)
   * + RTCP. A conservative per-stream figure, before the safety margin below.
   */
  estimatedStreamBitrate: 48_000,
  /** Multiplier on every estimate (TURN overhead, retransmissions, estimate error). */
  safetyMargin: 1.3,
  /** Cloudflare's free monthly allowance, shared by SFU and TURN (decimal GB, the conservative reading). */
  freeTierGb: 1000,
  /** Default monthly budget the Owner can change (kept below the free allowance for margin). */
  defaultBudgetGb: 900,
  /** The budget can never be raised past the free allowance: voice must not run into paid usage. */
  maxBudgetGb: 1000,
  minBudgetGb: 1,
  bytesPerGb: 1_000_000_000,
  /** Most people in one room's voice channel (egress grows with n × (n − 1)); a full Mafia table is 16. */
  maxParticipants: 16,
  /** Usage is written to D1 and the quota re-checked this often while a room has voice. */
  tickMs: 60_000,
  /** Lifetime of the TURN credentials handed to one voice session (the client rejoins before it ends). */
  turnTtlSeconds: 4 * 60 * 60,
  /** Largest SDP accepted from a browser. */
  maxSdpLength: 24_000,
  /** Remote tracks pulled in one request. */
  maxPullPerRequest: 15,
  /**
   * Camera video: small tiles around the table, so a small picture is enough. The browser is asked
   * for this size and frame rate and its sender is capped at `videoMaxBitrate`.
   */
  video: { width: 320, height: 240, frameRate: 15 },
  videoMaxBitrate: 220_000,
  /** Bits/s counted per received camera stream (cap + RTP/RTCP overhead), before the safety margin. */
  estimatedVideoBitrate: 300_000,
} as const;

/** Billing period of a moment: the UTC calendar month, "YYYY-MM". */
export function voicePeriod(now: number): string {
  const d = new Date(now);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** When the period containing `now` ends and the allowance renews: 00:00 UTC on the 1st of next month. */
export function voicePeriodResetsAt(now: number): number {
  const d = new Date(now);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
}

/** Estimated egress (bytes) of one participant receiving `streams` audio streams for `ms`. */
export function estimateVoiceBytes(streams: number, ms: number): number {
  if (streams <= 0 || ms <= 0) return 0;
  return Math.ceil(((streams * VOICE.estimatedStreamBitrate) / 8) * (ms / 1000) * VOICE.safetyMargin);
}

/** Estimated egress (bytes) of one participant receiving `streams` camera streams for `ms`. */
export function estimateVideoBytes(streams: number, ms: number): number {
  if (streams <= 0 || ms <= 0) return 0;
  return Math.ceil(((streams * VOICE.estimatedVideoBitrate) / 8) * (ms / 1000) * VOICE.safetyMargin);
}

/** Estimated egress per hour of a voice channel where all `people` publish and listen (and, with `video`, show their camera). */
export function estimateRoomBytesPerHour(people: number, video = false): number {
  return people * (estimateVoiceBytes(people - 1, 3_600_000) + (video ? estimateVideoBytes(people - 1, 3_600_000) : 0));
}

export function budgetBytes(budgetGb: number): number {
  const gb = Math.min(VOICE.maxBudgetGb, Math.max(VOICE.minBudgetGb, Math.floor(budgetGb)));
  return gb * VOICE.bytesPerGb;
}

/**
 * Usage counted against the budget: the server-side estimate, or Cloudflare's measured figure
 * (GraphQL Analytics) when that is higher. A lower measurement never loosens the limit.
 */
export function voiceUsedBytes(estimated: number, measured: number | null | undefined): number {
  return Math.max(estimated, measured ?? 0);
}

export function voiceQuotaExhausted(usedBytes: number, budgetGb: number): boolean {
  return usedBytes >= budgetBytes(budgetGb);
}

// ───────────────────────────── DTOs ─────────────────────────────

/** Why voice cannot be joined right now (null = it can). */
export type VoiceBlock = "disabled" | "quota" | "room_disabled" | "unavailable";

export interface VoiceParticipantDto {
  userId: string;
  /** Everyone in voice is listed by name: there are no hidden participants. */
  user: PublicUser;
  /** Has a published microphone track (the mic was switched on at least once). */
  publishing: boolean;
  /**
   * Opaque version of the published track (changes on every new publication: rejoin, moderator
   * unmute). Listeners re-pull when it changes. Never an SFU id. Optional for older servers.
   */
  track?: string | null;
  /** The participant's own microphone switch. */
  micOn: boolean;
  /** Muted by the table host or a voice moderator: the server refuses to carry their audio. */
  serverMuted: boolean;
  /**
   * Whether the viewer can hear (and see) this participant right now. Communication zones are
   * decided by the server (the game's phase, private team rooms, the dead, breakout rooms): while
   * false, `publishing`, `micOn`, `camera` and the track versions are withheld (false / null), so
   * nobody can tell who is talking elsewhere. Missing on older servers (= true).
   */
  audible?: boolean;
  /** Has a published camera that is switched on. */
  camera?: boolean;
  /** Opaque version of the published camera track (like `track`). */
  camTrack?: string | null;
}

/** Voice state of one room, sent to every member (never contains credentials or SFU ids). */
export interface VoiceRoomState {
  /** null = voice can be joined; otherwise why not. */
  blocked: VoiceBlock | null;
  /** When the monthly allowance renews (shown while blocked by the quota). */
  resetsAt: number | null;
  /** The host (or a voice moderator) switched voice off for this table. */
  roomEnabled: boolean;
  /** Spectators may join this table's voice. */
  spectators: boolean;
  /** Cameras may be used at this table (missing on older servers = no video). */
  video?: boolean;
  /**
   * The viewer's own zone: the channel their voice reaches right now ("public", a team, "dead",
   * "spectators", "breakout:<id>"), or null when nobody can hear them (e.g. a citizen at night).
   */
  self?: { speak: string | null };
  participants: VoiceParticipantDto[];
}

/** What the viewer may do in this room's voice (computed on the server). */
export interface VoiceRights {
  /** Switch voice on/off for this table and allow spectators. */
  manageRoom: boolean;
  /** Mute / unmute other participants. */
  mute: boolean;
  /** Remove participants from the voice channel. */
  remove: boolean;
}

export type VoiceEndReason = "left" | "removed" | "quota" | "disabled" | "room_disabled" | "error" | "replaced" | "not_allowed" | "closed";

/** GET /api/admin/voice */
export interface AdminVoiceDto {
  configured: boolean;
  turnConfigured: boolean;
  analyticsConfigured: boolean;
  enabled: boolean;
  monthlyBudgetGb: number;
  period: string;
  resetsAt: number;
  estimatedBytes: number;
  measuredBytes: number | null;
  measuredAt: number | null;
  usedBytes: number;
  budgetBytes: number;
  freeTierBytes: number;
  exhausted: boolean;
  sessionSeconds: number;
  activeParticipants: number;
  canEdit: { enabled: boolean; budget: boolean };
}
