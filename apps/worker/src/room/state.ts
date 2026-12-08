/**
 * Shapes the room Durable Object keeps in its storage (`room`, `game`; plus `chat` and `events`).
 * Rooms and running matches outlive deployments, so these shapes only ever grow: a new field is
 * optional (or read with a default), and an existing field never changes meaning.
 */
import type { BotDifficulty, ErrorCode, GameType, MatchResult, PublicUser, RoomPhase, RoomSettings, RoomVisibility, SeatInfo } from "@corpo/shared";
import type { VoiceData } from "../voice/roomVoice";
import type { BreakoutData } from "./breakouts";

export interface SeatData {
  seat: number;
  kind: "empty" | "human" | "bot";
  userId?: string;
  botName?: string;
  difficulty?: BotDifficulty;
  connected: boolean;
  botControlled: boolean;
  disconnectedAt: number | null;
  forfeited: boolean;
  /** When the seat was forfeited (leave order decides placements when every human left). */
  forfeitedAt?: number | null;
  ready: boolean;
}

export interface MemberData {
  user: PublicUser;
  seat: number | null;
  spectator: boolean;
  muted: boolean;
  joinedAt: number;
  /**
   * Left (or was removed from) a running match. The record stays for the result, but the member
   * has no access to the room any more: no tickets, no socket, no invitations.
   */
  departed?: boolean;
}

export interface RoomData {
  id: string;
  gameType: GameType;
  name: string;
  visibility: RoomVisibility;
  passwordHash: string | null;
  hostId: string;
  createdAt: number;
  closed: boolean;
  phase: RoomPhase;
  settings: RoomSettings;
  maxPlayers: number;
  seats: SeatData[];
  members: Record<string, MemberData>;
  banned: string[];
  matchNumber: number;
  botCounter: number;
  lastResult: MatchResult | null;
  tickets: Record<string, { userId: string; exp: number }>;
  pwFails: Record<string, number[]>;
  lastHumanSeenAt: number;
  /** Voice chat state (missing in rooms created before voice existed). */
  voice?: VoiceData;
  /** The host locked the table: nobody new may join (members keep their places). */
  locked?: boolean;
  /** Raised hands, oldest first. Cleared when the game moves to another phase. */
  hands?: Array<{ userId: string; at: number }>;
  /** Open breakout rooms. */
  breakouts?: BreakoutData | null;
  /**
   * Tables kept after a match (`engine.keepsTable`): the finished match's public final view and
   * its seats (as they were during the match), shown in the waiting room until the next match.
   */
  summary?: { view: unknown; seats: SeatInfo[] };
}

export interface GameData {
  matchId: string;
  state: unknown;
  rev: number;
  turnKey: string;
  deadline: number | null;
  botActAt: number | null;
  /** Next bot table-talk line (default timer); optional in games saved before bot chat. */
  botChatAt?: number | null;
  startedAt: number;
  processed: string[];
  /** Rule-defined chess clock (games with `engine.clock`); missing in games saved before it existed. */
  clock?: ClockState | null;
  /** Whether the current turn (`turnKey`) is played by a bot (a bot seat or a seat taken over by one). */
  turnBot?: boolean;
  /** Deadline given to the human owner of the current turn; kept while a bot holds the seat. */
  humanDeadline?: number | null;
  /**
   * Result fixed by the server when every human left a running match (placements by leave order).
   * Recorded like a finished game, including retries from the alarm.
   */
  forcedResult?: { placements: number[] } | null;
  /** The game's stage (`engine.stage`) at the last commit: a change is a new phase (breakout rooms close, hands go down). */
  stage?: string;
  /** Failed attempts to record the finished match (D1 errors); retried from the alarm. */
  finalizeAttempts?: number;
  /** When the next attempt to record the finished match is due. */
  finalizeRetryAt?: number | null;
}

/**
 * Per-seat chess clock. A "turn" is the run of consecutive actions by the same seat: it gets
 * `turnMs`, and whatever it uses beyond that is taken from that seat's bank when the turn ends.
 */
export interface ClockState {
  turnMs: number;
  banks: number[];
  actor: number | null;
  turnStartedAt: number | null;
}

export interface CreateRoomInput {
  roomId: string;
  gameType: GameType;
  name: string;
  visibility: RoomVisibility;
  password: string | null;
  host: PublicUser;
  maxPlayers: number;
  bots: number;
  settings: RoomSettings;
}

export type RoomResult<T = object> = ({ ok: true } & T) | { ok: false; error: ErrorCode };

export function emptySeat(seat: number): SeatData {
  return { seat, kind: "empty", connected: false, botControlled: false, disconnectedAt: null, forfeited: false, ready: false };
}
