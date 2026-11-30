/**
 * Staff RBAC: default deny, permission boundaries, game scopes, temporary access, revocation,
 * Owner protection, no self-escalation and the privacy of internal notes.
 */
import { describe, expect, it } from "vitest";
import { env } from "cloudflare:test";
import { randomId, randomToken, sha256Hex } from "@croco/security";
import { player, token, type Client } from "./helpers";

type Staff = Client & { userId: string; h: Record<string, string> };

/** A player with the given role assignments (or grants), MFA enrolled and a fresh step-up token. */
async function staff(prefix: string, roles: Array<{ roleId: string; games?: string[]; expiresAt?: number }>, grants: Array<{ permission: string; effect?: "allow" | "deny"; expiresAt?: number }> = []): Promise<Staff> {
  const authTime = Math.floor(Date.now() / 1000) - 5;
  const p = await player(prefix, { authTime });
  const now = Date.now();
  const raw = randomToken(32);
  await env.DB.batch([
    ...roles.map((r) =>
      env.DB.prepare("INSERT INTO staff_assignments (id, user_id, role_id, games_json, expires_at, granted_by, granted_at) VALUES (?, ?, ?, ?, ?, 'test', ?)").bind(
        randomId("sa"),
        p.userId,
        r.roleId,
        r.games ? JSON.stringify(r.games) : null,
        r.expiresAt ?? null,
        now,
      ),
    ),
    ...grants.map((g) =>
      env.DB.prepare("INSERT INTO staff_permission_grants (id, user_id, permission, effect, expires_at, granted_by, granted_at) VALUES (?, ?, ?, ?, ?, 'test', ?)").bind(randomId("sg"), p.userId, g.permission, g.effect ?? "allow", g.expiresAt ?? null, now),
    ),
    env.DB.prepare("INSERT INTO admin_mfa (user_id, secret_enc, key_version, enrolled_at, last_used_step, created_at) VALUES (?, 'x', 1, ?, NULL, ?)").bind(p.userId, now, now),
    env.DB.prepare("INSERT INTO admin_step_up (token_hash, user_id, auth_time, expires_at, created_at) VALUES (?, ?, ?, ?, ?)").bind(await sha256Hex(raw), p.userId, authTime, now + 3_600_000, now),
  ]);
  return Object.assign(p, { h: { "X-Admin-Step-Up": raw } });
}

let ownerP: Promise<Staff> | null = null;
const owner = () => (ownerP ??= staff("rbac_top", [{ roleId: "owner" }]));

async function seedRoom(gameType: string): Promise<string> {
  const host = await player(`host_${gameType}`);
  const id = randomId("r");
  const now = Date.now();
  await env.DB.prepare("INSERT INTO rooms (id, game_type, name, name_key, visibility, has_password, host_id, players, max_players, allow_spectators, phase, created_at, updated_at) VALUES (?, ?, 'T', 't', 'public', 0, ?, 1, 4, 1, 'waiting', ?, ?)")
    .bind(id, gameType, host.userId, now, now)
    .run();
  return id;
}

describe("staff RBAC", () => {
  it("refuses every admin route to ordinary players and guests (default deny)", async () => {
    const p = await player("rbac_plain");
    const guest = await player("rbac_guest", { provider: "anonymous", email: "", emailVerified: false });
    for (const c of [p, guest]) {
      for (const path of ["/api/admin/overview", "/api/admin/users", "/api/admin/roles", "/api/admin/staff", "/api/admin/me/access", "/api/admin/audit"]) {
        expect((await c.json("GET", path)).status, path).toBe(403);
      }
    }
  });

  it("keeps moderators inside their permissions and limits", async () => {
    const mod = await staff("rbac_mod", [{ roleId: "moderator" }]);
    const victim = await player("rbac_victim");
    expect((await mod.json("GET", "/api/admin/audit", undefined, mod.h)).status).toBe(403);
    expect((await mod.json("GET", "/api/admin/security-events", undefined, mod.h)).status).toBe(403);
    expect((await mod.json("POST", `/api/admin/users/${victim.userId}/rating`, { gameType: "bura3", rating: 2000 }, mod.h)).status).toBe(403);
    expect((await mod.json("POST", `/api/admin/users/${victim.userId}/suspend`, { days: 3, reason: "forever", permanent: true }, mod.h)).status).toBe(403);
    expect((await mod.json("POST", `/api/admin/users/${victim.userId}/suspend`, { days: 8, reason: "too long" }, mod.h)).status).toBe(403);
    expect((await mod.json("POST", `/api/admin/users/${victim.userId}/mute`, { hours: 2, reason: "spam" }, mod.h)).status).toBe(200);
    // Email addresses stay hidden without users.view_email.
    expect((await mod.json("GET", `/api/admin/users/${victim.userId}`, undefined, mod.h)).body.user.email).toBeNull();
    // Moderators cannot appoint anyone.
    expect((await mod.json("POST", `/api/admin/staff/${victim.userId}/assignments`, { roleId: "support" }, mod.h)).status).toBe(403);
  });

  it("respects game scopes: a Joker moderator cannot close a Bura room", async () => {
    const jm = await staff("rbac_jokermod", [{ roleId: "moderator", games: ["joker"] }]);
    const joker = await seedRoom("joker");
    const bura = await seedRoom("bura3");
    expect((await jm.json("POST", `/api/admin/rooms/${bura}/close`, undefined, jm.h)).status).toBe(403);
    const list = await jm.json("GET", "/api/admin/rooms", undefined, jm.h);
    expect(list.status).toBe(200);
    expect(list.body.items.every((r: { game_type: string }) => r.game_type === "joker")).toBe(true);
    const closed = await jm.json("POST", `/api/admin/rooms/${joker}/close`, undefined, jm.h);
    expect([200, 404, 409]).toContain(closed.status); // allowed past the permission check (room DO may not exist)
  });

  it("drops expired temporary privileges", async () => {
    const tmp = await staff("rbac_tmp", [{ roleId: "moderator", expiresAt: Date.now() - 1000 }]);
    expect((await tmp.json("GET", "/api/admin/overview", undefined, tmp.h)).status).toBe(403);
    const grant = await staff("rbac_tmpgrant", [{ roleId: "analyst" }], [{ permission: "audit.view", expiresAt: Date.now() - 1000 }]);
    expect((await grant.json("GET", "/api/admin/audit", undefined, grant.h)).status).toBe(403);
  });

  it("revokes one permission with a deny grant, and all access when the role is removed", async () => {
    const o = await owner();
    const mod = await staff("rbac_revoke", [{ roleId: "moderator" }]);
    const victim = await player("rbac_revoke_victim");
    const deny = await o.json("POST", `/api/admin/staff/${mod.userId}/grants`, { permission: "users.mute", effect: "deny", reason: "Too many mutes" }, o.h);
    expect(deny.status).toBe(201);
    // The change rotated the moderator's sessions; sign in again with a fresh step-up.
    mod.tok = await token(mod.uid, { authTime: Math.floor(Date.now() / 1000) + 2, iat: Math.floor(Date.now() / 1000) + 2 });
    const raw = randomToken(32);
    const now = Date.now();
    await env.DB.prepare("INSERT INTO admin_step_up (token_hash, user_id, auth_time, expires_at, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind(await sha256Hex(raw), mod.userId, Math.floor(Date.now() / 1000) + 2, now + 3_600_000, now)
      .run();
    const h = { "X-Admin-Step-Up": raw };
    expect((await mod.json("POST", `/api/admin/users/${victim.userId}/mute`, { hours: 1, reason: "spam" }, h)).status).toBe(403);
    expect((await mod.json("GET", "/api/admin/overview", undefined, h)).status).toBe(200);

    const detail = await o.json("GET", `/api/admin/staff/${mod.userId}`, undefined, o.h);
    const assignment = detail.body.access.roles[0].assignmentId as string;
    expect((await o.json("DELETE", `/api/admin/staff/${mod.userId}/assignments/${assignment}`, undefined, o.h)).status).toBe(200);
    expect((await mod.json("GET", "/api/admin/overview", undefined, h)).status).not.toBe(200);
    const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM roles WHERE user_id = ?").bind(mod.userId).first<{ n: number }>();
    expect(row?.n).toBe(0);
  });

  it("protects the Owner and stops self-escalation", async () => {
    const o = await owner();
    const admin = await staff("rbac_chief", [{ roleId: "administrator" }]);
    const target = await player("rbac_target");
    // Nobody acts on the Owner.
    expect((await admin.json("POST", `/api/admin/users/${o.userId}/suspend`, { days: 1, reason: "Not allowed" }, admin.h)).status).toBe(403);
    expect((await admin.json("POST", `/api/admin/staff/${o.userId}/assignments`, { roleId: "moderator" }, admin.h)).status).toBe(403);
    // Nobody changes their own access, and the Owner role cannot be assigned through the API.
    expect((await admin.json("POST", `/api/admin/staff/${admin.userId}/assignments`, { roleId: "moderator" }, admin.h)).status).toBe(403);
    expect((await o.json("POST", `/api/admin/staff/${target.userId}/assignments`, { roleId: "owner" }, o.h)).status).toBe(403);
    // Administrators cannot hand out administrator-level access or individual grants.
    expect((await admin.json("POST", `/api/admin/staff/${target.userId}/assignments`, { roleId: "administrator" }, admin.h)).status).toBe(403);
    expect((await admin.json("POST", `/api/admin/staff/${target.userId}/grants`, { permission: "users.warn", effect: "allow", reason: "Needs it" }, admin.h)).status).toBe(403);
    expect((await admin.json("POST", "/api/admin/roles", { name: "Shadow", permissions: [], maxSuspendDays: 0, maxMuteHours: 0 }, admin.h)).status).toBe(403);
    // …but may appoint a moderator.
    expect((await admin.json("POST", `/api/admin/staff/${target.userId}/assignments`, { roleId: "moderator" }, admin.h)).status).toBe(201);
  });

  it("never lets a custom role carry owner-only permissions", async () => {
    const o = await owner();
    const bad = await o.json("POST", "/api/admin/roles", { name: "Deputy", permissions: ["staff.manage_admins"], maxSuspendDays: 1, maxMuteHours: 1 }, o.h);
    expect(bad.status).toBe(403);
    const ok = await o.json("POST", "/api/admin/roles", { name: "Chat Moderator", permissions: ["users.mute", "chat.delete_messages"], maxSuspendDays: 0, maxMuteHours: 24 }, o.h);
    expect(ok.status).toBe(201);
    const roles = await o.json("GET", "/api/admin/roles", undefined, o.h);
    expect(roles.body.items.find((r: { id: string }) => r.id === ok.body.id).permissions.sort()).toEqual(["chat.delete_messages", "users.mute"]);
  });

  it("keeps internal notes private to staff with the permission", async () => {
    const mod = await staff("rbac_notes", [{ roleId: "moderator" }]);
    const analyst = await staff("rbac_analyst", [{ roleId: "analyst" }]);
    const p = await player("rbac_noted");
    expect((await mod.json("POST", `/api/admin/users/${p.userId}/notes`, { body: "Warned twice for spam" }, mod.h)).status).toBe(201);
    expect((await mod.json("GET", `/api/admin/users/${p.userId}/notes`, undefined, mod.h)).body.items[0].body).toBe("Warned twice for spam");
    expect((await analyst.json("GET", `/api/admin/users/${p.userId}/notes`, undefined, analyst.h)).status).toBe(403);
    expect((await p.json("GET", `/api/admin/users/${p.userId}/notes`)).status).toBe(403);
    expect(JSON.stringify((await p.json("GET", "/api/me")).body)).not.toContain("Warned twice");
  });
});
