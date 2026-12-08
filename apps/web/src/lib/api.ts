import type { ErrorCode } from "@corpo/shared/client";
import { config } from "./config";
import { getIdToken } from "./firebase";

export class ApiError extends Error {
  constructor(
    readonly code: ErrorCode | "network" | "read_only_mode",
    readonly status: number,
    readonly fields?: Record<string, string>,
  ) {
    super(code);
  }
}

/**
 * Admin step-up token. Kept in sessionStorage (this tab only, gone when the tab closes) so a page
 * refresh does not ask for the authenticator again, but it never outlives the browser session on a
 * shared computer. It is useless on its own: the server also needs this user's Firebase session from
 * the same sign-in, and it expires after LIMITS.admin.stepUpTtlMs. Cleared by "Lock panel",
 * sign-out, or any step_up_required answer.
 */
const STEP_UP_KEY = "corpo.adminStepUp";
try {
  // Older builds kept it in localStorage: remove that copy.
  localStorage.removeItem(STEP_UP_KEY);
} catch {
  // Storage blocked.
}
let stepUpToken: { token: string; expiresAt: number } | null = readStoredStepUp();
function readStoredStepUp(): { token: string; expiresAt: number } | null {
  try {
    const v = JSON.parse(sessionStorage.getItem(STEP_UP_KEY) ?? "null") as { token?: unknown; expiresAt?: unknown } | null;
    if (v && typeof v.token === "string" && typeof v.expiresAt === "number" && v.expiresAt > Date.now()) return { token: v.token, expiresAt: v.expiresAt };
  } catch {
    // Storage blocked or damaged: start locked.
  }
  return null;
}
export function setStepUp(token: string, expiresAt: number): void {
  stepUpToken = { token, expiresAt };
  try {
    sessionStorage.setItem(STEP_UP_KEY, JSON.stringify(stepUpToken));
  } catch {
    // Private mode: the token still works until the page is closed.
  }
}
export function clearStepUp(): void {
  stepUpToken = null;
  try {
    sessionStorage.removeItem(STEP_UP_KEY);
  } catch {
    // Nothing stored.
  }
}
export function hasStepUp(): boolean {
  return Boolean(stepUpToken && stepUpToken.expiresAt > Date.now() + 5_000);
}

/**
 * Firebase refuses to issue a token for an account it no longer accepts (deleted, disabled, or a
 * refresh token that was revoked). That sign-in cannot recover, so it is reported as
 * "unauthenticated", which signs the browser out. Firebase's own network failures stay "network".
 */
function isDeadFirebaseSession(e: unknown): boolean {
  const code = typeof e === "object" && e !== null && "code" in e ? (e as { code: unknown }).code : null;
  return typeof code === "string" && code.startsWith("auth/") && code !== "auth/network-request-failed";
}

async function send(method: string, path: string, body: unknown, forceRefresh: boolean): Promise<Response> {
  let token: string | null;
  try {
    token = await getIdToken(forceRefresh);
  } catch (e) {
    if (isDeadFirebaseSession(e)) throw new ApiError("unauthenticated", 401);
    throw e;
  }
  const headers: Record<string, string> = {};
  if (token) headers["Authorization"] = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (stepUpToken && path.startsWith("/api/admin/")) headers["X-Admin-Step-Up"] = stepUpToken.token;
  return fetch(config.apiBase + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: "omit",
    referrerPolicy: "strict-origin-when-cross-origin",
  });
}

/**
 * Admin "Read-only" working mode: the panel refuses its own changes (authenticator / lock calls
 * still work). This is a convenience for staff, not a security control — the server enforces
 * permissions on every request regardless of the mode.
 */
let adminReadOnly = false;
export function setAdminReadOnly(on: boolean): void {
  adminReadOnly = on;
}

export async function api<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  if (adminReadOnly && method !== "GET" && path.startsWith("/api/admin/") && !path.startsWith("/api/admin/mfa/")) throw new ApiError("read_only_mode", 0);
  let res: Response;
  try {
    res = await send(method, path, body, false);
    if (res.status === 401) {
      const peek = (await res.clone().json().catch(() => null)) as { error?: { code?: string } } | null;
      if (peek?.error?.code === "token_expired") res = await send(method, path, body, true);
    }
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError("network", 0);
  }
  const text = await res.text();
  const data = text ? (JSON.parse(text) as unknown) : null;
  if (!res.ok) {
    const err = (data as { error?: { code?: ErrorCode; fields?: Record<string, string> } } | null)?.error;
    throw new ApiError(err?.code ?? "internal_error", res.status, err?.fields);
  }
  return data as T;
}

export const get = <T>(path: string) => api<T>("GET", path);
export const post = <T>(path: string, body: unknown = {}) => api<T>("POST", path, body);
