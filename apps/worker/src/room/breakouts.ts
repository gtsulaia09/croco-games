/**
 * Breakout rooms (in the spirit of Zoom's): the host splits the table into small private rooms for
 * a while; everyone returns to the main room when the countdown ends, when the host closes them,
 * or when the running game moves to another phase. Pure planning and validation; RoomDO stores the
 * result (`RoomData.breakouts`) and the zones (zones.ts) make the rooms private.
 */
import { BREAKOUT, type BreakoutDto } from "@corpo/shared";

export interface BreakoutData {
  rooms: Array<{ id: string; members: string[] }>;
  capacity: number;
  endsAt: number;
  /** Game stage when the rooms opened: a new phase closes them (null: opened in the waiting room). */
  stage: string | null;
}

export type Assign = "auto" | Array<{ userId: string; room: number }>;

/**
 * Splits `eligible` into `rooms` rooms. "auto" deals a shuffled list round-robin (sizes differ by
 * at most one); a manual list puts the named players where the host said. Returns an error code
 * when the plan is impossible.
 */
export function planBreakouts(
  eligible: readonly string[],
  rooms: number,
  capacity: number,
  assign: Assign,
  shuffle: (list: string[]) => string[],
): { ok: true; members: string[][] } | { ok: false; error: string } {
  if (rooms < BREAKOUT.minRooms || rooms > BREAKOUT.maxRooms) return { ok: false, error: "validation_failed" };
  if (capacity < BREAKOUT.minCapacity || capacity > BREAKOUT.maxCapacity) return { ok: false, error: "validation_failed" };
  const members: string[][] = Array.from({ length: rooms }, () => []);
  if (assign === "auto") {
    if (eligible.length < 2) return { ok: false, error: "breakout_too_few" };
    if (eligible.length > rooms * capacity) return { ok: false, error: "breakout_capacity" };
    shuffle([...eligible]).forEach((u, i) => members[i % rooms]!.push(u));
  } else {
    const seen = new Set<string>();
    for (const { userId, room } of assign) {
      if (seen.has(userId) || !eligible.includes(userId)) return { ok: false, error: "invalid_target" };
      if (room >= rooms) return { ok: false, error: "validation_failed" };
      seen.add(userId);
      members[room]!.push(userId);
    }
    if (members.some((m) => m.length > capacity)) return { ok: false, error: "breakout_capacity" };
  }
  // A room with one person is not a conversation; empty rooms are allowed (players can be moved in).
  if (!members.some((m) => m.length >= 2)) return { ok: false, error: "breakout_too_few" };
  return { ok: true, members };
}

/** The breakout room of a member, or null. */
export function breakoutOf(data: BreakoutData | null | undefined, userId: string): string | null {
  return data?.rooms.find((r) => r.members.includes(userId))?.id ?? null;
}

/** Moves a member to room `index` (null = the main room). Returns an error code or null. */
export function moveMember(data: BreakoutData, userId: string, index: number | null): string | null {
  if (index !== null && !data.rooms[index]) return "invalid_target";
  if (index !== null && data.rooms[index]!.members.length >= data.capacity && !data.rooms[index]!.members.includes(userId)) return "breakout_capacity";
  for (const r of data.rooms) r.members = r.members.filter((m) => m !== userId);
  if (index !== null) data.rooms[index]!.members.push(userId);
  return null;
}

/** Removes a member everywhere (left, kicked, no longer eligible). Returns whether anything changed. */
export function dropMember(data: BreakoutData, userId: string): boolean {
  let changed = false;
  for (const r of data.rooms) {
    if (!r.members.includes(userId)) continue;
    r.members = r.members.filter((m) => m !== userId);
    changed = true;
  }
  return changed;
}

export function breakoutDto(data: BreakoutData | null | undefined): BreakoutDto | null {
  if (!data) return null;
  return { rooms: data.rooms.map((r, index) => ({ id: r.id, index, members: [...r.members] })), capacity: data.capacity, endsAt: data.endsAt };
}
