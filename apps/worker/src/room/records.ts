/**
 * The D1 rows a room keeps in step with its Durable Object state: `rooms` (the lobby list),
 * `room_members` (one active room per user, enforced by a unique partial index) and
 * `game_sessions` (match history). The Durable Object stays the authority; these rows mirror it.
 */
import type { GameType, RoomPhase } from "@croco/shared";
import { run, stmt } from "../db";

/** Joins (or re-joins) a member. Throws a UNIQUE constraint error when the user is active in another room. */
export function insertMember(db: D1Database, roomId: string, userId: string, role: "player" | "spectator", seat: number | null, now: number): Promise<D1Result> {
  return run(
    db,
    "INSERT INTO room_members (room_id, user_id, role, seat, joined_at, left_at) VALUES (?, ?, ?, ?, ?, NULL) ON CONFLICT(room_id, user_id) DO UPDATE SET role = excluded.role, seat = excluded.seat, joined_at = excluded.joined_at, left_at = NULL",
    roomId,
    userId,
    role,
    seat,
    now,
  );
}

export function markMemberLeft(db: D1Database, roomId: string, userId: string, now: number): Promise<D1Result> {
  return run(db, "UPDATE room_members SET left_at = ? WHERE room_id = ? AND user_id = ? AND left_at IS NULL", now, roomId, userId);
}

export function memberSeatStatement(db: D1Database, roomId: string, userId: string, seat: number | null): D1PreparedStatement {
  return stmt(db, "UPDATE room_members SET seat = ? WHERE room_id = ? AND user_id = ? AND left_at IS NULL", seat, roomId, userId);
}

export function setMemberSeat(db: D1Database, roomId: string, userId: string, seat: number | null): Promise<D1Result> {
  return memberSeatStatement(db, roomId, userId, seat).run();
}

export function gameSessionStartStatement(
  db: D1Database,
  match: { matchId: string; roomId: string; gameType: GameType; players: number; humans: number; startedAt: number },
): D1PreparedStatement {
  return stmt(
    db,
    "INSERT INTO game_sessions (id, room_id, game_type, status, rated, players, humans, started_at) VALUES (?, ?, ?, 'active', 0, ?, ?, ?)",
    match.matchId,
    match.roomId,
    match.gameType,
    match.players,
    match.humans,
    match.startedAt,
  );
}

/** A match that ends without a result (closed, voided, abandoned): never finalised, never rated. */
export function voidActiveGameSession(db: D1Database, matchId: string, now: number): Promise<D1Result> {
  return run(db, "UPDATE game_sessions SET status = 'void', finished_at = ? WHERE id = ? AND status = 'active'", now, matchId);
}

/** The room leaves the lobby list and every member is released (free to join another room). */
export async function closeRoomRows(db: D1Database, roomId: string, now: number): Promise<void> {
  await db.batch([
    stmt(db, "UPDATE rooms SET phase = 'closed', players = 0, spectators = 0, updated_at = ? WHERE id = ?", now, roomId),
    stmt(db, "UPDATE room_members SET left_at = ? WHERE room_id = ? AND left_at IS NULL", now, roomId),
  ]);
}

export function updateRoomRow(
  db: D1Database,
  row: { roomId: string; players: number; spectators: number; phase: RoomPhase; stage: string | null; hostId: string; maxPlayers: number; now: number },
): Promise<D1Result> {
  return run(
    db,
    "UPDATE rooms SET players = ?, spectators = ?, phase = ?, stage = ?, host_id = ?, max_players = ?, updated_at = ? WHERE id = ?",
    row.players,
    row.spectators,
    row.phase,
    row.stage,
    row.hostId,
    row.maxPlayers,
    row.now,
    row.roomId,
  );
}
