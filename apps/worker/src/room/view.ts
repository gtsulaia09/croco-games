/**
 * The room as players see it (`RoomSnapshot`): built from the stored room state, never exposing
 * the password hash, tickets, bans or other members' private data.
 */
import type { GameEngine } from "@corpo/game-engine";
import type { RoomSnapshot, SeatInfo } from "@corpo/shared";
import { breakoutDto } from "./breakouts";
import type { RoomData } from "./state";

export function spectatorCount(room: RoomData): number {
  return Object.values(room.members).filter((m) => m.spectator).length;
}

/** Team of every seat when this table is played in teams of two (see `engine.teams`). */
export function teamsFor(engine: GameEngine, room: RoomData): number[] | null {
  if (!engine.teams) return null;
  const parsed = engine.configSchema.safeParse(room.settings.gameConfig);
  return parsed.success ? (engine.teams(parsed.data, room.maxPlayers) ?? null) : null;
}

export function roomSnapshot(room: RoomData, teams: number[] | null): RoomSnapshot {
  const seats: SeatInfo[] = room.seats.map((s) => ({
    seat: s.seat,
    occupant: s.kind,
    ...(s.userId && room.members[s.userId] ? { user: room.members[s.userId]!.user } : {}),
    ...(s.botName ? { botName: s.botName } : {}),
    ...(s.difficulty ? { botDifficulty: s.difficulty } : {}),
    connected: s.kind === "bot" ? true : s.connected,
    botControlled: s.botControlled,
    ready: s.ready,
  }));
  return {
    id: room.id,
    gameType: room.gameType,
    name: room.name,
    visibility: room.visibility,
    hasPassword: room.passwordHash !== null,
    hostId: room.hostId,
    phase: room.closed ? "finished" : room.phase,
    maxPlayers: room.maxPlayers,
    seats,
    spectators: spectatorCount(room),
    settings: room.settings,
    matchNumber: room.matchNumber,
    teams,
    createdAt: room.createdAt,
    locked: room.locked === true,
    hands: (room.hands ?? []).map((h) => h.userId),
    breakouts: breakoutDto(room.breakouts),
  };
}
