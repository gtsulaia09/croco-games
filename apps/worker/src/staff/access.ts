/**
 * Staff authorization (RBAC) on top of D1. The decision logic lives in @croco/shared
 * (StaffAccess, delegationError) so it is unit-tested; this module loads the rows, guards routes
 * and keeps the legacy public staff tier (`roles` table: admin / moderator badges) in sync.
 *
 * Default deny: every /api/admin route declares the permission it needs with `perm(...)`.
 */
import type { MiddlewareHandler } from "hono";
import { sha256Hex } from "@croco/security";
import { LIMITS, permissionDef, StaffAccess, type AssignmentInput, type GrantInput, type Permission } from "@croco/shared";
import { securityEvent } from "../audit";
import { all, one, stmt } from "../db";
import type { AppEnv, Ctx } from "../http/context";
import { ApiError } from "../http/errors";
import { USER_ID_RE } from "../ids";

function parseGames(json: string | null): string[] | null {
  if (!json) return null;
  try {
    const v = JSON.parse(json) as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : null;
  } catch {
    // Corrupt scope: fail closed (no games) rather than widen to every game.
    return [];
  }
}

export async function loadStaffAccess(db: D1Database, userId: string, now = Date.now()): Promise<StaffAccess> {
  const [assignRes, grantRes] = await db.batch([
    stmt(
      db,
      `SELECT a.id, a.role_id, a.games_json, a.expires_at, r.max_suspend_days, r.max_mute_hours,
         (SELECT json_group_array(permission) FROM staff_role_permissions p WHERE p.role_id = a.role_id) AS perms
       FROM staff_assignments a JOIN staff_roles r ON r.id = a.role_id
       WHERE a.user_id = ? AND a.revoked_at IS NULL AND (a.expires_at IS NULL OR a.expires_at > ?) AND r.archived_at IS NULL`,
      userId,
      now,
    ),
    stmt(db, "SELECT permission, effect, games_json, expires_at FROM staff_permission_grants WHERE user_id = ? AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > ?)", userId, now),
  ]);
  const assignments: AssignmentInput[] = (
    assignRes!.results as Array<{ id: string; role_id: string; games_json: string | null; expires_at: number | null; max_suspend_days: number | null; max_mute_hours: number | null; perms: string }>
  ).map((r) => ({
    id: r.id,
    roleId: r.role_id,
    games: parseGames(r.games_json),
    expiresAt: r.expires_at,
    permissions: JSON.parse(r.perms) as string[],
    maxSuspendDays: r.max_suspend_days,
    maxMuteHours: r.max_mute_hours,
  }));
  const grants: GrantInput[] = (grantRes!.results as Array<{ permission: string; effect: "allow" | "deny"; games_json: string | null; expires_at: number | null }>).map((g) => ({
    permission: g.permission,
    effect: g.effect,
    games: parseGames(g.games_json),
    expiresAt: g.expires_at,
  }));
  return new StaffAccess(assignments, grants, now);
}

/** Rewrites the public staff tier (badges, "protected staff" checks) from the user's live access. */
export async function syncStaffTier(db: D1Database, userId: string, access?: StaffAccess): Promise<"admin" | "moderator" | null> {
  const a = access ?? (await loadStaffAccess(db, userId));
  const tier = a.isElevated ? "admin" : a.isStaff ? "moderator" : null;
  const now = Date.now();
  await db.batch([
    stmt(db, "DELETE FROM roles WHERE user_id = ? AND (? IS NULL OR role <> ?)", userId, tier, tier),
    ...(tier ? [stmt(db, "INSERT OR IGNORE INTO roles (user_id, role, granted_by, granted_at) VALUES (?, ?, 'rbac', ?)", userId, tier, now)] : []),
  ]);
  return tier;
}

/**
 * Ends every admin step-up session of the user, so a changed role or permission takes effect for
 * the panel immediately (permissions themselves are resolved from D1 on every request).
 */
export function invalidateStaffSessions(db: D1Database, userId: string): D1PreparedStatement {
  return stmt(db, "DELETE FROM admin_step_up WHERE user_id = ?", userId);
}

/**
 * Admin panel entry: active staff access + enrolled MFA + a valid step-up token bound to this
 * user and sign-in. Fails closed when the admin secrets are not configured. Sets c.var.staff.
 */
export const staffGuard: MiddlewareHandler<AppEnv> = async (c, next) => {
  const auth = c.get("auth");
  const config = c.get("config");
  if (c.get("staff")) return next();
  const access = auth.guest ? null : await loadStaffAccess(c.env.DB, auth.user.id);
  if (!access?.isStaff) {
    c.executionCtx.waitUntil(securityEvent(c.env, "admin.denied", { userId: auth.user.id, ipHash: c.get("ipHash"), details: { path: new URL(c.req.url).pathname } }));
    throw new ApiError("forbidden");
  }
  if (!config.admin.enabled) throw new ApiError("service_unavailable");
  const mfa = await one<{ enrolled_at: number | null }>(c.env.DB, "SELECT enrolled_at FROM admin_mfa WHERE user_id = ?", auth.user.id);
  if (!mfa?.enrolled_at) throw new ApiError("mfa_not_enrolled");
  const stepUp = c.req.header("X-Admin-Step-Up");
  if (!stepUp || !/^[A-Za-z0-9_-]{40,64}$/.test(stepUp)) throw new ApiError("step_up_required");
  const row = await one<{ created_at: number }>(
    c.env.DB,
    "SELECT created_at FROM admin_step_up WHERE token_hash = ? AND user_id = ? AND auth_time = ? AND expires_at > ?",
    await sha256Hex(stepUp),
    auth.user.id,
    auth.token.authTime,
    Date.now(),
  );
  if (!row) throw new ApiError("step_up_required");
  c.set("stepUpIssuedAt", row.created_at);
  c.set("staff", access);
  c.set("freshWindowMs", (await staffConfig(c.env.DB)).elevatedModeMinutes * 60_000);
  await next();
};

/**
 * Sensitive staff actions need fresh proof: a sign-in or an authenticator code from the last
 * 10 minutes ("Elevated mode"). The panel's day-long step-up alone is not enough.
 */
export function assertRecentStaffProof(c: Ctx): void {
  const now = Date.now();
  const window = c.get("freshWindowMs") ?? LIMITS.admin.recentAuthMs;
  if (now - c.get("auth").token.authTime * 1000 <= window) return;
  const issued = c.get("stepUpIssuedAt");
  if (issued !== undefined && now - issued <= window) return;
  throw new ApiError("recent_auth_required");
}

function deny(c: Ctx, perm: string, game?: string | null): never {
  c.executionCtx.waitUntil(
    securityEvent(c.env, "admin.permission_denied", { userId: c.get("auth").user.id, ipHash: c.get("ipHash"), details: { perm, game: game ?? null, path: new URL(c.req.url).pathname } }),
  );
  throw new ApiError("forbidden");
}

/**
 * Route guard: staff entry + the permission in at least one scope (+ fresh proof when the
 * permission is marked `fresh`). Handlers that act on a game-specific resource must also call
 * `assertCan(c, perm, game)` once the game is known.
 */
export function perm(...perms: Permission[]): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    await staffGuard(c, async () => undefined);
    const access = c.get("staff")!;
    for (const p of perms) {
      if (!access.hasAny(p)) deny(c, p);
      if (permissionDef(p).fresh) assertRecentStaffProof(c);
    }
    await next();
  };
}

export function staffAccess(c: Ctx): StaffAccess {
  const a = c.get("staff");
  if (!a) throw new ApiError("forbidden");
  return a;
}

/** Game-aware check for a resource (room, match, report) once its game is known. */
export function assertCan(c: Ctx, p: Permission, game?: string | null): void {
  if (!staffAccess(c).can(p, game ?? null)) deny(c, p, game);
}

export interface TargetInfo {
  id: string;
  roomId: string | null;
  roomGame: string | null;
  isOwner: boolean;
  /** Public staff tier of the target. */
  tier: "admin" | "moderator" | null;
}

export async function loadTarget(c: Ctx, id: string): Promise<TargetInfo> {
  if (!USER_ID_RE.test(id)) throw new ApiError("not_found");
  const row = await one<{ id: string; tier: string | null; is_owner: number; room_id: string | null; room_game: string | null }>(
    c.env.DB,
    `SELECT u.id,
       (SELECT CASE WHEN SUM(role = 'admin') > 0 THEN 'admin' WHEN COUNT(*) > 0 THEN 'moderator' END FROM roles r WHERE r.user_id = u.id) AS tier,
       EXISTS (SELECT 1 FROM staff_assignments a WHERE a.user_id = u.id AND a.role_id = 'owner' AND a.revoked_at IS NULL) AS is_owner,
       m.room_id, rm.game_type AS room_game
     FROM users u
     LEFT JOIN room_members m ON m.user_id = u.id AND m.left_at IS NULL
     LEFT JOIN rooms rm ON rm.id = m.room_id
     WHERE u.id = ? AND u.status <> 'deleted'`,
    id,
  );
  if (!row) throw new ApiError("not_found");
  return { id: row.id, roomId: row.room_id, roomGame: row.room_game, isOwner: row.is_owner === 1, tier: (row.tier as TargetInfo["tier"]) ?? null };
}

/**
 * May the caller take a moderation action against this player?
 *  - never against yourself or the Owner;
 *  - administrator-level staff only by the Owner;
 *  - other staff only with staff.manage_moderators;
 *  - and with a game-scoped permission only while the player sits in a room of that game.
 */
export function assertCanActOn(c: Ctx, target: TargetInfo, p: Permission): void {
  assertTargetRank(c, target, p);
  const access = staffAccess(c);
  if (!access.can(p) && !(target.roomGame && access.can(p, target.roomGame))) deny(c, p, target.roomGame);
}

/**
 * The rank half of assertCanActOn, for actions whose permission is checked separately (for example
 * against a game named in the request): never yourself or the Owner, administrator-level staff
 * only by the Owner, other staff only with staff.manage_moderators.
 */
export function assertTargetRank(c: Ctx, target: TargetInfo, p: Permission): void {
  const access = staffAccess(c);
  if (target.id === c.get("auth").user.id || target.isOwner) deny(c, p);
  if (target.tier === "admin" && !access.isOwner) deny(c, p);
  if (target.tier === "moderator" && !access.can("staff.manage_moderators")) deny(c, p);
}

/** SQL fragment helper: restrict a list to the games a permission covers. */
export function gameFilter(c: Ctx, p: Permission): string | null {
  const games = staffAccess(c).gamesFor(p);
  return games === null ? null : JSON.stringify(games);
}

export async function staffConfig(db: D1Database): Promise<{ twoPersonApproval: boolean; elevatedModeMinutes: number }> {
  const rows = await all<{ key: string; value_json: string }>(db, "SELECT key, value_json FROM staff_config");
  const map = new Map(rows.map((r) => [r.key, JSON.parse(r.value_json) as unknown]));
  const minutes = Number(map.get("elevatedModeMinutes"));
  return {
    twoPersonApproval: map.get("twoPersonApproval") === true,
    elevatedModeMinutes: Number.isInteger(minutes) && minutes >= 5 && minutes <= 60 ? minutes : 10,
  };
}
