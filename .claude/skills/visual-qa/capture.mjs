// Visual QA harness for Corpo Games (development tool; not shipped).
//
// Usage (dev server running on :5173, see SKILL.md):
//   node .claude/skills/visual-qa/capture.mjs <outDir> [routeFilter] [viewportFilter] [--lang=en|ka] [--full]
//
// Captures every route at every viewport, reports horizontal overflow, console errors, page
// errors and API calls without a fixture. Signed-in screens: /api/* is answered from the
// fixtures below and the zustand session store is set through Vite's module graph; auth screens
// flip `backendConfigured` in the served config module. No product code is changed for QA.
// Uses the repository's own @playwright/test with the installed Microsoft Edge (PW_CHANNEL,
// default "msedge"); set PW_CHANNEL=chromium if Playwright's Chromium is installed.
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const require = createRequire(new URL("../../../apps/web/package.json", import.meta.url));
const { chromium } = require("@playwright/test");

const args = process.argv.slice(2);
const outDir = args[0];
const routeFilter = args[1] && !args[1].startsWith("--") ? new RegExp(args[1]) : null;
const vpFilter = args[2] && !args[2].startsWith("--") ? new RegExp(args[2]) : null;
const lang = (args.find((a) => a.startsWith("--lang=")) ?? "--lang=ka").slice(7);
const fullPage = args.includes("--full");
const BASE = process.env.QA_BASE ?? "http://localhost:5173/";

export const VIEWPORTS = [
  ["1440x900", 1440, 900],
  ["1280x800", 1280, 800],
  ["1024x768", 1024, 768],
  ["768x1024", 768, 1024],
  ["390x844", 390, 844],
  ["360x800", 360, 800],
  ["844x390", 844, 390],
  ["915x412", 915, 412],
];

const now = Date.now();
const u = (id, username, avatar, admin = false) => ({ id, username, avatar, badges: { admin, moderator: false } });
const ME = u("u_me", "nino_k", "a07");
const PEOPLE = [u("u1", "gio_t", "a03"), u("u2", "tamuna", "a11"), u("u3", "levani88", "a15", true), u("u4", "ana.b", "a19"), u("u5", "dato", "a02"), u("u6", "keti_m", "a22")];

const fixtures = {
  "/api/config/public": { maintenanceMessage: null, announcement: null, guestAccess: true },
  "/api/me": { account: { signInProvider: "password", emailVerified: true, identityVerified: false, guest: false }, profile: { ...ME, locale: lang, showOnline: true, createdAt: now - 9e9 }, roles: [], admin: null, activeRoomId: null },
  "/api/leaders": { items: [{ gameType: "joker", leader: { user: PEOPLE[2], rating: 1842, leadOverSecond: 31 }, youLead: false, yourRank: 14 }, { gameType: "bura3", leader: { user: PEOPLE[0], rating: 1710, leadOverSecond: 12 }, youLead: false, yourRank: null }] },
  "/api/presence/online": { items: PEOPLE.slice(0, 5).map((p, i) => ({ user: p, status: ["online", "in_game", "online", "away", "in_game"][i] })) },
  "/api/friends": { items: PEOPLE.slice(0, 4).map((p, i) => ({ user: p, status: ["online", "in_game", "offline", "away"][i], roomId: i === 1 ? "r_x" : null, gameType: i === 1 ? "joker" : null, since: now - 1e9 })) },
  "/api/me/matches": { items: [["joker", 1, 4, 18], ["bura3", 2, 2, -11], ["durak", 1, 4, 9], ["backgammon", 2, 2, -7], ["uno", 3, 6, null]].map(([g, pl, n, d], i) => ({ matchId: `m${i}`, gameType: g, finishedAt: now - i * 36e5, placement: pl, players: n, score: 0, ratingDelta: d, rated: d !== null })) },
  "/api/rooms": { items: [
    { id: "r1", gameType: "joker", name: "საღამოს ჯოკერი", visibility: "public", hasPassword: false, host: PEOPLE[0], players: 3, maxPlayers: 4, phase: "waiting", stage: null, allowSpectators: true, spectators: 0, createdAt: now - 6e5 },
    { id: "r2", gameType: "joker", name: "Nines only", visibility: "public", hasPassword: true, host: PEOPLE[1], players: 2, maxPlayers: 4, phase: "waiting", stage: null, allowSpectators: false, spectators: 0, createdAt: now - 12e5 },
    { id: "r3", gameType: "joker", name: "ტურნირის ვარჯიში", visibility: "public", hasPassword: false, host: PEOPLE[2], players: 4, maxPlayers: 4, phase: "playing", stage: "set 2", allowSpectators: true, spectators: 3, createdAt: now - 36e5 },
    { id: "r4", gameType: "joker", name: "Slow table", visibility: "public", hasPassword: false, host: PEOPLE[4], players: 1, maxPlayers: 4, phase: "waiting", stage: null, allowSpectators: true, spectators: 0, createdAt: now - 2e5 },
  ] },
  "/api/leaderboards/global": { items: PEOPLE.map((p, i) => ({ rank: i + 1, user: p, gamesLed: 3 - Math.min(i, 3), averagePercentile: 98 - i * 7, strongestGame: ["joker", "bura3", "durak", "backgammon", "uno", "phurti"][i], gamesRanked: 6 - i, firstPlaces: i < 2 ? ["joker"] : [] })) },
  "/api/leaderboards/": { items: PEOPLE.concat([ME]).map((p, i) => ({ rank: i + 1, user: p, rating: 1842 - i * 37, matches: 120 - i * 11, wins: 70 - i * 6, losses: 50 - i * 5, winRate: Math.round((58.3 - i * 3.1) * 10) / 10, recent: ["W", "L", "W", "W", "D"], established: i < 6, leadOverNext: i < 6 ? 37 : null })) },
  "/api/friend-requests": { incoming: [{ id: "fr1", from: PEOPLE[4], to: ME, createdAt: now - 7e6, status: "pending" }], outgoing: [{ id: "fr2", from: ME, to: PEOPLE[5], createdAt: now - 3e7, status: "pending" }] },
  "/api/invitations": { items: [{ id: "i1", from: PEOPLE[1], room: { id: "r1", name: "საღამოს ჯოკერი", gameType: "joker" }, createdAt: now - 6e4, expiresAt: now + 6e5, status: "pending" }] },
  "/api/blocks": { items: [] },
  "/api/notifications": { items: [
    { id: "n1", kind: "game_invitation", createdAt: now - 6e4, read: false, actor: PEOPLE[1], data: { roomId: "r1", roomName: "საღამოს ჯოკერი", gameType: "joker", invitationId: "i1" } },
    { id: "n2", kind: "friend_request", createdAt: now - 7e6, read: false, actor: PEOPLE[4], data: { requestId: "fr1" } },
    { id: "n3", kind: "match_completed", createdAt: now - 4e7, read: true, data: { gameType: "bura3", placement: 1, players: 2, ratingDelta: 14 } },
    { id: "n4", kind: "announcement", createdAt: now - 9e7, read: true, data: { title: "Durak is live", text: "Duraka now has transfer and throw-in variants.", scope: "all" } },
  ], nextCursor: null },
  "/api/me/stats": { items: [["joker", 1612, 88, 47, 41, 0, 14], ["bura3", 1534, 40, 22, 18, 0, 31], ["durak", 1480, 12, 5, 7, 0, null]].map(([g, r, m, w, l, d, rank]) => ({ gameType: g, rating: r, matches: m, wins: w, losses: l, draws: d, rank, established: m > 20 })) },
  "/api/me/sessions": { items: [{ id: "s1", createdAt: now - 9e8, lastSeenAt: now - 6e4, provider: "password", device: "Chrome on Windows", country: "GE", current: true, revoked: false }, { id: "s2", createdAt: now - 2e9, lastSeenAt: now - 8e8, provider: "google.com", device: "Safari on iPhone", country: "GE", current: false, revoked: false }] },
  "/api/me/login-history": { items: [] },
  "/api/users/search": { items: PEOPLE.slice(2, 4) },
};

function fixtureFor(pathname) {
  if (fixtures[pathname]) return fixtures[pathname];
  if (pathname.startsWith("/api/leaderboards/")) return fixtures["/api/leaderboards/"];
  if (pathname.startsWith("/api/invite-links/")) return { room: { id: "r1", name: "საღამოს ჯოკერი", gameType: "joker", host: PEOPLE[0] } };
  return null;
}

export const ROUTES = [
  // [label, hash, signedIn, waitMs]
  ["home", "#/", false],
  ["practice", "#/practice", false],
  ["home-in", "#/", true],
  ["rooms", "#/games/joker", true],
  ["leaderboards", "#/leaderboards", true],
  ["leaderboards-joker", "#/leaderboards/joker", true],
  ["friends", "#/friends", true],
  ["notifications", "#/notifications", true],
  ["settings", "#/settings", true],
  ["invite", "#/invite/abc", true],
  ["practice-out", "#/practice", "signedOut"],
  ["login", "#/login", "signedOut"],
  ["setup", "#/setup", "needsProfile"],
  ["verify", "#/verify", "needsVerification"],
  ["p-joker", "#/practice/joker", false, 1500],
  ["p-japanese_joker", "#/practice/japanese_joker", false, 1500],
  ["p-bura3", "#/practice/bura3", false, 1500],
  ["p-bura5", "#/practice/bura5", false, 1500],
  ["p-phurti", "#/practice/phurti", false, 1500],
  ["p-durak", "#/practice/durak", false, 1500],
  ["p-uno", "#/practice/uno", false, 1500],
  ["p-holdem", "#/practice/holdem", false, 1500],
  ["p-dominoes", "#/practice/dominoes", false, 1500],
  ["p-backgammon", "#/practice/backgammon", false, 1500],
];

async function signIn(page, status = "ready") {
  await page.evaluate(async ([me, status]) => {
    // Use the exact module URL the app loaded (Vite adds ?t= to modules touched by HMR).
    const entry = performance.getEntriesByType("resource").find((e) => e.name.includes("/src/store/session.ts"));
    const m = await import(entry ? new URL(entry.name).pathname + new URL(entry.name).search : "/src/store/session.ts");
    m.useSession.setState(status === "ready" ? { status, me, unread: 2, email: "player@example.test", provider: "password" } : { status, me: null, email: "player@example.test" });
  }, [fixtures["/api/me"], status]);
}

const channel = process.env.PW_CHANNEL ?? "msedge";
const browser = await chromium.launch(channel === "chromium" ? {} : { channel });
const problems = [];
for (const [vpName, width, height] of VIEWPORTS) {
  if (vpFilter && !vpFilter.test(vpName)) continue;
  const isTouch = width < 768 || height < 500;
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, hasTouch: isTouch, isMobile: width < 768, serviceWorkers: "block" });
  await ctx.addInitScript((l) => localStorage.setItem("corpo.locale", l), lang);
  for (const [label, hash, signed, wait = 400] of ROUTES) {
    if (routeFilter && !routeFilter.test(label)) continue;
    const page = await ctx.newPage();
    page.on("pageerror", (e) => problems.push(`${vpName} ${label} pageerror: ${e.message}`));
    page.on("console", (m) => m.type() === "error" && problems.push(`${vpName} ${label} console: ${m.text().slice(0, 200)}`));
    await page.route("**/api/**", (route) => {
      const url = new URL(route.request().url());
      const body = fixtureFor(url.pathname);
      if (!body) problems.push(`${vpName} ${label} unmocked: ${url.pathname}`);
      return route.fulfill({ status: body ? 200 : 404, contentType: "application/json", body: JSON.stringify(body ?? { error: { code: "not_found" } }) });
    });
    // Firebase is not configured in dev: answer getIdToken with null so api() reaches the fixtures.
    await page.route("**/src/lib/firebase.ts*", async (route) => {
      const res = await route.fetch();
      const text = (await res.text()).replace("export async function getIdToken(", "export async function getIdToken() { return null; }\nasync function __origGetIdToken(");
      return route.fulfill({ response: res, body: text });
    });
    if (typeof signed === "string") {
      // Auth screens render only with a backend configured: flip the flag in the served module.
      await page.route("**/src/lib/config.ts*", async (route) => {
        const res = await route.fetch();
        const text = (await res.text()).replace(/export const backendConfigured = [^;]+;/, "export const backendConfigured = true;");
        return route.fulfill({ response: res, body: text });
      });
    }
    if (signed) {
      await page.goto(BASE + "#/practice", { waitUntil: "networkidle" });
      await signIn(page, typeof signed === "string" ? signed : "ready");
      await page.evaluate((h) => (location.hash = h), hash);
      await page.waitForTimeout(1200 + wait);
    } else {
      await page.goto(BASE + hash, { waitUntil: "networkidle" });
      await page.waitForTimeout(wait);
    }
    await page.waitForLoadState("networkidle");
    // Horizontal overflow check
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (overflow > 0) problems.push(`${vpName} ${label} horizontal overflow ${overflow}px`);
    const dir = join(outDir, vpName);
    mkdirSync(dir, { recursive: true });
    await page.screenshot({ path: join(dir, `${label}.png`), fullPage });
    // Joker / Bura open on a table-rules screen: start the table and capture it too.
    const start = page.locator(".jsetup-footer button").last();
    if (await start.count()) {
      await start.click();
      await page.waitForTimeout(2500);
      const ov = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (ov > 0) problems.push(`${vpName} ${label}-table horizontal overflow ${ov}px`);
      await page.screenshot({ path: join(dir, `${label}-table.png`), fullPage });
    }
    await page.close();
  }
  await ctx.close();
}
await browser.close();
console.log(problems.length ? problems.join("\n") : "no problems");
