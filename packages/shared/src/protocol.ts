import { z } from "zod";
import { botDifficultySchema, chatTextSchema, userIdSchema } from "./validation";
import { GAME_HOST_COMMANDS, type BotDifficulty, type GameType } from "./games";
import type { PublicUser } from "./user";
import { VOICE, type VoiceEndReason, type VoiceRights, type VoiceRoomState } from "./voice";
import { BREAKOUT, DISCONNECT_MODES, REACTIONS, type DisconnectMode, type Reaction } from "./constants";

export { WS_PROTOCOL, WS_TICKET_PREFIX, WS_CLOSE, BREAKOUT, REACTIONS, DISCONNECT_MODES, type Reaction, type DisconnectMode } from "./constants";

const msgId = z.string().regex(/^[A-Za-z0-9_-]{8,40}$/);
/** A browser SDP blob (offer / answer). Only relayed to the Realtime SFU, never to other players. */
const sdpSchema = z.string().min(10).max(VOICE.maxSdpLength).regex(/^v=0\r?\n/);
const midSchema = z.string().regex(/^[0-9]{1,4}$/);

export const roomSettingsPatchSchema = z
  .strictObject({
    turnSeconds: z.number().int().min(10).max(120).optional(),
    autoStart: z.boolean().optional(),
    chatEnabled: z.boolean().optional(),
    botDifficulty: botDifficultySchema.optional(),
    gameConfig: z.record(z.string(), z.unknown()).optional(),
    /** Breakout rooms may be opened at this table. */
    breakouts: z.boolean().optional(),
    /** What happens to a disconnected player's seat after the grace period: a bot plays it, or it idles (timers act). */
    disconnectMode: z.enum(DISCONNECT_MODES).optional(),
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
  z.strictObject({ type: z.literal("room.removeBot"), id: msgId, seat: z.number().int().min(0).max(15) }),
  /** Waiting room only: move to another empty seat (e.g. to sit with a partner in a team game). */
  z.strictObject({ type: z.literal("room.seat"), id: msgId, seat: z.number().int().min(0).max(15) }),
  z.strictObject({ type: z.literal("room.kick"), id: msgId, userId: userIdSchema }),
  z.strictObject({ type: z.literal("room.mute"), id: msgId, userId: userIdSchema, muted: z.boolean() }),
  z.strictObject({ type: z.literal("room.transferHost"), id: msgId, userId: userIdSchema }),
  /** Host: no new players or spectators may join while locked (members keep their places). */
  z.strictObject({ type: z.literal("room.lock"), id: msgId, locked: z.boolean() }),
  /** Raise / lower your hand (the speaking queue). The host may lower someone else's (userId). */
  z.strictObject({ type: z.literal("room.hand"), id: msgId, raised: z.boolean(), userId: userIdSchema.optional() }),
  /** A reaction, shown to the members who can hear you right now. */
  z.strictObject({ type: z.literal("room.react"), id: msgId, reaction: z.enum(REACTIONS) }),
  /**
   * Host: open breakout rooms for `seconds`. "auto" spreads the eligible players evenly over `rooms`
   * rooms; otherwise each listed player goes to that room (0-based) and everyone else stays in the
   * main room. Every room is private: its members hear and read only each other.
   */
  z.strictObject({
    type: z.literal("breakout.open"),
    id: msgId,
    rooms: z.number().int().min(BREAKOUT.minRooms).max(BREAKOUT.maxRooms),
    capacity: z.number().int().min(BREAKOUT.minCapacity).max(BREAKOUT.maxCapacity),
    seconds: z.number().int().min(BREAKOUT.minSeconds).max(BREAKOUT.maxSeconds),
    assign: z.union([z.literal("auto"), z.array(z.strictObject({ userId: userIdSchema, room: z.number().int().min(0).max(BREAKOUT.maxRooms - 1) })).max(16)]),
  }),
  /** Host: move a player to another breakout room, or back to the main room (null). */
  z.strictObject({ type: z.literal("breakout.move"), id: msgId, userId: userIdSchema, room: z.number().int().min(0).max(BREAKOUT.maxRooms - 1).nullable() }),
  /** Host: everyone returns to the main room now. */
  z.strictObject({ type: z.literal("breakout.close"), id: msgId }),
  z.strictObject({ type: z.literal("room.updateSettings"), id: msgId, settings: roomSettingsPatchSchema }),
  z.strictObject({
    type: z.literal("game.action"),
    id: msgId,
    rev: z.number().int().min(0),
    action: z.record(z.string(), z.unknown()),
  }),
  /** Host controls of a running match, for games that offer them (Mafia: pause, resume, skip, extend, restart). */
  z.strictObject({ type: z.literal("game.host"), id: msgId, command: z.enum(GAME_HOST_COMMANDS) }),
  z.strictObject({ type: z.literal("room.leave"), id: msgId }),
  // ── Voice chat signaling (audio itself flows browser ⇄ Cloudflare Realtime SFU, never through here).
  z.strictObject({ type: z.literal("voice.join"), id: msgId }),
  z.strictObject({ type: z.literal("voice.leave"), id: msgId }),
  /** Publish the microphone ("audio", the default) or the camera ("video"): an offer whose `mid` is that one sendonly transceiver. */
  z.strictObject({ type: z.literal("voice.publish"), id: msgId, sdp: sdpSchema, mid: midSchema, kind: z.enum(["audio", "video"]).optional() }),
  /** Receive these room members' microphones (or cameras: kind "video"); the server resolves them to SFU tracks. */
  z.strictObject({ type: z.literal("voice.pull"), id: msgId, userIds: z.array(userIdSchema).min(1).max(VOICE.maxPullPerRequest), kind: z.enum(["audio", "video"]).optional() }),
  /** The browser's answer to an SFU offer received in `voice.sdp`. */
  z.strictObject({ type: z.literal("voice.answer"), id: msgId, sdp: sdpSchema }),
  /** Stop receiving these transceivers (offer made after stopping them locally). */
  z.strictObject({ type: z.literal("voice.close"), id: msgId, mids: z.array(midSchema).min(1).max(VOICE.maxParticipants), sdp: sdpSchema }),
  /** The participant's own microphone switch (shown to others; audio is cut on the device). */
  z.strictObject({ type: z.literal("voice.mic"), id: msgId, on: z.boolean() }),
  /** The participant's own camera switch. */
  z.strictObject({ type: z.literal("voice.cam"), id: msgId, on: z.boolean() }),
  /** Host / voice moderators: mute, unmute or remove a participant. */
  z.strictObject({ type: z.literal("voice.moderate"), id: msgId, userId: userIdSchema, action: z.enum(["mute", "unmute", "remove"]) }),
  /** Host / voice moderators: switch voice on/off for this table, allow spectators. */
  z
    .strictObject({ type: z.literal("voice.room"), id: msgId, enabled: z.boolean().optional(), spectators: z.boolean().optional(), video: z.boolean().optional() })
    .refine((m) => m.enabled !== undefined || m.spectators !== undefined || m.video !== undefined, "empty_update"),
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
  /** Breakout rooms may be opened (missing = allowed). */
  breakouts?: boolean;
  /** A disconnected player's seat after the grace period (missing = "bot"). */
  disconnectMode?: DisconnectMode;
}

/** Open breakout rooms of a table (who is where is public; what is said there is not). */
export interface BreakoutDto {
  rooms: Array<{ id: string; index: number; members: string[] }>;
  capacity: number;
  /** When everyone returns to the main room automatically. */
  endsAt: number;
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
  /** The host locked the table: nobody new may join. */
  locked?: boolean;
  /** Raised hands, oldest first (the speaking queue). */
  hands?: string[];
  /** Open breakout rooms, or null. */
  breakouts?: BreakoutDto | null;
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
  /**
   * Private channel of a running game (Mafia: "mafia", "triad", "dead"). Delivered only to the
   * members the game lets read that channel; absent for the public table chat.
   */
  channel?: string;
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
      you: { userId: string; seat: number | null; spectator: boolean; isHost: boolean; canManage: boolean; muted: boolean; voice?: VoiceRights };
      room: RoomSnapshot;
      chat: ChatMessage[];
      game: GameFrame | null;
      /**
       * Tables kept after a match (Mafia): the finished match's public final view (every role
       * revealed, the history) and its seats as they were in the match, shown in the waiting room
       * until the next match starts.
       */
      summary?: { view: unknown; seats: SeatInfo[] };
      /** null / missing: voice chat is not set up on this server (the UI hides it). */
      voice?: VoiceRoomState | null;
    }
  | { type: "room"; seq: number; room: RoomSnapshot }
  | { type: "chat"; seq: number; message: ChatMessage }
  | { type: "game"; seq: number; rev: number; view: unknown; deadline: number | null; clock?: GameClockInfo | null; events: unknown[] }
  | { type: "match.end"; seq: number; result: MatchResult }
  | { type: "ack"; seq: number; id: string }
  | { type: "pong"; seq: number; id: string; serverTime: number }
  | { type: "error"; seq: number; id?: string; code: string }
  /** Voice state of the room changed (sent to every member). */
  | { type: "voice.state"; seq: number; voice: VoiceRoomState }
  /** Only to the member who joined: ICE servers (incl. short-lived TURN credentials) for this session. */
  | { type: "voice.joined"; seq: number; id: string; iceServers: VoiceIceServer[]; expiresAt: number }
  /** SDP from the SFU for the request `id`; `tracks` maps pulled members to transceiver mids. */
  | { type: "voice.sdp"; seq: number; id: string; sdpType: "offer" | "answer"; sdp: string; tracks?: Array<{ userId: string; mid: string; kind?: "audio" | "video" }> }
  /** Someone you can hear reacted. */
  | { type: "react"; seq: number; userId: string; reaction: Reaction }
  /** The server ended this member's voice session (tracks closed, credentials revoked). */
  | { type: "voice.ended"; seq: number; reason: VoiceEndReason };

export interface VoiceIceServer {
  urls: string | string[];
  username?: string;
  credential?: string;
}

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
