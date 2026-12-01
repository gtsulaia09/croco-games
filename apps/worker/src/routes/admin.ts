import { Hono } from "hono";
import {
  aesGcmDecrypt,
  aesGcmEncrypt,
  generateRecoveryCodes,
  generateTotpSecret,
  hashRecoveryCode,
  randomToken,
  sha256Hex,
  totpKeyUri,
  totpSecretBase32,
  verifyTotp,
} from "@croco/security";
import {
  adminGameToggleSchema,
  adminKickSchema,
  adminMuteSchema,
  adminRatingSchema,
  adminRenameSchema,
  adminResolveSchema,
  adminSettingsSchema,
  adminSuspendSchema,
  isGameType,
  LIMITS,
  PLATFORM_SETTING_KEYS,
  recoveryCodeSchema,
  sanitizeText,
  totpCodeSchema,
  usernameSkeleton,
  type Permission,
} from "@croco/shared";
import { assertRecentAuth, authenticate, requireProfile } from "../auth";
import { securityEvent, verifyAuditChain } from "../audit";
import { assertCan, assertCanActOn, assertTargetRank, assertRecentStaffProof, audit, gameFilter, loadTarget, perm, staffAccess, staffGuard } from "../admin/common";
import { adminAvatarSchema, adminReportAssignSchema } from "../admin/schemas";
import { registerAdminTools } from "../admin/tools";
import { registerStaffRoutes } from "../admin/staff";
import { registerVoiceAdmin } from "../admin/voice";
import { loadStaffAccess } from "../staff/access";
import { all, decodeOffsetCursor, nextOffsetCursor, one, run, stmt } from "../db";
import type { AppEnv, Ctx } from "../http/context";
import { query, readJson } from "../http/app";
import { ApiError } from "../http/errors";
import { rateLimit } from "../http/ratelimit";
import { lobbyStub } from "../notify";
import { getSettings, invalidateSettings } from "../settings";
import { publicUsers } from "../users";
import { disconnectUserEverywhere } from "../sessions";

export const adminRoutes = new Hono<AppEnv>();
adminRoutes.use("/admin/*", authenticate, requireProfile);

const TOTP_AAD = (userId: string) => `${userId}:totp:v1`;

function assertStaffRole(c: Ctx): void {
  const { roles } = c.get("auth");
  if (!roles.has("admin") && !roles.has("moderator")) throw new ApiError("forbidden");
  if (!c.get("config").admin.enabled) throw new ApiError("service_unavailable");
}

async function mfaFailuresRecently(c: Ctx): Promise<number> {
  const row = await one<{ n: number }>(
    c.env.DB,
    "SELECT COUNT(*) AS n FROM security_events WHERE user_id = ? AND kind = 'admin.mfa_failed' AND ts > ?",
    c.get("auth").user.id,
    Date.now() - 15 * 60_000,
  );
  return row?.n ?? 0;
}

async function issueStepUp(c: Ctx): Promise<{ stepUpToken: string; expiresAt: number }> {
  const { user, token } = c.get("auth");
  const stepUpToken = randomToken(32);
  const now = Date.now();
  const expiresAt = now + LIMITS.admin.stepUpTtlMs;
  await c.env.DB.batch([
    stmt(c.env.DB, "DELETE FROM admin_step_up WHERE user_id = ? AND expires_at <= ?", user.id, now),
    stmt(c.env.DB, "INSERT INTO admin_step_up (token_hash, user_id, auth_time, expires_at, created_at) VALUES (?, ?, ?, ?, ?)", await sha256Hex(stepUpToken), user.id, token.authTime, expiresAt, now),
  ]);
  return { stepUpToken, expiresAt };
}

// ───────────────────────────── MFA ─────────────────────────────

adminRoutes.get("/admin/mfa/status", async (c) => {
  assertStaffRole(c);
  const row = await one<{ enrolled_at: number | null }>(c.env.DB, "SELECT enrolled_at FROM admin_mfa WHERE user_id = ?", c.get("auth").user.id);
  return c.json({ enrolled: Boolean(row?.enrolled_at), pending: Boolean(row && !row.enrolled_at) });
});

adminRoutes.post("/admin/mfa/enroll/start", async (c) => {
  assertStaffRole(c);
  const { user } = c.get("auth");
  await rateLimit(c, "auth", "mfa_enroll", user.id);
  assertRecentAuth(c);
  const existing = await one<{ enrolled_at: number | null }>(c.env.DB, "SELECT enrolled_at FROM admin_mfa WHERE user_id = ?", user.id);
  if (existing?.enrolled_at) throw new ApiError("conflict");
  const secret = generateTotpSecret();
  const blob = await aesGcmEncrypt(c.get("config").admin.mfaKey!, secret, TOTP_AAD(user.id), c.get("config").admin.mfaKeyVersion);
  await run(
    c.env.DB,
    "INSERT INTO admin_mfa (user_id, secret_enc, key_version, enrolled_at, last_used_step, created_at) VALUES (?, ?, ?, NULL, NULL, ?) ON CONFLICT(user_id) DO UPDATE SET secret_enc = excluded.secret_enc, key_version = excluded.key_version, created_at = excluded.created_at WHERE admin_mfa.enrolled_at IS NULL",
    user.id,
    blob.data,
    blob.keyVersion,
    Date.now(),
  );
  await audit(c, "mfa.enroll_started", "user", user.id);
  // The secret is shown exactly once for the authenticator app.
  return c.json({ otpauthUri: totpKeyUri("Croco Games", user.username ?? user.id, secret), secret: totpSecretBase32(secret) });
});

async function loadSecret(c: Ctx): Promise<{ secret: Uint8Array; lastStep: number | null; enrolled: boolean }> {
  const { user } = c.get("auth");
  const row = await one<{ secret_enc: string; key_version: number; last_used_step: number | null; enrolled_at: number | null }>(
    c.env.DB,
    "SELECT secret_enc, key_version, last_used_step, enrolled_at FROM admin_mfa WHERE user_id = ?",
    user.id,
  );
  if (!row) throw new ApiError("mfa_not_enrolled");
  const { mfaKey, mfaKeyVersion, mfaPreviousKey } = c.get("config").admin;
  let secret: Uint8Array;
  if (row.key_version === mfaKeyVersion) {
    secret = await aesGcmDecrypt(mfaKey!, row.secret_enc, TOTP_AAD(user.id));
  } else if (mfaPreviousKey) {
    // Key rotation: decrypt with the previous key and store the secret under the current one.
    secret = await aesGcmDecrypt(mfaPreviousKey, row.secret_enc, TOTP_AAD(user.id));
    const blob = await aesGcmEncrypt(mfaKey!, secret, TOTP_AAD(user.id), mfaKeyVersion);
    await run(c.env.DB, "UPDATE admin_mfa SET secret_enc = ?, key_version = ? WHERE user_id = ? AND key_version = ?", blob.data, blob.keyVersion, user.id, row.key_version);
  } else {
    // Encrypted under a key this deployment does not have: fail closed (re-enrollment needed).
    throw new ApiError("service_unavailable");
  }
  return { secret, lastStep: row.last_used_step, enrolled: row.enrolled_at !== null };
}

/** Verifies a TOTP code with attempt limiting and race-safe replay protection. */
async function checkTotp(c: Ctx, code: string, requireEnrolled: boolean): Promise<void> {
  const { user } = c.get("auth");
  if ((await mfaFailuresRecently(c)) >= LIMITS.admin.mfaFailuresPer15Min) throw new ApiError("rate_limited", undefined, { "Retry-After": "900" });
  const { secret, lastStep, enrolled } = await loadSecret(c);
  if (requireEnrolled && !enrolled) throw new ApiError("mfa_not_enrolled");
  const result = verifyTotp(secret, code, lastStep);
  if (!result.ok) {
    await securityEvent(c.env, "admin.mfa_failed", { userId: user.id, ipHash: c.get("ipHash"), details: { replay: result.replay } });
    throw new ApiError("mfa_invalid");
  }
  const update = await run(
    c.env.DB,
    "UPDATE admin_mfa SET last_used_step = ? WHERE user_id = ? AND (last_used_step IS NULL OR last_used_step < ?)",
    result.step,
    user.id,
    result.step,
  );
  if (update.meta.changes !== 1) {
    await securityEvent(c.env, "admin.mfa_failed", { userId: user.id, ipHash: c.get("ipHash"), details: { replay: true } });
    throw new ApiError("mfa_invalid");
  }
}

async function storeRecoveryCodes(c: Ctx, codes: string[]): Promise<void> {
  const { user } = c.get("auth");
  const pepper = c.get("config").admin.recoveryPepper!;
  const now = Date.now();
  await c.env.DB.batch([
    stmt(c.env.DB, "DELETE FROM admin_recovery_codes WHERE user_id = ?", user.id),
    ...(await Promise.all(
      codes.map(async (code) => stmt(c.env.DB, "INSERT INTO admin_recovery_codes (user_id, code_hash, created_at) VALUES (?, ?, ?)", user.id, await hashRecoveryCode(pepper, code), now)),
    )),
  ]);
}

adminRoutes.post("/admin/mfa/enroll/confirm", async (c) => {
  assertStaffRole(c);
  const { user } = c.get("auth");
  await rateLimit(c, "auth", "mfa_verify", user.id);
  assertRecentAuth(c);
  const { code } = await readJson(c, totpCodeSchema);
  await checkTotp(c, code, false);
  await run(c.env.DB, "UPDATE admin_mfa SET enrolled_at = ? WHERE user_id = ? AND enrolled_at IS NULL", Date.now(), user.id);
  const codes = generateRecoveryCodes(LIMITS.admin.recoveryCodes);
  await storeRecoveryCodes(c, codes);
  await audit(c, "mfa.enrolled", "user", user.id);
  await securityEvent(c.env, "admin.mfa_enrolled", { userId: user.id, ipHash: c.get("ipHash") });
  return c.json({ recoveryCodes: codes, ...(await issueStepUp(c)) });
});

adminRoutes.post("/admin/mfa/verify", async (c) => {
  assertStaffRole(c);
  const { user } = c.get("auth");
  await rateLimit(c, "auth", "mfa_verify", user.id);
  const { code } = await readJson(c, totpCodeSchema);
  await checkTotp(c, code, true);
  await audit(c, "mfa.step_up", "user", user.id);
  return c.json(await issueStepUp(c));
});

/** "Lock panel": ends this step-up session on the server, so the token is useless even if copied. */
adminRoutes.post("/admin/mfa/lock", async (c) => {
  const { user } = c.get("auth");
  const token = c.req.header("X-Admin-Step-Up");
  if (token && /^[A-Za-z0-9_-]{40,64}$/.test(token)) {
    await run(c.env.DB, "DELETE FROM admin_step_up WHERE token_hash = ? AND user_id = ?", await sha256Hex(token), user.id);
  }
  return c.json({ ok: true });
});

adminRoutes.post("/admin/mfa/recover", async (c) => {
  assertStaffRole(c);
  const { user } = c.get("auth");
  await rateLimit(c, "auth", "mfa_verify", user.id);
  if ((await mfaFailuresRecently(c)) >= LIMITS.admin.mfaFailuresPer15Min) throw new ApiError("rate_limited", undefined, { "Retry-After": "900" });
  const { code } = await readJson(c, recoveryCodeSchema);
  const hash = await hashRecoveryCode(c.get("config").admin.recoveryPepper!, code);
  const res = await run(c.env.DB, "UPDATE admin_recovery_codes SET used_at = ? WHERE user_id = ? AND code_hash = ? AND used_at IS NULL", Date.now(), user.id, hash);
  if (res.meta.changes !== 1) {
    await securityEvent(c.env, "admin.mfa_failed", { userId: user.id, ipHash: c.get("ipHash"), details: { recovery: true } });
    throw new ApiError("mfa_invalid");
  }
  await audit(c, "mfa.recovery_code_used", "user", user.id);
  await securityEvent(c.env, "admin.recovery_code_used", { userId: user.id, ipHash: c.get("ipHash") });
  return c.json(await issueStepUp(c));
});

adminRoutes.post("/admin/mfa/recovery-codes/regenerate", staffGuard, async (c) => {
  await rateLimit(c, "auth", "mfa_regenerate", c.get("auth").user.id);
  assertRecentStaffProof(c);
  const codes = generateRecoveryCodes(LIMITS.admin.recoveryCodes);
  await storeRecoveryCodes(c, codes);
  await audit(c, "mfa.recovery_codes_regenerated", "user", c.get("auth").user.id);
  return c.json({ recoveryCodes: codes });
});

// ───────────────────────────── overview ─────────────────────────────

adminRoutes.get("/admin/overview", staffGuard, async (c) => {
  await rateLimit(c, "read", "admin", c.get("auth").user.id);
  const now = Date.now();
  const DAY = 86_400_000;
  const since = Math.floor(now / DAY) * DAY - 6 * DAY;
  const [users, active, rooms, matches, reports, flags, signups, finished, moderation] = await c.env.DB.batch([
    stmt(c.env.DB, "SELECT COUNT(*) AS n FROM users WHERE status <> 'deleted'"),
    stmt(c.env.DB, "SELECT COUNT(*) AS n FROM users WHERE last_seen_at > ?", now - 86_400_000),
    stmt(c.env.DB, "SELECT phase, COUNT(*) AS n FROM rooms WHERE phase IN ('waiting', 'playing') GROUP BY phase"),
    stmt(c.env.DB, "SELECT game_type, COUNT(*) AS n FROM game_sessions WHERE finished_at > ? AND status = 'finished' GROUP BY game_type", now - 86_400_000),
    stmt(c.env.DB, "SELECT COUNT(*) AS n FROM reports WHERE status = 'open'"),
    stmt(c.env.DB, "SELECT COUNT(*) AS n FROM integrity_flags WHERE status = 'open'"),
    stmt(c.env.DB, "SELECT created_at / 86400000 AS d, COUNT(*) AS n FROM users WHERE created_at >= ? GROUP BY d", since),
    stmt(c.env.DB, "SELECT finished_at / 86400000 AS d, COUNT(*) AS n FROM game_sessions WHERE status = 'finished' AND finished_at >= ? GROUP BY d", since),
    stmt(
      c.env.DB,
      "SELECT (SELECT COUNT(*) FROM users WHERE status = 'suspended') AS suspended, (SELECT COUNT(*) FROM users WHERE chat_muted_until > ?) AS muted, (SELECT COUNT(*) FROM game_sessions WHERE status = 'finished') AS total_matches",
      now,
    ),
  ]);
  let online: number;
  try {
    online = (await lobbyStub(c.env).listOnline(500)).length;
  } catch {
    online = 0;
  }
  const n = (r: D1Result | undefined) => (r?.results[0] as { n: number } | undefined)?.n ?? 0;
  const perDay = (r: D1Result | undefined) => new Map((r?.results as Array<{ d: number; n: number }> | undefined)?.map((x) => [x.d, x.n]) ?? []);
  const signupsByDay = perDay(signups);
  const matchesByDay = perDay(finished);
  const daily = Array.from({ length: 7 }, (_, i) => {
    const d = Math.floor(since / DAY) + i;
    return { day: new Date(d * DAY).toISOString().slice(0, 10), signups: signupsByDay.get(d) ?? 0, matches: matchesByDay.get(d) ?? 0 };
  });
  const mod = (moderation?.results[0] as { suspended: number; muted: number; total_matches: number } | undefined) ?? { suspended: 0, muted: 0, total_matches: 0 };
  return c.json({
    users: n(users),
    activeToday: n(active),
    online,
    rooms: Object.fromEntries((rooms!.results as Array<{ phase: string; n: number }>).map((r) => [r.phase, r.n])),
    matchesToday: Object.fromEntries((matches!.results as Array<{ game_type: string; n: number }>).map((r) => [r.game_type, r.n])),
    openReports: n(reports),
    openIntegrityFlags: n(flags),
    suspendedUsers: mod.suspended,
    mutedUsers: mod.muted,
    totalMatches: mod.total_matches,
    daily,
  });
});

// ───────────────────────────── users ─────────────────────────────

adminRoutes.get("/admin/users", staffGuard, async (c) => {
  const { user } = c.get("auth");
  await rateLimit(c, "read", "admin", user.id);
  const q = query(c);
  const offset = decodeOffsetCursor(q["cursor"]);
  const search = q["q"] ? usernameSkeleton(sanitizeText(q["q"]).slice(0, 40)) : null;
  const rows = await all<{ id: string; username: string | null; email: string | null; status: string; created_at: number; last_seen_at: number; suspended_until: number | null; chat_muted_until: number | null; is_guest: number; roles: string | null }>(
    c.env.DB,
    `SELECT u.id, p.username, u.email, u.status, u.created_at, u.last_seen_at, u.suspended_until, u.chat_muted_until, u.is_guest,
       (SELECT group_concat(role) FROM roles r WHERE r.user_id = u.id) AS roles
     FROM users u LEFT JOIN profiles p ON p.user_id = u.id
     WHERE u.status <> 'deleted' AND (? IS NULL OR instr(p.username_key, ?) > 0)
     ORDER BY u.created_at DESC LIMIT 50 OFFSET ?`,
    search,
    search,
    offset,
  );
  // Least privilege: emails only with users.view_email.
  const showEmail = staffAccess(c).can("users.view_email");
  const showLastSeen = staffAccess(c).can("users.view_connection_details");
  return c.json({
    items: rows.map((r) => ({ ...r, guest: r.is_guest === 1, email: showEmail ? r.email : null, last_seen_at: showLastSeen ? r.last_seen_at : null, roles: r.roles ? r.roles.split(",") : [] })),
    nextCursor: nextOffsetCursor(offset, 50, rows.length),
  });
});

adminRoutes.post("/admin/users/:id/suspend", staffGuard, async (c) => {
  const { user } = c.get("auth");
  await rateLimit(c, "write", "admin_write", user.id);
  const target = await loadTarget(c, c.req.param("id"));
  const input = await readJson(c, adminSuspendSchema);
  if (input.permanent) {
    assertCanActOn(c, target, "users.permanent_ban");
  } else {
    assertCanActOn(c, target, "users.temporary_ban");
    const cap = staffAccess(c).limits.maxSuspendDays;
    if (cap !== null && input.days > cap) throw new ApiError("forbidden", { days: `max_${cap}` });
  }
  const until = input.permanent ? null : Date.now() + input.days * 86_400_000;
  await run(
    c.env.DB,
    "UPDATE users SET status = 'suspended', suspended_until = ?, suspension_reason = ?, sessions_valid_after = ? WHERE id = ?",
    until,
    input.reason,
    Math.floor(Date.now() / 1000) + 1,
    target.id,
  );
  if (target.roomId) await c.env.ROOM.get(c.env.ROOM.idFromName(target.roomId)).adminKick(target.id);
  // Lobby and game-chat sockets that are already open end too (WS_CLOSE.kicked).
  c.executionCtx.waitUntil(disconnectUserEverywhere(c.env, target.id, 4002, "suspended"));
  await audit(c, input.permanent ? "user.banned_permanently" : "user.suspended", "user", target.id, { days: input.permanent ? null : input.days, reason: input.reason });
  return c.json({ ok: true, until });
});

adminRoutes.post("/admin/users/:id/unsuspend", perm("users.unban"), async (c) => {
  const { user } = c.get("auth");
  await rateLimit(c, "write", "admin_write", user.id);
  const target = await loadTarget(c, c.req.param("id"));
  // Same protections as banning: never yourself or the Owner, staff only by higher rank, and a
  // game-scoped moderator cannot lift a platform ban (a banned player sits in no room).
  assertCanActOn(c, target, "users.unban");
  const ban = await one<{ suspended_until: number | null }>(c.env.DB, "SELECT suspended_until FROM users WHERE id = ? AND status = 'suspended'", target.id);
  if (!ban) throw new ApiError("not_found");
  // Lifting a permanent ban needs the right to impose one.
  if (ban.suspended_until === null) assertCanActOn(c, target, "users.permanent_ban");
  await run(c.env.DB, "UPDATE users SET status = 'active', suspended_until = NULL, suspension_reason = NULL WHERE id = ? AND status = 'suspended'", target.id);
  await audit(c, "user.unsuspended", "user", target.id);
  return c.json({ ok: true });
});

adminRoutes.post("/admin/users/:id/revoke-sessions", perm("users.revoke_sessions"), async (c) => {
  const { user } = c.get("auth");
  await rateLimit(c, "write", "admin_write", user.id);
  const target = await loadTarget(c, c.req.param("id"));
  // Signing yourself out everywhere is always allowed; anyone else goes through the staff protections.
  if (target.id !== user.id) assertCanActOn(c, target, "users.revoke_sessions");
  await c.env.DB.batch([
    stmt(c.env.DB, "UPDATE users SET sessions_valid_after = ? WHERE id = ?", Math.floor(Date.now() / 1000) + 1, target.id),
    stmt(c.env.DB, "DELETE FROM admin_step_up WHERE user_id = ?", target.id),
  ]);
  c.executionCtx.waitUntil(disconnectUserEverywhere(c.env, target.id));
  await audit(c, "user.sessions_revoked", "user", target.id);
  return c.json({ ok: true });
});

/** Disconnect a player from their current table (they may come back; a ban keeps them out). */
adminRoutes.post("/admin/users/:id/disconnect", staffGuard, async (c) => {
  const { user } = c.get("auth");
  await rateLimit(c, "write", "admin_write", user.id);
  const target = await loadTarget(c, c.req.param("id"));
  assertCanActOn(c, target, "users.force_disconnect");
  if (!target.roomId) throw new ApiError("not_in_room");
  const res = await c.env.ROOM.get(c.env.ROOM.idFromName(target.roomId)).adminKick(target.id);
  if (!res.ok) throw new ApiError(res.error);
  await audit(c, "user.force_disconnected", "user", target.id, { roomId: target.roomId });
  return c.json({ ok: true });
});

// ───────────────────────────── player profile & moderation ─────────────────────────────

/** Everything staff may see about one player; each section needs its own permission. */
adminRoutes.get("/admin/users/:id", staffGuard, async (c) => {
  const { user } = c.get("auth");
  await rateLimit(c, "read", "admin", user.id);
  const access = staffAccess(c);
  const target = await loadTarget(c, c.req.param("id"));
  const id = target.id;
  const [profile, roleRows, ratings, matches, reports, reportCounts, sessions, friends] = await c.env.DB.batch([
    stmt(
      c.env.DB,
      "SELECT u.id, u.email, u.sign_in_provider, u.is_guest, u.status, u.suspended_until, u.suspension_reason, u.chat_muted_until, u.chat_mute_reason, u.created_at, u.last_seen_at, p.username, p.avatar, p.locale FROM users u LEFT JOIN profiles p ON p.user_id = u.id WHERE u.id = ?",
      id,
    ),
    stmt(c.env.DB, "SELECT role FROM roles WHERE user_id = ?", id),
    stmt(c.env.DB, "SELECT game_type, rating, matches, wins, draws, losses FROM game_ratings WHERE user_id = ? ORDER BY matches DESC", id),
    stmt(
      c.env.DB,
      "SELECT mp.match_id, mp.game_type, mp.placement, mp.score, mp.rating_delta, mp.forfeited, mp.finished_at, s.players, s.status FROM match_participants mp JOIN game_sessions s ON s.id = mp.match_id WHERE mp.user_id = ? ORDER BY mp.finished_at DESC LIMIT 20",
      id,
    ),
    stmt(c.env.DB, "SELECT id, reason, status, message_snapshot, created_at FROM reports WHERE target_id = ? ORDER BY created_at DESC LIMIT 10", id),
    stmt(c.env.DB, "SELECT (SELECT COUNT(*) FROM reports WHERE target_id = ?) AS against, (SELECT COUNT(*) FROM reports WHERE reporter_id = ?) AS filed", id, id),
    stmt(c.env.DB, "SELECT provider, device, country, created_at, last_seen_at, revoked_at FROM user_sessions WHERE user_id = ? ORDER BY last_seen_at DESC LIMIT 5", id),
    stmt(c.env.DB, "SELECT COUNT(*) AS n FROM friends WHERE user_a = ? OR user_b = ?", id, id),
  ]);
  const p = profile!.results[0] as Record<string, unknown> & { email: string | null; is_guest: number };
  const counts = reportCounts!.results[0] as { against: number; filed: number };
  const seeReports = access.can("users.view_punishment_history") || access.hasAny("reports.view");
  // Least privilege: each sensitive field needs its own permission.
  const seePunishments = access.can("users.view_punishment_history");
  const seeConnection = access.can("users.view_connection_details");
  const seeRoom = access.hasAny("rooms.view_active") || access.hasAny("users.force_disconnect");
  return c.json({
    user: {
      ...p,
      guest: p.is_guest === 1,
      email: access.can("users.view_email") ? p.email : null,
      suspension_reason: seePunishments ? p["suspension_reason"] : null,
      chat_mute_reason: seePunishments ? p["chat_mute_reason"] : null,
      last_seen_at: seeConnection ? p["last_seen_at"] : null,
      roles: (roleRows!.results as Array<{ role: string }>).map((r) => r.role),
    },
    roomId: seeRoom ? target.roomId : null,
    isOwner: target.isOwner,
    ratings: ratings!.results,
    matches: access.can("users.view_match_history") ? matches!.results : null,
    reports: seeReports ? { against: counts.against, filed: counts.filed, recent: reports!.results } : null,
    // Devices and countries are connection details.
    sessions: access.can("users.view_connection_details") ? sessions!.results : null,
    friends: (friends!.results[0] as { n: number }).n,
  });
});

adminRoutes.post("/admin/users/:id/mute", staffGuard, async (c) => {
  const { user } = c.get("auth");
  await rateLimit(c, "write", "admin_write", user.id);
  const target = await loadTarget(c, c.req.param("id"));
  const input = await readJson(c, adminMuteSchema);
  assertCanActOn(c, target, "users.mute");
  const cap = staffAccess(c).limits.maxMuteHours;
  if (cap !== null && input.hours > cap) throw new ApiError("forbidden", { hours: `max_${cap}` });
  const until = Date.now() + input.hours * 3_600_000;
  await run(c.env.DB, "UPDATE users SET chat_muted_until = ?, chat_mute_reason = ? WHERE id = ?", until, input.reason, target.id);
  await audit(c, "user.chat_muted", "user", target.id, { hours: input.hours, reason: input.reason });
  return c.json({ ok: true, until });
});

adminRoutes.post("/admin/users/:id/unmute", staffGuard, async (c) => {
  const { user } = c.get("auth");
  await rateLimit(c, "write", "admin_write", user.id);
  const target = await loadTarget(c, c.req.param("id"));
  assertCanActOn(c, target, "users.mute");
  await run(c.env.DB, "UPDATE users SET chat_muted_until = NULL, chat_mute_reason = NULL WHERE id = ?", target.id);
  await audit(c, "user.chat_unmuted", "user", target.id);
  return c.json({ ok: true });
});

/** Replace an offensive or impersonating username (same rules as choosing one). */
adminRoutes.post("/admin/users/:id/rename", perm("users.change_username"), async (c) => {
  const { user } = c.get("auth");
  await rateLimit(c, "write", "admin_write", user.id);
  const target = await loadTarget(c, c.req.param("id"));
  assertCanActOn(c, target, "users.change_username");
  const input = await readJson(c, adminRenameSchema);
  const before = await one<{ username: string }>(c.env.DB, "SELECT username FROM profiles WHERE user_id = ?", target.id);
  if (!before) throw new ApiError("not_found");
  try {
    await run(c.env.DB, "UPDATE profiles SET username = ?, username_key = ? WHERE user_id = ?", input.username, usernameSkeleton(input.username), target.id);
  } catch (e) {
    if (/UNIQUE/i.test(String(e))) throw new ApiError("username_taken");
    throw e;
  }
  await audit(c, "user.renamed", "user", target.id, { from: before.username, to: input.username });
  return c.json({ ok: true, username: input.username });
});

/** Reset an inappropriate avatar to one of the stock avatars. */
adminRoutes.post("/admin/users/:id/avatar", perm("users.change_avatar"), async (c) => {
  const { user } = c.get("auth");
  await rateLimit(c, "write", "admin_write", user.id);
  const target = await loadTarget(c, c.req.param("id"));
  assertCanActOn(c, target, "users.change_avatar");
  const input = await readJson(c, adminAvatarSchema);
  const before = await one<{ avatar: string }>(c.env.DB, "SELECT avatar FROM profiles WHERE user_id = ?", target.id);
  if (!before) throw new ApiError("not_found");
  await run(c.env.DB, "UPDATE profiles SET avatar = ? WHERE user_id = ?", input.avatar, target.id);
  await audit(c, "user.avatar_changed", "user", target.id, { from: before.avatar, to: input.avatar });
  return c.json({ ok: true });
});

/** Set (or reset) a player's rating in one game, e.g. after cheating or a broken match. */
adminRoutes.post("/admin/users/:id/rating", perm("users.modify_rating"), async (c) => {
  const { user } = c.get("auth");
  await rateLimit(c, "write", "admin_write", user.id);
  const target = await loadTarget(c, c.req.param("id"));
  const input = await readJson(c, adminRatingSchema);
  assertCan(c, "users.modify_rating", input.gameType);
  assertTargetRank(c, target, "users.modify_rating");
  const before = await one<{ rating: number }>(c.env.DB, "SELECT rating FROM game_ratings WHERE user_id = ? AND game_type = ?", target.id, input.gameType);
  await run(
    c.env.DB,
    "INSERT INTO game_ratings (user_id, game_type, rating, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(user_id, game_type) DO UPDATE SET rating = excluded.rating, updated_at = excluded.updated_at",
    target.id,
    input.gameType,
    input.rating,
    Date.now(),
  );
  await audit(c, "rating.set", "user", target.id, { gameType: input.gameType, from: before?.rating ?? null, to: input.rating });
  return c.json({ ok: true });
});

// ───────────────────────────── matches & games ─────────────────────────────

// GET /admin/matches (filters), voids, statistics, announcements, history and exports.
registerAdminTools(adminRoutes);
// Staff & Permissions: roles, assignments, grants, approvals, notes, activity.
registerStaffRoutes(adminRoutes);
registerVoiceAdmin(adminRoutes);

adminRoutes.get("/admin/games", staffGuard, async (c) => {
  await rateLimit(c, "read", "admin", c.get("auth").user.id);
  const [games, active] = await c.env.DB.batch([
    stmt(c.env.DB, "SELECT id, family, enabled FROM game_types ORDER BY rowid"),
    stmt(c.env.DB, "SELECT game_type, COUNT(*) AS n FROM rooms WHERE phase IN ('waiting', 'playing') GROUP BY game_type"),
  ]);
  const activeRooms = new Map((active!.results as Array<{ game_type: string; n: number }>).map((r) => [r.game_type, r.n]));
  return c.json({
    items: (games!.results as Array<{ id: string; family: string; enabled: number }>).map((g) => ({ id: g.id, family: g.family, enabled: g.enabled === 1, activeRooms: activeRooms.get(g.id) ?? 0 })),
  });
});

/** Switch a game off (no new tables; running tables finish normally) or back on. */
adminRoutes.put("/admin/games/:id", perm("games.toggle"), async (c) => {
  const { user } = c.get("auth");
  await rateLimit(c, "write", "admin_write", user.id);
  const id = c.req.param("id");
  if (!isGameType(id)) throw new ApiError("not_found");
  assertCan(c, "games.toggle", id);
  const input = await readJson(c, adminGameToggleSchema);
  const res = await run(c.env.DB, "UPDATE game_types SET enabled = ? WHERE id = ?", input.enabled ? 1 : 0, id);
  if (res.meta.changes !== 1) throw new ApiError("not_found");
  await audit(c, input.enabled ? "game.enabled" : "game.disabled", "game", id);
  return c.json({ ok: true });
});

// ───────────────────────────── realtime monitoring ─────────────────────────────

adminRoutes.get("/admin/online", perm("rooms.view_active"), async (c) => {
  await rateLimit(c, "read", "admin", c.get("auth").user.id);
  const online = await lobbyStub(c.env).listOnline(500);
  const users = await publicUsers(c.env.DB, online.map((o) => o.userId));
  return c.json({ items: online.filter((o) => users.has(o.userId)).map((o) => ({ user: users.get(o.userId), status: o.status, roomId: o.roomId, gameType: o.gameType })) });
});

adminRoutes.get("/admin/rooms", perm("rooms.view_active"), async (c) => {
  await rateLimit(c, "read", "admin", c.get("auth").user.id);
  const games = gameFilter(c, "rooms.view_active");
  const rows = await all<{ id: string; game_type: string; name: string; visibility: string; host_id: string; players: number; max_players: number; phase: string; stage: string | null; updated_at: number }>(
    c.env.DB,
    "SELECT id, game_type, name, visibility, host_id, players, max_players, phase, stage, updated_at FROM rooms WHERE phase IN ('waiting', 'playing') AND (? IS NULL OR game_type IN (SELECT value FROM json_each(?))) ORDER BY updated_at DESC LIMIT 100",
    games,
    games,
  );
  return c.json({ items: rows });
});

async function roomGame(c: Ctx, roomId: string): Promise<string> {
  if (!/^r_[A-Za-z0-9]{16,32}$/.test(roomId)) throw new ApiError("not_found");
  const row = await one<{ game_type: string }>(c.env.DB, "SELECT game_type FROM rooms WHERE id = ?", roomId);
  if (!row) throw new ApiError("not_found");
  return row.game_type;
}

adminRoutes.post("/admin/rooms/:id/kick", perm("rooms.kick_players"), async (c) => {
  await rateLimit(c, "write", "admin_write", c.get("auth").user.id);
  const roomId = c.req.param("id");
  assertCan(c, "rooms.kick_players", await roomGame(c, roomId));
  const input = await readJson(c, adminKickSchema);
  const target = await loadTarget(c, input.userId);
  assertTargetRank(c, target, "rooms.kick_players");
  const res = await c.env.ROOM.get(c.env.ROOM.idFromName(roomId)).adminKick(input.userId);
  if (!res.ok) throw new ApiError(res.error);
  await audit(c, "room.kick", "room", roomId, { userId: input.userId, reason: input.reason });
  return c.json({ ok: true });
});

adminRoutes.post("/admin/rooms/:id/close", perm("rooms.close"), async (c) => {
  await rateLimit(c, "write", "admin_write", c.get("auth").user.id);
  const roomId = c.req.param("id");
  assertCan(c, "rooms.close", await roomGame(c, roomId));
  const res = await c.env.ROOM.get(c.env.ROOM.idFromName(roomId)).adminClose();
  if (!res.ok) throw new ApiError(res.error);
  await audit(c, "room.close", "room", roomId);
  return c.json({ ok: true });
});

// ───────────────────────────── reports & integrity ─────────────────────────────

/** Game of a report (through its room); null for reports outside a room (profile, lobby chat). */
const REPORT_GAME = "(SELECT rm.game_type FROM rooms rm WHERE rm.id = reports.room_id)";

adminRoutes.get("/admin/reports", perm("reports.view"), async (c) => {
  await rateLimit(c, "read", "admin", c.get("auth").user.id);
  const q = query(c);
  const status = q["status"] === "closed" ? "closed" : "open";
  const mine = q["assigned"] === "me" ? c.get("auth").user.id : null;
  // Game-scoped staff see only reports from rooms of their games.
  const games = gameFilter(c, "reports.view");
  const rows = await all<{ id: string; reporter_id: string | null; target_id: string | null; room_id: string | null; message_snapshot: string | null; reason: string; details: string | null; status: string; created_at: number; note: string | null; assigned_to: string | null; game_type: string | null }>(
    c.env.DB,
    `SELECT id, reporter_id, target_id, room_id, message_snapshot, reason, details, status, created_at, note, assigned_to, ${REPORT_GAME} AS game_type FROM reports
     WHERE ((? = 'open' AND status = 'open') OR (? = 'closed' AND status <> 'open'))
       AND (? IS NULL OR ${REPORT_GAME} IN (SELECT value FROM json_each(?)))
       AND (? IS NULL OR assigned_to = ?)
     ORDER BY created_at DESC LIMIT 100`,
    status,
    status,
    games,
    games,
    mine,
    mine,
  );
  const users = await publicUsers(c.env.DB, rows.flatMap((r) => [r.reporter_id, r.target_id, r.assigned_to]).filter((x): x is string => Boolean(x)));
  return c.json({
    items: rows.map((r) => ({
      ...r,
      reporter: r.reporter_id ? (users.get(r.reporter_id) ?? null) : null,
      target: r.target_id ? (users.get(r.target_id) ?? null) : null,
      assignee: r.assigned_to ? (users.get(r.assigned_to) ?? null) : null,
    })),
  });
});

async function reportGame(c: Ctx, id: string): Promise<string | null> {
  if (!/^rp_[A-Za-z0-9]{16,32}$/.test(id)) throw new ApiError("not_found");
  const row = await one<{ game_type: string | null }>(c.env.DB, `SELECT ${REPORT_GAME} AS game_type FROM reports WHERE id = ?`, id);
  if (!row) throw new ApiError("not_found");
  return row.game_type;
}

adminRoutes.post("/admin/reports/:id/resolve", perm("reports.resolve"), async (c) => {
  const { user } = c.get("auth");
  await rateLimit(c, "write", "admin_write", user.id);
  const id = c.req.param("id");
  assertCan(c, "reports.resolve", await reportGame(c, id));
  const input = await readJson(c, adminResolveSchema);
  const res = await run(c.env.DB, "UPDATE reports SET status = ?, resolved_by = ?, resolved_at = ?, note = ? WHERE id = ? AND status = 'open'", input.resolution, user.id, Date.now(), input.note, id);
  if (res.meta.changes !== 1) throw new ApiError("not_found");
  await audit(c, "report.resolved", "report", id, { resolution: input.resolution });
  return c.json({ ok: true });
});

/** Hand an open report to a staff member who can view reports of that game (null = unassign). */
adminRoutes.post("/admin/reports/:id/assign", perm("reports.assign"), async (c) => {
  const { user } = c.get("auth");
  await rateLimit(c, "write", "admin_write", user.id);
  const id = c.req.param("id");
  const game = await reportGame(c, id);
  assertCan(c, "reports.assign", game);
  const input = await readJson(c, adminReportAssignSchema);
  if (input.userId) {
    const assignee = await loadStaffAccess(c.env.DB, input.userId);
    if (!assignee.can("reports.view", game)) throw new ApiError("validation_failed", { userId: "cannot_view_report" });
  }
  const res = await run(c.env.DB, "UPDATE reports SET assigned_to = ? WHERE id = ? AND status = 'open'", input.userId, id);
  if (res.meta.changes !== 1) throw new ApiError("not_found");
  await audit(c, "report.assigned", "report", id, { to: input.userId });
  return c.json({ ok: true });
});

adminRoutes.get("/admin/integrity", staffGuard, async (c) => {
  await rateLimit(c, "read", "admin", c.get("auth").user.id);
  assertCan(c, "matches.view_game_events");
  const rows = await all<{ id: string; match_id: string | null; user_id: string | null; kind: string; details_json: string; status: string; created_at: number }>(
    c.env.DB,
    "SELECT id, match_id, user_id, kind, details_json, status, created_at FROM integrity_flags ORDER BY (status = 'open') DESC, created_at DESC LIMIT 100",
  );
  const users = await publicUsers(c.env.DB, rows.map((r) => r.user_id).filter((x): x is string => Boolean(x)));
  return c.json({ items: rows.map((r) => ({ ...r, details: JSON.parse(r.details_json), user: r.user_id ? (users.get(r.user_id) ?? null) : null })) });
});

adminRoutes.post("/admin/integrity/:id/resolve", staffGuard, async (c) => {
  const { user } = c.get("auth");
  await rateLimit(c, "write", "admin_write", user.id);
  assertCan(c, "reports.resolve");
  const id = c.req.param("id");
  if (!/^if_[A-Za-z0-9]{16,32}$/.test(id)) throw new ApiError("not_found");
  const input = await readJson(c, adminResolveSchema);
  const res = await run(c.env.DB, "UPDATE integrity_flags SET status = ?, resolved_by = ?, resolved_at = ?, note = ? WHERE id = ? AND status = 'open'", input.resolution, user.id, Date.now(), input.note, id);
  if (res.meta.changes !== 1) throw new ApiError("not_found");
  await audit(c, "integrity.resolved", "integrity_flag", id, { resolution: input.resolution });
  return c.json({ ok: true });
});

// ───────────────────────────── audit & security events ─────────────────────────────

adminRoutes.get("/admin/audit", perm("audit.view"), async (c) => {
  await rateLimit(c, "read", "admin", c.get("auth").user.id);
  const q = query(c);
  const before = Number.parseInt(q["before"] ?? "0", 10);
  const b = Number.isFinite(before) && before > 0 ? before : 0;
  const actor = q["actor"] && /^u_[A-Za-z0-9]{16,32}$/.test(q["actor"]) ? q["actor"] : null;
  const prefix = q["action"] && /^[a-z_]{2,30}$/.test(q["action"]) ? `${q["action"]}.` : null;
  const rows = await all<{ id: number; ts: number; actor_id: string; action: string; target_type: string | null; target_id: string | null; details_json: string; hash: string }>(
    c.env.DB,
    "SELECT id, ts, actor_id, action, target_type, target_id, details_json, hash FROM admin_audit_logs WHERE (? = 0 OR id < ?) AND (? IS NULL OR actor_id = ?) AND (? IS NULL OR substr(action, 1, length(?)) = ?) ORDER BY id DESC LIMIT 100",
    b,
    b,
    actor,
    actor,
    prefix,
    prefix,
    prefix,
  );
  return c.json({ items: rows.map((r) => ({ ...r, details: JSON.parse(r.details_json) })) });
});

adminRoutes.get("/admin/audit/verify", perm("audit.view"), async (c) => {
  const from = Number.parseInt(query(c)["from"] ?? "0", 10);
  const fromId = Number.isSafeInteger(from) && from > 0 ? from : 0;
  // Starting a check is limited; the follow-up pages of the same check are ordinary reads.
  await rateLimit(c, fromId === 0 ? "auth" : "read", "audit_verify", c.get("auth").user.id);
  return c.json(await verifyAuditChain(c.env, fromId));
});

adminRoutes.get("/admin/security-events", perm("security.view_events"), async (c) => {
  await rateLimit(c, "read", "admin", c.get("auth").user.id);
  const kind = query(c)["kind"];
  const safeKind = kind && /^[a-z_.]{3,40}$/.test(kind) ? kind : null;
  const rows = await all<{ id: number; ts: number; kind: string; user_id: string | null; country: string | null; details_json: string }>(
    c.env.DB,
    "SELECT id, ts, kind, user_id, country, details_json FROM security_events WHERE (? IS NULL OR kind = ?) ORDER BY id DESC LIMIT 100",
    safeKind,
    safeKind,
  );
  return c.json({ items: rows.map((r) => ({ ...r, details: JSON.parse(r.details_json) })) });
});

// ───────────────────────────── settings ─────────────────────────────

/** Which permission each platform setting needs (settings.global covers every one). */
const SETTING_PERMISSION: Record<(typeof PLATFORM_SETTING_KEYS)[number], Permission> = {
  registrationOpen: "settings.registration",
  guestAccess: "settings.registration",
  roomCreationOpen: "settings.room_creation",
  maxRoomsPerUser: "settings.room_creation",
  maintenanceMessage: "settings.maintenance",
  announcement: "announcements.manage",
};

adminRoutes.get("/admin/settings", staffGuard, async (c) => {
  await rateLimit(c, "read", "admin", c.get("auth").user.id);
  const access = staffAccess(c);
  const editable = PLATFORM_SETTING_KEYS.filter((k) => access.can(SETTING_PERMISSION[k]) || access.can("settings.global"));
  if (editable.length === 0) throw new ApiError("forbidden");
  return c.json({ settings: await getSettings(c.env, true), editable });
});

adminRoutes.put("/admin/settings", staffGuard, async (c) => {
  const { user } = c.get("auth");
  await rateLimit(c, "write", "admin_write", user.id);
  assertRecentStaffProof(c);
  const input = await readJson(c, adminSettingsSchema);
  const before = await getSettings(c.env, true);
  const access = staffAccess(c);
  // Only the settings that actually change are checked and written.
  const changed = PLATFORM_SETTING_KEYS.filter((k) => JSON.stringify(input[k]) !== JSON.stringify(before[k]));
  for (const k of changed) if (!access.can("settings.global")) assertCan(c, SETTING_PERMISSION[k]);
  const now = Date.now();
  if (changed.length) {
    await c.env.DB.batch(
      changed.map((key) =>
        stmt(
          c.env.DB,
          "INSERT INTO platform_settings (key, value_json, updated_by, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_by = excluded.updated_by, updated_at = excluded.updated_at",
          key,
          JSON.stringify(input[key]),
          user.id,
          now,
        ),
      ),
    );
    invalidateSettings();
    await audit(c, "settings.updated", "settings", null, { changed, before, after: input });
  }
  return c.json({ settings: input });
});
