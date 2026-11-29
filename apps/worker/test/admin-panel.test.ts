import { describe, expect, it } from "vitest";
import { env, SELF } from "cloudflare:test";
import { currentTimeStep, randomToken, sha256Hex, totpCodeAt } from "@croco/security";
import { attach, msgId, ORIGIN, player, token, type Client } from "./helpers";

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

/**
 * The configured owner with MFA enrolled and a step-up header for admin routes. Enrollment works
 * once per database, so the tests in this file share one admin session (step-up lasts a day).
 */
let adminSession: Promise<{ admin: Client & { userId: string }; stepUp: Record<string, string> }> | null = null;
function adminWithStepUp() {
  adminSession ??= createAdminWithStepUp();
  return adminSession;
}

async function createAdminWithStepUp(): Promise<{ admin: Client & { userId: string }; stepUp: Record<string, string> }> {
  const p = await player("panel_adm");
  p.uid = "owner-firebase-uid";
  p.tok = await token("owner-firebase-uid", { email: "owner@croco.test" });
  // "owner" is a reserved username; another test file may already have created the profile.
  const prof = await p.json("POST", "/api/me/profile", { username: "Giorgi_panel", avatar: "a01", locale: "en" });
  if (prof.status !== 201 && prof.body?.error?.code !== "profile_exists") throw new Error(JSON.stringify(prof.body));
  const me = await p.json("GET", "/api/me");
  const admin = Object.assign(p, { userId: me.body.profile.id as string });
  const start = await admin.json("POST", "/api/admin/mfa/enroll/start");
  if (start.status !== 200) throw new Error(`MFA enrollment unavailable: ${JSON.stringify(start.body)}`);
  const confirm = await admin.json("POST", "/api/admin/mfa/enroll/confirm", { code: totpCodeAt(base32Decode(start.body.secret), currentTimeStep()) });
  if (confirm.status !== 200) throw new Error(`MFA confirm failed: ${JSON.stringify(confirm.body)}`);
  return { admin, stepUp: { "X-Admin-Step-Up": confirm.body.stepUpToken as string } };
}

const roomBody = (gameType: string, name: string) => ({
  gameType,
  name,
  visibility: "public",
  maxPlayers: 3,
  allowSpectators: false,
  bots: 0,
  botDifficulty: "easy",
  turnSeconds: 30,
  autoStart: false,
  chatEnabled: true,
  allowInvites: true,
  gameConfig: {},
});

describe("admin panel: players, games and matches", () => {
  it("shows a player's profile and lets staff mute, rename and re-rate them", async () => {
    const { admin, stepUp } = await adminWithStepUp();
    const target = await player("panel_target");

    const overview = await admin.json("GET", "/api/admin/overview", undefined, stepUp);
    expect(overview.status).toBe(200);
    expect(overview.body.daily).toHaveLength(7);
    expect(typeof overview.body.totalMatches).toBe("number");
    expect(typeof overview.body.mutedUsers).toBe("number");

    const detail = await admin.json("GET", `/api/admin/users/${target.userId}`, undefined, stepUp);
    expect(detail.status).toBe(200);
    expect(detail.body.user.username).toBe(target.username);
    expect(detail.body.user.roles).toEqual([]);
    expect(Array.isArray(detail.body.ratings)).toBe(true);
    expect(Array.isArray(detail.body.matches)).toBe(true);
    expect(detail.body.reports).toMatchObject({ against: 0, filed: 0 });

    // Chat mute and unmute.
    const mute = await admin.json("POST", `/api/admin/users/${target.userId}/mute`, { hours: 24, reason: "Spam in chat" }, stepUp);
    expect(mute.status).toBe(200);
    expect(mute.body.until).toBeGreaterThan(Date.now());
    const muted = await admin.json("GET", `/api/admin/users/${target.userId}`, undefined, stepUp);
    expect(muted.body.user.chat_muted_until).toBeGreaterThan(Date.now());
    expect(muted.body.user.chat_mute_reason).toBe("Spam in chat");
    expect((await admin.json("POST", `/api/admin/users/${target.userId}/unmute`, undefined, stepUp)).status).toBe(200);
    expect((await admin.json("GET", `/api/admin/users/${target.userId}`, undefined, stepUp)).body.user.chat_muted_until).toBeNull();
    // Staff cannot mute themselves (or other admins).
    expect((await admin.json("POST", `/api/admin/users/${admin.userId}/mute`, { hours: 1, reason: "Self test" }, stepUp)).status).toBe(403);

    // Force rename: same rules as choosing a name.
    const newName = `Renamed_${Math.floor(Math.random() * 1e6)}`;
    expect((await admin.json("POST", `/api/admin/users/${target.userId}/rename`, { username: newName }, stepUp)).status).toBe(200);
    expect((await target.json("GET", "/api/me")).body.profile.username).toBe(newName);
    expect((await admin.json("POST", `/api/admin/users/${target.userId}/rename`, { username: "Admin_real" }, stepUp)).status).toBe(400);
    const other = await player("panel_other");
    expect((await admin.json("POST", `/api/admin/users/${other.userId}/rename`, { username: newName }, stepUp)).body.error.code).toBe("username_taken");

    // Rating override.
    expect((await admin.json("POST", `/api/admin/users/${target.userId}/rating`, { gameType: "bura3", rating: 1820 }, stepUp)).status).toBe(200);
    const rated = await admin.json("GET", `/api/admin/users/${target.userId}`, undefined, stepUp);
    expect(rated.body.ratings.find((r: { game_type: string }) => r.game_type === "bura3")?.rating).toBe(1820);
    expect((await admin.json("POST", `/api/admin/users/${target.userId}/rating`, { gameType: "chess", rating: 1500 }, stepUp)).status).toBe(400);

    // Every action is audited.
    const audit = await admin.json("GET", "/api/admin/audit", undefined, stepUp);
    const actions = (audit.body.items as Array<{ action: string }>).map((a) => a.action);
    for (const a of ["user.chat_muted", "user.chat_unmuted", "user.renamed", "rating.set"]) expect(actions).toContain(a);
  });

  it("switches games off for new tables and lists matches", async () => {
    const { admin, stepUp } = await adminWithStepUp();
    const games = await admin.json("GET", "/api/admin/games", undefined, stepUp);
    expect(games.status).toBe(200);
    expect(games.body.items.find((g: { id: string }) => g.id === "omaha")).toMatchObject({ enabled: true });

    expect((await admin.json("PUT", "/api/admin/games/omaha", { enabled: false }, stepUp)).status).toBe(200);
    const host = await player("panel_host");
    const blocked = await host.json("POST", "/api/rooms", roomBody("omaha", "Closed game"));
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe("game_disabled");

    expect((await admin.json("PUT", "/api/admin/games/omaha", { enabled: true }, stepUp)).status).toBe(200);
    expect((await host.json("POST", "/api/rooms", roomBody("omaha", "Open game"))).status).toBe(201);
    expect((await admin.json("PUT", "/api/admin/games/chess", { enabled: false }, stepUp)).status).toBe(404);

    const matches = await admin.json("GET", "/api/admin/matches?game=omaha", undefined, stepUp);
    expect(matches.status).toBe(200);
    expect(Array.isArray(matches.body.items)).toBe(true);
  });

  it("keeps the new admin routes closed to regular players", async () => {
    const p = await player("panel_regular");
    for (const [method, path] of [
      ["GET", `/api/admin/users/${p.userId}`],
      ["POST", `/api/admin/users/${p.userId}/mute`],
      ["POST", `/api/admin/users/${p.userId}/rename`],
      ["POST", `/api/admin/users/${p.userId}/rating`],
      ["GET", "/api/admin/matches"],
      ["GET", "/api/admin/games"],
      ["PUT", "/api/admin/games/joker"],
    ] as const) {
      expect((await p.json(method, path, method === "GET" ? undefined : {})).status, `${method} ${path}`).toBe(403);
    }
  });
});

describe("chat mute and username changes", () => {
  it("refuses chat messages from a muted player but still lets them read", async () => {
    const speaker = await player("mute_speaker");
    const ticket = (await speaker.json("POST", "/api/chat/dominoes/ticket")).body.ticket as string;
    const res = await SELF.fetch("https://api.croco.test/api/chat/dominoes/ws", {
      headers: { Upgrade: "websocket", Origin: ORIGIN, "Sec-WebSocket-Protocol": `croco.v1, t.${ticket}`, "CF-Connecting-IP": speaker.ip },
    });
    expect(res.status).toBe(101);
    const h = attach(res.webSocket!);
    await h.next((m) => m.type === "hello");

    await env.DB.prepare("UPDATE users SET chat_muted_until = ?, chat_mute_reason = 'test' WHERE id = ?").bind(Date.now() + 3_600_000, speaker.userId).run();
    h.send({ type: "chat.send", id: msgId(), text: "can anyone hear me" });
    expect((await h.next((m) => m.type === "error")).code).toBe("muted");

    await env.DB.prepare("UPDATE users SET chat_muted_until = NULL WHERE id = ?").bind(speaker.userId).run();
    const text = `back again ${msgId()}`;
    h.send({ type: "chat.send", id: msgId(), text });
    expect((await h.next((m) => m.type === "chat" && m.message.text === text)).message.text).toBe(text);
  });

  it("lets a player change their own username", async () => {
    const p = await player("self_rename");
    const name = `Fresh_${Math.floor(Math.random() * 1e6)}`;
    expect((await p.json("PATCH", "/api/me/profile", { username: name })).status).toBe(200);
    expect((await p.json("GET", "/api/me")).body.profile.username).toBe(name);
    const q = await player("self_rename_b");
    expect((await q.json("PATCH", "/api/me/profile", { username: name })).body.error.code).toBe("username_taken");
    expect((await q.json("PATCH", "/api/me/profile", { username: "x" })).status).toBe(400);
    expect((await q.json("PATCH", "/api/me/profile", { username: "Moderator_1" })).status).toBe(400);
  });
});

describe("day-long admin step-up", () => {
  it("asks for a fresh code before role changes and ends the session on lock", async () => {
    const { admin } = await adminWithStepUp();
    const target = await player("panel_mod");
    const signedIn = admin.tok;
    // Signed in an hour ago: only a recent authenticator check can prove presence.
    const oldAuth = Math.floor(Date.now() / 1000) - 3600;
    admin.tok = await token("owner-firebase-uid", { email: "owner@croco.test", authTime: oldAuth });
    const stepUpIssuedAt = async (createdAt: number) => {
      const raw = randomToken(32);
      await env.DB.prepare("INSERT INTO admin_step_up (token_hash, user_id, auth_time, expires_at, created_at) VALUES (?, ?, ?, ?, ?)")
        .bind(await sha256Hex(raw), admin.userId, oldAuth, Date.now() + 86_400_000, createdAt)
        .run();
      return { "X-Admin-Step-Up": raw };
    };
    try {
      const grant = { role: "moderator", action: "grant" };
      const hourOld = await stepUpIssuedAt(Date.now() - 3_600_000);
      expect((await admin.json("GET", "/api/admin/overview", undefined, hourOld)).status).toBe(200);
      const refused = await admin.json("POST", `/api/admin/users/${target.userId}/roles`, grant, hourOld);
      expect(refused.status).toBe(403);
      expect(refused.body.error.code).toBe("recent_auth_required");

      const fresh = await stepUpIssuedAt(Date.now());
      expect((await admin.json("POST", `/api/admin/users/${target.userId}/roles`, grant, fresh)).status).toBe(200);
      expect((await admin.json("GET", `/api/admin/users/${target.userId}`, undefined, fresh)).body.user.roles).toContain("moderator");

      expect((await admin.json("POST", "/api/admin/mfa/lock", undefined, fresh)).status).toBe(200);
      expect((await admin.json("GET", "/api/admin/overview", undefined, fresh)).body.error.code).toBe("step_up_required");
    } finally {
      admin.tok = signedIn;
    }
  });
});
