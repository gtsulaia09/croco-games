import { describe, expect, it } from "vitest";
import { simulate, testCtx } from "../../../testing";
import { backgammonActionSchema } from "../actions";
import { georgianEngine, GeorgianRules } from "../georgian";
import { backgammonEngine } from "../index";
import { internationalEngine, InternationalRules } from "../international";
import { absPoint, BAR, checkerTotal, countAt, mutualLock, OFF, pipCount, relPointOf, singleMove, startPosition } from "./board";
import type { ShortState } from "./engine";
import { legalSequences, legalSteps, maxDiceToPlay, playSequence, playStep } from "./moves";
import type { Turn } from "./rules";
import { bearOffResult, gamePoints } from "./scoring";
import { atMove, atPreroll, config, diceCtx, expectFifteen, position, scriptedRng } from "./testkit";

const turn = (pos: Turn["pos"], dice: number[], player = 0, hits: number[] = []): Turn => ({ pos, player, dice, hits });
const moves = (steps: Array<{ move: { from: number; to: number; die: number } }>) => steps.map((s) => s.move);

describe("short board: layout, directions, homes", () => {
  it("starts every game with the standard layout: 2 on 24, 5 on 13, 3 on 8, 5 on 6, 15 each", () => {
    const p = startPosition();
    for (const pl of [0, 1]) {
      expect(countAt(p, pl, 24)).toBe(2);
      expect(countAt(p, pl, 13)).toBe(5);
      expect(countAt(p, pl, 8)).toBe(3);
      expect(countAt(p, pl, 6)).toBe(5);
      expect(checkerTotal(p, pl)).toBe(15);
      expect(pipCount(p, pl)).toBe(167);
    }
    expect(p.bar).toEqual([0, 0]);
    expect(p.off).toEqual([0, 0]);
    // No point is shared by both colours.
    expect(p.points.filter((n) => n !== 0)).toHaveLength(8);
  });

  it("moves the players in opposite directions: my point r is the opponent's point 25 − r", () => {
    for (let rel = 1; rel <= 24; rel++) {
      expect(relPointOf(1, absPoint(0, rel))).toBe(25 - rel);
      for (const pl of [0, 1]) expect(relPointOf(pl, absPoint(pl, rel))).toBe(rel);
    }
    // Home boards: player 0 → absolute 0..5, player 1 → absolute 18..23 (diagonally opposite corners).
    expect([1, 2, 3, 4, 5, 6].map((r) => absPoint(0, r))).toEqual([0, 1, 2, 3, 4, 5]);
    expect([1, 2, 3, 4, 5, 6].map((r) => absPoint(1, r))).toEqual([23, 22, 21, 20, 19, 18]);
    // A move always lowers the relative point by the die.
    const r = singleMove(startPosition(), 1, 13, 4)!;
    expect(r.move).toEqual({ from: 13, to: 9, die: 4 });
    expect(countAt(r.pos, 1, 9)).toBe(1);
  });
});

describe.each([
  ["international", InternationalRules],
  ["georgian", GeorgianRules],
] as const)("%s movement", (_name, rules) => {
  // Opponent: blot on my 10 (their 15), block on my 11 (their 14).
  const p = position({ 0: { 13: 2, 8: 1 }, 1: { 15: 1, 14: 2 } });

  it("lands on empty and own points, hits a lone opposing checker, never lands on a block", () => {
    expect(singleMove(p, 0, 13, 1)?.move.to).toBe(12); // empty
    const own = singleMove(p, 0, 13, 5)!;
    expect(countAt(own.pos, 0, 8)).toBe(2); // own point
    const hit = singleMove(p, 0, 13, 3)!;
    expect(hit.hit).toBe(true);
    expect(countAt(hit.pos, 0, 10)).toBe(1);
    expect(hit.pos.bar).toEqual([0, 1]);
    expectFifteen(hit.pos);
    expect(singleMove(p, 0, 13, 2)).toBeNull(); // two opposing checkers
    expect(singleMove(p, 0, 8, 6)?.hit).toBe(false); // 8 → 2 empty
  });

  it("never moves an opposing checker or a checker from an empty point", () => {
    expect(singleMove(p, 0, 10, 1)).toBeNull(); // my 10 holds the opponent's blot
    expect(singleMove(p, 0, 12, 1)).toBeNull(); // empty
    expect(playStep(turn(p, [3, 1]), rules, { from: 11, to: 10 })).toEqual({ ok: false, error: "illegal_move" });
  });

  it("generates whole sequences: two checkers, the same checker twice, either order", () => {
    const start = startPosition();
    const threeOne = legalSequences(turn(start, [3, 1]), rules);
    const made5 = threeOne.find((s) => countAt(s.turn.pos, 0, 5) === 2);
    expect(made5).toBeDefined();
    expect(countAt(made5!.turn.pos, 0, 8)).toBe(2);
    expect(countAt(made5!.turn.pos, 0, 6)).toBe(4);
    const sixFive = legalSequences(turn(start, [6, 5]), rules);
    expect(sixFive.some((s) => countAt(s.turn.pos, 0, 24) === 1 && countAt(s.turn.pos, 0, 13) === 6)).toBe(true);
    for (const s of sixFive) expect(s.moves).toHaveLength(2);
    // The same checker twice; the other order is blocked (my 19 is the opponent's 6-point).
    expect(playSequence(turn(start, [6, 5]), rules, [{ from: 24, to: 18 }, { from: 18, to: 13 }]).ok).toBe(true);
    expect(playSequence(turn(start, [6, 5]), rules, [{ from: 24, to: 19 }, { from: 19, to: 13 }])).toEqual({ ok: false, error: "illegal_move" });
    // Either order of two different checkers is accepted.
    expect(playSequence(turn(start, [3, 1]), rules, [{ from: 6, to: 5 }, { from: 8, to: 5 }]).ok).toBe(true);
    expect(playSequence(turn(start, [3, 1]), rules, [{ from: 8, to: 5 }, { from: 6, to: 5 }]).ok).toBe(true);
  });

  it("plays four moves on doubles and requires all of them", () => {
    const start = startPosition();
    const t = turn(start, [3, 3, 3, 3]);
    expect(maxDiceToPlay(t, rules)).toBe(4);
    for (const s of legalSequences(t, rules)) expect(s.moves).toHaveLength(4);
    expect(playSequence(t, rules, [{ from: 8, to: 5 }, { from: 8, to: 5 }])).toEqual({ ok: false, error: "must_use_maximum_dice" });
    expect(playSequence(t, rules, [{ from: 8, to: 5 }, { from: 8, to: 5 }, { from: 6, to: 3 }, { from: 6, to: 3 }]).ok).toBe(true);
  });

  it("enforces the maximum number of dice over complete sequences", () => {
    // 10 → 8 with the 2 is board-legal, but then the 4 is blocked (my 4 is closed); 10 → 6 then
    // 2 → off plays both dice, so it is the only legal start.
    const q = position({ 0: { 10: 1, 2: 1 }, 1: { 21: 2 } });
    const t = turn(q, [4, 2]);
    expect(maxDiceToPlay(t, rules)).toBe(2);
    expect(moves(legalSteps(t, rules))).toEqual([{ from: 10, to: 6, die: 4 }]);
    expect(playStep(t, rules, { from: 10, to: 8 })).toEqual({ ok: false, error: "must_use_maximum_dice" });
    expect(playSequence(t, rules, [{ from: 10, to: 6 }, { from: 2, to: 0 }]).ok).toBe(true);
  });

  it("plays the higher die when only one of two dice can be played", () => {
    // Either 10 → 6 or 10 → 8 is possible, never both (my 4 is closed): the 4 must be played.
    const q = position({ 0: { 10: 1 }, 1: { 21: 2 } });
    const t = turn(q, [4, 2]);
    expect(maxDiceToPlay(t, rules)).toBe(1);
    expect(moves(legalSteps(t, rules))).toEqual([{ from: 10, to: 6, die: 4 }]);
    expect(playStep(t, rules, { from: 10, to: 8 })).toEqual({ ok: false, error: "must_use_maximum_dice" });
    // If the higher die cannot be played at all, the lower one is played.
    const lowOnly = position({ 0: { 10: 1 }, 1: { 21: 2, 19: 2 } });
    expect(moves(legalSteps(turn(lowOnly, [4, 2]), rules))).toEqual([{ from: 10, to: 8, die: 2 }]);
  });

  it("finds no legal move when everything is blocked", () => {
    // On the bar against a closed home board.
    const closed = position({ 0: { 13: 14 }, 1: { 1: 2, 2: 2, 3: 2, 4: 2, 5: 2, 6: 2 } }, { bar: [1, 0], off: [0, 3] });
    for (const d of [[1, 2], [6, 6, 6, 6], [5, 3]]) expect(maxDiceToPlay(turn(closed, d), rules)).toBe(0);
    expect(legalSequences(turn(closed, [5, 3]), rules)).toEqual([{ moves: [], turn: turn(closed, [5, 3]) }]);
  });
});

describe.each([
  ["international", InternationalRules],
  ["georgian", GeorgianRules],
] as const)("%s bar and re-entry", (_name, rules) => {
  it("re-enters in the opponent's home board before any other move", () => {
    const p = position({ 0: { 13: 5, 6: 9 }, 1: { 6: 5 } }, { bar: [1, 0] });
    const steps = legalSteps(turn(p, [3, 5]), rules);
    expect(steps.every((s) => s.move.from === BAR)).toBe(true);
    expect(moves(steps).map((m) => m.to).sort()).toEqual([20, 22]);
    expect(singleMove(p, 0, 13, 3)).toBeNull();
    expect(playStep(turn(p, [3, 5]), rules, { from: 13, to: 10 })).toEqual({ ok: false, error: "must_enter_from_bar" });
    // After entering, the other die is free.
    const entered = playStep(turn(p, [3, 5]), rules, { from: BAR, to: 22 });
    expect(entered.ok).toBe(true);
    if (entered.ok) expect(legalSteps(entered.step.turn, rules).some((s) => s.move.from === 13)).toBe(true);
  });

  it("enters several checkers from the bar, one per die (four on doubles)", () => {
    const two = position({ 0: { 6: 13 }, 1: {} }, { bar: [2, 0] });
    for (const s of legalSequences(turn(two, [3, 5]), rules)) expect(s.moves.every((m) => m.from === BAR)).toBe(true);
    const three = position({ 0: { 6: 12 }, 1: {} }, { bar: [3, 0] });
    const seqs = legalSequences(turn(three, [2, 2, 2, 2]), rules);
    for (const s of seqs) {
      expect(s.moves.slice(0, 3).every((m) => m.from === BAR && m.to === 23)).toBe(true);
      expect(s.moves).toHaveLength(4);
    }
  });

  it("forfeits a die whose entry point is closed", () => {
    // My 22 (their 3) is closed: only the 5 enters; with two on the bar the 3 is lost.
    const one = position({ 0: { 13: 14 }, 1: { 3: 2 } }, { bar: [1, 0] });
    const t1 = turn(one, [3, 5]);
    expect(maxDiceToPlay(t1, rules)).toBe(2);
    expect(moves(legalSteps(t1, rules))).toEqual([{ from: BAR, to: 20, die: 5 }]);
    const two = position({ 0: { 13: 13 }, 1: { 3: 2 } }, { bar: [2, 0] });
    const t2 = turn(two, [3, 5]);
    expect(maxDiceToPlay(t2, rules)).toBe(1);
    expect(moves(legalSteps(t2, rules))).toEqual([{ from: BAR, to: 20, die: 5 }]);
  });

  it("hits a lone checker on the entry point", () => {
    const p = position({ 0: { 6: 14 }, 1: { 5: 1, 13: 14 } }, { bar: [1, 0] });
    const r = playStep(turn(p, [5, 1]), rules, { from: BAR, to: 20 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.step.hit).toBe(true);
    expect(r.step.turn.pos.bar).toEqual([0, 1]);
    expect(countAt(r.step.turn.pos, 0, 20)).toBe(1);
    expectFifteen(r.step.turn.pos);
  });
});

describe.each([
  ["international", InternationalRules],
  ["georgian", GeorgianRules],
] as const)("%s bearing off", (_name, rules) => {
  it("bears off only with all fifteen checkers home", () => {
    const home = position({ 0: { 6: 2, 3: 1 }, 1: { 24: 2 } });
    expect(singleMove(home, 0, 6, 6)?.move.to).toBe(OFF);
    expect(singleMove(home, 0, 3, 3)?.move.to).toBe(OFF);
    const outside = position({ 0: { 7: 1, 3: 1 }, 1: {} });
    expect(singleMove(outside, 0, 3, 3)).toBeNull();
    expect(singleMove(outside, 0, 3, 2)?.move.to).toBe(1);
    const onBar = position({ 0: { 3: 1 }, 1: {} }, { bar: [1, 0] });
    expect(singleMove(onBar, 0, 3, 3)).toBeNull();
  });

  it("uses a higher die only when no checker is on a higher point", () => {
    const p = position({ 0: { 4: 1, 2: 1 }, 1: {} });
    expect(singleMove(p, 0, 4, 6)?.move.to).toBe(OFF); // legal oversized die
    expect(singleMove(p, 0, 2, 6)).toBeNull(); // illegal: a checker is on 4
    expect(singleMove(p, 0, 4, 3)?.move.to).toBe(1); // moving inside the home board
    const seqs = legalSequences(turn(p, [6, 5]), rules);
    // 4 off with either die, then 2 off with the other.
    expect(seqs.every((s) => s.turn.pos.off[0] === 15)).toBe(true);
  });

  it("bears off several checkers, four with a double", () => {
    const p = position({ 0: { 6: 4, 1: 1 }, 1: {} });
    const t = turn(p, [6, 6, 6, 6]);
    const seqs = legalSequences(t, rules);
    expect(seqs).toHaveLength(1);
    expect(seqs[0]!.turn.pos.off[0]).toBe(14);
    expect(countAt(seqs[0]!.turn.pos, 0, 1)).toBe(1);
  });

  it("must re-enter and come home after being hit while bearing off", () => {
    const p = position({ 0: { 2: 2 }, 1: { 13: 2 } }, { bar: [1, 0] });
    expect(singleMove(p, 0, 2, 2)).toBeNull();
    const entered = playStep(turn(p, [5, 2]), rules, { from: BAR, to: 20 });
    expect(entered.ok).toBe(true);
    if (!entered.ok) return;
    // The entered checker is outside: the 2 cannot bear off; it moves the checker (20 → 18) or 2 → off is refused.
    expect(legalSteps(entered.step.turn, rules).every((s) => s.move.to !== OFF)).toBe(true);
    // Once it is back home, bearing off resumes.
    const back = position({ 0: { 5: 1, 2: 2 }, 1: { 13: 2 } }, { off: [12, 13] });
    expect(legalSteps(turn(back, [5, 2]), rules).some((s) => s.move.to === OFF)).toBe(true);
  });
});

describe("short scoring", () => {
  it("is Oin 1×, Mars 2×, Koks 3× times the cube", () => {
    const won = (loser: Record<number, number>, opts: { bar?: [number, number]; off?: [number, number] } = {}) =>
      bearOffResult(position({ 0: {}, 1: loser }, { off: [15, opts.off?.[1] ?? 15 - Object.values(loser).reduce((a, b) => a + b, 0) - (opts.bar?.[1] ?? 0)], bar: opts.bar }), 0);
    expect(won({ 6: 14 })).toBe("single");
    expect(won({ 6: 15 })).toBe("mars");
    expect(won({ 13: 14 }, { bar: [0, 1] })).toBe("koks");
    expect(won({ 6: 14, 20: 1 })).toBe("koks"); // their 20 = my 5: in the winner's home board
    expect(won({ 6: 14, 18: 1 })).toBe("mars"); // their 18 = my 7: outside the winner's home board
    expect(gamePoints("single", 1)).toBe(1);
    expect(gamePoints("mars", 1)).toBe(2);
    expect(gamePoints("koks", 1)).toBe(3);
    expect(gamePoints("mars", 4)).toBe(8);
    expect(gamePoints("koks", 3)).toBe(9);
    expect(gamePoints("dropped", 2)).toBe(2);
  });

  it("detects a position in which neither player can ever move", () => {
    const lock = position({ 0: { 1: 2, 2: 2, 3: 2, 4: 2, 5: 2, 6: 2 }, 1: { 1: 2, 2: 2, 3: 2, 4: 2, 5: 2, 6: 2 } }, { bar: [1, 1], off: [2, 2] });
    expect(mutualLock(lock)).toBe(true);
    expect(mutualLock(startPosition())).toBe(false);
  });
});

describe.each([
  ["international", internationalEngine],
  ["georgian", georgianEngine],
] as const)("%s dice", (variant, engine) => {
  it("opening roll: one die each, the higher die opens and plays both opening dice", () => {
    const s = engine.create(config(variant), 2, diceCtx(2, 5));
    expect(s.openingRoll).toEqual([2, 5]);
    expect(s.toAct).toBe(1);
    expect(s.phase).toBe("move");
    expect(s.dice).toEqual([2, 5]);
    const a = engine.create(config(variant), 2, diceCtx(6, 1));
    expect(a.toAct).toBe(0);
    expect(a.dice).toEqual([6, 1]);
    // The opener cannot roll again.
    expect(engine.apply(a, 0, { type: "roll" }, testCtx())).toEqual({ ok: false, error: "cannot_roll_now" });
  });

  it("re-rolls tied opening dice, also repeatedly", () => {
    const s = engine.create(config(variant), 2, diceCtx(4, 4, 6, 6, 3, 1));
    expect(s.openingTies).toEqual([
      [4, 4],
      [6, 6],
    ]);
    expect(s.openingRoll).toEqual([3, 1]);
    expect(s.toAct).toBe(0);
    expect(s.dice).toEqual([3, 1]);
  });

  it("rolls two server dice in 1..6; doubles give four moves", () => {
    const seen = new Set<number>();
    for (let seed = 1; seed <= 60; seed++) {
      const s = atPreroll(engine.create(config(variant), 2, testCtx(seed)), 0, startPosition());
      const r = engine.apply(s, 0, { type: "roll" }, testCtx(seed + 1000));
      if (!r.ok) throw new Error(r.error);
      expect(r.state.roll).toHaveLength(2);
      for (const d of r.state.roll) {
        expect(d).toBeGreaterThanOrEqual(1);
        expect(d).toBeLessThanOrEqual(6);
        seen.add(d);
      }
      expect(r.state.dice).toHaveLength(r.state.roll[0] === r.state.roll[1] ? 4 : 2);
    }
    expect(seen.size).toBe(6);
    const s = atPreroll(engine.create(config(variant), 2, testCtx()), 0, startPosition());
    const d = engine.apply(s, 0, { type: "roll" }, diceCtx(4, 4));
    if (!d.ok) throw new Error(d.error);
    expect(d.state.dice).toEqual([4, 4, 4, 4]);
  });

  it("rejects client-chosen dice, out-of-turn and duplicate rolls", () => {
    expect(backgammonActionSchema.safeParse({ type: "roll", dice: [6, 6] }).success).toBe(false);
    const s = atPreroll(engine.create(config(variant), 2, testCtx()), 0, startPosition());
    expect(engine.apply(s, 1, { type: "roll" }, testCtx())).toEqual({ ok: false, error: "not_your_turn" });
    const r = engine.apply(s, 0, { type: "roll" }, diceCtx(5, 2));
    if (!r.ok) throw new Error(r.error);
    expect(engine.apply(r.state, 0, { type: "roll" }, testCtx())).toEqual({ ok: false, error: "cannot_roll_now" });
    expect(engine.apply(r.state, 1, { type: "roll" }, testCtx())).toEqual({ ok: false, error: "not_your_turn" });
    // A move claiming a die that was not rolled is refused.
    const fake = engine.apply(r.state, 0, { type: "move", moves: [{ from: 13, to: 7, die: 6 }, { from: 13, to: 8, die: 5 }] }, testCtx());
    expect(fake.ok).toBe(false);
  });

  it("passes the turn when no die can be played", () => {
    const closed = position({ 0: { 13: 14 }, 1: { 1: 2, 2: 2, 3: 2, 4: 2, 5: 2, 6: 2 } }, { bar: [1, 0], off: [0, 3] });
    const s = atPreroll(engine.create(config(variant), 2, testCtx()), 0, closed);
    const r = engine.apply(s, 0, { type: "roll" }, diceCtx(6, 5));
    if (!r.ok) throw new Error(r.error);
    expect(r.events.some((e) => e.type === "no_moves")).toBe(true);
    expect(r.state.toAct).toBe(1);
    expect(r.state.phase).toBe("preroll");
  });
});

describe.each([
  ["international", internationalEngine],
  ["georgian", georgianEngine],
] as const)("%s full matches with bots", (variant, engine) => {
  it("keeps 15 checkers each after every action and finishes the match", () => {
    for (const [seed, matchLength] of [
      [1, 1],
      [2, 3],
      [3, 5],
      [4, 7],
    ] as const) {
      let games = 0;
      const { state, finished } = simulate(engine, config(variant, { matchLength }), 2, seed, {
        difficulty: ["hard", "medium", "easy"],
        onStep: (st) => {
          expectFifteen(st.pos);
          games = st.history.length;
        },
      });
      expect(finished).toBe(true);
      expect(Math.max(...state.scores)).toBeGreaterThanOrEqual(matchLength);
      // Every game is awarded exactly once.
      const fromHistory = [0, 1].map((p) => state.history.filter((g) => g.winner === p).reduce((a, g) => a + g.points, 0));
      expect(fromHistory).toEqual(state.scores);
      expect(games).toBe(state.history.length);
    }
  });

  it("plays through the combined engine with the variant from the config", () => {
    const { finished, state } = simulate(backgammonEngine, config(variant, { matchLength: 3 }), 2, 9, { difficulty: "medium" });
    expect(finished).toBe(true);
    expect((state as ShortState).config.variant).toBe(variant);
  });

  it("timeout plays a complete legal turn", () => {
    const s = atMove(engine.create(config(variant), 2, testCtx()), 0, startPosition(), [6, 4]);
    const a = engine.timeoutAction(s, 0, { rng: scriptedRng([]), now: 0 });
    const r = engine.apply(s, 0, a, testCtx());
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.state.toAct).toBe(1);
  });
});
