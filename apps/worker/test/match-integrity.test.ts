/**
 * Match integrity at the room layer: who may remove a player mid-match, concurrent joins, the
 * placement of players who leave, and recording a finished match exactly once.
 */
import { describe, expect, it } from "vitest";
import { env, runInDurableObject } from "cloudflare:test";
import { cryptoRng, type GameEngine, type PublicEvent } from "@corpo/game-engine";
import { finalizeMatch } from "../src/ratings";
import { forfeitAwarePlacements } from "../src/room/placements";
import { attach, msgId, openRoomSocket, player, type Client } from "./helpers";

const baseRoom = {
  gameType: "bura3",
  name: "Integrity room",
  visibility: "public",
  maxPlayers: 2,
  allowSpectators: true,
  bots: 0,
  botDifficulty: "easy",
  turnSeconds: 30,
  autoStart: false,
  chatEnabled: true,
  allowInvites: true,
  gameConfig: {},
};

interface Internals {
  room: { phase: string; seats: Array<{ userId?: string; kind: string; forfeited: boolean }>; members: Record<string, { seat: number | null }> };
  game: { state: unknown; matchId: string } | null;
  engine(): GameEngine;
  commitResult(result: { state: unknown; events: PublicEvent[] }, actionId: string | null, source: "human" | "bot" | "timeout"): Promise<string | null>;
  finishMatch(): Promise<void>;
}

const stubFor = (roomId: string) => env.ROOM.get(env.ROOM.idFromName(roomId));
const inside = <T>(roomId: string, fn: (room: Internals) => Promise<T> | T) => runInDurableObject(stubFor(roomId), async (instance) => fn(instance as unknown as Internals));

async function createRoom(host: Client, over: Record<string, unknown> = {}): Promise<string> {
  const res = await host.json("POST", "/api/rooms", { ...baseRoom, ...over });
  if (res.status !== 201) throw new Error(`create failed ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.id as string;
}

async function connect(c: Client, roomId: string) {
  const { res } = await openRoomSocket(c, roomId);
  expect(res.status).toBe(101);
  const h = attach(res.webSocket!);
  const hello = await h.next((m) => m.type === "hello");
  return { h, hello };
}

async function twoPlayerMatch(prefix: string) {
  const a = await player(`${prefix}_a`);
  const b = await player(`${prefix}_b`);
  const roomId = await createRoom(a);
  expect((await b.json("POST", `/api/rooms/${roomId}/join`, {})).status).toBe(200);
  const A = await connect(a, roomId);
  const B = await connect(b, roomId);
  A.h.send({ type: "room.start", id: msgId() });
  const first = await A.h.next((m) => m.type === "game");
  await B.h.next((m) => m.type === "game");
  // 3-Card Bura opens with the colour call of a randomly drawn player.
  const caller = A.hello.you.seat === first.view.chooser ? A : B;
  caller.h.send({ type: "game.action", id: msgId(), rev: 0, action: { type: "color", color: "red" } });
  await A.h.next((m) => m.type === "game" && m.rev === 1);
  await B.h.next((m) => m.type === "game" && m.rev === 1);
  return { a, b, roomId, A, B };
}

/** Every seated member owns exactly the seat that names them. */
async function expectConsistentSeats(roomId: string) {
  const { seats, members } = await inside(roomId, (r) => ({
    seats: r.room.seats.map((s) => s.userId ?? null),
    members: Object.entries(r.room.members).map(([userId, m]) => [userId, m.seat] as const),
  }));
  for (const [userId, seat] of members) if (seat !== null) expect(seats[seat]).toBe(userId);
  const humans = seats.filter((s): s is string => s !== null);
  expect(new Set(humans).size).toBe(humans.length);
}

describe("removing players", () => {
  it("the host cannot remove a player during a match (that would hand them a rated loss)", async () => {
    const { b, roomId, A } = await twoPlayerMatch("kick");
    A.h.send({ type: "room.kick", id: msgId(), userId: b.userId });
    expect((await A.h.next((m) => m.type === "error")).code).toBe("invalid_state");
    const after = await inside(roomId, (r) => ({ seat: r.room.members[b.userId]?.seat ?? null, forfeited: r.room.seats.some((s) => s.forfeited) }));
    expect(after.seat).not.toBeNull();
    expect(after.forfeited).toBe(false);
  });

  it("the host can still remove a player before the match starts", async () => {
    const host = await player("kick_pre");
    const guest = await player("kick_guest");
    const roomId = await createRoom(host);
    expect((await guest.json("POST", `/api/rooms/${roomId}/join`, {})).status).toBe(200);
    const H = await connect(host, roomId);
    const id = msgId();
    H.h.send({ type: "room.kick", id, userId: guest.userId });
    await H.h.next((m) => m.type === "ack" && m.id === id);
    expect(await inside(roomId, (r) => r.room.members[guest.userId] ?? null)).toBeNull();
  });
});

describe("concurrent joins", () => {
  it("two players racing for the last seat never share it", async () => {
    const host = await player("race_host");
    const roomId = await createRoom(host);
    const x = await player("race_x");
    const y = await player("race_y");
    const [rx, ry] = await Promise.all([x.json("POST", `/api/rooms/${roomId}/join`, {}), y.json("POST", `/api/rooms/${roomId}/join`, {})]);
    expect([rx.status, ry.status].filter((s) => s === 200)).toHaveLength(1);
    const loser = rx.status === 200 ? { c: y, res: ry } : { c: x, res: rx };
    expect(loser.res.body.error.code).toBe("room_full");
    await expectConsistentSeats(roomId);
    const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM room_members WHERE room_id = ? AND user_id = ? AND left_at IS NULL").bind(roomId, loser.c.userId).first<{ n: number }>();
    expect(row?.n).toBe(0);
  });

  it("a join that overlaps the start of the match never takes a seat that is already playing", async () => {
    const host = await player("ovl_host");
    const guest = await player("ovl_guest");
    const late = await player("ovl_late");
    const roomId = await createRoom(host, { gameType: "durak", maxPlayers: 3 });
    expect((await guest.json("POST", `/api/rooms/${roomId}/join`, {})).status).toBe(200);
    const H = await connect(host, roomId);
    H.h.send({ type: "room.start", id: msgId() });
    const joined = await late.json("POST", `/api/rooms/${roomId}/join`, {});
    await H.h.next((m) => m.type === "game");
    await expectConsistentSeats(roomId);
    const seated = await inside(roomId, (r) => ({ phase: r.room.phase, seat: r.room.members[late.userId]?.seat ?? null, seats: r.room.seats.length }));
    if (joined.status === 200) {
      // Joined before the start: then the match was dealt for all three seats.
      expect(seated.seat).not.toBeNull();
      expect(seated.seats).toBe(3);
    } else {
      expect(joined.body.error.code).toBe("room_full");
      expect(seated.seat).toBeNull();
    }
  });
});

describe("players who leave a match", () => {
  it("lose even when the bot that finishes their seat wins", async () => {
    const { a, b, roomId } = await twoPlayerMatch("leaver");
    expect((await b.json("POST", `/api/rooms/${roomId}/leave`)).status).toBe(200);
    // A then runs out of time: by the cards the seat B left wins, but B forfeited by leaving.
    const matchId = await inside(roomId, async (r) => {
      const seatA = r.room.members[a.userId]!.seat!;
      const id = r.game!.matchId;
      const result = r.engine().forfeit!(r.game!.state, seatA, { rng: cryptoRng(), now: Date.now() });
      if (!result.ok) throw new Error(result.error);
      await r.commitResult(result, null, "timeout");
      return id;
    });
    const rows = await env.DB.prepare("SELECT user_id, placement, forfeited FROM match_participants WHERE match_id = ?").bind(matchId).all<{ user_id: string; placement: number; forfeited: number }>();
    const byUser = Object.fromEntries(rows.results.map((r) => [r.user_id, r]));
    expect(byUser[a.userId]).toMatchObject({ placement: 1, forfeited: 0 });
    expect(byUser[b.userId]).toMatchObject({ placement: 2, forfeited: 1 });
    const stats = await env.DB.prepare("SELECT user_id, wins, draws, losses FROM game_ratings WHERE game_type = 'bura3' AND user_id IN (?, ?)").bind(a.userId, b.userId).all<{ user_id: string; wins: number; draws: number; losses: number }>();
    const statBy = Object.fromEntries(stats.results.map((r) => [r.user_id, r]));
    expect(statBy[a.userId]).toMatchObject({ wins: 1, draws: 0, losses: 0 });
    expect(statBy[b.userId]).toMatchObject({ wins: 0, draws: 0, losses: 1 });
  });

  it("forfeit-aware placements keep the others' order among themselves", () => {
    expect(forfeitAwarePlacements([true, false], [1, 2])).toEqual([2, 1]);
    expect(forfeitAwarePlacements([false, false], [1, 2])).toEqual([1, 2]);
    expect(forfeitAwarePlacements([false, true, false, false], [1, 1, 2, 2])).toEqual([1, 4, 2, 2]);
    expect(forfeitAwarePlacements([false, true, false, true], [2, 1, 2, 1])).toEqual([1, 3, 1, 3]);
    // With leave times, the first to leave is last among the forfeited seats.
    expect(forfeitAwarePlacements([false, true, false, true], [2, 1, 2, 1], [null, 100, null, 200])).toEqual([1, 4, 1, 3]);
  });

  // Audit CG-07: walking away after a forfeit must not void the match and erase the loss.
  it("records the match when every player has left, ordered by who left first", async () => {
    const { a, b, roomId } = await twoPlayerMatch("ragequit");
    const matchId = await inside(roomId, (r) => r.game!.matchId);
    expect((await b.json("POST", `/api/rooms/${roomId}/leave`)).status).toBe(200);
    expect((await a.json("POST", `/api/rooms/${roomId}/leave`)).status).toBe(200);
    const session = await env.DB.prepare("SELECT status, rated FROM game_sessions WHERE id = ?").bind(matchId).first<{ status: string; rated: number }>();
    expect(session).toMatchObject({ status: "finished", rated: 1 });
    const rows = await env.DB.prepare("SELECT user_id, placement, rating_delta FROM match_participants WHERE match_id = ?").bind(matchId).all<{ user_id: string; placement: number; rating_delta: number }>();
    const byUser = Object.fromEntries(rows.results.map((r) => [r.user_id, r]));
    expect(byUser[a.userId]!.placement).toBeLessThan(byUser[b.userId]!.placement);
    expect(byUser[b.userId]!.rating_delta).toBeLessThan(0);
  });

  // Audit CG-05: leaving or being removed mid-match ends access to the room.
  it("a player who left or was removed mid-match cannot reconnect", async () => {
    const { a, b, roomId } = await twoPlayerMatch("noreturn");
    expect((await b.json("POST", `/api/rooms/${roomId}/leave`)).status).toBe(200);
    expect((await b.json("POST", `/api/rooms/${roomId}/ticket`)).status).not.toBe(200);
    expect((await b.json("POST", `/api/rooms/${roomId}/join`, {})).status).not.toBe(200);

    const c = await twoPlayerMatch("kicked");
    const ticket = (await c.b.json("POST", `/api/rooms/${c.roomId}/ticket`)).body.ticket as string;
    await inside(c.roomId, (r) => (r as unknown as { adminKick(id: string): Promise<unknown> }).adminKick(c.b.userId));
    expect((await c.b.json("POST", `/api/rooms/${c.roomId}/ticket`)).status).toBe(403);
    // A ticket issued before the kick no longer opens a socket either.
    expect((await openRoomSocket(c.b, c.roomId, { ticket })).res.status).toBe(401);
    void a;
  });
});

describe("recording a finished match", () => {
  const base = { roomId: "r_INTEGRITY0000000000", gameType: "bura3" as const, finalRev: 7, eventsJson: "[]", eventsTruncated: false };

  it("never applies ratings or statistics twice for the same match (retry after a restart)", async () => {
    const a = await player("idem_a");
    const b = await player("idem_b");
    const matchId = `m_IDEM${Math.random().toString(36).slice(2, 12)}`;
    const participants = [
      { seat: 0, userId: a.userId, isBot: false, forfeited: false, placement: 1, score: 1 },
      { seat: 1, userId: b.userId, isBot: false, forfeited: false, placement: 2, score: 0 },
    ];
    const first = await finalizeMatch(env.DB, { ...base, matchId, startedAt: Date.now() - 1000, finishedAt: Date.now(), participants });
    const second = await finalizeMatch(env.DB, { ...base, matchId, startedAt: Date.now() - 1000, finishedAt: Date.now() + 5, participants });
    expect(first.rated).toBe(true);
    expect(second.alreadyRecorded).toBe(true);
    expect(second.rated).toBe(true);
    expect(second.changes.map((c) => [c.userId, c.delta]).sort()).toEqual(first.changes.map((c) => [c.userId, c.delta]).sort());
    const row = await env.DB.prepare("SELECT matches, wins, rating FROM game_ratings WHERE user_id = ? AND game_type = 'bura3'").bind(a.userId).first<{ matches: number; wins: number; rating: number }>();
    expect(row).toMatchObject({ matches: 1, wins: 1, rating: first.changes.find((c) => c.userId === a.userId)!.after });
  });

  it("never rates a match that staff voided", async () => {
    const a = await player("void_a");
    const b = await player("void_b");
    const matchId = `m_VOID${Math.random().toString(36).slice(2, 12)}`;
    await env.DB.prepare("INSERT INTO game_sessions (id, room_id, game_type, status, rated, players, humans, started_at) VALUES (?, ?, 'bura3', 'void', 0, 2, 2, ?)")
      .bind(matchId, base.roomId, Date.now() - 1000)
      .run();
    const r = await finalizeMatch(env.DB, {
      ...base,
      matchId,
      startedAt: Date.now() - 1000,
      finishedAt: Date.now(),
      participants: [
        { seat: 0, userId: a.userId, isBot: false, forfeited: false, placement: 1, score: 1 },
        { seat: 1, userId: b.userId, isBot: false, forfeited: false, placement: 2, score: 0 },
      ],
    });
    expect(r).toMatchObject({ rated: false, alreadyRecorded: true, changes: [] });
    const status = await env.DB.prepare("SELECT status FROM game_sessions WHERE id = ?").bind(matchId).first<{ status: string }>();
    expect(status?.status).toBe("void");
    const rating = await env.DB.prepare("SELECT COUNT(*) AS n FROM game_ratings WHERE user_id = ? AND game_type = 'bura3'").bind(a.userId).first<{ n: number }>();
    expect(rating?.n).toBe(0);
  });

  it("records a match once even when the alarm and a move both try to finish it", async () => {
    const { a, b, roomId } = await twoPlayerMatch("twice");
    await inside(roomId, async (r) => {
      const seatB = r.room.members[b.userId]!.seat!;
      const result = r.engine().forfeit!(r.game!.state, seatB, { rng: cryptoRng(), now: Date.now() });
      if (!result.ok) throw new Error(result.error);
      r.game!.state = result.state; // over, not recorded yet (as after a restart)
      await Promise.all([r.finishMatch(), r.finishMatch()]);
    });
    const row = await env.DB.prepare("SELECT matches, wins FROM game_ratings WHERE user_id = ? AND game_type = 'bura3'").bind(a.userId).first<{ matches: number; wins: number }>();
    expect(row).toMatchObject({ matches: 1, wins: 1 });
    expect(await inside(roomId, (r) => r.game)).toBeNull();
  });
});
