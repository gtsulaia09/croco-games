/**
 * Administrator MFA: TOTP enrollment, step-up verification (short-lived step-up tokens), lock and
 * recovery codes. Staff routes that need a recent second factor check it via `assertRecentStaffProof`.
 */
import type { Hono } from "hono";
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
} from "@corpo/security";
import { LIMITS, recoveryCodeSchema, totpCodeSchema } from "@corpo/shared";
import { assertRecentAuth } from "../auth";
import { securityEvent } from "../audit";
import { assertRecentStaffProof, audit, staffGuard } from "./common";
import { one, run, stmt } from "../db";
import type { AppEnv, Ctx } from "../http/context";
import { readJson } from "../http/app";
import { ApiError } from "../http/errors";
import { rateLimit } from "../http/ratelimit";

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

export function registerMfaRoutes(app: Hono<AppEnv>): void {
  // ───────────────────────────── MFA ─────────────────────────────

  app.get("/admin/mfa/status", async (c) => {
    assertStaffRole(c);
    const row = await one<{ enrolled_at: number | null }>(c.env.DB, "SELECT enrolled_at FROM admin_mfa WHERE user_id = ?", c.get("auth").user.id);
    return c.json({ enrolled: Boolean(row?.enrolled_at), pending: Boolean(row && !row.enrolled_at) });
  });

  app.post("/admin/mfa/enroll/start", async (c) => {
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
    return c.json({ otpauthUri: totpKeyUri("Corpo Games", user.username ?? user.id, secret), secret: totpSecretBase32(secret) });
  });

  app.post("/admin/mfa/enroll/confirm", async (c) => {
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

  app.post("/admin/mfa/verify", async (c) => {
    assertStaffRole(c);
    const { user } = c.get("auth");
    await rateLimit(c, "auth", "mfa_verify", user.id);
    const { code } = await readJson(c, totpCodeSchema);
    await checkTotp(c, code, true);
    await audit(c, "mfa.step_up", "user", user.id);
    return c.json(await issueStepUp(c));
  });

  /** "Lock panel": ends this step-up session on the server, so the token is useless even if copied. */
  app.post("/admin/mfa/lock", async (c) => {
    const { user } = c.get("auth");
    const token = c.req.header("X-Admin-Step-Up");
    if (token && /^[A-Za-z0-9_-]{40,64}$/.test(token)) {
      await run(c.env.DB, "DELETE FROM admin_step_up WHERE token_hash = ? AND user_id = ?", await sha256Hex(token), user.id);
    }
    return c.json({ ok: true });
  });

  app.post("/admin/mfa/recover", async (c) => {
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

  app.post("/admin/mfa/recovery-codes/regenerate", staffGuard, async (c) => {
    await rateLimit(c, "auth", "mfa_regenerate", c.get("auth").user.id);
    assertRecentStaffProof(c);
    const codes = generateRecoveryCodes(LIMITS.admin.recoveryCodes);
    await storeRecoveryCodes(c, codes);
    await audit(c, "mfa.recovery_codes_regenerated", "user", c.get("auth").user.id);
    return c.json({ recoveryCodes: codes });
  });
}
