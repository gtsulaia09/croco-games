/**
 * Guessing limits for a room password, kept in the room's stored `pwFails`: per account, per
 * network (throwaway guest accounts do not buy extra guesses) and for the whole room.
 */
import { LIMITS } from "@croco/shared";
import type { RoomData } from "./state";

const ROOM_WINDOW_MS = 60 * 60_000;

export interface PasswordAttempt {
  userKey: string;
  ipKey: string | null;
  /** Recent failures (inside their windows) per key. */
  userFails: number[];
  ipFails: number[];
  roomFails: number[];
}

export function passwordAttempt(room: RoomData, userId: string, ipHash: string | null | undefined, now: number): PasswordAttempt {
  const recent = (key: string, windowMs: number) => (room.pwFails[key] ?? []).filter((t) => now - t < windowMs);
  const userKey = `u:${userId}`;
  const ipKey = ipHash ? `ip:${ipHash}` : null;
  return {
    userKey,
    ipKey,
    userFails: recent(userKey, LIMITS.room.passwordFailureWindowMs),
    ipFails: ipKey ? recent(ipKey, LIMITS.room.passwordFailureWindowMs) : [],
    roomFails: recent("room", ROOM_WINDOW_MS),
  };
}

export function passwordLocked(a: PasswordAttempt): boolean {
  return (
    a.userFails.length >= LIMITS.room.passwordFailuresPerUser ||
    a.ipFails.length >= LIMITS.room.passwordFailuresPerUser ||
    a.roomFails.length >= LIMITS.room.passwordFailuresPerRoomPerHour
  );
}

/** Records a wrong guess (also dropping failures that left their window). */
export function recordPasswordFailure(room: RoomData, a: PasswordAttempt, now: number): void {
  room.pwFails[a.userKey] = [...a.userFails, now];
  if (a.ipKey) room.pwFails[a.ipKey] = [...a.ipFails, now];
  room.pwFails["room"] = [...a.roomFails, now];
}
