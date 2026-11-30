/**
 * Staff permission catalog (RBAC). The single source of truth for the Worker's authorization checks
 * and the admin panel's Permission Manager. Browser-safe: constants and pure helpers only.
 *
 * Rules (enforced server-side in apps/worker/src/staff/*):
 *  - Default deny: a staff member holds only what an active role assignment or grant gives.
 *  - Permissions are additive across roles; an individual "deny" grant removes one permission
 *    without removing the role.
 *  - `ownerOnly` permissions can never be put in a role or granted: only the Owner holds them.
 *  - `elevated` permissions are administrator-level: only the Owner may hand them out
 *    (staff.manage_admins), and a staff member holding one is protected like an administrator.
 *  - `scopable` permissions can be limited to specific games.
 *  - Nobody can grant a permission they do not hold themselves, or change their own access.
 */

export const PERMISSION_GROUPS = ["players", "games", "moderation", "platform", "appearance", "owner", "chat", "voice"] as const;
export type PermissionGroup = (typeof PERMISSION_GROUPS)[number];

export interface PermissionDef {
  key: string;
  group: PermissionGroup;
  /** Only the Owner holds it; never part of a role or an individual grant. */
  ownerOnly?: boolean;
  /** Administrator-level: granting it needs staff.manage_admins (Owner). */
  elevated?: boolean;
  /** Can be restricted to specific games. */
  scopable?: boolean;
  /** Needs fresh proof (sign-in or authenticator code from the last 10 minutes) when used. */
  fresh?: boolean;
  /** The feature behind this permission is not built yet (the permission can be assigned in advance). */
  planned?: boolean;
}

const P = (key: string, group: PermissionGroup, flags: Omit<PermissionDef, "key" | "group"> = {}): PermissionDef => ({ key, group, ...flags });

export const PERMISSIONS = [
  // A. Player management
  P("users.view_email", "players", { elevated: true }),
  P("users.view_match_history", "players"),
  P("users.view_punishment_history", "players"),
  P("users.manage_internal_notes", "players"),
  P("users.change_username", "players"),
  P("users.change_avatar", "players"),
  P("users.mute", "players", { scopable: true }),
  P("users.temporary_ban", "players", { scopable: true }),
  P("users.permanent_ban", "players", { elevated: true }),
  P("users.unban", "players"),
  P("users.force_disconnect", "players", { scopable: true }),
  P("users.revoke_sessions", "players"),
  P("users.view_connection_details", "players", { elevated: true }),
  P("users.modify_rating", "players", { elevated: true, scopable: true, fresh: true }),
  // B. Game and room management
  P("rooms.view_active", "games", { scopable: true }),
  P("rooms.spectate", "games", { scopable: true }),
  P("matches.view_game_events", "games", { scopable: true }),
  P("rooms.kick_players", "games", { scopable: true }),
  P("rooms.close", "games", { scopable: true }),
  P("matches.force_terminate", "games", { scopable: true }),
  P("matches.void_finished", "games", { elevated: true, scopable: true, fresh: true }),
  P("rooms.create_advanced", "games", { scopable: true, planned: true }),
  P("games.manage_bots", "games", { scopable: true, planned: true }),
  P("games.toggle", "games", { elevated: true, scopable: true }),
  P("tournaments.create", "games", { scopable: true, planned: true }),
  P("tournaments.manage_participants", "games", { scopable: true, planned: true }),
  // C. Moderation and communication
  P("reports.view", "moderation", { scopable: true }),
  P("reports.resolve", "moderation", { scopable: true }),
  P("chat.delete_messages", "moderation", { scopable: true, planned: true }),
  P("users.warn", "moderation"),
  P("messages.direct", "moderation"),
  P("messages.room", "moderation", { scopable: true, planned: true }),
  P("messages.broadcast", "moderation", { elevated: true, fresh: true }),
  P("staff.view_moderation_history", "moderation"),
  P("staff.access_chat", "moderation", { planned: true }),
  P("reports.assign", "moderation", { scopable: true }),
  // D. Platform management
  P("analytics.view", "platform"),
  P("system.view_technical_logs", "platform", { elevated: true, planned: true }),
  P("security.view_events", "platform", { elevated: true }),
  P("audit.view", "platform", { elevated: true }),
  P("data.export_csv", "platform", { elevated: true, fresh: true }),
  P("settings.registration", "platform", { elevated: true, fresh: true }),
  P("settings.room_creation", "platform", { elevated: true, fresh: true }),
  P("settings.global", "platform", { elevated: true, fresh: true }),
  P("settings.maintenance", "platform", { elevated: true, fresh: true }),
  P("content.translations", "platform", { elevated: true, planned: true }),
  P("games.edit_rules", "platform", { elevated: true, planned: true }),
  P("announcements.manage", "platform", { elevated: true, fresh: true }),
  // E. Staff privileges and appearance
  P("staff.manage_permissions", "appearance", { ownerOnly: true }),
  P("cosmetics.avatar_frames", "appearance", { planned: true }),
  P("cosmetics.staff_badge", "appearance"),
  P("cosmetics.table_themes", "appearance", { planned: true }),
  // F. Owner and advanced administration
  P("roles.create", "owner", { ownerOnly: true }),
  P("permissions.grant", "owner", { ownerOnly: true }),
  P("staff.manage_admins", "owner", { ownerOnly: true }),
  P("staff.manage_moderators", "owner", { elevated: true, fresh: true }),
  P("staff.configure_ban_limits", "owner", { ownerOnly: true }),
  P("staff.view_activity", "owner", { elevated: true }),
  P("staff.grant_temporary_privileges", "owner", { ownerOnly: true }),
  P("staff.manage_fun_privileges", "owner", { ownerOnly: true }),
  // Additional staff privileges (room chat)
  P("chat.pin_message", "chat", { scopable: true, planned: true }),
  P("chat.winner_congratulations", "chat", { scopable: true, planned: true }),
  P("chat.mini_celebrations", "chat", { scopable: true, planned: true }),
  P("cosmetics.personal_card_collection", "appearance", { planned: true }),
  // Voice chat moderation
  P("voice.moderate", "voice", { scopable: true, planned: true }),
  P("voice.mute_players", "voice", { scopable: true, planned: true }),
  P("voice.remove_players", "voice", { scopable: true, planned: true }),
  P("voice.manage_settings", "voice", { scopable: true, planned: true }),
] as const satisfies readonly PermissionDef[];

export type Permission = (typeof PERMISSIONS)[number]["key"];
export const PERMISSION_KEYS = PERMISSIONS.map((p) => p.key) as readonly Permission[];
const BY_KEY = new Map<string, PermissionDef>(PERMISSIONS.map((p) => [p.key, p]));

export function isPermission(value: unknown): value is Permission {
  return typeof value === "string" && BY_KEY.has(value);
}
export function permissionDef(key: Permission): PermissionDef {
  return BY_KEY.get(key)!;
}
export const isOwnerOnlyPermission = (key: Permission) => BY_KEY.get(key)?.ownerOnly === true;
/** Administrator-level: owner-only permissions count as elevated too. */
export const isElevatedPermission = (key: Permission) => {
  const d = BY_KEY.get(key);
  return d?.elevated === true || d?.ownerOnly === true;
};

/** Every permission that can appear in a role or an individual grant. */
export const ASSIGNABLE_PERMISSIONS = PERMISSION_KEYS.filter((k) => !isOwnerOnlyPermission(k));

export const BUILTIN_ROLE_IDS = ["owner", "administrator", "senior_moderator", "moderator", "support", "game_operator", "analyst"] as const;
export type BuiltinRoleId = (typeof BUILTIN_ROLE_IDS)[number];

export interface BuiltinRoleTemplate {
  id: BuiltinRoleId;
  permissions: readonly Permission[];
  /** Maximum temporary suspension in days (null = no cap). */
  maxSuspendDays: number | null;
  /** Maximum chat mute in hours (null = no cap). */
  maxMuteHours: number | null;
}

const MODERATOR_PERMISSIONS: readonly Permission[] = [
  "users.view_match_history",
  "users.view_punishment_history",
  "users.manage_internal_notes",
  "users.change_username",
  "users.change_avatar",
  "users.mute",
  "users.temporary_ban",
  "users.unban",
  "users.revoke_sessions",
  "users.warn",
  "rooms.view_active",
  "rooms.spectate",
  "rooms.kick_players",
  "rooms.close",
  "matches.view_game_events",
  "matches.force_terminate",
  "reports.view",
  "reports.resolve",
  "chat.delete_messages",
  "messages.direct",
  "messages.room",
  "staff.access_chat",
  "chat.pin_message",
  "analytics.view",
  "cosmetics.staff_badge",
  "voice.moderate",
  "voice.mute_players",
  "voice.remove_players",
];

/**
 * Default role templates. They are seeded into D1 by migration 0007 and stay editable there; these
 * lists are used by tests, documentation and "reset to template" in the panel.
 */
export const BUILTIN_ROLES: readonly BuiltinRoleTemplate[] = [
  { id: "owner", permissions: PERMISSION_KEYS, maxSuspendDays: null, maxMuteHours: null },
  { id: "administrator", permissions: ASSIGNABLE_PERMISSIONS, maxSuspendDays: null, maxMuteHours: null },
  {
    id: "senior_moderator",
    permissions: [...MODERATOR_PERMISSIONS, "users.force_disconnect", "reports.assign", "staff.view_moderation_history", "chat.winner_congratulations", "chat.mini_celebrations", "voice.manage_settings", "cosmetics.avatar_frames"],
    maxSuspendDays: 30,
    maxMuteHours: 24 * 14,
  },
  { id: "moderator", permissions: MODERATOR_PERMISSIONS, maxSuspendDays: 7, maxMuteHours: 72 },
  {
    id: "support",
    permissions: ["users.view_match_history", "users.view_punishment_history", "users.manage_internal_notes", "users.change_username", "users.change_avatar", "users.revoke_sessions", "users.warn", "reports.view", "messages.direct", "staff.access_chat", "cosmetics.staff_badge"],
    maxSuspendDays: 0,
    maxMuteHours: 0,
  },
  {
    id: "game_operator",
    permissions: ["rooms.view_active", "rooms.spectate", "rooms.kick_players", "rooms.close", "matches.view_game_events", "matches.force_terminate", "rooms.create_advanced", "games.manage_bots", "tournaments.create", "tournaments.manage_participants", "messages.room", "chat.winner_congratulations", "chat.mini_celebrations", "staff.access_chat", "cosmetics.staff_badge"],
    maxSuspendDays: 0,
    maxMuteHours: 0,
  },
  {
    id: "analyst",
    permissions: ["analytics.view", "matches.view_game_events", "users.view_match_history", "rooms.view_active", "staff.access_chat"],
    maxSuspendDays: 0,
    maxMuteHours: 0,
  },
];

/** Admin-panel working modes. They only change the interface: the server always enforces permissions. */
export const ADMIN_MODES = ["read_only", "moderation", "game_operations", "elevated"] as const;
export type AdminMode = (typeof ADMIN_MODES)[number];

/** Effective access of one staff member, as returned by GET /api/admin/me/permissions. */
export interface EffectivePermissionDto {
  key: Permission;
  /** null = every game; otherwise the games this permission is limited to. */
  games: string[] | null;
  /** Earliest expiry among the grants that give it (null = permanent). */
  expiresAt: number | null;
  /** Where it comes from: role ids and/or "grant". */
  sources: string[];
}

export interface StaffAccessDto {
  isOwner: boolean;
  /** Administrator-level staff (holds an elevated permission). */
  elevated: boolean;
  permissions: EffectivePermissionDto[];
  limits: { maxSuspendDays: number | null; maxMuteHours: number | null };
  roles: Array<{ assignmentId: string; roleId: string; games: string[] | null; expiresAt: number | null }>;
}

// ───────────────────────────── access resolution (pure, unit-tested) ─────────────────────────────

export interface AssignmentInput {
  id: string;
  roleId: string;
  /** null = every game. */
  games: string[] | null;
  expiresAt: number | null;
  /** Permissions of the role (ignored for "owner", which holds everything). */
  permissions: readonly string[];
  maxSuspendDays: number | null;
  maxMuteHours: number | null;
}

export interface GrantInput {
  permission: string;
  effect: "allow" | "deny";
  games: string[] | null;
  expiresAt: number | null;
}

interface Entry {
  games: Set<string> | null;
  expiresAt: number | null;
  sources: Set<string>;
}

/** Defaults for a temporary-ban / mute permission granted individually (no role limit applies). */
const INDIVIDUAL_GRANT_LIMITS = { maxSuspendDays: 7, maxMuteHours: 72 };

export class StaffAccess {
  readonly isOwner: boolean;
  private readonly entries = new Map<Permission, Entry>();
  readonly limits: { maxSuspendDays: number | null; maxMuteHours: number | null };
  readonly assignments: AssignmentInput[];

  constructor(assignments: AssignmentInput[], grants: GrantInput[], now: number) {
    const live = <T extends { expiresAt: number | null }>(x: T) => x.expiresAt === null || x.expiresAt > now;
    this.assignments = assignments.filter(live);
    this.isOwner = this.assignments.some((a) => a.roleId === "owner");
    const add = (key: Permission, games: string[] | null, expiresAt: number | null, source: string) => {
      const cur = this.entries.get(key);
      if (!cur) {
        this.entries.set(key, { games: games ? new Set(games) : null, expiresAt, sources: new Set([source]) });
        return;
      }
      cur.sources.add(source);
      if (cur.games !== null) cur.games = games === null ? null : new Set([...cur.games, ...games]);
      // The permission lasts as long as its longest-lived source.
      cur.expiresAt = cur.expiresAt === null || expiresAt === null ? null : Math.max(cur.expiresAt, expiresAt);
    };

    if (this.isOwner) {
      for (const key of PERMISSION_KEYS) add(key, null, null, "owner");
    }
    for (const a of this.assignments) {
      if (a.roleId === "owner") continue;
      for (const p of a.permissions) {
        if (!isPermission(p) || isOwnerOnlyPermission(p)) continue; // roles can never carry owner-only access
        add(p, a.games && isScopable(p) ? a.games : null, a.expiresAt, a.roleId);
      }
    }
    const liveGrants = grants.filter(live);
    for (const g of liveGrants) {
      if (g.effect !== "allow" || !isPermission(g.permission) || isOwnerOnlyPermission(g.permission)) continue;
      add(g.permission, g.games && isScopable(g.permission) ? g.games : null, g.expiresAt, "grant");
    }
    // Individual revocations win over every role (never over Owner).
    if (!this.isOwner) {
      for (const g of liveGrants) if (g.effect === "deny" && isPermission(g.permission)) this.entries.delete(g.permission);
    }

    // Punishment limits: the most generous role that actually gives the permission; owner = no cap.
    const cap = (perm: Permission, pick: (a: AssignmentInput) => number | null, individual: number): number | null => {
      if (this.isOwner) return null;
      const e = this.entries.get(perm);
      if (!e) return 0;
      let best: number | null = e.sources.has("grant") ? individual : 0;
      for (const a of this.assignments) {
        if (!e.sources.has(a.roleId)) continue;
        const v = pick(a);
        if (v === null) return null;
        best = Math.max(best ?? 0, v);
      }
      return best;
    };
    this.limits = {
      maxSuspendDays: cap("users.temporary_ban", (a) => a.maxSuspendDays, INDIVIDUAL_GRANT_LIMITS.maxSuspendDays),
      maxMuteHours: cap("users.mute", (a) => a.maxMuteHours, INDIVIDUAL_GRANT_LIMITS.maxMuteHours),
    };
  }

  /** True when the permission is held for `game` (or globally when no game is given). */
  can(perm: Permission, game?: string | null): boolean {
    const e = this.entries.get(perm);
    if (!e) return false;
    if (e.games === null) return true;
    return typeof game === "string" && e.games.has(game);
  }

  /** Held in at least one scope (used to admit a request before the resource's game is known). */
  hasAny(perm: Permission): boolean {
    const e = this.entries.get(perm);
    return Boolean(e && (e.games === null || e.games.size > 0));
  }

  /** null = every game; otherwise the games this permission covers (empty = none). */
  gamesFor(perm: Permission): string[] | null {
    const e = this.entries.get(perm);
    if (!e) return [];
    return e.games === null ? null : [...e.games];
  }

  /** Any staff access at all (admin panel entry). */
  get isStaff(): boolean {
    return this.isOwner || this.entries.size > 0;
  }

  /** Administrator-level staff: holds at least one elevated permission. */
  get isElevated(): boolean {
    if (this.isOwner) return true;
    for (const k of this.entries.keys()) if (isElevatedPermission(k)) return true;
    return false;
  }

  toDto(): StaffAccessDto {
    return {
      isOwner: this.isOwner,
      elevated: this.isElevated,
      permissions: [...this.entries.entries()].map(([key, e]) => ({ key, games: e.games ? [...e.games].sort() : null, expiresAt: e.expiresAt, sources: [...e.sources] })),
      limits: this.limits,
      roles: this.assignments.map((a) => ({ assignmentId: a.id, roleId: a.roleId, games: a.games, expiresAt: a.expiresAt })),
    };
  }
}

export const isScopable = (key: Permission) => BY_KEY.get(key)?.scopable === true;

/**
 * May `actor` hand out (or take away) these permissions, limited to `games`?
 *  - owner-only permissions are never handed out;
 *  - elevated permissions need staff.manage_admins (Owner);
 *  - anything else needs staff.manage_moderators (or permissions.grant for individual grants);
 *  - and the actor must itself hold every permission for every game in question (no escalation).
 * Returns null when allowed, otherwise the reason.
 */
export function delegationError(actor: StaffAccess, perms: readonly string[], games: string[] | null, via: "role" | "grant"): "owner_only" | "needs_manage_admins" | "needs_manage_moderators" | "not_held" | null {
  for (const p of perms) {
    if (!isPermission(p)) return "not_held";
    if (isOwnerOnlyPermission(p)) return "owner_only";
  }
  if (actor.isOwner) return null;
  const elevated = perms.some((p) => isElevatedPermission(p as Permission));
  if (elevated && !actor.can("staff.manage_admins")) return "needs_manage_admins";
  if (via === "grant" && !actor.can("permissions.grant")) return "needs_manage_moderators";
  if (via === "role" && !actor.can("staff.manage_moderators")) return "needs_manage_moderators";
  for (const p of perms as Permission[]) {
    if (games === null || !isScopable(p)) {
      if (!actor.can(p)) return "not_held";
    } else if (!games.every((g) => actor.can(p, g))) return "not_held";
  }
  return null;
}
