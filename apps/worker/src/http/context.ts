import type { Context } from "hono";
import type { VerifiedFirebaseToken } from "@croco/security";
import type { StaffAccess } from "@croco/shared";
import type { AppConfig, Env } from "../env";

export type Role = "admin" | "moderator";

export interface UserRow {
  id: string;
  firebase_uid: string;
  email: string | null;
  sign_in_provider: string;
  /** 1 = guest (Firebase anonymous) account. */
  is_guest: number;
  status: "active" | "suspended" | "deleted";
  suspended_until: number | null;
  sessions_valid_after: number;
  created_at: number;
  last_seen_at: number;
  username: string | null;
  avatar: string | null;
  locale: "ka" | "en" | null;
  show_online: number | null;
  profile_created_at: number | null;
}

export interface SessionRow {
  id: string;
  user_id: string;
  auth_time: number;
  last_seen_at: number;
  revoked_at: number | null;
  country: string | null;
}

export interface AuthState {
  token: VerifiedFirebaseToken;
  user: UserRow;
  session: SessionRow;
  roles: Set<Role>;
  identityVerified: boolean;
  /** Guest session (Firebase anonymous auth): may play, never staff, no social writes. */
  guest: boolean;
}

export interface Variables {
  requestId: string;
  config: AppConfig;
  ip: string;
  ipHash: string;
  country: string | null;
  auth: AuthState;
  /** When the admin step-up token on this request was issued (set by requireStaff). */
  stepUpIssuedAt?: number;
  /** Resolved staff permissions (set by the admin staff guard). */
  staff?: StaffAccess;
  /** How long fresh proof ("Elevated mode") lasts, from staff_config. */
  freshWindowMs?: number;
}

export type AppEnv = { Bindings: Env; Variables: Variables };
export type Ctx = Context<AppEnv>;
