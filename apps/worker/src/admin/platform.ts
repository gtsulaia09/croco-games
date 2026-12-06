/** Platform administration: overview, game availability, audit log, security events and global settings. */
import type { Hono } from "hono";
import { adminGameToggleSchema, adminSettingsSchema, isGameType, PLATFORM_SETTING_KEYS, type Permission } from "@croco/shared";
import { verifyAuditChain } from "../audit";
import { assertCan, assertRecentStaffProof, audit, perm, staffAccess, staffGuard } from "./common";
import { USER_ID_RE } from "../ids";
import { all, run, stmt } from "../db";
import type { AppEnv } from "../http/context";
import { query, readJson } from "../http/app";
import { ApiError } from "../http/errors";
import { rateLimit } from "../http/ratelimit";
import { lobbyStub } from "../notify";
import { getSettings, invalidateSettings } from "../settings";

/** Which permission each platform setting needs (settings.global covers every one). */
const SETTING_PERMISSION: Record<(typeof PLATFORM_SETTING_KEYS)[number], Permission> = {
  registrationOpen: "settings.registration",
  guestAccess: "settings.registration",
  roomCreationOpen: "settings.room_creation",
  maxRoomsPerUser: "settings.room_creation",
  maintenanceMessage: "settings.maintenance",
  announcement: "announcements.manage",
};

export function registerPlatformAdminRoutes(app: Hono<AppEnv>): void {
  // ───────────────────────────── overview ─────────────────────────────

  app.get("/admin/overview", staffGuard, async (c) => {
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

  // ───────────────────────────── games ─────────────────────────────

  app.get("/admin/games", staffGuard, async (c) => {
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
  app.put("/admin/games/:id", perm("games.toggle"), async (c) => {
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

  // ───────────────────────────── audit & security events ─────────────────────────────

  app.get("/admin/audit", perm("audit.view"), async (c) => {
    await rateLimit(c, "read", "admin", c.get("auth").user.id);
    const q = query(c);
    const before = Number.parseInt(q["before"] ?? "0", 10);
    const b = Number.isFinite(before) && before > 0 ? before : 0;
    const actor = q["actor"] && USER_ID_RE.test(q["actor"]) ? q["actor"] : null;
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

  app.get("/admin/audit/verify", perm("audit.view"), async (c) => {
    const from = Number.parseInt(query(c)["from"] ?? "0", 10);
    const fromId = Number.isSafeInteger(from) && from > 0 ? from : 0;
    // Starting a check is limited; the follow-up pages of the same check are ordinary reads.
    await rateLimit(c, fromId === 0 ? "auth" : "read", "audit_verify", c.get("auth").user.id);
    return c.json(await verifyAuditChain(c.env, fromId));
  });

  app.get("/admin/security-events", perm("security.view_events"), async (c) => {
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

  app.get("/admin/settings", staffGuard, async (c) => {
    await rateLimit(c, "read", "admin", c.get("auth").user.id);
    const access = staffAccess(c);
    const editable = PLATFORM_SETTING_KEYS.filter((k) => access.can(SETTING_PERMISSION[k]) || access.can("settings.global"));
    if (editable.length === 0) throw new ApiError("forbidden");
    return c.json({ settings: await getSettings(c.env, true), editable });
  });

  app.put("/admin/settings", staffGuard, async (c) => {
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
}
