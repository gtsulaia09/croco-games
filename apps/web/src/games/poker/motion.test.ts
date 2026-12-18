import { describe, expect, it } from "vitest";
import { holdemEngine, pokerConfigSchema, type PokerAction, type PokerState } from "@corpo/game-engine/games/poker";
import { testCtx } from "@corpo/game-engine/testing";
import { finishedHand, inferAction, newBoardCards, streetClosed, sweptBets } from "./motion";

type Engine = typeof holdemEngine;
const table = (engine: Engine, n: number) => engine.create(pokerConfigSchema.parse({ startingChips: 1000, smallBlind: 5, bigBlind: 10 }), n, testCtx(7));
function step(engine: Engine, s: PokerState, a: PokerAction) {
  const r = engine.apply(s, s.toAct!, a, testCtx(1));
  if (!r.ok) throw new Error(r.error);
  return { prev: engine.view(s, 0), next: engine.view(r.state, 0), state: r.state };
}

describe("reading an action from two views", () => {
  it("tells call, raise, check, bet and fold apart in Hold'em", () => {
    let s = table(holdemEngine, 3);
    let r = step(holdemEngine, s, { type: "call" });
    expect(inferAction(r.prev, r.next)).toMatchObject({ kind: "call", added: 10, to: 10 });
    s = r.state;
    r = step(holdemEngine, s, { type: "raise", to: 30 });
    expect(inferAction(r.prev, r.next)).toMatchObject({ kind: "raise", to: 30 });
    s = r.state;
    r = step(holdemEngine, s, { type: "fold" });
    expect(inferAction(r.prev, r.next)).toMatchObject({ kind: "fold" });
    s = r.state;
    // The last caller closes the street: the flop comes in the same update.
    r = step(holdemEngine, s, { type: "call" });
    expect(streetClosed(r.prev, r.next)).toBe(true);
    expect(inferAction(r.prev, r.next)).toMatchObject({ kind: "call", added: 20, to: 30 });
    expect(newBoardCards(r.prev, r.next)).toHaveLength(3);
    // Every chip in front of a seat goes to the middle, including the closing call.
    const swept = sweptBets(r.prev, r.next);
    expect(swept.reduce((t, b) => t + b.amount, 0)).toBe(r.prev.pot + 20 - (r.prev.pots ?? []).reduce((t, p) => t + p.amount, 0));
    s = r.state;
    r = step(holdemEngine, s, { type: "check" });
    expect(inferAction(r.prev, r.next)).toMatchObject({ kind: "check", added: 0 });
    s = r.state;
    r = step(holdemEngine, s, { type: "raise", to: 40 });
    expect(inferAction(r.prev, r.next)).toMatchObject({ kind: "bet", to: 40 });
  });

  it("marks an all-in, and the hand that ends with the call", () => {
    const fold = step(holdemEngine, table(holdemEngine, 3), { type: "fold" });
    const shove = step(holdemEngine, fold.state, { type: "allin" });
    expect(inferAction(shove.prev, shove.next)).toMatchObject({ kind: "allin", to: 1000 });
    const call = step(holdemEngine, shove.state, { type: "call" });
    // The next hand is already dealt in the same update; the finished one is in lastHand.
    expect(call.next.handNumber).toBe(call.prev.handNumber + 1);
    expect(inferAction(call.prev, call.next)).toBeNull();
    const done = finishedHand(call.prev, call.next);
    expect(done?.handNumber).toBe(call.prev.handNumber);
    expect(done?.board).toHaveLength(5);
    expect(finishedHand(call.next, call.next)).toBeNull();
  });
});
