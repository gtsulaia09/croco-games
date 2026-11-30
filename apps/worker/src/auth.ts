import type { MiddlewareHandler } from "hono";
import { isGuestToken, isIdentityVerified, randomId, TokenVerificationError, verifyFirebaseIdToken } from "@croco/security";
import { LIMITS } from "@croco/shared";
import { appendAudit, securityEvent } from "./audit";
import { one, run, stmt } from "./db";
import type { AppEnv, AuthState, Ctx, Role, SessionRow, UserRow } from "./http/context";
import { ApiError } from "./http/errors";
import { getSettings } from "./settings";
import { syncStaffTier } from "./staff/access";

/** D1 provider column value (its CHECK predates guests; see migration 0006). */
function storedProvider(provider: string): string {
  return provider === "anonymous" ? "password" : provider;
}

const USER_SELECT = `SELECT u.id, u.firebase_uid, u.email, u.sign_in_provider, u.is_guest, u.status, u.suspended_until,
  u.sessions_valid_after, u.created_at, u.last_seen_at, p.username, p.avatar, p.locale, p.show_online,
  p.created_at AS profile_created_at
  FROM users u LEFT JOIN profiles p ON p.user_id = u.id WHERE u.firebase_uid = ?`;

const LAST_SEEN_WRITE_INTERVAL_MS = 5 * 60_000;

/** Coarse, non-identifying device label (no raw User-Agent is stored). */
export function deviceLabel(ua: string | null): string {
  if (!ua) return "Unknown";
  const browser = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "Other";
  return `${browser} · ${os}`;
}

function bearer(c: Ctx): string {
  const header = c.req.header("Authorization") ?? "";
  const m = /^Bearer ([A-Za-z0-9._-]{20,4096})$/.exec(header);
  if (!m) throw new ApiError("unauthenticated");
  return m[1]!;
}

/**
 * Trusted Owner bootstrap: the configured Firebase UID with the configured, verified email becomes
 * the Owner, once, and only while no Owner exists. Nothing else can create an Owner.
 */
async function maybeBootstrapOwner(c: Ctx, state: AuthState): Promise<void> {
  const admin = c.get("config").admin;
  if (!admin.enabled || state.guest || state.token.uid !== admin.firebaseUid) return;
  if (!state.token.emailVerified || (state.token.email ?? "").toLowerCase() !== admin.bootstrapEmail) {
    await securityEvent(c.env, "admin.bootstrap_rejected", { userId: state.user.id, ipHash: c.get("ipHash"), details: { reason: "email_mismatch_or_unverified" } });
    return;
  }
  const owner = await one<{ user_id: string }>(c.env.DB, "SELECT user_id FROM staff_assignments WHERE role_id = 'owner' AND revoked_at IS NULL");
  if (owner) {
    if (owner.user_id !== state.user.id) {
      await securityEvent(c.env, "admin.bootstrap_rejected", { userId: state.user.id, ipHash: c.get("ipHash"), details: { reason: "owner_exists" } });
    }
    return;
  }
  const now = Date.now();
  // The partial unique index (one active owner) makes concurrent bootstraps safe.
  const res = await run(c.env.DB, "INSERT OR IGNORE INTO staff_assignments (id, user_id, role_id, granted_by, granted_at) VALUES (?, ?, 'owner', 'bootstrap', ?)", randomId("sa"), state.user.id, now);
  if (res.meta.changes === 1) {
    await run(c.env.DB, "INSERT OR IGNORE INTO roles (user_id, role, granted_by, granted_at) VALUES (?, 'admin', 'bootstrap', ?)", state.user.id, now);
    state.roles.add("admin");
    await appendAudit(c.env, { actorId: state.user.id, action: "admin.bootstrap", targetType: "user", targetId: state.user.id, details: { role: "owner" }, ipHash: c.get("ipHash") });
    await securityEvent(c.env, "privilege.granted", { userId: state.user.id, details: { role: "owner", via: "bootstrap" } });
  }
}

/**
 * Verifies the Firebase ID token, provisions the internal user record, enforces account status,
 * application-level session revocation and records the session (device) for visibility.
 */
export const authenticate: MiddlewareHandler<AppEnv> = async (c, next) => {
  const config = c.get("config");
  const raw = bearer(c);
  let token;
  try {
    token = await verifyFirebaseIdToken(raw, { projectId: config.projectId });
  } catch (e) {
    if (e instanceof TokenVerificationError) {
      c.executionCtx.waitUntil(securityEvent(c.env, "auth.invalid_token", { ipHash: c.get("ipHash"), details: { code: e.code } }));
      throw new ApiError(e.code === "expired" ? "token_expired" : "unauthenticated");
    }
    throw e;
  }

  const now = Date.now();
  const guest = isGuestToken(token);
  if (guest && !(await getSettings(c.env)).guestAccess) throw new ApiError("guest_access_closed");
  const [userRes, sessionRes, rolesRes] = await c.env.DB.batch([
    stmt(c.env.DB, USER_SELECT, token.uid),
    stmt(c.env.DB, "SELECT s.id, s.user_id, s.auth_time, s.last_seen_at, s.revoked_at, s.country FROM user_sessions s JOIN users u ON u.id = s.user_id WHERE u.firebase_uid = ? AND s.auth_time = ?", token.uid, token.authTime),
    stmt(c.env.DB, "SELECT r.role FROM roles r JOIN users u ON u.id = r.user_id WHERE u.firebase_uid = ?", token.uid),
  ]);
  let user = (userRes!.results[0] as UserRow | undefined) ?? null;
  let session = (sessionRes!.results[0] as SessionRow | undefined) ?? null;
  const roles = new Set<Role>((rolesRes!.results as Array<{ role: Role }>).map((r) => r.role));

  if (!user) {
    await run(
      c.env.DB,
      "INSERT OR IGNORE INTO users (id, firebase_uid, email, sign_in_provider, is_guest, status, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?, 'active', ?, ?)",
      randomId("u"),
      token.uid,
      guest ? null : token.email,
      storedProvider(token.signInProvider),
      guest ? 1 : 0,
      now,
      now,
    );
    user = await one<UserRow>(c.env.DB, USER_SELECT, token.uid);
    if (!user) throw new ApiError("internal_error");
  } else if (user.is_guest === 1 && !guest) {
    // The guest linked Google / Facebook / email to the same Firebase uid: it is a full account now.
    await run(c.env.DB, "UPDATE users SET is_guest = 0, sign_in_provider = ?, email = ? WHERE id = ? AND is_guest = 1", token.signInProvider, token.email, user.id);
    user.is_guest = 0;
    user.sign_in_provider = token.signInProvider;
    user.email = token.email;
    c.executionCtx.waitUntil(securityEvent(c.env, "guest.upgraded", { userId: user.id, ipHash: c.get("ipHash"), details: { provider: token.signInProvider } }));
  }

  if (user.status === "deleted") throw new ApiError("unauthenticated");
  if (user.status === "suspended") {
    if (user.suspended_until !== null && user.suspended_until <= now) {
      await run(c.env.DB, "UPDATE users SET status = 'active', suspended_until = NULL, suspension_reason = NULL WHERE id = ?", user.id);
      user.status = "active";
    } else {
      throw new ApiError("account_suspended", user.suspended_until ? { until: String(user.suspended_until) } : undefined);
    }
  }

  // Application-level revocation ("log out everywhere", admin revocation, privilege changes).
  if (token.authTime < user.sessions_valid_after) throw new ApiError("session_revoked");
  if (session?.revoked_at) throw new ApiError("session_revoked");

  const country = c.get("country");
  if (!session) {
    const id = randomId("s");
    await run(
      c.env.DB,
      "INSERT OR IGNORE INTO user_sessions (id, user_id, auth_time, provider, device, country, ip_hash, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      id,
      user.id,
      token.authTime,
      token.signInProvider,
      deviceLabel(c.req.header("User-Agent") ?? null),
      country,
      c.get("ipHash"),
      now,
      now,
    );
    session = { id, user_id: user.id, auth_time: token.authTime, last_seen_at: now, revoked_at: null, country };
    // Suspicious login signal: a new session from a country never seen for this account.
    const seen = country
      ? await one<{ n: number }>(c.env.DB, "SELECT COUNT(*) AS n FROM user_sessions WHERE user_id = ? AND country = ? AND id <> ?", user.id, country, id)
      : null;
    const priorSessions = await one<{ n: number }>(c.env.DB, "SELECT COUNT(*) AS n FROM user_sessions WHERE user_id = ? AND id <> ?", user.id, id);
    c.executionCtx.waitUntil(
      securityEvent(c.env, seen && seen.n === 0 && (priorSessions?.n ?? 0) > 0 ? "login.new_country" : "login.new_session", {
        userId: user.id,
        ipHash: c.get("ipHash"),
        country,
        details: { provider: token.signInProvider },
      }),
    );
  } else if (now - session.last_seen_at > LAST_SEEN_WRITE_INTERVAL_MS) {
    c.executionCtx.waitUntil(
      c.env.DB.batch([
        stmt(c.env.DB, "UPDATE user_sessions SET last_seen_at = ? WHERE id = ?", now, session.id),
        stmt(c.env.DB, "UPDATE users SET last_seen_at = ? WHERE id = ?", now, user.id),
      ]),
    );
  }

  // A guest can never act as staff, even if a stale role row exists for this uid.
  if (guest) roles.clear();
  else if (roles.size > 0) {
    // Staff tier is derived from live RBAC assignments: expired or revoked access drops it here.
    const tier = await syncStaffTier(c.env.DB, user.id);
    roles.clear();
    if (tier) roles.add(tier);
  }
  const state: AuthState = { token, user, session, roles, identityVerified: isIdentityVerified(token), guest };
  await maybeBootstrapOwner(c, state);
  c.set("auth", state);
  await next();
};

export const requireProfile: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (!c.get("auth").user.username) throw new ApiError("profile_required");
  await next();
};

/** Social writes need a verified identity (provider-verified or verified email); guests are refused. */
export const requireVerified: MiddlewareHandler<AppEnv> = async (c, next) => {
  const auth = c.get("auth");
  if (auth.guest) throw new ApiError("guest_restricted");
  if (!auth.identityVerified) throw new ApiError("email_not_verified");
  await next();
};

/** Playing (create / join a room): a verified identity, or a guest while guest access is on. */
export const requirePlayer: MiddlewareHandler<AppEnv> = async (c, next) => {
  const auth = c.get("auth");
  if (!auth.guest && !auth.identityVerified) throw new ApiError("email_not_verified");
  await next();
};

export function assertRecentAuth(c: Ctx): void {
  const auth = c.get("auth");
  if (Date.now() - auth.token.authTime * 1000 > LIMITS.admin.recentAuthMs) throw new ApiError("recent_auth_required");
}
