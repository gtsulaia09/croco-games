/**
 * Admin tools added on top of the core panel: announcements, voiding matches, per-game
 * statistics, filtered match lists, moderation history and CSV exports.
 *
 * Every route runs behind `authenticate` + `requireProfile` (registered on /admin/* in
 * routes/admin.ts) and declares its staff permission with `perm(...)` (MFA enrolment + step-up
 * token + RBAC). Every mutation is rate-limited and written to the hash-chained audit log.
 */
import type { Hono } from "hono";
import { GAME_TYPES, type AdminAnnouncementDto, type AdminExportDto, type AdminGameStatsDto, type AdminModerationEntryDto, type GameType, type PublicUser } from "@corpo/shared";
import { all, decodeOffsetCursor, nextOffsetCursor, one, stmt, type SqlValue } from "../db";
import type { AppEnv, Ctx } from "../http/context";
import { parseOrThrow, query, readJson } from "../http/app";
import { ApiError } from "../http/errors";
import { rateLimit } from "../http/ratelimit";
import { broadcastAnnouncement, notify } from "../notify";
import { standings } from "../ratings";
import { publicUsers } from "../users";
import { assertCan, assertRecentStaffProof, audit, gameFilter, loadTarget, perm, staffAccess, staffGuard } from "./common";
import { MATCH_ID_RE, ROOM_ID_RE } from "../ids";
import { ANNOUNCEMENT_LIMITS, adminAnnouncementSchema, adminEmptyQuerySchema, adminMatchQuerySchema, adminStatsQuerySchema, adminVoidSchema, type AdminMatchQuery } from "./schemas";
import { toCsv } from "./csv";

const DAY = 86_400_000;
const EXPORT_MAX_ROWS = 5000;

/** WHERE clause + parameters for the match filters shared by the list and the CSV export. */
/**
 * Match filters as one fixed SQL condition: every filter is a bound parameter that is NULL when
 * not used (no SQL is ever assembled from input).
 */
export const MATCH_FILTER_SQL =
  "WHERE (? IS NULL OR s.game_type = ?) AND (? IS NULL OR s.status = ?)" +
  " AND (? IS NULL OR EXISTS (SELECT 1 FROM match_participants mp WHERE mp.match_id = s.id AND mp.user_id = ?))" +
  " AND (? IS NULL OR s.started_at >= ?) AND (? IS NULL OR s.started_at < ?)";

export function matchFilter(q: AdminMatchQuery): { params: SqlValue[] } {
  const from = q.from ? Date.parse(`${q.from}T00:00:00Z`) : null;
  const to = q.to ? Date.parse(`${q.to}T00:00:00Z`) + DAY : null;
  const pair = (v: SqlValue | undefined): SqlValue[] => [v ?? null, v ?? null];
  return { params: [...pair(q.game), ...pair(q.status), ...pair(q.user), ...pair(from), ...pair(to)] };
}

interface MatchRow {
  id: string;
  room_id: string;
  game_type: string;
  status: string;
  rated: number;
  players: number;
  humans: number;
  started_at: number;
  finished_at: number | null;
}
interface PartRow {
  match_id: string;
  seat: number;
  user_id: string | null;
  is_bot: number;
  placement: number;
  score: number;
  rating_delta: number | null;
  team: number | null;
}

async function loadParticipants(c: Ctx, ids: string[]): Promise<PartRow[]> {
  if (!ids.length) return [];
  return all<PartRow>(
    c.env.DB,
    "SELECT match_id, seat, user_id, is_bot, placement, score, rating_delta, team FROM match_participants WHERE match_id IN (SELECT value FROM json_each(?)) ORDER BY placement, seat",
    JSON.stringify(ids),
  );
}

export function registerAdminTools(app: Hono<AppEnv>): void {
  // ───────────── matches: filters by game, status, player and date ─────────────
  app.get("/admin/matches", perm("matches.view_game_events"), async (c) => {
    await rateLimit(c, "read", "admin", c.get("auth").user.id);
    const q = parseOrThrow(adminMatchQuerySchema, query(c));
    const offset = decodeOffsetCursor(q.cursor);
    const { params } = matchFilter(q);
    // Game-scoped staff only see matches of their games.
    const games = gameFilter(c, "matches.view_game_events");
    const rows = await all<MatchRow>(
      c.env.DB,
      "SELECT s.id, s.room_id, s.game_type, s.status, s.rated, s.players, s.humans, s.started_at, s.finished_at FROM game_sessions s " +
        MATCH_FILTER_SQL +
        " AND (? IS NULL OR s.game_type IN (SELECT value FROM json_each(?))) ORDER BY s.started_at DESC LIMIT 50 OFFSET ?",
      ...params,
      games,
      games,
      offset,
    );
    const parts = await loadParticipants(c, rows.map((r) => r.id));
    const users = await publicUsers(c.env.DB, parts.map((p) => p.user_id).filter((x): x is string => Boolean(x)));
    return c.json({
      items: rows.map((r) => ({
        ...r,
        participants: parts
          .filter((p) => p.match_id === r.id)
          .map((p) => ({ seat: p.seat, isBot: p.is_bot === 1, placement: p.placement, score: p.score, ratingDelta: p.rating_delta, user: p.user_id ? (users.get(p.user_id) ?? null) : null })),
      })),
      nextCursor: nextOffsetCursor(offset, 50, rows.length),
    });
  });

  // ───────────── void the running match of a room (verified technical failure) ─────────────
  app.post("/admin/rooms/:id/void-match", perm("matches.force_terminate"), async (c) => {
    const { user } = c.get("auth");
    await rateLimit(c, "write", "admin_write", user.id);
    const roomId = c.req.param("id");
    if (!ROOM_ID_RE.test(roomId)) throw new ApiError("not_found");
    const { reason } = await readJson(c, adminVoidSchema);
    // Game-scoped staff may only stop matches of their games. An unknown room is left to the room
    // itself ("conflict": no match running), as before game scopes existed.
    const room = await one<{ game_type: string }>(c.env.DB, "SELECT game_type FROM rooms WHERE id = ?", roomId);
    if (room) assertCan(c, "matches.force_terminate", room.game_type);
    else assertCan(c, "matches.force_terminate");
    const res = await c.env.ROOM.get(c.env.ROOM.idFromName(roomId)).adminVoidMatch(user.id, reason);
    // "conflict": no match is running in that room.
    if (!res.ok) throw new ApiError(res.error);
    await audit(c, "match.voided_live", "room", roomId, { reason, matchId: res.matchId });
    return c.json({ ok: true });
  });

  /**
   * Void a FINISHED match: status → 'void', every player's rating change and win/draw/loss are
   * taken back. Safe because each participant row stores its own rating_delta: we subtract that
   * delta from the current rating (never restore `rating_before`, which would erase later games).
   * One D1 batch = one transaction; every statement is guarded by "still finished" and the status
   * flip runs last, so a repeated or concurrent request changes nothing (idempotent).
   */
  app.post("/admin/matches/:id/void", perm("matches.void_finished"), async (c) => {
    const { user } = c.get("auth");
    await rateLimit(c, "write", "admin_write", user.id);
    const id = c.req.param("id");
    if (!MATCH_ID_RE.test(id)) throw new ApiError("not_found");
    const { reason } = await readJson(c, adminVoidSchema);
    const match = await one<{ id: string; game_type: string; status: string; rated: number }>(c.env.DB, "SELECT id, game_type, status, rated FROM game_sessions WHERE id = ?", id);
    if (!match) throw new ApiError("not_found");
    assertCan(c, "matches.void_finished", match.game_type);
    if (match.status === "void") return c.json({ ok: true, alreadyVoid: true, reverted: [] });
    // A running match is voided through its room (POST /admin/rooms/:id/void-match).
    if (match.status !== "finished") throw new ApiError("conflict");
    const parts = await loadParticipants(c, [id]);
    // The same classification the match was counted with (`finalizeMatch`), so exactly that is taken back.
    const standing = standings(parts);
    const now = Date.now();
    const reverted: Array<{ userId: string; delta: number }> = [];
    const statements: D1PreparedStatement[] = [];
    for (const p of parts) {
      if (p.is_bot === 1 || !p.user_id) continue;
      const win = standing.get(p.seat) === "win" ? 1 : 0;
      const draw = standing.get(p.seat) === "draw" ? 1 : 0;
      const delta = p.rating_delta ?? 0;
      reverted.push({ userId: p.user_id, delta });
      statements.push(
        stmt(
          c.env.DB,
          `UPDATE game_ratings SET rating = MAX(0, rating - ?), matches = MAX(0, matches - 1), rated = MAX(0, rated - ?),
             wins = MAX(0, wins - ?), draws = MAX(0, draws - ?), losses = MAX(0, losses - ?), updated_at = ?
           WHERE user_id = ? AND game_type = ? AND EXISTS (SELECT 1 FROM game_sessions WHERE id = ? AND status = 'finished')`,
          delta,
          p.rating_delta === null ? 0 : 1,
          win,
          draw,
          win || draw ? 0 : 1,
          now,
          p.user_id,
          match.game_type,
          id,
        ),
      );
    }
    // Period leaderboards sum rating_delta: clear it so the void disappears there too.
    statements.push(stmt(c.env.DB, "UPDATE match_participants SET rating_delta = NULL WHERE match_id = ? AND EXISTS (SELECT 1 FROM game_sessions WHERE id = ? AND status = 'finished')", id, id));
    statements.push(stmt(c.env.DB, "UPDATE game_sessions SET status = 'void' WHERE id = ? AND status = 'finished'", id));
    const results = await c.env.DB.batch(statements);
    if (results[results.length - 1]!.meta.changes !== 1) return c.json({ ok: true, alreadyVoid: true, reverted: [] });
    await audit(c, "match.voided", "match", id, { reason, gameType: match.game_type, rated: match.rated === 1, reverted });
    return c.json({ ok: true, alreadyVoid: false, reverted });
  });

  // ───────────── per-game statistics ─────────────
  app.get("/admin/stats/games", perm("analytics.view"), async (c) => {
    await rateLimit(c, "read", "admin", c.get("auth").user.id);
    const days = Number(parseOrThrow(adminStatsQuerySchema, query(c)).days);
    const firstDay = Math.floor(Date.now() / DAY) - (days - 1);
    const since = firstDay * DAY;
    const [perDay, summary, rooms] = await c.env.DB.batch([
      stmt(c.env.DB, "SELECT game_type, finished_at / 86400000 AS d, COUNT(*) AS n FROM game_sessions WHERE status = 'finished' AND finished_at >= ? GROUP BY game_type, d", since),
      stmt(
        c.env.DB,
        `SELECT game_type,
           SUM(CASE WHEN status = 'finished' THEN 1 ELSE 0 END) AS finished,
           SUM(CASE WHEN status = 'void' THEN 1 ELSE 0 END) AS voided,
           AVG(CASE WHEN status = 'finished' AND finished_at > started_at THEN finished_at - started_at END) AS avg_ms
         FROM game_sessions WHERE started_at >= ? GROUP BY game_type`,
        since,
      ),
      stmt(c.env.DB, "SELECT game_type, phase, COUNT(*) AS n FROM rooms WHERE phase IN ('waiting', 'playing') GROUP BY game_type, phase"),
    ]);
    const dayIndex = (d: number) => d - firstDay;
    const out = new Map<string, AdminGameStatsDto["games"][number]>();
    const entry = (g: string) => {
      let e = out.get(g);
      if (!e) {
        e = { gameType: g as GameType, perDay: Array.from({ length: days }, () => 0), finished: 0, voided: 0, avgDurationMs: null, waitingRooms: 0, playingRooms: 0 };
        out.set(g, e);
      }
      return e;
    };
    for (const g of GAME_TYPES) entry(g);
    for (const r of perDay!.results as Array<{ game_type: string; d: number; n: number }>) {
      const i = dayIndex(r.d);
      if (i >= 0 && i < days) entry(r.game_type).perDay[i] = r.n;
    }
    for (const r of summary!.results as Array<{ game_type: string; finished: number; voided: number; avg_ms: number | null }>) {
      const e = entry(r.game_type);
      e.finished = r.finished ?? 0;
      e.voided = r.voided ?? 0;
      e.avgDurationMs = r.avg_ms === null ? null : Math.round(r.avg_ms);
    }
    for (const r of rooms!.results as Array<{ game_type: string; phase: string; n: number }>) {
      const e = entry(r.game_type);
      if (r.phase === "waiting") e.waitingRooms = r.n;
      else e.playingRooms = r.n;
    }
    const body: AdminGameStatsDto = {
      days: Array.from({ length: days }, (_, i) => new Date((firstDay + i) * DAY).toISOString().slice(0, 10)),
      games: [...out.values()],
    };
    return c.json(body);
  });

  // ───────────── announcements ─────────────
  /**
   * audience "user": a staff message to one player (messages.direct).
   * audience "all": a platform broadcast (messages.broadcast), fresh proof, at most 5 per hour in total.
   */
  app.post("/admin/announcements", staffGuard, async (c) => {
    const { user } = c.get("auth");
    await rateLimit(c, "write", "admin_write", user.id);
    const input = await readJson(c, adminAnnouncementSchema);
    if (input.audience === "all") {
      assertCan(c, "messages.broadcast");
      assertRecentStaffProof(c);
      const recent = await one<{ n: number }>(c.env.DB, "SELECT COUNT(*) AS n FROM admin_audit_logs WHERE action = 'announcement.broadcast' AND ts > ?", Date.now() - 3_600_000);
      if ((recent?.n ?? 0) >= ANNOUNCEMENT_LIMITS.broadcastsPerHour) throw new ApiError("rate_limited", undefined, { "Retry-After": "600" });
      const { stored, live } = await broadcastAnnouncement(c.env, { title: input.title, text: input.text });
      await audit(c, "announcement.broadcast", "platform", null, { title: input.title, text: input.text, stored, live });
      return c.json({ ok: true, stored, live });
    }
    assertCan(c, "messages.direct");
    const target = await loadTarget(c, input.userId);
    await notify(c.env, target.id, "announcement", null, { title: input.title, text: input.text, scope: "user" });
    await audit(c, "announcement.direct", "user", target.id, { title: input.title, text: input.text });
    return c.json({ ok: true, stored: 1, live: 1 });
  });

  app.get("/admin/announcements", staffGuard, async (c) => {
    await rateLimit(c, "read", "admin", c.get("auth").user.id);
    const a = staffAccess(c);
    if (!a.can("messages.direct") && !a.can("messages.broadcast") && !a.can("announcements.manage")) throw new ApiError("forbidden");
    const rows = await all<{ id: number; ts: number; actor_id: string; action: string; target_id: string | null; details_json: string }>(
      c.env.DB,
      "SELECT id, ts, actor_id, action, target_id, details_json FROM admin_audit_logs WHERE action IN ('announcement.broadcast', 'announcement.direct') ORDER BY id DESC LIMIT 50",
    );
    const users = await publicUsers(c.env.DB, rows.flatMap((r) => [r.actor_id, r.target_id]).filter((x): x is string => Boolean(x)));
    const items: AdminAnnouncementDto[] = rows.map((r) => {
      const d = JSON.parse(r.details_json) as { title?: string; text?: string; stored?: number };
      return {
        id: r.id,
        ts: r.ts,
        actor: users.get(r.actor_id) ?? null,
        audience: r.action === "announcement.broadcast" ? "all" : "user",
        target: r.target_id ? (users.get(r.target_id) ?? null) : null,
        title: String(d.title ?? ""),
        text: String(d.text ?? ""),
        stored: Number(d.stored ?? 1),
      };
    });
    return c.json({ items });
  });

  // ───────────── a player's moderation history ─────────────
  app.get("/admin/users/:id/history", perm("users.view_punishment_history"), async (c) => {
    await rateLimit(c, "read", "admin", c.get("auth").user.id);
    const target = await loadTarget(c, c.req.param("id"));
    const [log, filed] = await c.env.DB.batch([
      stmt(c.env.DB, "SELECT id, ts, actor_id, action, details_json FROM admin_audit_logs WHERE target_type = 'user' AND target_id = ? ORDER BY id DESC LIMIT 50", target.id),
      stmt(c.env.DB, "SELECT id, target_id, reason, status, created_at FROM reports WHERE reporter_id = ? ORDER BY created_at DESC LIMIT 10", target.id),
    ]);
    const logRows = log!.results as Array<{ id: number; ts: number; actor_id: string; action: string; details_json: string }>;
    const filedRows = filed!.results as Array<{ id: string; target_id: string | null; reason: string; status: string; created_at: number }>;
    const users = await publicUsers(c.env.DB, [...logRows.map((r) => r.actor_id), ...filedRows.map((r) => r.target_id).filter((x): x is string => Boolean(x))]);
    const history: AdminModerationEntryDto[] = logRows.map((r) => ({ id: r.id, ts: r.ts, action: r.action, actor: users.get(r.actor_id) ?? null, details: JSON.parse(r.details_json) as Record<string, unknown> }));
    return c.json({
      history,
      reportsFiled: filedRows.map((r) => ({ id: r.id, reason: r.reason, status: r.status, created_at: r.created_at, target: r.target_id ? (users.get(r.target_id) ?? null) : null })),
    });
  });

  // ───────────── CSV exports (data.export_csv: fresh proof, audited) ─────────────
  app.get("/admin/export/users", perm("data.export_csv"), async (c) => {
    const { user } = c.get("auth");
    await rateLimit(c, "auth", "admin_export", user.id);
    parseOrThrow(adminEmptyQuerySchema, query(c));
    const rows = await all<{ id: string; username: string | null; email: string | null; sign_in_provider: string; status: string; created_at: number; last_seen_at: number; suspended_until: number | null; chat_muted_until: number | null; roles: string | null; matches: number | null }>(
      c.env.DB,
      `SELECT u.id, p.username, u.email, u.sign_in_provider, u.status, u.created_at, u.last_seen_at, u.suspended_until, u.chat_muted_until,
         (SELECT group_concat(role, ' ') FROM roles r WHERE r.user_id = u.id) AS roles,
         (SELECT SUM(matches) FROM game_ratings g WHERE g.user_id = u.id) AS matches
       FROM users u LEFT JOIN profiles p ON p.user_id = u.id WHERE u.status <> 'deleted' ORDER BY u.created_at ASC LIMIT ?`,
      EXPORT_MAX_ROWS + 1,
    );
    const truncated = rows.length > EXPORT_MAX_ROWS;
    const data = rows.slice(0, EXPORT_MAX_ROWS);
    const iso = (ms: number | null) => (ms ? new Date(ms).toISOString() : "");
    // An export never shows more than the panel would: emails and connection times need their own permissions.
    const access = staffAccess(c);
    const withEmail = access.can("users.view_email");
    const withLastSeen = access.can("users.view_connection_details");
    const csv = toCsv(
      ["id", "username", "email", "provider", "status", "roles", "created_at", "last_seen_at", "suspended_until", "chat_muted_until", "matches"],
      data.map((r) => [r.id, r.username ?? "", withEmail ? (r.email ?? "") : "", r.sign_in_provider, r.status, r.roles ?? "", iso(r.created_at), withLastSeen ? iso(r.last_seen_at) : "", iso(r.suspended_until), iso(r.chat_muted_until), r.matches ?? 0]),
    );
    await audit(c, "export.users", "platform", null, { rows: data.length, truncated, emails: withEmail });
    const body: AdminExportDto = { filename: `corpo-users-${new Date().toISOString().slice(0, 10)}.csv`, csv, rows: data.length, truncated };
    return c.json(body);
  });

  app.get("/admin/export/matches", perm("data.export_csv"), async (c) => {
    const { user } = c.get("auth");
    await rateLimit(c, "auth", "admin_export", user.id);
    const q = parseOrThrow(adminMatchQuerySchema.omit({ cursor: true }), query(c));
    const { params } = matchFilter(q);
    const rows = await all<MatchRow>(
      c.env.DB,
      "SELECT s.id, s.room_id, s.game_type, s.status, s.rated, s.players, s.humans, s.started_at, s.finished_at FROM game_sessions s " + MATCH_FILTER_SQL + " ORDER BY s.started_at DESC LIMIT ?",
      ...params,
      EXPORT_MAX_ROWS + 1,
    );
    const truncated = rows.length > EXPORT_MAX_ROWS;
    const data = rows.slice(0, EXPORT_MAX_ROWS);
    // Participants in chunks (json_each keeps the statement small).
    const parts: PartRow[] = [];
    for (let i = 0; i < data.length; i += 500) parts.push(...(await loadParticipants(c, data.slice(i, i + 500).map((r) => r.id))));
    // publicUsers resolves at most 200 ids per call.
    const ids = [...new Set(parts.map((p) => p.user_id).filter((x): x is string => Boolean(x)))];
    const users = new Map<string, PublicUser>();
    for (let i = 0; i < ids.length; i += 200) for (const [k, v] of await publicUsers(c.env.DB, ids.slice(i, i + 200))) users.set(k, v);
    const byMatch = new Map<string, PartRow[]>();
    for (const p of parts) byMatch.set(p.match_id, [...(byMatch.get(p.match_id) ?? []), p]);
    const csv = toCsv(
      ["id", "room_id", "game", "status", "rated", "players", "humans", "started_at", "finished_at", "duration_s", "participants"],
      data.map((r) => [
        r.id,
        r.room_id,
        r.game_type,
        r.status,
        r.rated ? "yes" : "no",
        r.players,
        r.humans,
        new Date(r.started_at).toISOString(),
        r.finished_at ? new Date(r.finished_at).toISOString() : "",
        r.finished_at ? Math.round((r.finished_at - r.started_at) / 1000) : "",
        (byMatch.get(r.id) ?? [])
          .map((p) => `#${p.placement} ${p.is_bot ? "bot" : (users.get(p.user_id ?? "")?.username ?? p.user_id ?? "?")} ${p.score}${p.rating_delta === null ? "" : ` (${p.rating_delta >= 0 ? "+" : ""}${p.rating_delta})`}`)
          .join("; "),
      ]),
    );
    await audit(c, "export.matches", "platform", null, { rows: data.length, truncated, filters: q });
    const body: AdminExportDto = { filename: `corpo-matches-${new Date().toISOString().slice(0, 10)}.csv`, csv, rows: data.length, truncated };
    return c.json(body);
  });
}
