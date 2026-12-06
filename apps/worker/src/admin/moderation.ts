/** Live moderation: online players and rooms (kick, close), player reports and integrity flags. */
import type { Hono } from "hono";
import { adminKickSchema, adminResolveSchema } from "@croco/shared";
import { assertCan, assertTargetRank, audit, gameFilter, loadTarget, perm, staffGuard } from "./common";
import { INTEGRITY_FLAG_ID_RE, REPORT_ID_RE, ROOM_ID_RE } from "../ids";
import { adminReportAssignSchema } from "./schemas";
import { loadStaffAccess } from "../staff/access";
import { all, one, run } from "../db";
import type { AppEnv, Ctx } from "../http/context";
import { query, readJson } from "../http/app";
import { ApiError } from "../http/errors";
import { rateLimit } from "../http/ratelimit";
import { lobbyStub } from "../notify";
import { publicUsers } from "../users";

async function roomGame(c: Ctx, roomId: string): Promise<string> {
  if (!ROOM_ID_RE.test(roomId)) throw new ApiError("not_found");
  const row = await one<{ game_type: string }>(c.env.DB, "SELECT game_type FROM rooms WHERE id = ?", roomId);
  if (!row) throw new ApiError("not_found");
  return row.game_type;
}

/** Game of a report (through its room); null for reports outside a room (profile, lobby chat). */
const REPORT_GAME = "(SELECT rm.game_type FROM rooms rm WHERE rm.id = reports.room_id)";

async function reportGame(c: Ctx, id: string): Promise<string | null> {
  if (!REPORT_ID_RE.test(id)) throw new ApiError("not_found");
  const row = await one<{ game_type: string | null }>(c.env.DB, `SELECT ${REPORT_GAME} AS game_type FROM reports WHERE id = ?`, id);
  if (!row) throw new ApiError("not_found");
  return row.game_type;
}

export function registerModerationRoutes(app: Hono<AppEnv>): void {
  // ───────────────────────────── realtime monitoring ─────────────────────────────

  app.get("/admin/online", perm("rooms.view_active"), async (c) => {
    await rateLimit(c, "read", "admin", c.get("auth").user.id);
    const online = await lobbyStub(c.env).listOnline(500);
    const users = await publicUsers(c.env.DB, online.map((o) => o.userId));
    return c.json({ items: online.filter((o) => users.has(o.userId)).map((o) => ({ user: users.get(o.userId), status: o.status, roomId: o.roomId, gameType: o.gameType })) });
  });

  app.get("/admin/rooms", perm("rooms.view_active"), async (c) => {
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

  app.post("/admin/rooms/:id/kick", perm("rooms.kick_players"), async (c) => {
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

  app.post("/admin/rooms/:id/close", perm("rooms.close"), async (c) => {
    await rateLimit(c, "write", "admin_write", c.get("auth").user.id);
    const roomId = c.req.param("id");
    assertCan(c, "rooms.close", await roomGame(c, roomId));
    const res = await c.env.ROOM.get(c.env.ROOM.idFromName(roomId)).adminClose();
    if (!res.ok) throw new ApiError(res.error);
    await audit(c, "room.close", "room", roomId);
    return c.json({ ok: true });
  });

  // ───────────────────────────── reports & integrity ─────────────────────────────

  app.get("/admin/reports", perm("reports.view"), async (c) => {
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

  app.post("/admin/reports/:id/resolve", perm("reports.resolve"), async (c) => {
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
  app.post("/admin/reports/:id/assign", perm("reports.assign"), async (c) => {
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

  app.get("/admin/integrity", staffGuard, async (c) => {
    await rateLimit(c, "read", "admin", c.get("auth").user.id);
    assertCan(c, "matches.view_game_events");
    const rows = await all<{ id: string; match_id: string | null; user_id: string | null; kind: string; details_json: string; status: string; created_at: number }>(
      c.env.DB,
      "SELECT id, match_id, user_id, kind, details_json, status, created_at FROM integrity_flags ORDER BY (status = 'open') DESC, created_at DESC LIMIT 100",
    );
    const users = await publicUsers(c.env.DB, rows.map((r) => r.user_id).filter((x): x is string => Boolean(x)));
    return c.json({ items: rows.map((r) => ({ ...r, details: JSON.parse(r.details_json), user: r.user_id ? (users.get(r.user_id) ?? null) : null })) });
  });

  app.post("/admin/integrity/:id/resolve", staffGuard, async (c) => {
    const { user } = c.get("auth");
    await rateLimit(c, "write", "admin_write", user.id);
    assertCan(c, "reports.resolve");
    const id = c.req.param("id");
    if (!INTEGRITY_FLAG_ID_RE.test(id)) throw new ApiError("not_found");
    const input = await readJson(c, adminResolveSchema);
    const res = await run(c.env.DB, "UPDATE integrity_flags SET status = ?, resolved_by = ?, resolved_at = ?, note = ? WHERE id = ? AND status = 'open'", input.resolution, user.id, Date.now(), input.note, id);
    if (res.meta.changes !== 1) throw new ApiError("not_found");
    await audit(c, "integrity.resolved", "integrity_flag", id, { resolution: input.resolution });
    return c.json({ ok: true });
  });
}
