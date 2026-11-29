import { z } from "zod";
import { botDifficultySchema, chatTextSchema, userIdSchema } from "./validation";
import type { BotDifficulty, GameType } from "./games";

export { WS_PROTOCOL, WS_TICKET_PREFIX, WS_CLOSE } from "./constants";

const msgId = z.string().regex(/^[A-Za-z0-9_-]{8,40}$/);

export const roomSettingsPatchSchema = z
  .strictObject({
    turnSeconds: z.number().int().min(10).max(120).optional(),
    autoStart: z.boolean().optional(),
    chatEnabled: z.boolean().optional(),
    botDifficulty: botDifficultySchema.optional(),
    gameConfig: z.record(z.string(), z.unknown()).optional(),
  })
  .refine((o) => Object.keys(o).length > 0, "empty_update");

/** Strict allowlist of client → server room messages. Unknown types are rejected. */
export const clientRoomMessageSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("ping"), id: msgId }),
  z.strictObject({ type: z.literal("sync"), id: msgId }),
  z.strictObject({ type: z.literal("chat.send"), id: msgId, text: chatTextSchema }),
  z.strictObject({ type: z.literal("room.ready"), id: msgId, ready: z.boolean() }),
  z.strictObject({ type: z.literal("room.start"), id: msgId }),
  z.strictObject({ type: z.literal("room.addBot"), id: msgId, difficulty: botDifficultySchema }),
  z.strictObject({ type: z.literal("room.removeBot"), id: msgId, seat: z.number().int().min(0).max(8) }),
  /** Waiting room only: move to another empty seat (e.g. to sit with a partner in a team game). */
  z.strictObject({ type: z.literal("room.seat"), id: msgId, seat: z.number().int().min(0).max(9) }),
  z.strictObject({ type: z.literal("room.kick"), id: msgId, userId: userIdSchema }),
  z.strictObject({ type: z.literal("room.mute"), id: msgId, userId: userIdSchema, muted: z.boolean() }),
  z.strictObject({ type: z.literal("room.transferHost"), id: msgId, userId: userIdSchema }),
  z.strictObject({ type: z.literal("room.updateSettings"), id: msgId, settings: roomSettingsPatchSchema }),
  z.strictObject({
    type: z.literal("game.action"),
    id: msgId,
    rev: z.number().int().min(0),
    action: z.record(z.string(), z.unknown()),
  }),
  z.strictObject({ type: z.literal("room.leave"), id: msgId }),
]);
export type ClientRoomMessage = z.infer<typeof clientRoomMessageSchema>;

/** Client → server messages in a game's chat room (one room per game type). */
export const clientGameChatMessageSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("ping"), id: msgId }),
  z.strictObject({ type: z.literal("chat.send"), id: msgId, text: chatTextSchema }),
]);
export type ClientGameChatMessage = z.infer<typeof clientGameChatMessageSchema>;

export const clientLobbyMessageSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("ping"), id: msgId }),
  z.strictObject({ type: z.literal("presence.set"), id: msgId, status: z.enum(["online", "away"]) }),
]);
export type ClientLobbyMessage = z.infer<typeof clientLobbyMessageSchema>;

export type PresenceStatus = "online" | "away" | "in_game" | "offline";
export type RoomPhase = "waiting" | "playing" | "finished";
export type RoomVisibility = "public" | "private" | "invite";

export interface UserBadges {
  admin: boolean;
  moderator: boolean;
}

export interface PublicUser {
  id: string;
  username: string;
  avatar: string;
  badges: UserBadges;
}

export interface SeatInfo {
  seat: number;
  occupant: "empty" | "human" | "bot";
  user?: PublicUser;
  botName?: string;
  botDifficulty?: BotDifficulty;
  connected: boolean;
  botControlled: boolean;
  ready: boolean;
}

export interface RoomSettings {
  turnSeconds: number;
  autoStart: boolean;
  chatEnabled: boolean;
  allowSpectators: boolean;
  allowInvites: boolean;
  botDifficulty: BotDifficulty;
  disconnectGraceMs: number;
  gameConfig: Record<string, unknown>;
}

/**
 * Rule-defined chess clock of the running game (games whose rules give every turn a fixed time
 * plus a per-player time bank). The acting seat's bank drains once `turnEndsAt` has passed; the
 * frame's `deadline` is when the acting seat's turn time AND bank are both used up.
 */
export interface GameClockInfo {
  turnMs: number;
  /** Remaining bank per seat at the start of the current turn (ms). */
  banks: number[];
  /** Seat whose clock runs, or null (a bot's turn / nobody). */
  actor: number | null;
  /** When the acting seat's normal turn time ends and its bank starts to drain. */
  turnEndsAt: number | null;
}

export interface GameFrame {
  rev: number;
  view: unknown;
  deadline: number | null;
  clock?: GameClockInfo | null;
}

export interface RoomSnapshot {
  id: string;
  gameType: GameType;
  name: string;
  visibility: RoomVisibility;
  hasPassword: boolean;
  hostId: string;
  phase: RoomPhase;
  maxPlayers: number;
  seats: SeatInfo[];
  spectators: number;
  settings: RoomSettings;
  matchNumber: number;
  /** Team index per seat for team tables (partners share an index: seats 0+2 vs 1+3), or null. */
  teams?: number[] | null;
  createdAt: number;
}

export interface ChatMessage {
  id: string;
  ts: number;
  /** "bot": table talk from a bot seat — `key` names a line from BOT_CHAT_LINES. */
  kind: "user" | "system" | "bot";
  user?: PublicUser;
  /** For bot messages: which bot said it. */
  bot?: { seat: number; name: string };
  text: string;
  /** For system and bot messages: an i18n key and params instead of free text. */
  key?: string;
  params?: Record<string, string | number>;
}

export interface MatchResultEntry {
  seat: number;
  userId?: string;
  username?: string;
  isBot: boolean;
  placement: number;
  score: number;
  ratingDelta?: number;
}

export interface MatchResult {
  matchId: string;
  gameType: GameType;
  rated: boolean;
  entries: MatchResultEntry[];
  finishedAt: number;
}

export type ServerRoomMessage =
  | {
      type: "hello";
      seq: number;
      you: { userId: string; seat: number | null; spectator: boolean; isHost: boolean; canManage: boolean; muted: boolean };
      room: RoomSnapshot;
      chat: ChatMessage[];
      game: GameFrame | null;
    }
  | { type: "room"; seq: number; room: RoomSnapshot }
  | { type: "chat"; seq: number; message: ChatMessage }
  | { type: "game"; seq: number; rev: number; view: unknown; deadline: number | null; clock?: GameClockInfo | null; events: unknown[] }
  | { type: "match.end"; seq: number; result: MatchResult }
  | { type: "ack"; seq: number; id: string }
  | { type: "pong"; seq: number; id: string; serverTime: number }
  | { type: "error"; seq: number; id?: string; code: string };

export interface NotificationDto {
  id: string;
  kind:
    | "friend_request"
    | "friend_accepted"
    | "friend_online"
    | "game_invitation"
    | "invitation_accepted"
    | "room_joined"
    | "match_started"
    | "match_completed"
    /** From the platform staff; data: { title, text, scope: "all" | "user" }. */
    | "announcement";
  createdAt: number;
  read: boolean;
  actor?: PublicUser;
  data: Record<string, string | number | boolean | null>;
}

export type ServerGameChatMessage =
  | { type: "hello"; seq: number; gameType: GameType; chat: ChatMessage[]; online: number }
  | { type: "chat"; seq: number; message: ChatMessage }
  | { type: "online"; seq: number; online: number }
  | { type: "ack"; seq: number; id: string }
  | { type: "pong"; seq: number; id: string; serverTime: number }
  | { type: "error"; seq: number; id?: string; code: string };

export type ServerLobbyMessage =
  | { type: "hello"; seq: number; unread: number }
  | { type: "notification"; seq: number; notification: NotificationDto }
  | { type: "presence"; seq: number; userId: string; status: PresenceStatus }
  | { type: "pong"; seq: number; id: string; serverTime: number }
  | { type: "error"; seq: number; code: string };
