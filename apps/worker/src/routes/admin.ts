/**
 * Admin API (/api/admin/*). Every route requires an authenticated, profiled user; each one then
 * checks its own staff permission (`staffGuard` / `perm`, see `admin/common.ts`). The routes
 * live in `admin/` by area and are registered here in one place.
 */
import { Hono } from "hono";
import { authenticate, requireProfile } from "../auth";
import { registerMfaRoutes } from "../admin/mfa";
import { registerModerationRoutes } from "../admin/moderation";
import { registerPlatformAdminRoutes } from "../admin/platform";
import { registerStaffRoutes } from "../admin/staff";
import { registerAdminTools } from "../admin/tools";
import { registerUserAdminRoutes } from "../admin/users";
import { registerVoiceAdmin } from "../admin/voice";
import type { AppEnv } from "../http/context";

export const adminRoutes = new Hono<AppEnv>();
adminRoutes.use("/admin/*", authenticate, requireProfile);

// MFA enrollment and step-up (the second factor other staff routes ask for).
registerMfaRoutes(adminRoutes);
// Player accounts: search, suspension, sessions, profile, chat mute, name, avatar, rating.
registerUserAdminRoutes(adminRoutes);
// Matches (filters, voids), statistics, announcements, player history and CSV exports.
registerAdminTools(adminRoutes);
// Staff & permissions: roles, assignments, grants, approvals, notes, activity.
registerStaffRoutes(adminRoutes);
// Voice chat budget and switches.
registerVoiceAdmin(adminRoutes);
// Live moderation: online players, rooms, reports, integrity flags.
registerModerationRoutes(adminRoutes);
// Overview, game availability, audit log, security events, platform settings.
registerPlatformAdminRoutes(adminRoutes);
