import { describe, expect, it } from "vitest";
import { env } from "cloudflare:test";
import { currentTimeStep, randomId, randomToken, sha256Hex, totpCodeAt } from "@corpo/security";
import { player, token, type Client } from "./helpers";
import { csvCell, toCsv } from "../src/admin/csv";

function base32Decode(input: string): Uint8Array {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of input.replace(/=+$/, "")) {
    value = (value << 5) | alphabet.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

/** The configured owner with MFA enrolled (once per database) and a step-up header. */
let adminSession: Promise<{ admin: Client & { userId: string }; stepUp: Record<string, string> }> | null = null;
function adminWithStepUp() {
  adminSession ??= (async () => {
    const p = await player("tools_adm");
    p.uid = "owner-firebase-uid";
    p.tok = await token("owner-firebase-uid", { email: "owner@corpo.test" });
    const prof = await p.json("POST", "/api/me/profile", { username: "Giorgi_tools", avatar: "a01", locale: "en" });
    if (prof.status !== 201 && prof.body?.error?.code !== "profile_exists") throw new Error(JSON.stringify(prof.body));
    const me = await p.json("GET", "/api/me");
    const admin = Object.assign(p, { userId: me.body.profile.id as string });
    const start = await admin.json("POST", "/api/admin/mfa/enroll/start");
    if (start.status !== 200) throw new Error(`MFA enrollment unavailable: ${JSON.stringify(start.body)}`);
    const confirm = await admin.json("POST", "/api/admin/mfa/enroll/confirm", { code: totpCodeAt(base32Decode(start.body.secret), currentTimeStep()) });
    if (confirm.status !== 200) throw new Error(`MFA confirm failed: ${JSON.stringify(confirm.body)}`);
    return { admin, stepUp: { "X-Admin-Step-Up": confirm.body.stepUpToken as string } };
  })();
  return adminSession;
}

/** A moderator with MFA enrolled and a valid step-up token (seeded directly in D1). */
async function moderatorWithStepUp(): Promise<{ mod: Client & { userId: string }; stepUp: Record<string, string> }> {
  const authTime = Math.floor(Date.now() / 1000) - 5;
  const mod = await player("tools_mod", { authTime });
  const now = Date.now();
  const raw = randomToken(32);
  await env.DB.batch([
    env.DB.prepare("INSERT INTO roles (user_id, role, granted_by, granted_at) VALUES (?, 'moderator', NULL, ?)").bind(mod.userId, now),
    env.DB.prepare("INSERT INTO staff_assignments (id, user_id, role_id, granted_by, granted_at) VALUES (?, ?, 'moderator', 'test', ?)").bind(randomId("sa"), mod.userId, now),
    env.DB.prepare("INSERT INTO admin_mfa (user_id, secret_enc, key_version, enrolled_at, last_used_step, created_at) VALUES (?, 'x', 1, ?, NULL, ?)").bind(mod.userId, now, now),
    env.DB.prepare("INSERT INTO admin_step_up (token_hash, user_id, auth_time, expires_at, created_at) VALUES (?, ?, ?, ?, ?)").bind(await sha256Hex(raw), mod.userId, authTime, now + 3_600_000, now),
  ]);
  return { mod, stepUp: { "X-Admin-Step-Up": raw } };
}

/** A finished, rated 2-player bura3 match: `winner` +16, `loser` −16, with matching rating rows. */
async function seedFinishedMatch(winner: string, loser: string): Promise<string> {
  const id = randomId("m");
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO game_sessions (id, room_id, game_type, status, rated, players, humans, started_at, finished_at, final_rev) VALUES (?, ?, 'bura3', 'finished', 1, 2, 2, ?, ?, 10)").bind(id, randomId("r"), now - 600_000, now),
    env.DB.prepare("INSERT INTO match_participants (match_id, seat, user_id, is_bot, forfeited, placement, score, rating_before, rating_after, rating_delta, finished_at, game_type) VALUES (?, 0, ?, 0, 0, 1, 11, 1500, 1516, 16, ?, 'bura3')").bind(id, winner, now),
    env.DB.prepare("INSERT INTO match_participants (match_id, seat, user_id, is_bot, forfeited, placement, score, rating_before, rating_after, rating_delta, finished_at, game_type) VALUES (?, 1, ?, 0, 0, 2, 4, 1500, 1484, -16, ?, 'bura3')").bind(id, loser, now),
    env.DB.prepare("INSERT INTO game_ratings (user_id, game_type, rating, matches, rated, wins, draws, losses, updated_at) VALUES (?, 'bura3', 1516, 1, 1, 1, 0, 0, ?)").bind(winner, now),
    env.DB.prepare("INSERT INTO game_ratings (user_id, game_type, rating, matches, rated, wins, draws, losses, updated_at) VALUES (?, 'bura3', 1484, 1, 1, 0, 0, 1, ?)").bind(loser, now),
  ]);
  return id;
}

const rating = (userId: string) => env.DB.prepare("SELECT rating, matches, rated, wins, losses FROM game_ratings WHERE user_id = ? AND game_type = 'bura3'").bind(userId).first<{ rating: number; matches: number; rated: number; wins: number; losses: number }>();

describe("admin announcements", () => {
  it("sends a staff message to one player and a broadcast to everyone", async () => {
    const { admin, stepUp } = await adminWithStepUp();
    const target = await player("ann_target");

    const direct = await admin.json("POST", "/api/admin/announcements", { audience: "user", userId: target.userId, title: "Fair play", text: "Please keep the chat friendly." }, stepUp);
    expect(direct.status).toBe(200);
    let inbox = await target.json("GET", "/api/notifications");
    expect(inbox.body.items[0]).toMatchObject({ kind: "announcement", read: false, data: { title: "Fair play", text: "Please keep the chat friendly.", scope: "user" } });

    const all = await admin.json("POST", "/api/admin/announcements", { audience: "all", title: "Tournament", text: "Bura cup starts on Friday at 20:00." }, stepUp);
    expect(all.status).toBe(200);
    expect(all.body.stored).toBeGreaterThanOrEqual(2);
    inbox = await target.json("GET", "/api/notifications");
    const broadcast = inbox.body.items.find((n: { data: { scope?: string } }) => n.data.scope === "all");
    expect(broadcast).toMatchObject({ kind: "announcement", data: { title: "Tournament" } });
    expect(broadcast.id).toMatch(/^n_[A-Za-z0-9]{16,32}$/);
    // The stored per-user id can be marked as read like any other notification.
    expect((await target.json("POST", "/api/notifications/read", { ids: [broadcast.id] })).status).toBe(200);

    // Strict schemas: unknown keys, a missing userId and empty text are refused.
    expect((await admin.json("POST", "/api/admin/announcements", { audience: "all", title: "Hi there", text: "Hello all", extra: 1 }, stepUp)).status).toBe(400);
    expect((await admin.json("POST", "/api/admin/announcements", { audience: "user", title: "Hi there", text: "Hello" }, stepUp)).status).toBe(400);
    expect((await admin.json("POST", "/api/admin/announcements", { audience: "all", title: "Hi there", text: "" }, stepUp)).status).toBe(400);

    const history = await admin.json("GET", "/api/admin/announcements", undefined, stepUp);
    expect(history.body.items.map((a: { audience: string }) => a.audience)).toEqual(expect.arrayContaining(["all", "user"]));
    const actions = (await admin.json("GET", "/api/admin/audit", undefined, stepUp)).body.items.map((a: { action: string }) => a.action);
    expect(actions).toEqual(expect.arrayContaining(["announcement.direct", "announcement.broadcast"]));
  });

  it("lets moderators message one player but never broadcast", async () => {
    const { mod, stepUp } = await moderatorWithStepUp();
    const target = await player("ann_mod_target");
    expect((await mod.json("POST", "/api/admin/announcements", { audience: "user", userId: target.userId, title: "Warning", text: "Second warning for spam." }, stepUp)).status).toBe(200);
    expect((await mod.json("POST", "/api/admin/announcements", { audience: "all", title: "Hello all", text: "Moderators cannot do this." }, stepUp)).status).toBe(403);
  });
});

describe("voiding matches", () => {
  it("voids a finished match once, reverting ratings and results", async () => {
    const { admin, stepUp } = await adminWithStepUp();
    const a = await player("void_a");
    const b = await player("void_b");
    const matchId = await seedFinishedMatch(a.userId, b.userId);

    const res = await admin.json("POST", `/api/admin/matches/${matchId}/void`, { reason: "Server crash during the deal" }, stepUp);
    expect(res.status).toBe(200);
    expect(res.body.alreadyVoid).toBe(false);
    expect(await rating(a.userId)).toMatchObject({ rating: 1500, matches: 0, rated: 0, wins: 0 });
    expect(await rating(b.userId)).toMatchObject({ rating: 1500, matches: 0, rated: 0, losses: 0 });
    const session = await env.DB.prepare("SELECT status FROM game_sessions WHERE id = ?").bind(matchId).first<{ status: string }>();
    expect(session?.status).toBe("void");
    const deltas = await env.DB.prepare("SELECT rating_delta FROM match_participants WHERE match_id = ?").bind(matchId).all<{ rating_delta: number | null }>();
    expect(deltas.results.every((r) => r.rating_delta === null)).toBe(true);

    // Idempotent: a second void changes nothing.
    const again = await admin.json("POST", `/api/admin/matches/${matchId}/void`, { reason: "Server crash during the deal" }, stepUp);
    expect(again.body.alreadyVoid).toBe(true);
    expect(await rating(a.userId)).toMatchObject({ rating: 1500, matches: 0 });

    const voided = await admin.json("GET", `/api/admin/matches?status=void&user=${a.userId}`, undefined, stepUp);
    expect(voided.body.items.map((m: { id: string }) => m.id)).toContain(matchId);
    const actions = (await admin.json("GET", "/api/admin/audit", undefined, stepUp)).body.items.map((x: { action: string }) => x.action);
    expect(actions).toContain("match.voided");
  });

  it("validates void requests and keeps them away from moderators and players", async () => {
    const { admin, stepUp } = await adminWithStepUp();
    const { mod, stepUp: modStepUp } = await moderatorWithStepUp();
    const a = await player("void_c");
    const b = await player("void_d");
    const matchId = await seedFinishedMatch(a.userId, b.userId);
    expect((await admin.json("POST", `/api/admin/matches/${matchId}/void`, { reason: "x" }, stepUp)).status).toBe(400);
    expect((await admin.json("POST", `/api/admin/matches/${matchId}/void`, { reason: "Long enough", force: true }, stepUp)).status).toBe(400);
    expect((await admin.json("POST", "/api/admin/matches/m_doesnotexist000000/void", { reason: "Long enough" }, stepUp)).status).toBe(404);
    expect((await admin.json("POST", "/api/admin/matches/bad/void", { reason: "Long enough" }, stepUp)).status).toBe(404);
    expect((await mod.json("POST", `/api/admin/matches/${matchId}/void`, { reason: "Long enough" }, modStepUp)).status).toBe(403);
    expect((await a.json("POST", `/api/admin/matches/${matchId}/void`, { reason: "Long enough" })).status).toBe(403);
    expect((await admin.json("POST", "/api/admin/rooms/bad/void-match", { reason: "Long enough" }, stepUp)).status).toBe(404);
    expect((await admin.json("POST", `/api/admin/rooms/r_${"a".repeat(20)}/void-match`, { reason: "x" }, stepUp)).status).toBe(400);
    expect((await a.json("POST", `/api/admin/rooms/r_${"a".repeat(20)}/void-match`, { reason: "Long enough" })).status).toBe(403);
    expect(await rating(a.userId)).toMatchObject({ rating: 1516, matches: 1 });
  });
});

describe("admin statistics, filters, history and exports", () => {
  it("reports per-game statistics and filters matches strictly", async () => {
    const { admin, stepUp } = await adminWithStepUp();
    const stats = await admin.json("GET", "/api/admin/stats/games?days=14", undefined, stepUp);
    expect(stats.status).toBe(200);
    expect(stats.body.days).toHaveLength(14);
    const bura3 = stats.body.games.find((g: { gameType: string }) => g.gameType === "bura3");
    expect(bura3.perDay).toHaveLength(14);
    expect((await admin.json("GET", "/api/admin/stats/games?days=365", undefined, stepUp)).status).toBe(400);

    const today = new Date().toISOString().slice(0, 10);
    expect((await admin.json("GET", `/api/admin/matches?game=bura3&from=${today}&to=${today}`, undefined, stepUp)).status).toBe(200);
    expect((await admin.json("GET", "/api/admin/matches?from=yesterday", undefined, stepUp)).status).toBe(400);
    expect((await admin.json("GET", "/api/admin/matches?sort=evil", undefined, stepUp)).status).toBe(400);
  });

  it("shows a player's moderation history", async () => {
    const { admin, stepUp } = await adminWithStepUp();
    const target = await player("hist_target");
    await admin.json("POST", `/api/admin/users/${target.userId}/mute`, { hours: 1, reason: "Spam in chat" }, stepUp);
    const h = await admin.json("GET", `/api/admin/users/${target.userId}/history`, undefined, stepUp);
    expect(h.status).toBe(200);
    expect(h.body.history[0]).toMatchObject({ action: "user.chat_muted", details: { reason: "Spam in chat" } });
    expect(h.body.history[0].actor.id).toBe(admin.userId);
    expect(Array.isArray(h.body.reportsFiled)).toBe(true);
  });

  it("exports users and matches as CSV for admins only", async () => {
    const { admin, stepUp } = await adminWithStepUp();
    const { mod, stepUp: modStepUp } = await moderatorWithStepUp();
    const users = await admin.json("GET", "/api/admin/export/users", undefined, stepUp);
    expect(users.status).toBe(200);
    expect(users.body.csv.startsWith("\uFEFFid,username,email")).toBe(true);
    expect(users.body.rows).toBeGreaterThan(0);
    const matches = await admin.json("GET", "/api/admin/export/matches?game=bura3", undefined, stepUp);
    expect(matches.status).toBe(200);
    expect(matches.body.csv).toContain("participants");
    expect((await admin.json("GET", "/api/admin/export/users?all=1", undefined, stepUp)).status).toBe(400);
    expect((await mod.json("GET", "/api/admin/export/users", undefined, modStepUp)).status).toBe(403);
    const actions = (await admin.json("GET", "/api/admin/audit", undefined, stepUp)).body.items.map((x: { action: string }) => x.action);
    expect(actions).toEqual(expect.arrayContaining(["export.users", "export.matches"]));
  });

  it("escapes CSV cells and neutralises spreadsheet formulas", () => {
    expect(csvCell("plain")).toBe("plain");
    expect(csvCell('say "hi", ok')).toBe('"say ""hi"", ok"');
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell("-5+3")).toBe("'-5+3");
    expect(csvCell(-5)).toBe("-5");
    expect(csvCell(null)).toBe("");
    expect(toCsv(["a", "b"], [[1, "x\ny"]])).toBe('\uFEFFa,b\r\n1,"x\ny"\r\n');
  });

  it("keeps the new routes closed to regular players", async () => {
    const p = await player("tools_regular");
    for (const [method, path] of [
      ["GET", "/api/admin/stats/games"],
      ["GET", "/api/admin/announcements"],
      ["POST", "/api/admin/announcements"],
      ["GET", `/api/admin/users/${p.userId}/history`],
      ["GET", "/api/admin/export/users"],
      ["GET", "/api/admin/export/matches"],
    ] as const) {
      expect((await p.json(method, path, method === "GET" ? undefined : {})).status, `${method} ${path}`).toBe(403);
    }
  });
});
