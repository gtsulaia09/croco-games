/**
 * Pure room logic (no Durable Object, no D1): runs in plain Node, see `vitest.unit.config.ts`.
 * The Durable Object flows around it are covered by the workerd suites (rooms, match-integrity …).
 */
import { describe, expect, it } from "vitest";
import { LIMITS, type MatchResult } from "@croco/shared";
import { passwordAttempt, passwordLocked, recordPasswordFailure } from "../../src/room/password";
import { matchParticipants, matchResult, placementsByLeaveOrder } from "../../src/room/results";
import { emptySeat, type GameData, type RoomData, type SeatData } from "../../src/room/state";
import { BOT_DELAY_MS, clockInfo, endClockTurn, IDLE_BOT_DELAY_MS, scheduleTurn } from "../../src/room/turn";
import { roomSnapshot, spectatorCount } from "../../src/room/view";

const NOW = 1_800_000_000_000;
const user = (id: string) => ({ id, username: id, avatar: "a1", badges: { admin: false, moderator: false } });

function human(seat: number, userId: string, extra: Partial<SeatData> = {}): SeatData {
  return { ...emptySeat(seat), kind: "human", userId, connected: true, ...extra };
}
function bot(seat: number): SeatData {
  return { ...emptySeat(seat), kind: "bot", botName: `#${seat}`, difficulty: "medium", connected: true, ready: true };
}

function room(seats: SeatData[], extra: Partial<RoomData> = {}): RoomData {
  const members: RoomData["members"] = {};
  for (const s of seats) if (s.userId) members[s.userId] = { user: user(s.userId), seat: s.seat, spectator: false, muted: false, joinedAt: NOW };
  return {
    id: "r_test",
    gameType: "joker",
    name: "Table",
    visibility: "public",
    passwordHash: null,
    hostId: seats.find((s) => s.userId)?.userId ?? "u_host",
    createdAt: NOW,
    closed: false,
    phase: "playing",
    settings: { turnSeconds: 30, autoStart: false, chatEnabled: true, allowSpectators: true, allowInvites: true, botDifficulty: "medium", disconnectGraceMs: 30_000, gameConfig: {} },
    maxPlayers: seats.length,
    seats,
    members,
    banned: [],
    matchNumber: 1,
    botCounter: 0,
    lastResult: null,
    tickets: {},
    pwFails: {},
    lastHumanSeenAt: NOW,
    ...extra,
  };
}

function game(extra: Partial<GameData> = {}): GameData {
  return { matchId: "m_test", state: {}, rev: 0, turnKey: "", deadline: null, botActAt: null, startedAt: NOW, processed: [], ...extra };
}

describe("turn scheduling", () => {
  it("gives a human the room's turn time and a bot its short delay", () => {
    const r = room([human(0, "u_a"), bot(1)]);
    const g = game();
    scheduleTurn(r, g, 0, NOW, false);
    expect(g).toMatchObject({ turnKey: "0:0", turnBot: false, deadline: NOW + 30_000, botActAt: null, humanDeadline: NOW + 30_000 });
    g.rev = 1;
    scheduleTurn(r, g, 1, NOW, false);
    expect(g).toMatchObject({ turnKey: "1:1", turnBot: true, deadline: null, botActAt: NOW + BOT_DELAY_MS, humanDeadline: null });
  });

  it("lets bots play slower when no human is watching", () => {
    const g = game();
    scheduleTurn(room([human(0, "u_a", { connected: false }), bot(1)]), g, 1, NOW, false);
    expect(g.botActAt).toBe(NOW + IDLE_BOT_DELAY_MS);
  });

  it("leaves a running turn alone unless its controller changed", () => {
    const r = room([human(0, "u_a"), bot(1)]);
    const g = game();
    scheduleTurn(r, g, 0, NOW, false);
    scheduleTurn(r, g, 0, NOW + 5_000, true); // forced, same controller: unchanged
    expect(g.deadline).toBe(NOW + 30_000);
    r.seats[0]!.botControlled = true; // a bot takes the seat over …
    scheduleTurn(r, g, 0, NOW + 6_000, true);
    expect(g).toMatchObject({ deadline: null, botActAt: NOW + 6_000 + IDLE_BOT_DELAY_MS, humanDeadline: NOW + 30_000 });
    r.seats[0]!.botControlled = false; // … and its owner takes it back: the old deadline stands
    scheduleTurn(r, g, 0, NOW + 7_000, true);
    expect(g).toMatchObject({ deadline: NOW + 30_000, botActAt: null });
  });

  it("clears both timers when nobody has to act", () => {
    const g = game({ deadline: NOW + 1, botActAt: NOW + 2 });
    scheduleTurn(room([human(0, "u_a")]), g, undefined, NOW, false);
    expect(g).toMatchObject({ deadline: null, botActAt: null });
  });
});

describe("chess clock", () => {
  it("gives a turn its turn time plus the seat's bank and charges only the overrun", () => {
    const r = room([human(0, "u_a"), human(1, "u_b")]);
    const g = game({ clock: { turnMs: 10_000, banks: [60_000, 60_000], actor: null, turnStartedAt: null } });
    scheduleTurn(r, g, 0, NOW, false);
    expect(g.deadline).toBe(NOW + 10_000 + 60_000);
    expect(clockInfo(g.clock)).toEqual({ turnMs: 10_000, banks: [60_000, 60_000], actor: 0, turnEndsAt: NOW + 10_000 });
    g.rev = 1;
    scheduleTurn(r, g, 1, NOW + 25_000, false); // seat 0 used 15 s over its 10 s turn
    expect(g.clock!.banks).toEqual([45_000, 60_000]);
    expect(g.clock).toMatchObject({ actor: 1, turnStartedAt: NOW + 25_000 });
  });

  it("continues the running turn when the same human acts again", () => {
    const r = room([human(0, "u_a"), human(1, "u_b")]);
    const g = game({ clock: { turnMs: 10_000, banks: [60_000, 60_000], actor: null, turnStartedAt: null } });
    scheduleTurn(r, g, 0, NOW, false);
    g.rev = 1;
    scheduleTurn(r, g, 0, NOW + 4_000, false);
    expect(g.clock).toMatchObject({ actor: 0, turnStartedAt: NOW, banks: [60_000, 60_000] });
  });

  it("never drains a bank below zero", () => {
    const clock = { turnMs: 1_000, banks: [500], actor: 0, turnStartedAt: NOW };
    endClockTurn(clock, NOW + 10_000);
    expect(clock).toEqual({ turnMs: 1_000, banks: [0], actor: null, turnStartedAt: null });
    expect(clockInfo(null)).toBeNull();
  });
});

describe("match results", () => {
  it("places humans who all left by leave order, bots after them", () => {
    const seats = [human(0, "u_a", { forfeited: true, forfeitedAt: NOW + 10 }), bot(1), human(2, "u_c", { forfeited: true, forfeitedAt: NOW + 20 })];
    expect(placementsByLeaveOrder(seats)).toEqual([2, 3, 1]);
  });

  it("puts a forfeited seat last whatever the engine says, and uses a forced result as is", () => {
    const r = room([human(0, "u_a", { forfeited: true, forfeitedAt: NOW }), human(1, "u_b"), bot(2)]);
    const engineSaysSeat0Won = () => ({ placements: [1, 2, 3], scores: [30, 20, 10] });
    expect(matchParticipants(r, game(), engineSaysSeat0Won).map((p) => [p.userId, p.isBot, p.placement, p.score])).toEqual([
      ["u_a", false, 3, 30],
      ["u_b", false, 1, 20],
      [null, true, 2, 10],
    ]);
    let engineAsked = false;
    const forced = matchParticipants(r, game({ forcedResult: { placements: [2, 1, 3] } }), () => {
      engineAsked = true;
      return { placements: [], scores: [] };
    });
    expect(engineAsked).toBe(false);
    expect(forced.map((p) => [p.placement, p.score])).toEqual([[2, 0], [1, 0], [3, 0]]);
  });

  it("announces rating deltas only for recorded, rated matches", () => {
    const r = room([human(0, "u_a"), human(1, "u_b")]);
    const participants = matchParticipants(r, game(), () => ({ placements: [1, 2], scores: [5, 3] }));
    const rated: MatchResult = matchResult(r, game(), participants, NOW, { rated: true, changes: [{ userId: "u_a", before: 1500, after: 1516, delta: 16 }] });
    expect(rated).toMatchObject({ matchId: "m_test", rated: true, finishedAt: NOW });
    expect(rated.entries.map((e) => [e.username, e.placement, e.ratingDelta])).toEqual([
      ["u_a", 1, 16],
      ["u_b", 2, undefined],
    ]);
    expect(matchResult(r, game(), participants, NOW, null)).toMatchObject({ rated: false });
  });
});

describe("room password guessing limits", () => {
  it("locks an account after the per-user limit, then forgets failures outside the window", () => {
    const r = room([human(0, "u_a")]);
    for (let i = 0; i < LIMITS.room.passwordFailuresPerUser; i++) {
      const a = passwordAttempt(r, "u_x", "iphash", NOW + i);
      expect(passwordLocked(a)).toBe(false);
      recordPasswordFailure(r, a, NOW + i);
    }
    expect(passwordLocked(passwordAttempt(r, "u_x", "iphash", NOW + 100))).toBe(true);
    // Another account from the same network is locked too; another network is not.
    expect(passwordLocked(passwordAttempt(r, "u_y", "iphash", NOW + 100))).toBe(true);
    expect(passwordLocked(passwordAttempt(r, "u_y", "other", NOW + 100))).toBe(false);
    expect(passwordLocked(passwordAttempt(r, "u_x", "iphash", NOW + LIMITS.room.passwordFailureWindowMs + 10))).toBe(false);
  });

  it("caps guesses for the whole room", () => {
    const r = room([human(0, "u_a")]);
    r.pwFails["room"] = Array.from({ length: LIMITS.room.passwordFailuresPerRoomPerHour }, (_, i) => NOW - i);
    expect(passwordLocked(passwordAttempt(r, "u_new", null, NOW))).toBe(true);
    expect(passwordLocked(passwordAttempt(r, "u_new", null, NOW + 60 * 60_000))).toBe(false);
  });
});

describe("room snapshot", () => {
  it("shows whether a password exists but never the hash, and counts spectators", () => {
    const r = room([human(0, "u_a"), bot(1)], { passwordHash: "pbkdf2-sha256$1$salt$hash", phase: "waiting" });
    r.members["u_s"] = { user: user("u_s"), seat: null, spectator: true, muted: false, joinedAt: NOW };
    const snap = roomSnapshot(r, [0, 1]);
    expect(snap).toMatchObject({ hasPassword: true, spectators: 1, teams: [0, 1], phase: "waiting" });
    expect(JSON.stringify(snap)).not.toContain("pbkdf2");
    expect(snap.seats[1]).toMatchObject({ occupant: "bot", botName: "#1", botDifficulty: "medium", connected: true });
    expect(spectatorCount(r)).toBe(1);
    expect(roomSnapshot({ ...r, closed: true }, null).phase).toBe("finished");
  });
});
