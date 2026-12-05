/**
 * Erti at the room layer: the Durable Object is the only authority — each socket sees only its
 * own hand, moves out of turn and cards that do not match are refused, legal moves reach every
 * player, and a reconnecting player gets the same hand back.
 */
import { describe, expect, it } from "vitest";
import { env, runInDurableObject } from "cloudflare:test";
import { attach, msgId, openRoomSocket, player, type Client } from "./helpers";

const baseRoom = {
  gameType: "uno",
  name: "Erti room",
  visibility: "public",
  maxPlayers: 2,
  allowSpectators: true,
  bots: 0,
  botDifficulty: "easy",
  turnSeconds: 30,
  autoStart: false,
  chatEnabled: true,
  allowInvites: true,
  gameConfig: { target: 100 },
};

interface UnoServerState {
  hands: string[][];
  deck: string[];
  turn: number;
  phase: string;
}

const stateOf = (roomId: string) =>
  runInDurableObject(env.ROOM.get(env.ROOM.idFromName(roomId)), async (instance) => (instance as unknown as { game: { state: UnoServerState } }).game.state);

async function connect(c: Client, roomId: string) {
  const { res } = await openRoomSocket(c, roomId);
  expect(res.status).toBe(101);
  const h = attach(res.webSocket!);
  const hello = await h.next((m) => m.type === "hello");
  return { h, hello };
}

async function startedGame(prefix: string) {
  const a = await player(`${prefix}_a`);
  const b = await player(`${prefix}_b`);
  const created = await a.json("POST", "/api/rooms", baseRoom);
  expect(created.status).toBe(201);
  const roomId = created.body.id as string;
  expect((await b.json("POST", `/api/rooms/${roomId}/join`, {})).status).toBe(200);
  const A = await connect(a, roomId);
  const B = await connect(b, roomId);
  A.h.send({ type: "room.start", id: msgId() });
  let ga = await A.h.next((m) => m.type === "game");
  let gb = await B.h.next((m) => m.type === "game");
  // An opening wild: the first player names the colour before anything else.
  if (ga.view.phase === "color") {
    const first = ga.view.turn === ga.view.you.seat ? A : B;
    first.h.send({ type: "game.action", id: msgId(), rev: ga.rev, action: { type: "color", color: "R" } });
    ga = await A.h.next((m) => m.type === "game" && m.rev === ga.rev + 1);
    gb = await B.h.next((m) => m.type === "game" && m.rev === gb.rev + 1);
  }
  return { a, b, roomId, A, B, ga, gb };
}

describe("Erti rooms", () => {
  it("deals seven cards each and shows every player only their own hand", async () => {
    const { roomId, ga, gb } = await startedGame("erti_view");
    const state = await stateOf(roomId);
    const seatA = ga.view.you.seat as number;
    const seatB = gb.view.you.seat as number;
    expect(ga.view.you.hand).toEqual(state.hands[seatA]);
    expect(gb.view.you.hand).toEqual(state.hands[seatB]);
    expect(ga.view.handCounts[seatB]).toBe(state.hands[seatB]!.length);
    const aJson = JSON.stringify(ga);
    for (const card of state.hands[seatB]!) expect(aJson.includes(`"${card}"`)).toBe(false);
    for (const card of state.deck) expect(aJson.includes(`"${card}"`)).toBe(false);
  });

  it("refuses moves out of turn and cards that do not match, then accepts a legal draw", async () => {
    const { roomId, A, B, ga } = await startedGame("erti_turns");
    const mover = ga.view.turn === ga.view.you.seat ? A : B;
    const waiter = mover === A ? B : A;
    const rev = ga.rev as number;
    const out = { type: "game.action", id: msgId(), rev, action: { type: "draw" } };
    waiter.h.send(out);
    expect((await waiter.h.next((m) => m.type === "error" && m.id === out.id)).code).toBe("not_your_turn");
    // A card the mover does not hold.
    const state = await stateOf(roomId);
    const foreign = state.hands[1 - state.turn]![0]!;
    const bad = { type: "game.action", id: msgId(), rev, action: { type: "play", card: foreign } };
    mover.h.send(bad);
    expect((await mover.h.next((m) => m.type === "error" && m.id === bad.id)).code).toBe("card_not_in_hand");
    // Malformed actions never reach the rules.
    const junk = { type: "game.action", id: msgId(), rev, action: { type: "play", cards: ["R1-1", "R1-2"] } };
    mover.h.send(junk);
    expect((await mover.h.next((m) => m.type === "error" && m.id === junk.id)).code).toBe("invalid_action");
    const draw = { type: "game.action", id: msgId(), rev, action: { type: "draw", keep: true } };
    mover.h.send(draw);
    const seenA = await A.h.next((m) => m.type === "game" && m.rev === rev + 1);
    const seenB = await B.h.next((m) => m.type === "game" && m.rev === rev + 1);
    expect(seenA.view.turn).toBe(seenB.view.turn);
    expect(seenA.view.turn).not.toBe(state.turn);
    expect(seenA.view.handCounts[state.turn]).toBe(state.hands[state.turn]!.length + 1);
  });

  it("a reconnecting player gets the same hand and the current revision back", async () => {
    const { a, roomId, A, ga } = await startedGame("erti_reconnect");
    A.h.ws.close(1000, "bye");
    const again = await connect(a, roomId);
    expect(again.hello.game.rev).toBe(ga.rev);
    expect(again.hello.game.view.you.hand).toEqual(ga.view.you.hand);
  });

  it("checks the table options: teams need four seats, unknown rules are refused", async () => {
    const host = await player("erti_opts");
    expect((await host.json("POST", "/api/rooms", { ...baseRoom, gameConfig: { mode: "teams" } })).status).toBe(400);
    expect((await host.json("POST", "/api/rooms", { ...baseRoom, gameConfig: { stacking: true } })).status).toBe(400);
    expect((await host.json("POST", "/api/rooms", { ...baseRoom, maxPlayers: 11 })).status).toBe(400);
    expect((await host.json("POST", "/api/rooms", { ...baseRoom, maxPlayers: 4, gameConfig: { mode: "teams", target: 500 } })).status).toBe(201);
  });
});
