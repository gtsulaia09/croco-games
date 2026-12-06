/**
 * Building blocks shared by every admin route module: permission guards (RBAC, see
 * ../staff/access.ts), the audit helper and the "fresh proof" check. Id formats: ../ids.ts.
 */
import { appendAudit } from "../audit";
import type { Ctx } from "../http/context";

export { assertCan, assertCanActOn, assertTargetRank, assertRecentStaffProof, gameFilter, loadTarget, perm, staffAccess, staffGuard, type TargetInfo } from "../staff/access";

export const audit = (c: Ctx, action: string, targetType: string | null, targetId: string | null, details: Record<string, unknown> = {}) =>
  appendAudit(c.env, { actorId: c.get("auth").user.id, action, targetType, targetId, details, ipHash: c.get("ipHash") });
