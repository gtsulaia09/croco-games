/**
 * Administration → Staff & Permissions: staff members, roles (built-in templates + custom roles),
 * role assignments with game scopes and expiry, individual allow/deny grants (temporary
 * privileges), optional two-person approval, staff security config, internal player notes and
 * staff activity / permission history (read from the hash-chained audit log).
 *
 * Security invariants (enforced here, decided by delegationError in @croco/shared):
 *  - nobody changes their own access, and nobody touches the Owner's;
 *  - the Owner role can only come from the trusted bootstrap;
 *  - owner-only permissions never enter a role or a grant;
 *  - administrator-level (elevated) access is handed out only by the Owner;
 *  - nobody hands out a permission or game they do not hold;
 *  - every change is audited, re-derives the target's public staff tier and ends the target's
 *    admin step-up sessions (permissions are re-read from D1 on every request anyway).
 */
import type { Hono } from "hono";
import { randomId } from "@croco/security";
import { adminRoleChangeSchema, delegationError, isElevatedPermission, isPermission, type Permission, type StaffAccess } from "@croco/shared";
import { securityEvent } from "../audit";
import { all, one, run, stmt } from "../db";
import type { AppEnv, Ctx } from "../http/context";
import { query, readJson } from "../http/app";
import { ApiError } from "../http/errors";
import { rateLimit } from "../http/ratelimit";
import { publicUsers } from "../users";
import { invalidateStaffSessions, loadStaffAccess, staffConfig, syncStaffTier } from "../staff/access";
import { assertCan, assertRecentStaffProof, assertTargetRank, audit, loadTarget, perm, staffAccess, staffGuard } from "./common";
import { USER_ID_RE } from "../ids";
import { staffAssignSchema, staffConfigSchema, staffDecisionSchema, staffGrantSchema, staffNoteSchema, staffRoleSchema } from "./schemas";

const APPROVAL_TTL_MS = 3 * 86_400_000;

interface RoleRow {
  id: string;
  builtin: number;
  name: string | null;
  description: string | null;
  max_suspend_days: number | null;
  max_mute_hours: number | null;
  archived_at: number | null;
}

async function loadRole(c: Ctx, id: string): Promise<RoleRow & { permissions: string[] }> {
  const row = await one<RoleRow & { perms: string }>(
    c.env.DB,
    "SELECT r.id, r.builtin, r.name, r.description, r.max_suspend_days, r.max_mute_hours, r.archived_at, (SELECT json_group_array(permission) FROM staff_role_permissions p WHERE p.role_id = r.id) AS perms FROM staff_roles r WHERE r.id = ?",
    id,
  );
  if (!row || row.archived_at) throw new ApiError("not_found");
  return { ...row, permissions: (JSON.parse(row.perms) as string[]).filter(isPermission) };
}

/** Can see the staff directory and effective permissions. */
function assertCanViewStaff(c: Ctx): void {
  const a = staffAccess(c);
  if (!a.isOwner && !a.can("staff.manage_moderators") && !a.can("staff.view_activity")) throw new ApiError("forbidden");
}

/** A staff change on `targetId`: never on yourself, the Owner or a guest. */
async function assertStaffTarget(c: Ctx, targetId: string): Promise<void> {
  if (!USER_ID_RE.test(targetId)) throw new ApiError("not_found");
  if (targetId === c.get("auth").user.id) throw new ApiError("forbidden", { target: "self" });
  const t = await loadTarget(c, targetId);
  if (t.isOwner) throw new ApiError("forbidden", { target: "owner" });
  const guest = await one<{ is_guest: number }>(c.env.DB, "SELECT is_guest FROM users WHERE id = ?", targetId);
  if (guest?.is_guest === 1) throw new ApiError("forbidden", { target: "guest" });
  // Changing another administrator-level staff member is the Owner's call.
  if (t.tier === "admin" && !staffAccess(c).isOwner) throw new ApiError("forbidden", { target: "administrator" });
}

function assertDelegation(actor: StaffAccess, perms: readonly string[], games: string[] | null, via: "role" | "grant", expiresAt: number | null): void {
  const err = delegationError(actor, perms, games, via);
  if (err) throw new ApiError("forbidden", { permissions: err });
  if (expiresAt !== null && !actor.isOwner && !actor.can("staff.grant_temporary_privileges")) throw new ApiError("forbidden", { expiresAt: "needs_grant_temporary_privileges" });
}

/**
 * After any access change: the target signs in again (session rotation on privilege change), its
 * admin step-up sessions end, its public tier is re-derived and a security event is recorded.
 */
async function afterAccessChange(c: Ctx, targetId: string, details: Record<string, unknown>): Promise<void> {
  await c.env.DB.batch([
    stmt(c.env.DB, "UPDATE users SET sessions_valid_after = ? WHERE id = ?", Math.floor(Date.now() / 1000) + 1, targetId),
    invalidateStaffSessions(c.env.DB, targetId),
  ]);
  await syncStaffTier(c.env.DB, targetId);
  c.executionCtx.waitUntil(securityEvent(c.env, "privilege.changed", { userId: targetId, ipHash: c.get("ipHash"), details: { ...details, by: c.get("auth").user.id } }));
}

// ───────────── the actual mutations (also run when an approval is granted) ─────────────

type AssignPayload = { targetId: string; roleId: string; games: string[] | null; expiresAt: number | null; note: string };
type GrantPayload = { targetId: string; permission: Permission; effect: "allow" | "deny"; games: string[] | null; expiresAt: number | null; reason: string };

async function doAssign(c: Ctx, actorId: string, p: AssignPayload): Promise<string> {
  const id = randomId("sa");
  try {
    await run(
      c.env.DB,
      "INSERT INTO staff_assignments (id, user_id, role_id, games_json, expires_at, note, granted_by, granted_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      id,
      p.targetId,
      p.roleId,
      p.games ? JSON.stringify(p.games) : null,
      p.expiresAt,
      p.note || null,
      actorId,
      Date.now(),
    );
  } catch (e) {
    if (/UNIQUE/i.test(String(e))) throw new ApiError("conflict");
    throw e;
  }
  await audit(c, "staff.role_assigned", "user", p.targetId, { assignmentId: id, roleId: p.roleId, games: p.games, expiresAt: p.expiresAt, note: p.note, approvedBy: actorId === c.get("auth").user.id ? null : c.get("auth").user.id });
  await afterAccessChange(c, p.targetId, { action: "role_assigned", roleId: p.roleId });
  return id;
}

async function doGrant(c: Ctx, actorId: string, p: GrantPayload): Promise<string> {
  const id = randomId("sg");
  await run(
    c.env.DB,
    "INSERT INTO staff_permission_grants (id, user_id, permission, effect, games_json, expires_at, reason, granted_by, granted_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    id,
    p.targetId,
    p.permission,
    p.effect,
    p.games ? JSON.stringify(p.games) : null,
    p.expiresAt,
    p.reason,
    actorId,
    Date.now(),
  );
  await audit(c, p.effect === "allow" ? "staff.permission_granted" : "staff.permission_denied", "user", p.targetId, { grantId: id, permission: p.permission, games: p.games, expiresAt: p.expiresAt, reason: p.reason });
  await afterAccessChange(c, p.targetId, { action: `permission_${p.effect}`, permission: p.permission });
  return id;
}

/** With two-person approval on, elevated changes become a pending request for a second person. */
async function needsApproval(c: Ctx, elevated: boolean): Promise<boolean> {
  return elevated && (await staffConfig(c.env.DB)).twoPersonApproval;
}

async function createApproval(c: Ctx, kind: "assign_role" | "grant_permission" | "staff_config", payload: Record<string, unknown>, targetId: string | null) {
  const id = randomId("ap");
  const now = Date.now();
  await run(
    c.env.DB,
    "INSERT INTO staff_approval_requests (id, kind, payload_json, target_id, requested_by, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    id,
    kind,
    JSON.stringify(payload),
    targetId,
    c.get("auth").user.id,
    now,
    now + APPROVAL_TTL_MS,
  );
  await audit(c, "staff.approval_requested", "approval", id, { kind, payload });
  return c.json({ ok: true, pendingApproval: id }, 202);
}

export function registerStaffRoutes(app: Hono<AppEnv>): void {
  // ───────────── my own access (drives the panel's navigation; never trusted by the server) ─────────────
  app.get("/admin/me/access", staffGuard, async (c) => {
    await rateLimit(c, "read", "admin", c.get("auth").user.id);
    const config = await staffConfig(c.env.DB);
    return c.json({ access: staffAccess(c).toDto(), config, stepUpIssuedAt: c.get("stepUpIssuedAt") ?? null });
  });

  // ───────────── staff directory ─────────────
  app.get("/admin/staff", staffGuard, async (c) => {
    await rateLimit(c, "read", "admin", c.get("auth").user.id);
    assertCanViewStaff(c);
    const now = Date.now();
    const rows = await all<{ user_id: string; last_seen_at: number; mfa: number; assignments: string; grants: number }>(
      c.env.DB,
      `SELECT u.id AS user_id, u.last_seen_at,
         EXISTS (SELECT 1 FROM admin_mfa m WHERE m.user_id = u.id AND m.enrolled_at IS NOT NULL) AS mfa,
         (SELECT json_group_array(json_object('id', a.id, 'roleId', a.role_id, 'games', json(a.games_json), 'expiresAt', a.expires_at))
            FROM staff_assignments a WHERE a.user_id = u.id AND a.revoked_at IS NULL AND (a.expires_at IS NULL OR a.expires_at > ?)) AS assignments,
         (SELECT COUNT(*) FROM staff_permission_grants g WHERE g.user_id = u.id AND g.revoked_at IS NULL AND (g.expires_at IS NULL OR g.expires_at > ?)) AS grants
       FROM users u
       WHERE u.status <> 'deleted' AND (
         EXISTS (SELECT 1 FROM staff_assignments a WHERE a.user_id = u.id AND a.revoked_at IS NULL AND (a.expires_at IS NULL OR a.expires_at > ?))
         OR EXISTS (SELECT 1 FROM staff_permission_grants g WHERE g.user_id = u.id AND g.revoked_at IS NULL AND g.effect = 'allow' AND (g.expires_at IS NULL OR g.expires_at > ?)))
       ORDER BY u.last_seen_at DESC LIMIT 200`,
      now,
      now,
      now,
      now,
    );
    const users = await publicUsers(c.env.DB, rows.map((r) => r.user_id));
    return c.json({
      items: rows.map((r) => ({
        user: users.get(r.user_id) ?? { id: r.user_id, username: "?", avatar: "a01", badges: { admin: false, moderator: false } },
        lastSeenAt: r.last_seen_at,
        mfaEnrolled: r.mfa === 1,
        assignments: JSON.parse(r.assignments) as unknown[],
        grants: r.grants,
      })),
    });
  });

  /** Effective permissions of one staff member, with the assignments and grants behind them. */
  app.get("/admin/staff/:id", staffGuard, async (c) => {
    await rateLimit(c, "read", "admin", c.get("auth").user.id);
    assertCanViewStaff(c);
    const id = c.req.param("id");
    if (!USER_ID_RE.test(id)) throw new ApiError("not_found");
    const [access, grants, history, users] = await Promise.all([
      loadStaffAccess(c.env.DB, id),
      all<{ id: string; permission: string; effect: string; games_json: string | null; expires_at: number | null; reason: string | null; granted_by: string; granted_at: number }>(
        c.env.DB,
        "SELECT id, permission, effect, games_json, expires_at, reason, granted_by, granted_at FROM staff_permission_grants WHERE user_id = ? AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > ?) ORDER BY granted_at DESC",
        id,
        Date.now(),
      ),
      all<{ id: number; ts: number; actor_id: string; action: string; details_json: string }>(
        c.env.DB,
        "SELECT id, ts, actor_id, action, details_json FROM admin_audit_logs WHERE target_type = 'user' AND target_id = ? AND action LIKE 'staff.%' ORDER BY id DESC LIMIT 50",
        id,
      ),
      publicUsers(c.env.DB, [id]),
    ]);
    const actors = await publicUsers(c.env.DB, history.map((h) => h.actor_id));
    return c.json({
      user: users.get(id) ?? null,
      access: access.toDto(),
      grants: grants.map((g) => ({ id: g.id, permission: g.permission, effect: g.effect, games: g.games_json ? (JSON.parse(g.games_json) as string[]) : null, expiresAt: g.expires_at, reason: g.reason, grantedAt: g.granted_at })),
      history: history.map((h) => ({ id: h.id, ts: h.ts, action: h.action, actor: actors.get(h.actor_id) ?? null, details: JSON.parse(h.details_json) as Record<string, unknown> })),
    });
  });

  // ───────────── roles ─────────────
  app.get("/admin/roles", staffGuard, async (c) => {
    await rateLimit(c, "read", "admin", c.get("auth").user.id);
    const now = Date.now();
    const rows = await all<RoleRow & { perms: string; members: number }>(
      c.env.DB,
      `SELECT r.id, r.builtin, r.name, r.description, r.max_suspend_days, r.max_mute_hours, r.archived_at,
         (SELECT json_group_array(permission) FROM staff_role_permissions p WHERE p.role_id = r.id) AS perms,
         (SELECT COUNT(*) FROM staff_assignments a WHERE a.role_id = r.id AND a.revoked_at IS NULL AND (a.expires_at IS NULL OR a.expires_at > ?)) AS members
       FROM staff_roles r WHERE r.archived_at IS NULL ORDER BY r.builtin DESC, r.created_at ASC`,
      now,
    );
    return c.json({
      items: rows.map((r) => ({
        id: r.id,
        builtin: r.builtin === 1,
        name: r.name,
        description: r.description,
        permissions: r.id === "owner" ? null : (JSON.parse(r.perms) as string[]).filter(isPermission),
        maxSuspendDays: r.max_suspend_days,
        maxMuteHours: r.max_mute_hours,
        members: r.members,
      })),
    });
  });

  app.post("/admin/roles", perm("roles.create"), async (c) => {
    const { user } = c.get("auth");
    await rateLimit(c, "write", "admin_write", user.id);
    assertRecentStaffProof(c);
    const input = await readJson(c, staffRoleSchema);
    const err = delegationError(staffAccess(c), input.permissions, null, "role");
    if (err) throw new ApiError("forbidden", { permissions: err });
    const id = randomId("cr");
    const now = Date.now();
    await c.env.DB.batch([
      stmt(
        c.env.DB,
        "INSERT INTO staff_roles (id, builtin, name, description, max_suspend_days, max_mute_hours, created_by, created_at, updated_at) VALUES (?, 0, ?, ?, ?, ?, ?, ?, ?)",
        id,
        input.name,
        input.description || null,
        input.maxSuspendDays,
        input.maxMuteHours,
        user.id,
        now,
        now,
      ),
      ...[...new Set(input.permissions)].map((p) => stmt(c.env.DB, "INSERT INTO staff_role_permissions (role_id, permission) VALUES (?, ?)", id, p)),
    ]);
    await audit(c, "staff.role_created", "role", id, { name: input.name, permissions: input.permissions, maxSuspendDays: input.maxSuspendDays, maxMuteHours: input.maxMuteHours });
    return c.json({ id }, 201);
  });

  /** Edit a role (custom or built-in template; never Owner). Every holder's sessions are ended. */
  app.put("/admin/roles/:id", perm("roles.create"), async (c) => {
    const { user } = c.get("auth");
    await rateLimit(c, "write", "admin_write", user.id);
    assertRecentStaffProof(c);
    const id = c.req.param("id");
    if (id === "owner") throw new ApiError("forbidden", { role: "owner" });
    const role = await loadRole(c, id);
    const input = await readJson(c, staffRoleSchema);
    const err = delegationError(staffAccess(c), input.permissions, null, "role");
    if (err) throw new ApiError("forbidden", { permissions: err });
    const holders = await all<{ user_id: string }>(c.env.DB, "SELECT DISTINCT user_id FROM staff_assignments WHERE role_id = ? AND revoked_at IS NULL", id);
    const added = input.permissions.filter((p) => !role.permissions.includes(p));
    const removed = role.permissions.filter((p) => !input.permissions.includes(p as Permission));
    // Adding administrator-level permissions to a role people already hold would hand them out
    // without the second person. With two-person approval on, create a new role and assign it
    // (assignments of elevated roles go through approval) instead.
    if (holders.length > 0 && (await needsApproval(c, added.some((p) => isElevatedPermission(p))))) {
      throw new ApiError("validation_failed", { permissions: "elevated_change_to_held_role_needs_approval" });
    }
    await c.env.DB.batch([
      stmt(c.env.DB, "UPDATE staff_roles SET name = ?, description = ?, max_suspend_days = ?, max_mute_hours = ?, updated_at = ? WHERE id = ?", input.name, input.description || null, input.maxSuspendDays, input.maxMuteHours, Date.now(), id),
      stmt(c.env.DB, "DELETE FROM staff_role_permissions WHERE role_id = ?", id),
      ...[...new Set(input.permissions)].map((p) => stmt(c.env.DB, "INSERT INTO staff_role_permissions (role_id, permission) VALUES (?, ?)", id, p)),
    ]);
    // Every holder's access changed: rotate their sessions like any other access change.
    for (const h of holders) await afterAccessChange(c, h.user_id, { action: "role_updated", roleId: id });
    await audit(c, "staff.role_updated", "role", id, { name: input.name, added, removed, maxSuspendDays: input.maxSuspendDays, maxMuteHours: input.maxMuteHours, holders: holders.length });
    return c.json({ ok: true });
  });

  /** Archive a custom role: its assignments are revoked. Built-in templates stay. */
  app.delete("/admin/roles/:id", perm("roles.create"), async (c) => {
    const { user } = c.get("auth");
    await rateLimit(c, "write", "admin_write", user.id);
    assertRecentStaffProof(c);
    const role = await loadRole(c, c.req.param("id"));
    if (role.builtin === 1) throw new ApiError("forbidden", { role: "builtin" });
    const holders = await all<{ user_id: string }>(c.env.DB, "SELECT DISTINCT user_id FROM staff_assignments WHERE role_id = ? AND revoked_at IS NULL", role.id);
    const now = Date.now();
    await c.env.DB.batch([
      stmt(c.env.DB, "UPDATE staff_roles SET archived_at = ?, updated_at = ? WHERE id = ?", now, now, role.id),
      stmt(c.env.DB, "UPDATE staff_assignments SET revoked_at = ?, revoked_by = ? WHERE role_id = ? AND revoked_at IS NULL", now, user.id, role.id),
    ]);
    for (const h of holders) await afterAccessChange(c, h.user_id, { action: "role_archived", roleId: role.id });
    await audit(c, "staff.role_archived", "role", role.id, { name: role.name, holders: holders.length });
    return c.json({ ok: true });
  });

  // ───────────── role assignments ─────────────
  app.post("/admin/staff/:id/assignments", staffGuard, async (c) => {
    const { user } = c.get("auth");
    await rateLimit(c, "write", "admin_write", user.id);
    assertRecentStaffProof(c);
    const targetId = c.req.param("id");
    await assertStaffTarget(c, targetId);
    const input = await readJson(c, staffAssignSchema);
    if (input.roleId === "owner") throw new ApiError("forbidden", { role: "owner" });
    const role = await loadRole(c, input.roleId);
    assertDelegation(staffAccess(c), role.permissions, input.games, "role", input.expiresAt);
    const payload: AssignPayload = { targetId, roleId: role.id, games: input.games, expiresAt: input.expiresAt, note: input.note };
    if (await needsApproval(c, role.permissions.some((p) => isElevatedPermission(p as Permission)))) return createApproval(c, "assign_role", payload, targetId);
    const id = await doAssign(c, user.id, payload);
    return c.json({ ok: true, id }, 201);
  });

  app.delete("/admin/staff/:id/assignments/:aid", staffGuard, async (c) => {
    const { user } = c.get("auth");
    await rateLimit(c, "write", "admin_write", user.id);
    assertRecentStaffProof(c);
    const targetId = c.req.param("id");
    await assertStaffTarget(c, targetId);
    const row = await one<{ id: string; role_id: string; games_json: string | null }>(
      c.env.DB,
      "SELECT id, role_id, games_json FROM staff_assignments WHERE id = ? AND user_id = ? AND revoked_at IS NULL",
      c.req.param("aid"),
      targetId,
    );
    if (!row) throw new ApiError("not_found");
    if (row.role_id === "owner") throw new ApiError("forbidden", { role: "owner" });
    const role = await loadRole(c, row.role_id).catch(() => ({ permissions: [] as string[] }));
    // Taking access away needs the same right as handing it out.
    assertDelegation(staffAccess(c), role.permissions, row.games_json ? (JSON.parse(row.games_json) as string[]) : null, "role", null);
    await run(c.env.DB, "UPDATE staff_assignments SET revoked_at = ?, revoked_by = ? WHERE id = ? AND revoked_at IS NULL", Date.now(), user.id, row.id);
    await audit(c, "staff.role_revoked", "user", targetId, { assignmentId: row.id, roleId: row.role_id });
    await afterAccessChange(c, targetId, { action: "role_revoked", roleId: row.role_id });
    return c.json({ ok: true });
  });

  /** Legacy endpoint (older panels and scripts): grant / revoke the built-in Moderator role. */
  app.post("/admin/users/:id/roles", staffGuard, async (c) => {
    const { user } = c.get("auth");
    await rateLimit(c, "write", "admin_write", user.id);
    assertRecentStaffProof(c);
    const targetId = c.req.param("id");
    await assertStaffTarget(c, targetId);
    const body = await readJson(c, adminRoleChangeSchema);
    const role = await loadRole(c, "moderator");
    assertDelegation(staffAccess(c), role.permissions, null, "role", null);
    if (body.action === "grant") {
      const existing = await one(c.env.DB, "SELECT 1 AS ok FROM staff_assignments WHERE user_id = ? AND role_id = 'moderator' AND revoked_at IS NULL", targetId);
      if (!existing) await doAssign(c, user.id, { targetId, roleId: "moderator", games: null, expiresAt: null, note: "" });
    } else {
      const res = await run(c.env.DB, "UPDATE staff_assignments SET revoked_at = ?, revoked_by = ? WHERE user_id = ? AND role_id = 'moderator' AND revoked_at IS NULL", Date.now(), user.id, targetId);
      if (res.meta.changes > 0) {
        await audit(c, "staff.role_revoked", "user", targetId, { roleId: "moderator" });
        await afterAccessChange(c, targetId, { action: "role_revoked", roleId: "moderator" });
      }
    }
    return c.json({ ok: true });
  });

  // ───────────── individual and temporary permissions ─────────────
  app.post("/admin/staff/:id/grants", staffGuard, async (c) => {
    const { user } = c.get("auth");
    await rateLimit(c, "write", "admin_write", user.id);
    assertRecentStaffProof(c);
    const targetId = c.req.param("id");
    await assertStaffTarget(c, targetId);
    const input = await readJson(c, staffGrantSchema);
    const permission = input.permission as Permission;
    assertDelegation(staffAccess(c), [permission], input.games, "grant", input.expiresAt);
    const payload: GrantPayload = { targetId, permission, effect: input.effect, games: input.games, expiresAt: input.expiresAt, reason: input.reason };
    if (await needsApproval(c, input.effect === "allow" && isElevatedPermission(permission))) return createApproval(c, "grant_permission", payload, targetId);
    const id = await doGrant(c, user.id, payload);
    return c.json({ ok: true, id }, 201);
  });

  app.delete("/admin/staff/:id/grants/:gid", staffGuard, async (c) => {
    const { user } = c.get("auth");
    await rateLimit(c, "write", "admin_write", user.id);
    assertRecentStaffProof(c);
    const targetId = c.req.param("id");
    await assertStaffTarget(c, targetId);
    const row = await one<{ id: string; permission: string; games_json: string | null }>(
      c.env.DB,
      "SELECT id, permission, games_json FROM staff_permission_grants WHERE id = ? AND user_id = ? AND revoked_at IS NULL",
      c.req.param("gid"),
      targetId,
    );
    if (!row) throw new ApiError("not_found");
    assertDelegation(staffAccess(c), [row.permission], row.games_json ? (JSON.parse(row.games_json) as string[]) : null, "grant", null);
    await run(c.env.DB, "UPDATE staff_permission_grants SET revoked_at = ?, revoked_by = ? WHERE id = ? AND revoked_at IS NULL", Date.now(), user.id, row.id);
    await audit(c, "staff.grant_revoked", "user", targetId, { grantId: row.id, permission: row.permission });
    await afterAccessChange(c, targetId, { action: "grant_revoked", permission: row.permission });
    return c.json({ ok: true });
  });

  // ───────────── two-person approval ─────────────
  app.get("/admin/approvals", staffGuard, async (c) => {
    await rateLimit(c, "read", "admin", c.get("auth").user.id);
    assertCanViewStaff(c);
    const now = Date.now();
    await run(c.env.DB, "UPDATE staff_approval_requests SET status = 'expired' WHERE status = 'pending' AND expires_at <= ?", now);
    const rows = await all<{ id: string; kind: string; payload_json: string; target_id: string | null; requested_by: string; status: string; decided_by: string | null; created_at: number; expires_at: number }>(
      c.env.DB,
      "SELECT id, kind, payload_json, target_id, requested_by, status, decided_by, created_at, expires_at FROM staff_approval_requests ORDER BY (status = 'pending') DESC, created_at DESC LIMIT 50",
    );
    const users = await publicUsers(c.env.DB, rows.flatMap((r) => [r.requested_by, r.target_id, r.decided_by]).filter((x): x is string => Boolean(x)));
    return c.json({
      items: rows.map((r) => ({
        id: r.id,
        kind: r.kind,
        payload: JSON.parse(r.payload_json) as Record<string, unknown>,
        target: r.target_id ? (users.get(r.target_id) ?? null) : null,
        requestedBy: users.get(r.requested_by) ?? null,
        decidedBy: r.decided_by ? (users.get(r.decided_by) ?? null) : null,
        status: r.status,
        createdAt: r.created_at,
        expiresAt: r.expires_at,
      })),
    });
  });

  app.post("/admin/approvals/:id/:decision", staffGuard, async (c) => {
    const { user } = c.get("auth");
    await rateLimit(c, "write", "admin_write", user.id);
    assertRecentStaffProof(c);
    const decision = c.req.param("decision");
    if (decision !== "approve" && decision !== "reject") throw new ApiError("not_found");
    const { note } = await readJson(c, staffDecisionSchema);
    const req = await one<{ id: string; kind: string; payload_json: string; target_id: string | null; requested_by: string }>(
      c.env.DB,
      "SELECT id, kind, payload_json, target_id, requested_by FROM staff_approval_requests WHERE id = ? AND status = 'pending' AND expires_at > ?",
      c.req.param("id"),
      Date.now(),
    );
    if (!req) throw new ApiError("not_found");
    // The second person: someone else, administrator-level, who may manage staff — and never the target.
    const me = staffAccess(c);
    if (req.requested_by === user.id || req.target_id === user.id) throw new ApiError("forbidden", { approver: "same_person" });
    if (!me.isElevated || (!me.isOwner && !me.can("staff.manage_moderators"))) throw new ApiError("forbidden");
    const claimed = await run(c.env.DB, "UPDATE staff_approval_requests SET status = ?, decided_by = ?, decided_at = ? WHERE id = ? AND status = 'pending'", decision === "approve" ? "approved" : "rejected", user.id, Date.now(), req.id);
    if (claimed.meta.changes !== 1) throw new ApiError("conflict");
    await audit(c, decision === "approve" ? "staff.approval_approved" : "staff.approval_rejected", "approval", req.id, { kind: req.kind, note });
    if (decision === "reject") return c.json({ ok: true });
    // Re-check that the requester may still do this right now (they could have lost access meanwhile).
    const requester = await loadStaffAccess(c.env.DB, req.requested_by);
    const payload = JSON.parse(req.payload_json) as Record<string, unknown>;
    if (req.kind === "assign_role") {
      const p = payload as AssignPayload;
      const role = await loadRole(c, p.roleId);
      assertDelegation(requester, role.permissions, p.games, "role", p.expiresAt);
      await doAssign(c, req.requested_by, p);
    } else if (req.kind === "grant_permission") {
      const p = payload as GrantPayload;
      assertDelegation(requester, [p.permission], p.games, "grant", p.expiresAt);
      await doGrant(c, req.requested_by, p);
    } else if (req.kind === "staff_config") {
      if (!requester.isOwner) throw new ApiError("forbidden");
      await writeStaffConfig(c, req.requested_by, payload as { twoPersonApproval: boolean; elevatedModeMinutes: number });
    }
    return c.json({ ok: true });
  });

  // ───────────── staff security configuration (Owner) ─────────────
  app.get("/admin/staff-config", perm("staff.manage_permissions"), async (c) => {
    await rateLimit(c, "read", "admin", c.get("auth").user.id);
    return c.json({ config: await staffConfig(c.env.DB) });
  });

  app.put("/admin/staff-config", perm("staff.manage_permissions"), async (c) => {
    const { user } = c.get("auth");
    await rateLimit(c, "write", "admin_write", user.id);
    assertRecentStaffProof(c);
    const input = await readJson(c, staffConfigSchema);
    const current = await staffConfig(c.env.DB);
    if (input.twoPersonApproval && !current.twoPersonApproval) {
      // Two-person approval needs a second administrator-level staff member to approve anything.
      const others = await one<{ n: number }>(c.env.DB, "SELECT COUNT(*) AS n FROM roles WHERE role = 'admin' AND user_id <> ?", user.id);
      if ((others?.n ?? 0) === 0) throw new ApiError("validation_failed", { twoPersonApproval: "needs_second_admin" });
    }
    // While it is on, weakening the security configuration itself needs the second person.
    if (current.twoPersonApproval && (!input.twoPersonApproval || input.elevatedModeMinutes > current.elevatedModeMinutes)) {
      return createApproval(c, "staff_config", input, null);
    }
    await writeStaffConfig(c, user.id, input);
    return c.json({ ok: true, config: input });
  });

  // ───────────── internal player notes ─────────────
  app.get("/admin/users/:id/notes", perm("users.manage_internal_notes"), async (c) => {
    await rateLimit(c, "read", "admin", c.get("auth").user.id);
    const target = await loadTarget(c, c.req.param("id"));
    assertTargetRank(c, target, "users.manage_internal_notes");
    const rows = await all<{ id: string; author_id: string; body: string; created_at: number; updated_at: number }>(
      c.env.DB,
      "SELECT id, author_id, body, created_at, updated_at FROM staff_notes WHERE user_id = ? AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 100",
      target.id,
    );
    const users = await publicUsers(c.env.DB, rows.map((r) => r.author_id));
    return c.json({ items: rows.map((r) => ({ id: r.id, body: r.body, author: users.get(r.author_id) ?? null, createdAt: r.created_at, updatedAt: r.updated_at })) });
  });

  app.post("/admin/users/:id/notes", perm("users.manage_internal_notes"), async (c) => {
    const { user } = c.get("auth");
    await rateLimit(c, "write", "admin_write", user.id);
    const target = await loadTarget(c, c.req.param("id"));
    assertTargetRank(c, target, "users.manage_internal_notes");
    const { body } = await readJson(c, staffNoteSchema);
    const id = randomId("nt");
    const now = Date.now();
    await run(c.env.DB, "INSERT INTO staff_notes (id, user_id, author_id, body, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)", id, target.id, user.id, body, now, now);
    await audit(c, "note.created", "user", target.id, { noteId: id });
    return c.json({ id }, 201);
  });

  app.put("/admin/users/:id/notes/:nid", perm("users.manage_internal_notes"), async (c) => {
    const { user } = c.get("auth");
    await rateLimit(c, "write", "admin_write", user.id);
    assertTargetRank(c, await loadTarget(c, c.req.param("id")), "users.manage_internal_notes");
    const { body } = await readJson(c, staffNoteSchema);
    // Staff edit their own notes; the Owner may edit any.
    const res = await run(
      c.env.DB,
      "UPDATE staff_notes SET body = ?, updated_at = ? WHERE id = ? AND user_id = ? AND deleted_at IS NULL AND (author_id = ? OR ? = 1)",
      body,
      Date.now(),
      c.req.param("nid"),
      c.req.param("id"),
      user.id,
      staffAccess(c).isOwner ? 1 : 0,
    );
    if (res.meta.changes !== 1) throw new ApiError("not_found");
    await audit(c, "note.updated", "user", c.req.param("id"), { noteId: c.req.param("nid") });
    return c.json({ ok: true });
  });

  app.delete("/admin/users/:id/notes/:nid", perm("users.manage_internal_notes"), async (c) => {
    const { user } = c.get("auth");
    await rateLimit(c, "write", "admin_write", user.id);
    assertTargetRank(c, await loadTarget(c, c.req.param("id")), "users.manage_internal_notes");
    const res = await run(
      c.env.DB,
      "UPDATE staff_notes SET deleted_at = ? WHERE id = ? AND user_id = ? AND deleted_at IS NULL AND (author_id = ? OR ? = 1)",
      Date.now(),
      c.req.param("nid"),
      c.req.param("id"),
      user.id,
      staffAccess(c).isOwner ? 1 : 0,
    );
    if (res.meta.changes !== 1) throw new ApiError("not_found");
    await audit(c, "note.deleted", "user", c.req.param("id"), { noteId: c.req.param("nid") });
    return c.json({ ok: true });
  });

  // ───────────── staff activity and permission history ─────────────
  /**
   * staff.view_activity: every staff action. staff.view_moderation_history: moderation actions only
   * (players, rooms, reports, matches). `scope=permissions` lists privilege changes only.
   */
  app.get("/admin/staff-activity", staffGuard, async (c) => {
    await rateLimit(c, "read", "admin", c.get("auth").user.id);
    const a = staffAccess(c);
    const full = a.can("staff.view_activity");
    if (!full && !a.can("staff.view_moderation_history")) throw new ApiError("forbidden");
    const q = query(c);
    const actor = q["actor"] && USER_ID_RE.test(q["actor"]) ? q["actor"] : null;
    const scope = q["scope"] === "permissions" ? "permissions" : "all";
    if (scope === "permissions") assertCan(c, "staff.view_activity");
    const before = Number.parseInt(q["before"] ?? "0", 10);
    const b = Number.isFinite(before) && before > 0 ? before : 0;
    const rows = await all<{ id: number; ts: number; actor_id: string; action: string; target_type: string | null; target_id: string | null; details_json: string }>(
      c.env.DB,
      `SELECT id, ts, actor_id, action, target_type, target_id, details_json FROM admin_audit_logs
       WHERE (? = 0 OR id < ?) AND (? IS NULL OR actor_id = ?)
         AND (? = 'all' OR action LIKE 'staff.%' OR action = 'admin.bootstrap')
         AND (? = 1 OR substr(action, 1, instr(action, '.')) IN ('user.', 'room.', 'report.', 'match.', 'integrity.', 'announcement.'))
       ORDER BY id DESC LIMIT 100`,
      b,
      b,
      actor,
      actor,
      scope,
      full ? 1 : 0,
    );
    const users = await publicUsers(c.env.DB, rows.flatMap((r) => [r.actor_id, r.target_type === "user" ? r.target_id : null]).filter((x): x is string => Boolean(x)));
    return c.json({
      items: rows.map((r) => ({
        id: r.id,
        ts: r.ts,
        action: r.action,
        actor: users.get(r.actor_id) ?? null,
        targetType: r.target_type,
        targetId: r.target_id,
        target: r.target_type === "user" && r.target_id ? (users.get(r.target_id) ?? null) : null,
        details: JSON.parse(r.details_json) as Record<string, unknown>,
      })),
    });
  });
}

async function writeStaffConfig(c: Ctx, actorId: string, input: { twoPersonApproval: boolean; elevatedModeMinutes: number }): Promise<void> {
  const now = Date.now();
  await c.env.DB.batch(
    (["twoPersonApproval", "elevatedModeMinutes"] as const).map((key) =>
      stmt(
        c.env.DB,
        "INSERT INTO staff_config (key, value_json, updated_by, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_by = excluded.updated_by, updated_at = excluded.updated_at",
        key,
        JSON.stringify(input[key]),
        actorId,
        now,
      ),
    ),
  );
  await audit(c, "staff.config_updated", "settings", null, { ...input, requestedBy: actorId });
}
