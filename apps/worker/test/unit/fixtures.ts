/** Room and game state builders for the plain-Node unit tests of `src/room/*`. */
import { emptySeat, type GameData, type MemberData, type RoomData, type SeatData } from "../../src/room/state";

export const NOW = 1_800_000_000_000;

export const user = (id: string, admin = false) => ({ id, username: id, avatar: "a1", badges: { admin, moderator: false } });

export function human(seat: number, userId: string, extra: Partial<SeatData> = {}): SeatData {
  return { ...emptySeat(seat), kind: "human", userId, connected: true, ...extra };
}

export function bot(seat: number): SeatData {
  return { ...emptySeat(seat), kind: "bot", botName: `#${seat}`, difficulty: "medium", connected: true, ready: true };
}

export function member(userId: string, seat: number | null, extra: Partial<MemberData> = {}): MemberData {
  return { user: user(userId), seat, spectator: seat === null, muted: false, joinedAt: NOW, ...extra };
}

export function room(seats: SeatData[], extra: Partial<RoomData> = {}): RoomData {
  const members: RoomData["members"] = {};
  for (const s of seats) if (s.userId) members[s.userId] = member(s.userId, s.seat);
  return {
    id: "r_test",
    gameType: "joker",
    name: "Table",
    visibility: "public",
    passwordHash: null,
    hostId: seats.find((s) => s.userId)?.userId ?? "u_host",
    createdAt: NOW,
    closed: false,
    phase: "playing",
    settings: { turnSeconds: 30, autoStart: false, chatEnabled: true, allowSpectators: true, allowInvites: true, botDifficulty: "medium", disconnectGraceMs: 30_000, gameConfig: {} },
    maxPlayers: seats.length,
    seats,
    members,
    banned: [],
    matchNumber: 1,
    botCounter: 0,
    lastResult: null,
    tickets: {},
    pwFails: {},
    lastHumanSeenAt: NOW,
    ...extra,
  };
}

export function game(extra: Partial<GameData> = {}): GameData {
  return { matchId: "m_test", state: {}, rev: 0, turnKey: "", deadline: null, botActAt: null, startedAt: NOW, processed: [], ...extra };
}
