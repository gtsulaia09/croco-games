/**
 * Building blocks shared by every admin route module: role guards, the audit helper, the
 * "fresh proof" check for sensitive actions and target lookups.
 */
import { LIMITS } from "@croco/shared";
import { requireStaff } from "../auth";
import { appendAudit } from "../audit";
import { one } from "../db";
import type { Ctx } from "../http/context";
import { ApiError } from "../http/errors";

export const staff = requireStaff(["admin", "moderator"]);
export const adminOnly = requireStaff(["admin"]);

export const USER_ID_RE = /^u_[A-Za-z0-9]{16,32}$/;
export const ROOM_ID_RE = /^r_[A-Za-z0-9]{16,32}$/;
export const MATCH_ID_RE = /^m_[A-Za-z0-9]{16,32}$/;

/**
 * Sensitive staff actions (roles, platform settings, recovery codes, bulk exports, broadcasts,
 * rating reverts) need fresh proof: a sign-in or an authenticator code from the last 10 minutes.
 * The panel's day-long step-up alone is not enough.
 */
export function assertRecentStaffProof(c: Ctx): void {
  const now = Date.now();
  if (now - c.get("auth").token.authTime * 1000 <= LIMITS.admin.recentAuthMs) return;
  const issued = c.get("stepUpIssuedAt");
  if (issued !== undefined && now - issued <= LIMITS.admin.recentAuthMs) return;
  throw new ApiError("recent_auth_required");
}

export const audit = (c: Ctx, action: string, targetType: string | null, targetId: string | null, details: Record<string, unknown> = {}) =>
  appendAudit(c.env, { actorId: c.get("auth").user.id, action, targetType, targetId, details, ipHash: c.get("ipHash") });

export async function targetInfo(c: Ctx, id: string): Promise<{ id: string; isAdmin: boolean; roomId: string | null }> {
  if (!USER_ID_RE.test(id)) throw new ApiError("not_found");
  const row = await one<{ id: string; is_admin: number; room_id: string | null }>(
    c.env.DB,
    "SELECT u.id, EXISTS (SELECT 1 FROM roles r WHERE r.user_id = u.id AND r.role = 'admin') AS is_admin, (SELECT room_id FROM room_members m WHERE m.user_id = u.id AND m.left_at IS NULL) AS room_id FROM users u WHERE u.id = ? AND u.status <> 'deleted'",
    id,
  );
  if (!row) throw new ApiError("not_found");
  return { id: row.id, isAdmin: row.is_admin === 1, roomId: row.room_id };
}
