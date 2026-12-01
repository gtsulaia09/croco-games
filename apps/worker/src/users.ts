import type { PublicUser } from "@croco/shared";
import { all, one } from "./db";

export interface PublicUserRow {
  id: string;
  username: string;
  avatar: string;
  is_admin: number;
  is_mod: number;
}

const PUBLIC_USER_COLUMNS = `p.user_id AS id, p.username, p.avatar,
  EXISTS (SELECT 1 FROM roles r WHERE r.user_id = p.user_id AND r.role = 'admin') AS is_admin,
  EXISTS (SELECT 1 FROM roles r WHERE r.user_id = p.user_id AND r.role = 'moderator') AS is_mod`;

export function toPublicUser(row: PublicUserRow): PublicUser {
  return { id: row.id, username: row.username, avatar: row.avatar, badges: { admin: row.is_admin === 1, moderator: row.is_mod === 1 } };
}

const PUBLIC_USERS_BY_IDS =
  "SELECT p.user_id AS id, p.username, p.avatar, EXISTS (SELECT 1 FROM roles r WHERE r.user_id = p.user_id AND r.role = 'admin') AS is_admin, EXISTS (SELECT 1 FROM roles r WHERE r.user_id = p.user_id AND r.role = 'moderator') AS is_mod FROM profiles p JOIN users u ON u.id = p.user_id WHERE u.status <> 'deleted' AND p.user_id IN (SELECT value FROM json_each(?))";

/** Public user DTOs for a bounded list of ids (bound as a JSON array — no dynamic SQL). */
export async function publicUsers(db: D1Database, ids: string[]): Promise<Map<string, PublicUser>> {
  const unique = [...new Set(ids)].slice(0, 200);
  if (!unique.length) return new Map();
  const rows = await all<PublicUserRow>(db, PUBLIC_USERS_BY_IDS, JSON.stringify(unique));
  return new Map(rows.map((r) => [r.id, toPublicUser(r)]));
}

/** Until when staff muted this player's chat (epoch ms); 0 when not muted. */
export async function chatMutedUntil(db: D1Database, userId: string): Promise<number> {
  const row = await one<{ until: number | null }>(db, "SELECT chat_muted_until AS until FROM users WHERE id = ?", userId);
  return row?.until ?? 0;
}

export async function publicUser(db: D1Database, id: string): Promise<PublicUser | null> {
  return (await publicUsers(db, [id])).get(id) ?? null;
}

/** Everyone this user blocked or was blocked by (both directions), for filtering chat and voice. */
export async function blockedEitherWay(db: D1Database, userId: string): Promise<Set<string>> {
  const rows = await all<{ other: string }>(
    db,
    "SELECT blocked AS other FROM blocks WHERE blocker = ? UNION SELECT blocker AS other FROM blocks WHERE blocked = ? LIMIT 2000",
    userId,
    userId,
  );
  return new Set(rows.map((r) => r.other));
}

/** Blocked pairs ("a|b", both orders) among a set of users. */
export async function blockedPairsAmong(db: D1Database, userIds: string[]): Promise<Set<string>> {
  if (userIds.length < 2) return new Set();
  const ids = JSON.stringify(userIds.slice(0, 200));
  const rows = await all<{ blocker: string; blocked: string }>(
    db,
    "SELECT blocker, blocked FROM blocks WHERE blocker IN (SELECT value FROM json_each(?)) AND blocked IN (SELECT value FROM json_each(?))",
    ids,
    ids,
  );
  const pairs = new Set<string>();
  for (const r of rows) {
    pairs.add(`${r.blocker}|${r.blocked}`);
    pairs.add(`${r.blocked}|${r.blocker}`);
  }
  return pairs;
}

/** Account standing checked before every chat message on long-lived sockets. */
export async function chatStanding(db: D1Database, userId: string): Promise<{ active: boolean; mutedUntil: number }> {
  const row = await one<{ status: string; until: number | null }>(db, "SELECT status, chat_muted_until AS until FROM users WHERE id = ?", userId);
  return { active: row?.status === "active", mutedUntil: row?.until ?? 0 };
}

/** Live check of the public admin tier (the badge cached in a room may be stale). */
export async function isAdminNow(db: D1Database, userId: string): Promise<boolean> {
  return Boolean(await one(db, "SELECT 1 AS ok FROM roles WHERE user_id = ? AND role = 'admin'", userId));
}

export async function isBlockedEitherWay(db: D1Database, a: string, b: string): Promise<boolean> {
  const row = await one<{ n: number }>(
    db,
    "SELECT COUNT(*) AS n FROM blocks WHERE (blocker = ? AND blocked = ?) OR (blocker = ? AND blocked = ?)",
    a,
    b,
    b,
    a,
  );
  return (row?.n ?? 0) > 0;
}

export async function areFriends(db: D1Database, a: string, b: string): Promise<boolean> {
  const [x, y] = a < b ? [a, b] : [b, a];
  return (await one(db, "SELECT 1 AS ok FROM friends WHERE user_a = ? AND user_b = ?", x, y)) !== null;
}

export { PUBLIC_USER_COLUMNS };
