import { describe, expect, it } from "vitest";
import {
  ASSIGNABLE_PERMISSIONS,
  BUILTIN_ROLES,
  delegationError,
  isElevatedPermission,
  isOwnerOnlyPermission,
  PERMISSION_KEYS,
  StaffAccess,
  type AssignmentInput,
  type GrantInput,
} from "./permissions";

const NOW = 1_800_000_000_000;
const role = (id: string, over: Partial<AssignmentInput> = {}): AssignmentInput => {
  const t = BUILTIN_ROLES.find((r) => r.id === id);
  return { id: `sa_${id}`, roleId: id, games: null, expiresAt: null, permissions: t?.permissions ?? [], maxSuspendDays: t ? t.maxSuspendDays : 0, maxMuteHours: t ? t.maxMuteHours : 0, ...over };
};
const access = (a: AssignmentInput[], g: GrantInput[] = []) => new StaffAccess(a, g, NOW);

describe("permission catalog", () => {
  it("has unique keys, including the 60 selected, 4 additional and 4 voice permissions", () => {
    expect(new Set(PERMISSION_KEYS).size).toBe(PERMISSION_KEYS.length);
    expect(PERMISSION_KEYS.length).toBe(68);
  });

  it("never puts owner-only permissions in an assignable template", () => {
    for (const r of BUILTIN_ROLES.filter((x) => x.id !== "owner")) {
      for (const p of r.permissions) expect(isOwnerOnlyPermission(p), `${r.id}: ${p}`).toBe(false);
    }
    expect(ASSIGNABLE_PERMISSIONS.some(isOwnerOnlyPermission)).toBe(false);
  });

  it("keeps the non-administrator templates free of administrator-level permissions", () => {
    for (const id of ["senior_moderator", "moderator", "support", "game_operator", "analyst"]) {
      const r = BUILTIN_ROLES.find((x) => x.id === id)!;
      expect(r.permissions.filter(isElevatedPermission), id).toEqual([]);
    }
  });
});

describe("StaffAccess", () => {
  it("is default-deny for a user without assignments", () => {
    const a = access([]);
    expect(a.isStaff).toBe(false);
    for (const p of PERMISSION_KEYS) expect(a.can(p)).toBe(false);
  });

  it("gives a moderator only what the role contains", () => {
    const a = access([role("moderator")]);
    expect(a.can("users.mute")).toBe(true);
    expect(a.can("users.permanent_ban")).toBe(false);
    expect(a.can("users.view_email")).toBe(false);
    expect(a.can("users.modify_rating")).toBe(false);
    expect(a.can("settings.global")).toBe(false);
    expect(a.limits).toEqual({ maxSuspendDays: 7, maxMuteHours: 72 });
    expect(a.isElevated).toBe(false);
  });

  it("adds permissions across several roles", () => {
    const a = access([role("support"), role("game_operator")]);
    expect(a.can("messages.direct")).toBe(true);
    expect(a.can("rooms.close")).toBe(true);
  });

  it("respects game scopes (a Joker moderator cannot moderate Bura)", () => {
    const a = access([role("moderator", { games: ["joker"] })]);
    expect(a.can("rooms.close", "joker")).toBe(true);
    expect(a.can("rooms.close", "bura3")).toBe(false);
    expect(a.can("rooms.close")).toBe(false); // a scoped grant never satisfies a global check
    expect(a.hasAny("rooms.close")).toBe(true);
    expect(a.gamesFor("reports.view")).toEqual(["joker"]);
    // Non-scopable permissions are not narrowed by the game scope.
    expect(a.can("users.view_match_history")).toBe(true);
  });

  it("merges a global and a scoped source into global access", () => {
    const a = access([role("moderator", { games: ["joker"] }), role("game_operator")]);
    expect(a.can("rooms.close", "poker")).toBe(true);
    expect(a.gamesFor("rooms.close")).toBeNull();
  });

  it("drops expired assignments and grants", () => {
    const a = access([role("moderator", { expiresAt: NOW - 1 })], [{ permission: "audit.view", effect: "allow", games: null, expiresAt: NOW - 1 }]);
    expect(a.isStaff).toBe(false);
    const b = access([role("moderator", { expiresAt: NOW + 60_000 })]);
    expect(b.can("users.mute")).toBe(true);
    expect(b.toDto().permissions.find((p) => p.key === "users.mute")?.expiresAt).toBe(NOW + 60_000);
  });

  it("revokes one permission with a deny grant without removing the role", () => {
    const a = access([role("moderator")], [{ permission: "users.mute", effect: "deny", games: null, expiresAt: null }]);
    expect(a.can("users.mute")).toBe(false);
    expect(a.can("users.warn")).toBe(true);
  });

  it("never lets a role or grant carry owner-only permissions", () => {
    const a = access([role("custom", { permissions: ["staff.manage_admins", "roles.create", "users.warn"] })], [{ permission: "permissions.grant", effect: "allow", games: null, expiresAt: null }]);
    expect(a.can("staff.manage_admins")).toBe(false);
    expect(a.can("roles.create")).toBe(false);
    expect(a.can("permissions.grant")).toBe(false);
    expect(a.can("users.warn")).toBe(true);
  });

  it("gives the Owner everything, and deny grants cannot limit the Owner", () => {
    const a = access([role("owner")], [{ permission: "audit.view", effect: "deny", games: null, expiresAt: null }]);
    for (const p of PERMISSION_KEYS) expect(a.can(p)).toBe(true);
    expect(a.limits).toEqual({ maxSuspendDays: null, maxMuteHours: null });
  });

  it("uses the most generous role limit for punishments", () => {
    const a = access([role("moderator"), role("senior_moderator")]);
    expect(a.limits.maxSuspendDays).toBe(30);
    const b = access([role("administrator")]);
    expect(b.limits.maxSuspendDays).toBeNull();
  });
});

describe("delegation (no privilege escalation)", () => {
  const owner = access([role("owner")]);
  const admin = access([role("administrator")]);
  const mod = access([role("moderator")]);
  const jokerManager = access([role("custom", { permissions: ["staff.manage_moderators", "rooms.close", "users.mute"], games: ["joker"] })]);

  it("lets the Owner hand out any assignable permission but never owner-only ones", () => {
    expect(delegationError(owner, ["users.permanent_ban", "audit.view"], null, "role")).toBeNull();
    expect(delegationError(owner, ["staff.manage_admins"], null, "role")).toBe("owner_only");
  });

  it("stops administrators from appointing administrator-level staff", () => {
    expect(delegationError(admin, ["audit.view"], null, "role")).toBe("needs_manage_admins");
    expect(delegationError(admin, ["users.mute", "rooms.close"], null, "role")).toBeNull();
  });

  it("stops moderators from appointing anyone", () => {
    expect(delegationError(mod, ["users.warn"], null, "role")).toBe("needs_manage_moderators");
  });

  it("stops individual grants by anyone but the Owner", () => {
    expect(delegationError(admin, ["users.warn"], null, "grant")).toBe("needs_manage_moderators");
    expect(delegationError(owner, ["users.warn"], null, "grant")).toBeNull();
  });

  it("only delegates what the actor holds, in the actor's own games", () => {
    expect(delegationError(admin, ["users.mute"], ["joker"], "role")).toBeNull();
    // jokerManager holds manage_moderators globally but rooms.close only for Joker… and manage_moderators
    // is elevated, so the role itself needed the Owner. It may delegate inside Joker only.
    expect(delegationError(jokerManager, ["rooms.close"], ["joker"], "role")).toBeNull();
    expect(delegationError(jokerManager, ["rooms.close"], ["bura3"], "role")).toBe("not_held");
    expect(delegationError(jokerManager, ["rooms.close"], null, "role")).toBe("not_held");
    expect(delegationError(jokerManager, ["users.warn"], ["joker"], "role")).toBe("not_held");
  });
});
