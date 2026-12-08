/** Plain constants shared by the server and the browser bundle (no runtime dependencies). */

/** WebSocket subprotocol negotiated by the server. The ticket travels as a second entry. */
export const WS_PROTOCOL = "corpo.v1";
export const WS_TICKET_PREFIX = "t.";

export const WS_CLOSE = {
  normal: 1000,
  policy: 1008,
  tooLarge: 1009,
  superseded: 4001,
  kicked: 4002,
  roomClosed: 4003,
  unauthorized: 4004,
  rateLimited: 4005,
  idle: 4006,
} as const;

export const AVATAR_IDS = Array.from({ length: 24 }, (_, i) => `a${String(i + 1).padStart(2, "0")}`);

/** What a disconnected player's seat does after the grace period: a bot plays it, or it idles (phase timers act for it). */
export const DISCONNECT_MODES = ["bot", "idle"] as const;
export type DisconnectMode = (typeof DISCONNECT_MODES)[number];

/** Reactions a member can send to the people who can hear them (no free text). */
export const REACTIONS = ["clap", "laugh", "wow", "think", "angry", "up", "down", "heart"] as const;
export type Reaction = (typeof REACTIONS)[number];

export const BREAKOUT = {
  minRooms: 1,
  maxRooms: 8,
  minSeconds: 30,
  maxSeconds: 900,
  minCapacity: 2,
  maxCapacity: 16,
} as const;
