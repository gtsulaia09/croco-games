/**
 * Building blocks shared by every admin route module: permission guards (RBAC, see
 * ../staff/access.ts), the audit helper, the "fresh proof" check and ID formats.
 */
import { appendAudit } from "../audit";
import type { Ctx } from "../http/context";

export { assertCan, assertCanActOn, assertTargetRank, assertRecentStaffProof, gameFilter, loadTarget, perm, staffAccess, staffGuard, type TargetInfo } from "../staff/access";

export const USER_ID_RE = /^u_[A-Za-z0-9]{16,32}$/;
export const ROOM_ID_RE = /^r_[A-Za-z0-9]{16,32}$/;
export const MATCH_ID_RE = /^m_[A-Za-z0-9]{16,32}$/;

export const audit = (c: Ctx, action: string, targetType: string | null, targetId: string | null, details: Record<string, unknown> = {}) =>
  appendAudit(c.env, { actorId: c.get("auth").user.id, action, targetType, targetId, details, ipHash: c.get("ipHash") });
