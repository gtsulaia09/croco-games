import { describe, expect, it } from "vitest";
import { holdemEngine, omahaEngine, pokerConfigSchema, type PokerAction, type PokerState, type PokerView } from "@corpo/game-engine/games/poker";
import { testCtx } from "@corpo/game-engine/testing";
import { bestHandPreview, betPresets, isSplit, resolvePreAction, wagerAction, winningCards, winningFive } from "./pokerUi";

type Engine = typeof holdemEngine;
const table = (engine: Engine, n: number, over: Record<string, unknown> = {}) =>
  engine.create(pokerConfigSchema.parse({ startingChips: 1000, smallBlind: 5, bigBlind: 10, ...over }), n, testCtx(42));
const act = (engine: Engine, s: PokerState, a: PokerAction): PokerState => {
  const r = engine.apply(s, s.toAct!, a, testCtx(1));
  if (!r.ok) throw new Error(r.error);
  return r.state;
};
const viewOf = (engine: Engine, s: PokerState, seat = s.toAct!) => engine.view(s, seat);
const to = (v: PokerView, id: string) => betPresets(v).find((p) => p.id === id)?.to;

describe("bet presets", () => {
  it("Pot-Limit Omaha: 'Pot' is exactly the largest legal raise the engine allows", () => {
    let s = table(omahaEngine, 2); // heads-up 5/10
    s = act(omahaEngine, s, { type: "call" });
    s = act(omahaEngine, s, { type: "check" }); // flop, pot 20
    let v = viewOf(omahaEngine, s);
    expect(to(v, "pot")).toBe(v.you!.raise!.max); // bet the pot: 20
    expect(to(v, "min")).toBe(10);
    expect(to(v, "half")).toBeUndefined(); // half the pot is the minimum bet, shown once as "Min"
    expect(to(v, "twoThirds")).toBe(13);
    expect(to(v, "threeQuarters")).toBe(15);
    s = act(omahaEngine, s, { type: "raise", to: 20 });
    v = viewOf(omahaEngine, s);
    // Facing 20 into 40: call 20, pot after call 60, raise to 20 + 60 = 80.
    expect(v.you!.raise!.max).toBe(80);
    expect(to(v, "pot")).toBe(80);
    expect(to(v, "half")).toBe(50);
    expect(to(v, "twoThirds")).toBe(60);
    expect(to(v, "threeQuarters")).toBe(65);
    expect(to(v, "min")).toBe(40);
    // All-in is not legal above the pot limit, so it is not offered.
    expect(to(v, "allin")).toBeUndefined();
  });

  it("No-Limit Hold'em: every preset stays inside the legal range and All-in is the stack", () => {
    const s = table(holdemEngine, 3);
    const v = viewOf(holdemEngine, s);
    const range = v.you!.raise!;
    for (const p of betPresets(v)) {
      expect(p.to).toBeGreaterThanOrEqual(range.min);
      expect(p.to).toBeLessThanOrEqual(range.max);
    }
    expect(to(v, "min")).toBe(20); // the minimum raise is one more big blind
    expect(to(v, "allin")).toBe(1000);
    expect(wagerAction(v, 1000)).toEqual({ type: "allin" });
    expect(wagerAction(v, 40)).toEqual({ type: "raise", to: 40 });
  });

  it("merges presets that land on the same amount", () => {
    const s = table(holdemEngine, 3);
    s.players[s.toAct!]!.chips = 22; // short stack: min raise and every pot fraction clamp to the stack
    const v = viewOf(holdemEngine, s);
    const amounts = betPresets(v).map((p) => p.to);
    expect(new Set(amounts).size).toBe(amounts.length);
    expect(betPresets(v).at(-1)!.id).toBe("allin");
  });
});

describe("pre-selected actions", () => {
  const facing = () => viewOf(holdemEngine, table(holdemEngine, 3)); // UTG faces the 10 big blind
  it("Check/Fold folds to a bet and checks when it can", () => {
    expect(resolvePreAction({ kind: "checkFold" }, facing())).toEqual({ type: "fold" });
    let s = table(holdemEngine, 2);
    s = act(holdemEngine, s, { type: "call" });
    expect(resolvePreAction({ kind: "checkFold" }, viewOf(holdemEngine, s))).toEqual({ type: "check" });
  });
  it("Check is dropped when a bet comes in", () => {
    expect(resolvePreAction({ kind: "check" }, facing())).toBeNull();
  });
  it("Call N calls only if the amount is still N", () => {
    expect(resolvePreAction({ kind: "call", amount: 10 }, facing())).toEqual({ type: "call" });
    expect(resolvePreAction({ kind: "call", amount: 5 }, facing())).toBeNull();
  });
});

describe("best-hand preview", () => {
  const flop = (engine: Engine, holes: string[][], board: string[]) => {
    let s = table(engine, 2);
    holes.forEach((h, i) => (s.players[i]!.hole = h));
    s = act(engine, s, { type: "call" });
    s = act(engine, s, { type: "check" });
    s.board = board;
    return s;
  };

  it("Omaha uses exactly two hole cards and three board cards: four hearts on board + one in hand is no flush", () => {
    const s = flop(omahaEngine, [["AH", "KS", "QD", "2C"], ["3C", "4C", "5D", "6D"]], ["9H", "8H", "7H", "JH"]);
    const p = bestHandPreview(viewOf(omahaEngine, s, 0))!;
    expect(p.category).not.toBe("flush");
    expect(p.hole).toHaveLength(2);
    expect(p.board).toHaveLength(3);
  });

  it("Hold'em may play the board with no hole cards", () => {
    const s = flop(holdemEngine, [["2C", "3D"], ["4C", "5D"]], ["TS", "JS", "QS", "KS", "AS"]);
    const p = bestHandPreview(viewOf(holdemEngine, s, 0))!;
    expect(p.category).toBe("royal_flush");
    expect(p.hole).toEqual([]);
    expect(p.board).toHaveLength(5);
  });

  it("shows nothing before the flop", () => {
    expect(bestHandPreview(viewOf(holdemEngine, table(holdemEngine, 2), 0))).toBeNull();
  });

  it("collects the winning cards of a finished hand", () => {
    const set = winningCards({
      handNumber: 1,
      board: ["2C", "3C", "4C", "9D", "KD"],
      awards: [{ seat: 0, amount: 40, pot: 0, category: "flush" }],
      revealed: {},
      hands: { 0: { category: "flush", cards: ["AC", "TC", "2C", "3C", "4C"] }, 1: { category: "one_pair", cards: ["KH", "KD", "4C", "3C", "9D"] } },
      refunded: [],
    });
    expect([...set].sort()).toEqual(["2C", "3C", "4C", "AC", "TC"]);
  });

  it("splits a winner's five into hand and board cards: Hold'em any mix, Omaha exactly 2 + 3", () => {
    for (const engine of [holdemEngine, omahaEngine]) {
      for (let seed = 1; seed <= 30; seed++) {
        let s = engine.create(pokerConfigSchema.parse({ startingChips: 1000, smallBlind: 5, bigBlind: 10 }), 3, testCtx(seed));
        const hand = s.handNumber;
        // Everyone checks or calls down to the showdown.
        while (s.handNumber === hand && s.toAct !== null) {
          const v = engine.view(s, s.toAct);
          s = act(engine, s, v.you!.canCheck ? { type: "check" } : { type: "call" });
        }
        const last = s.lastHand!;
        for (const a of last.awards) {
          const five = winningFive(last, a.seat)!;
          expect(five.hole.length + five.board.length).toBe(5);
          if (engine === omahaEngine) {
            expect(five.hole).toHaveLength(2);
            expect(five.board).toHaveLength(3);
          }
          for (const c of five.board) expect(last.board).toContain(c);
          for (const c of five.hole) expect(last.revealed[a.seat]).toContain(c);
        }
        expect(isSplit(last)).toBe(last.awards.some((a, i) => last.awards.some((b, j) => j !== i && b.pot === a.pot)));
      }
    }
  });
});
