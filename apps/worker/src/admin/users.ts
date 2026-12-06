/** Staff tools for player accounts: search, suspension, sessions, profile, chat mute, name, avatar, rating. */
import type { Hono } from "hono";
import { adminMuteSchema, adminRatingSchema, adminRenameSchema, adminSuspendSchema, sanitizeText, usernameSkeleton } from "@croco/shared";
import { assertCan, assertCanActOn, assertTargetRank, audit, loadTarget, perm, staffAccess, staffGuard } from "./common";
import { adminAvatarSchema } from "./schemas";
import { all, decodeOffsetCursor, nextOffsetCursor, one, run, stmt } from "../db";
import type { AppEnv } from "../http/context";
import { query, readJson } from "../http/app";
import { ApiError } from "../http/errors";
import { rateLimit } from "../http/ratelimit";
import { disconnectUserEverywhere } from "../sessions";

export function registerUserAdminRoutes(app: Hono<AppEnv>): void {
  // ───────────────────────────── users ─────────────────────────────

  app.get("/admin/users", staffGuard, async (c) => {
    const { user } = c.get("auth");
    await rateLimit(c, "read", "admin", user.id);
    const q = query(c);
    const offset = decodeOffsetCursor(q["cursor"]);
    const search = q["q"] ? usernameSkeleton(sanitizeText(q["q"]).slice(0, 40)) : null;
    const rows = await all<{ id: string; username: string | null; email: string | null; status: string; created_at: number; last_seen_at: number; suspended_until: number | null; chat_muted_until: number | null; is_guest: number; roles: string | null }>(
      c.env.DB,
      `SELECT u.id, p.username, u.email, u.status, u.created_at, u.last_seen_at, u.suspended_until, u.chat_muted_until, u.is_guest,
         (SELECT group_concat(role) FROM roles r WHERE r.user_id = u.id) AS roles
       FROM users u LEFT JOIN profiles p ON p.user_id = u.id
       WHERE u.status <> 'deleted' AND (? IS NULL OR instr(p.username_key, ?) > 0)
       ORDER BY u.created_at DESC LIMIT 50 OFFSET ?`,
      search,
      search,
      offset,
    );
    // Least privilege: emails only with users.view_email.
    const showEmail = staffAccess(c).can("users.view_email");
    const showLastSeen = staffAccess(c).can("users.view_connection_details");
    return c.json({
      items: rows.map((r) => ({ ...r, guest: r.is_guest === 1, email: showEmail ? r.email : null, last_seen_at: showLastSeen ? r.last_seen_at : null, roles: r.roles ? r.roles.split(",") : [] })),
      nextCursor: nextOffsetCursor(offset, 50, rows.length),
    });
  });

  app.post("/admin/users/:id/suspend", staffGuard, async (c) => {
    const { user } = c.get("auth");
    await rateLimit(c, "write", "admin_write", user.id);
    const target = await loadTarget(c, c.req.param("id"));
    const input = await readJson(c, adminSuspendSchema);
    if (input.permanent) {
      assertCanActOn(c, target, "users.permanent_ban");
    } else {
      assertCanActOn(c, target, "users.temporary_ban");
      const cap = staffAccess(c).limits.maxSuspendDays;
      if (cap !== null && input.days > cap) throw new ApiError("forbidden", { days: `max_${cap}` });
    }
    const until = input.permanent ? null : Date.now() + input.days * 86_400_000;
    await run(
      c.env.DB,
      "UPDATE users SET status = 'suspended', suspended_until = ?, suspension_reason = ?, sessions_valid_after = ? WHERE id = ?",
      until,
      input.reason,
      Math.floor(Date.now() / 1000) + 1,
      target.id,
    );
    if (target.roomId) await c.env.ROOM.get(c.env.ROOM.idFromName(target.roomId)).adminKick(target.id);
    // Lobby and game-chat sockets that are already open end too (WS_CLOSE.kicked).
    c.executionCtx.waitUntil(disconnectUserEverywhere(c.env, target.id, 4002, "suspended"));
    await audit(c, input.permanent ? "user.banned_permanently" : "user.suspended", "user", target.id, { days: input.permanent ? null : input.days, reason: input.reason });
    return c.json({ ok: true, until });
  });

  app.post("/admin/users/:id/unsuspend", perm("users.unban"), async (c) => {
    const { user } = c.get("auth");
    await rateLimit(c, "write", "admin_write", user.id);
    const target = await loadTarget(c, c.req.param("id"));
    // Same protections as banning: never yourself or the Owner, staff only by higher rank.
    assertCanActOn(c, target, "users.unban");
    const ban = await one<{ suspended_until: number | null }>(c.env.DB, "SELECT suspended_until FROM users WHERE id = ? AND status = 'suspended'", target.id);
    if (!ban) throw new ApiError("not_found");
    // Lifting a permanent ban needs the right to impose one.
    if (ban.suspended_until === null) assertCanActOn(c, target, "users.permanent_ban");
    await run(c.env.DB, "UPDATE users SET status = 'active', suspended_until = NULL, suspension_reason = NULL WHERE id = ? AND status = 'suspended'", target.id);
    await audit(c, "user.unsuspended", "user", target.id);
    return c.json({ ok: true });
  });

  app.post("/admin/users/:id/revoke-sessions", perm("users.revoke_sessions"), async (c) => {
    const { user } = c.get("auth");
    await rateLimit(c, "write", "admin_write", user.id);
    const target = await loadTarget(c, c.req.param("id"));
    // Signing yourself out everywhere is always allowed; anyone else goes through the staff protections.
    if (target.id !== user.id) assertCanActOn(c, target, "users.revoke_sessions");
    await c.env.DB.batch([
      stmt(c.env.DB, "UPDATE users SET sessions_valid_after = ? WHERE id = ?", Math.floor(Date.now() / 1000) + 1, target.id),
      stmt(c.env.DB, "DELETE FROM admin_step_up WHERE user_id = ?", target.id),
    ]);
    c.executionCtx.waitUntil(disconnectUserEverywhere(c.env, target.id));
    await audit(c, "user.sessions_revoked", "user", target.id);
    return c.json({ ok: true });
  });

  /** Disconnect a player from their current table (they may come back; a ban keeps them out). */
  app.post("/admin/users/:id/disconnect", staffGuard, async (c) => {
    const { user } = c.get("auth");
    await rateLimit(c, "write", "admin_write", user.id);
    const target = await loadTarget(c, c.req.param("id"));
    assertCanActOn(c, target, "users.force_disconnect");
    if (!target.roomId) throw new ApiError("not_in_room");
    const res = await c.env.ROOM.get(c.env.ROOM.idFromName(target.roomId)).adminKick(target.id);
    if (!res.ok) throw new ApiError(res.error);
    await audit(c, "user.force_disconnected", "user", target.id, { roomId: target.roomId });
    return c.json({ ok: true });
  });

  // ───────────────────────────── player profile & moderation ─────────────────────────────

  /** Everything staff may see about one player; each section needs its own permission. */
  app.get("/admin/users/:id", staffGuard, async (c) => {
    const { user } = c.get("auth");
    await rateLimit(c, "read", "admin", user.id);
    const access = staffAccess(c);
    const target = await loadTarget(c, c.req.param("id"));
    const id = target.id;
    const [profile, roleRows, ratings, matches, reports, reportCounts, sessions, friends] = await c.env.DB.batch([
      stmt(
        c.env.DB,
        "SELECT u.id, u.email, u.sign_in_provider, u.is_guest, u.status, u.suspended_until, u.suspension_reason, u.chat_muted_until, u.chat_mute_reason, u.created_at, u.last_seen_at, p.username, p.avatar, p.locale FROM users u LEFT JOIN profiles p ON p.user_id = u.id WHERE u.id = ?",
        id,
      ),
      stmt(c.env.DB, "SELECT role FROM roles WHERE user_id = ?", id),
      stmt(c.env.DB, "SELECT game_type, rating, matches, wins, draws, losses FROM game_ratings WHERE user_id = ? ORDER BY matches DESC", id),
      stmt(
        c.env.DB,
        "SELECT mp.match_id, mp.game_type, mp.placement, mp.score, mp.rating_delta, mp.forfeited, mp.finished_at, s.players, s.status FROM match_participants mp JOIN game_sessions s ON s.id = mp.match_id WHERE mp.user_id = ? ORDER BY mp.finished_at DESC LIMIT 20",
        id,
      ),
      stmt(c.env.DB, "SELECT id, reason, status, message_snapshot, created_at FROM reports WHERE target_id = ? ORDER BY created_at DESC LIMIT 10", id),
      stmt(c.env.DB, "SELECT (SELECT COUNT(*) FROM reports WHERE target_id = ?) AS against, (SELECT COUNT(*) FROM reports WHERE reporter_id = ?) AS filed", id, id),
      stmt(c.env.DB, "SELECT provider, device, country, created_at, last_seen_at, revoked_at FROM user_sessions WHERE user_id = ? ORDER BY last_seen_at DESC LIMIT 5", id),
      stmt(c.env.DB, "SELECT COUNT(*) AS n FROM friends WHERE user_a = ? OR user_b = ?", id, id),
    ]);
    const p = profile!.results[0] as Record<string, unknown> & { email: string | null; is_guest: number };
    const counts = reportCounts!.results[0] as { against: number; filed: number };
    const seeReports = access.can("users.view_punishment_history") || access.hasAny("reports.view");
    // Least privilege: each sensitive field needs its own permission.
    const seePunishments = access.can("users.view_punishment_history");
    const seeConnection = access.can("users.view_connection_details");
    const seeRoom = access.hasAny("rooms.view_active") || access.hasAny("users.force_disconnect");
    return c.json({
      user: {
        ...p,
        guest: p.is_guest === 1,
        email: access.can("users.view_email") ? p.email : null,
        suspension_reason: seePunishments ? p["suspension_reason"] : null,
        chat_mute_reason: seePunishments ? p["chat_mute_reason"] : null,
        last_seen_at: seeConnection ? p["last_seen_at"] : null,
        roles: (roleRows!.results as Array<{ role: string }>).map((r) => r.role),
      },
      roomId: seeRoom ? target.roomId : null,
      isOwner: target.isOwner,
      ratings: ratings!.results,
      matches: access.can("users.view_match_history") ? matches!.results : null,
      reports: seeReports ? { against: counts.against, filed: counts.filed, recent: reports!.results } : null,
      // Devices and countries are connection details.
      sessions: access.can("users.view_connection_details") ? sessions!.results : null,
      friends: (friends!.results[0] as { n: number }).n,
    });
  });

  app.post("/admin/users/:id/mute", staffGuard, async (c) => {
    const { user } = c.get("auth");
    await rateLimit(c, "write", "admin_write", user.id);
    const target = await loadTarget(c, c.req.param("id"));
    const input = await readJson(c, adminMuteSchema);
    assertCanActOn(c, target, "users.mute");
    const cap = staffAccess(c).limits.maxMuteHours;
    if (cap !== null && input.hours > cap) throw new ApiError("forbidden", { hours: `max_${cap}` });
    const until = Date.now() + input.hours * 3_600_000;
    await run(c.env.DB, "UPDATE users SET chat_muted_until = ?, chat_mute_reason = ? WHERE id = ?", until, input.reason, target.id);
    await audit(c, "user.chat_muted", "user", target.id, { hours: input.hours, reason: input.reason });
    return c.json({ ok: true, until });
  });

  app.post("/admin/users/:id/unmute", staffGuard, async (c) => {
    const { user } = c.get("auth");
    await rateLimit(c, "write", "admin_write", user.id);
    const target = await loadTarget(c, c.req.param("id"));
    assertCanActOn(c, target, "users.mute");
    await run(c.env.DB, "UPDATE users SET chat_muted_until = NULL, chat_mute_reason = NULL WHERE id = ?", target.id);
    await audit(c, "user.chat_unmuted", "user", target.id);
    return c.json({ ok: true });
  });

  /** Replace an offensive or impersonating username (same rules as choosing one). */
  app.post("/admin/users/:id/rename", perm("users.change_username"), async (c) => {
    const { user } = c.get("auth");
    await rateLimit(c, "write", "admin_write", user.id);
    const target = await loadTarget(c, c.req.param("id"));
    assertCanActOn(c, target, "users.change_username");
    const input = await readJson(c, adminRenameSchema);
    const before = await one<{ username: string }>(c.env.DB, "SELECT username FROM profiles WHERE user_id = ?", target.id);
    if (!before) throw new ApiError("not_found");
    try {
      await run(c.env.DB, "UPDATE profiles SET username = ?, username_key = ? WHERE user_id = ?", input.username, usernameSkeleton(input.username), target.id);
    } catch (e) {
      if (/UNIQUE/i.test(String(e))) throw new ApiError("username_taken");
      throw e;
    }
    await audit(c, "user.renamed", "user", target.id, { from: before.username, to: input.username });
    return c.json({ ok: true, username: input.username });
  });

  /** Reset an inappropriate avatar to one of the stock avatars. */
  app.post("/admin/users/:id/avatar", perm("users.change_avatar"), async (c) => {
    const { user } = c.get("auth");
    await rateLimit(c, "write", "admin_write", user.id);
    const target = await loadTarget(c, c.req.param("id"));
    assertCanActOn(c, target, "users.change_avatar");
    const input = await readJson(c, adminAvatarSchema);
    const before = await one<{ avatar: string }>(c.env.DB, "SELECT avatar FROM profiles WHERE user_id = ?", target.id);
    if (!before) throw new ApiError("not_found");
    await run(c.env.DB, "UPDATE profiles SET avatar = ? WHERE user_id = ?", input.avatar, target.id);
    await audit(c, "user.avatar_changed", "user", target.id, { from: before.avatar, to: input.avatar });
    return c.json({ ok: true });
  });

  /** Set (or reset) a player's rating in one game, e.g. after cheating or a broken match. */
  app.post("/admin/users/:id/rating", perm("users.modify_rating"), async (c) => {
    const { user } = c.get("auth");
    await rateLimit(c, "write", "admin_write", user.id);
    const target = await loadTarget(c, c.req.param("id"));
    const input = await readJson(c, adminRatingSchema);
    assertCan(c, "users.modify_rating", input.gameType);
    assertTargetRank(c, target, "users.modify_rating");
    const before = await one<{ rating: number }>(c.env.DB, "SELECT rating FROM game_ratings WHERE user_id = ? AND game_type = ?", target.id, input.gameType);
    await run(
      c.env.DB,
      "INSERT INTO game_ratings (user_id, game_type, rating, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(user_id, game_type) DO UPDATE SET rating = excluded.rating, updated_at = excluded.updated_at",
      target.id,
      input.gameType,
      input.rating,
      Date.now(),
    );
    await audit(c, "rating.set", "user", target.id, { gameType: input.gameType, from: before?.rating ?? null, to: input.rating });
    return c.json({ ok: true });
  });
}
