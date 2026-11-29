import { describe, expect, it } from "vitest";
import { testCtx } from "../../../testing";
import { georgianEngine, GeorgianRules } from "../georgian";
import { backgammonEngine } from "../index";
import { internationalEngine, InternationalRules } from "../international";
import { BAR, countAt, startPosition } from "./board";
import type { ShortState } from "./engine";
import { legalSequences, legalSteps, maxDiceToPlay, playSequence } from "./moves";
import { atMove, atPreroll, config, diceCtx, expectFifteen, position } from "./testkit";

type Engine = typeof internationalEngine;
const ok = (r: ReturnType<Engine["apply"]>): ShortState => {
  if (!r.ok) throw new Error(r.error);
  return r.state;
};

/** Player 0 is one move from finishing: a single checker on the 1-point. */
function nearlyWon(engine: Engine, variant: "international" | "georgian", loser: Record<number, number>, opts: { bar?: [number, number]; matchLength?: number } = {}) {
  const s = engine.create(config(variant, { matchLength: (opts.matchLength ?? 7) as 7 }), 2, testCtx());
  return atMove(s, 0, position({ 0: { 1: 1 }, 1: loser }, { bar: opts.bar }), [2, 1]);
}

// Opponent blot on my 4 (their 21); my checkers on 6 and 7.
const hitCoverPos = () => position({ 0: { 6: 2, 7: 1, 13: 12 }, 1: { 21: 1, 1: 14 } });

describe("international: removing the dice completes the turn", () => {
  const variant = "international";
  const engine = internationalEngine;

  it("keeps the dice until the whole turn is submitted; staged single moves do not exist on the server", () => {
    const s = atMove(engine.create(config(variant), 2, testCtx()), 0, startPosition(), [3, 1]);
    expect(engine.apply(s, 0, { type: "step", move: { from: 8, to: 5 } }, testCtx())).toEqual({ ok: false, error: "remove_dice_to_finish" });
    expect(engine.apply(s, 0, { type: "move", moves: [{ from: 8, to: 5 }] }, testCtx())).toEqual({ ok: false, error: "must_use_maximum_dice" });
    expect(engine.view(s, 0).dice).toEqual([3, 1]);
    expect(engine.view(s, 0).turnCompletion).toBe("removeDice");
    // The opponent can neither roll, move, nor remove these dice.
    expect(engine.apply(s, 1, { type: "roll" }, testCtx())).toEqual({ ok: false, error: "not_your_turn" });
    expect(engine.apply(s, 1, { type: "move", moves: [] }, testCtx())).toEqual({ ok: false, error: "not_your_turn" });
    expect(engine.legalActions(s, 1)).toEqual([]);
    // Removing the dice (submitting the turn; also what a clock button does) completes it.
    const n = ok(engine.apply(s, 0, { type: "move", moves: [{ from: 8, to: 5 }, { from: 6, to: 5 }] }, testCtx()));
    expect(n.toAct).toBe(1);
    expect(n.phase).toBe("preroll");
    expect(n.lastMove).toEqual({ player: 0, dice: [3, 1], moves: [{ from: 8, to: 5, die: 3 }, { from: 6, to: 5, die: 1 }] });
    expect(engine.apply(n, 1, { type: "roll" }, diceCtx(2, 3)).ok).toBe(true);
    // A committed turn cannot be taken back (staging and undo live only in the client).
    expect(engine.apply(s, 0, { type: "undo" }, testCtx())).toEqual({ ok: false, error: "nothing_to_undo" });
  });

  it("does NOT apply the Georgian hit-and-cover restriction", () => {
    const t = { pos: hitCoverPos(), player: 0, dice: [2, 3], hits: [] };
    expect(playSequence(t, InternationalRules, [{ from: 6, to: 4 }, { from: 7, to: 4 }]).ok).toBe(true);
    expect(playSequence(t, GeorgianRules, [{ from: 6, to: 4 }, { from: 7, to: 4 }]).ok).toBe(false);
  });

  it("doubles in powers of two up to 64 with alternating ownership", () => {
    let s = atPreroll(engine.create(config(variant, { matchLength: 11 }), 2, testCtx()), 0);
    expect(engine.legalActions(s, 0)).toEqual([{ type: "roll" }, { type: "double" }]);
    const values: number[] = [];
    let seat = 0;
    for (;;) {
      const r = engine.apply(s, seat, { type: "double" }, testCtx());
      if (!r.ok) {
        expect(r.error).toBe("cube_at_max");
        break;
      }
      expect(r.state.phase).toBe("cube");
      expect(engine.actors(r.state)).toEqual([1 - seat]);
      // The offerer cannot answer, offer again, or roll.
      expect(engine.apply(r.state, seat, { type: "take" }, testCtx())).toEqual({ ok: false, error: "not_your_turn" });
      expect(engine.apply(r.state, 1 - seat, { type: "double" }, testCtx())).toEqual({ ok: false, error: "offer_pending" });
      const taken = ok(engine.apply(r.state, 1 - seat, { type: "take" }, testCtx()));
      expect(taken.cube.owner).toBe(1 - seat);
      expect(engine.apply(taken, 1 - seat, { type: "take" }, testCtx())).toEqual({ ok: false, error: "not_your_turn" });
      values.push(taken.cube.value);
      // The offerer rolls; the owner (opponent) may redouble on their own next turn.
      expect(engine.apply(taken, seat, { type: "double" }, testCtx())).toEqual({ ok: false, error: "not_cube_owner" });
      s = atPreroll(taken, 1 - seat);
      seat = 1 - seat;
    }
    expect(values).toEqual([2, 4, 8, 16, 32, 64]);
  });

  it("forbids doubling after rolling, out of turn, or in a one-point match", () => {
    const s = atMove(engine.create(config(variant, { matchLength: 5 }), 2, testCtx()), 0, startPosition(), [3, 1]);
    expect(engine.apply(s, 0, { type: "double" }, testCtx())).toEqual({ ok: false, error: "double_before_roll" });
    const p = atPreroll(engine.create(config(variant, { matchLength: 5 }), 2, testCtx()), 0);
    expect(engine.apply(p, 1, { type: "double" }, testCtx())).toEqual({ ok: false, error: "not_your_turn" });
    expect(engine.apply(p, 0, { type: "take" }, testCtx())).toEqual({ ok: false, error: "no_offer" });
    const one = atPreroll(engine.create(config(variant, { matchLength: 1 }), 2, testCtx()), 0);
    expect(engine.apply(one, 0, { type: "double" }, testCtx())).toEqual({ ok: false, error: "cube_disabled" });
    expect(engine.view(one, 0).cube.enabled).toBe(false);
  });

  it("a refused double loses the game at the pre-offer value", () => {
    const s = atPreroll(engine.create(config(variant, { matchLength: 7 }), 2, testCtx()), 0);
    s.cube = { value: 2, owner: 0, offer: null };
    const offered = ok(engine.apply(s, 0, { type: "double" }, testCtx()));
    expect(offered.cube.offer).toEqual({ from: 0, value: 4 });
    const dropped = ok(engine.apply(offered, 1, { type: "drop" }, testCtx()));
    expect(dropped.scores).toEqual([2, 0]);
    expect(dropped.lastGame).toMatchObject({ winner: 0, points: 2, kind: "dropped", cube: 2 });
    expect(dropped.game).toBe(s.game + 1);
    expect(dropped.cube).toEqual({ value: 1, owner: null, offer: null });
    expectFifteen(dropped.pos);
  });

  it("Mars and Koks multiply the cube", () => {
    const mars = nearlyWon(engine, variant, { 6: 15 });
    mars.cube = { value: 4, owner: 1, offer: null };
    const m = ok(engine.apply(mars, 0, { type: "move", moves: [{ from: 1, to: 0 }] }, testCtx()));
    expect(m.lastGame).toMatchObject({ kind: "mars", points: 8 });
    const koks = nearlyWon(engine, variant, { 6: 14 }, { bar: [0, 1] });
    koks.cube = { value: 2, owner: 0, offer: null };
    const k = ok(engine.apply(koks, 0, { type: "move", moves: [{ from: 1, to: 0 }] }, testCtx()));
    expect(k.lastGame).toMatchObject({ kind: "koks", points: 6 });
  });

  it("Crawford: the game after a player reaches match point − 1 has no cube, then the cube returns", () => {
    for (const leader of [0, 1]) {
      const s = engine.create(config(variant, { matchLength: 5 }), 2, testCtx());
      const winner = nearlyWon(engine, variant, { 6: 14 }, { matchLength: 5 });
      winner.scores = leader === 0 ? [2, 1] : [1, 4];
      winner.crawford = s.crawford;
      winner.cube = { value: 2, owner: 1, offer: null };
      const prev = winner.scores[leader]!;
      // Player 0 wins a single game × 2.
      let n = ok(engine.apply(winner, 0, { type: "move", moves: [{ from: 1, to: 0 }] }, testCtx()));
      if (leader === 1) {
        // Player 1 was already at 4: this is the first time somebody reaches 4 → Crawford.
        expect(prev).toBe(4);
      }
      expect(n.scores.some((x) => x === 4)).toBe(true);
      expect(n.crawford).toEqual({ game: true, used: true });
      const view = engine.view(n, 0);
      expect(view.cube.crawford).toBe(true);
      expect(view.cube.enabled).toBe(false);
      n = atPreroll(n, 1 - leader);
      expect(engine.apply(n, 1 - leader, { type: "double" }, testCtx())).toEqual({ ok: false, error: "crawford_no_double" });
      expect(engine.legalActions(n, 1 - leader)).toEqual([{ type: "roll" }]);
      // The trailer wins the Crawford game: post-Crawford, the cube is back.
      const fin = atMove(n, 1 - leader, position({ [1 - leader]: { 1: 1 }, [leader]: { 6: 14 } } as never), [2, 1]);
      const post = ok(engine.apply(fin, 1 - leader, { type: "move", moves: [{ from: 1, to: 0 }] }, testCtx()));
      expect(post.phase).not.toBe("over");
      expect(post.crawford).toEqual({ game: false, used: true });
      expect(engine.view(post, 0).cube.enabled).toBe(true);
    }
  });
});

describe("georgian: every move is final", () => {
  const variant = "georgian";
  const engine = georgianEngine;

  it("uses one pair of dice and commits each move at once", () => {
    const s = atMove(engine.create(config(variant), 2, testCtx()), 0, startPosition(), [3, 1]);
    expect(engine.view(s, 0).turnCompletion).toBe("everyMoveFinal");
    expect(engine.legalActions(s, 0).every((a) => a.type === "step")).toBe(true);
    const first = ok(engine.apply(s, 0, { type: "step", move: { from: 8, to: 5 } }, testCtx()));
    expect(first.toAct).toBe(0);
    expect(first.phase).toBe("move");
    expect(first.dice).toEqual([1]);
    expect(countAt(first.pos, 0, 5)).toBe(1);
    // The move cannot be undone, by an undo action or by moving the checker back.
    expect(engine.apply(first, 0, { type: "undo" }, testCtx())).toEqual({ ok: false, error: "moves_are_final" });
    expect(engine.apply(first, 0, { type: "step", move: { from: 5, to: 8 } }, testCtx()).ok).toBe(false);
    expect(engine.apply(first, 1, { type: "roll" }, testCtx())).toEqual({ ok: false, error: "not_your_turn" });
    // The last move ends the turn automatically.
    const second = ok(engine.apply(first, 0, { type: "step", move: { from: 6, to: 5 } }, testCtx()));
    expect(second.toAct).toBe(1);
    expect(second.phase).toBe("preroll");
    expect(second.lastMove?.moves).toEqual([{ from: 8, to: 5, die: 3 }, { from: 6, to: 5, die: 1 }]);
  });

  it("plays doubles as four committed moves and rejects invalid ones", () => {
    let s = atMove(engine.create(config(variant), 2, testCtx()), 0, startPosition(), [2, 2]);
    expect(engine.apply(s, 0, { type: "step", move: { from: 13, to: 10 } }, testCtx())).toEqual({ ok: false, error: "illegal_move" });
    for (let i = 0; i < 4; i++) {
      expect(s.toAct).toBe(0);
      s = ok(engine.apply(s, 0, { type: "step", move: { from: 6, to: 4 } }, testCtx()));
    }
    expect(s.toAct).toBe(1);
    expect(countAt(s.pos, 0, 4)).toBe(4);
  });

  it("keeps the maximum-dice rule across single committed moves", () => {
    const s = atMove(engine.create(config(variant), 2, testCtx()), 0, position({ 0: { 10: 1, 2: 1 }, 1: { 21: 2 } }), [4, 2]);
    expect(engine.apply(s, 0, { type: "step", move: { from: 10, to: 8 } }, testCtx())).toEqual({ ok: false, error: "must_use_maximum_dice" });
    const a = ok(engine.apply(s, 0, { type: "step", move: { from: 10, to: 6 } }, testCtx()));
    expect(a.dice).toEqual([2]);
  });

  it("re-enters from the bar before anything else", () => {
    const s = atMove(engine.create(config(variant), 2, testCtx()), 0, position({ 0: { 13: 14 }, 1: { 3: 2 } }, { bar: [1, 0] }), [3, 5]);
    expect(engine.apply(s, 0, { type: "step", move: { from: 13, to: 10 } }, testCtx())).toEqual({ ok: false, error: "must_enter_from_bar" });
    expect(engine.apply(s, 0, { type: "step", move: { from: BAR, to: 22 } }, testCtx()).ok).toBe(false); // blocked
    const e = ok(engine.apply(s, 0, { type: "step", move: { from: BAR, to: 20 } }, testCtx()));
    expect(e.pos.bar[0]).toBe(0);
    expect(e.dice).toEqual([3]);
  });

  it("forbids hitting in the own home board and covering that point in the same turn", () => {
    const s = atMove(engine.create(config(variant), 2, testCtx()), 0, hitCoverPos(), [2, 3]);
    // Hit with the 2, cover with the 3 — refused.
    const hit = ok(engine.apply(s, 0, { type: "step", move: { from: 6, to: 4 } }, testCtx()));
    expect(hit.pos.bar[1]).toBe(1);
    expect(hit.hits).toEqual([4]);
    expect(engine.apply(hit, 0, { type: "step", move: { from: 7, to: 4 } }, testCtx())).toEqual({ ok: false, error: "georgian_hit_and_cover" });
    expect(engine.legalActions(hit, 0).some((a) => a.type === "step" && a.move.to === 4)).toBe(false);
    // Hit with the 3, cover with the 2 — refused as well, also as a direct API batch.
    expect(engine.apply(s, 0, { type: "move", moves: [{ from: 7, to: 4 }, { from: 6, to: 4 }] }, testCtx())).toEqual({ ok: false, error: "georgian_hit_and_cover" });
    // The hit itself and a different second move are legal.
    expect(engine.apply(hit, 0, { type: "step", move: { from: 6, to: 3 } }, testCtx()).ok).toBe(true);
    // Through the combined engine too.
    expect(backgammonEngine.apply(hit, 0, { type: "step", move: { from: 7, to: 4 } }, testCtx())).toEqual({ ok: false, error: "georgian_hit_and_cover" });
  });

  it("applies the restriction to doubles", () => {
    const t = { pos: position({ 0: { 6: 2, 8: 1, 13: 12 }, 1: { 21: 1, 1: 14 } }), player: 0, dice: [2, 2, 2, 2], hits: [] };
    for (const seq of legalSequences(t, GeorgianRules)) {
      const landings = seq.moves.filter((m) => m.to === 4).length;
      expect(landings).toBeLessThanOrEqual(1);
    }
    expect(legalSequences(t, InternationalRules).some((s) => s.moves.filter((m) => m.to === 4).length >= 2)).toBe(true);
  });

  it("allows ordinary hits: outside the home board covering is fine, and hits without covering", () => {
    // Blot on my 9 (their 16): hitting and covering outside the home board is allowed.
    const t = { pos: position({ 0: { 11: 1, 12: 1, 13: 13 }, 1: { 16: 1, 6: 14 } }), player: 0, dice: [2, 3], hits: [] };
    expect(playSequence(t, GeorgianRules, [{ from: 11, to: 9 }, { from: 12, to: 9 }]).ok).toBe(true);
    // Home-board hit followed by another move: legal.
    const h = { pos: hitCoverPos(), player: 0, dice: [2, 3], hits: [] };
    expect(playSequence(h, GeorgianRules, [{ from: 6, to: 4 }, { from: 13, to: 10 }]).ok).toBe(true);
    expect(legalSteps(h, GeorgianRules).some((s) => s.move.to === 4)).toBe(true);
  });

  it("computes the maximum over sequences allowed by the restriction", () => {
    // Only checkers on 6 and 7 can move with a 2 and a 3 if 13 is blocked... the rule never blocks
    // the whole turn here: a non-covering second move always exists.
    const h = { pos: hitCoverPos(), player: 0, dice: [2, 3], hits: [] };
    expect(maxDiceToPlay(h, GeorgianRules)).toBe(2);
    // A lone checker that can only play both dice by hit-then-cover... covering by the same checker
    // is impossible, so both rule sets agree on a lone checker.
    const lone = { pos: position({ 0: { 9: 1 }, 1: { 21: 1, 13: 14 } }), player: 0, dice: [5, 2], hits: [] };
    expect(maxDiceToPlay(lone, GeorgianRules)).toBe(maxDiceToPlay(lone, InternationalRules));
  });

  it("raises the cube 2 → 3 → 4 → 5 → 6 and no further; no Crawford rule", () => {
    let s = atPreroll(engine.create(config(variant, { matchLength: 11 }), 2, testCtx()), 0);
    const values: number[] = [];
    let seat = 0;
    for (;;) {
      const r = engine.apply(s, seat, { type: "double" }, testCtx());
      if (!r.ok) {
        expect(r.error).toBe("cube_at_max");
        break;
      }
      const taken = ok(engine.apply(r.state, 1 - seat, { type: "take" }, testCtx()));
      expect(taken.cube.owner).toBe(1 - seat);
      values.push(taken.cube.value);
      s = atPreroll(taken, 1 - seat);
      seat = 1 - seat;
    }
    expect(values).toEqual([2, 3, 4, 5, 6]);
    // A player at match point − 1: the cube is still available.
    const c = nearlyWon(engine, variant, { 6: 14 }, { matchLength: 5 });
    c.scores = [3, 0];
    const n = ok(engine.apply(c, 0, { type: "step", move: { from: 1, to: 0 } }, testCtx()));
    expect(n.scores).toEqual([4, 0]);
    expect(n.crawford.game).toBe(false);
    expect(engine.view(n, 0).cube.enabled).toBe(true);
    expect(engine.apply(atPreroll(n, 1), 1, { type: "double" }, testCtx()).ok).toBe(true);
  });

  it("accepted and refused offers", () => {
    const s = atPreroll(engine.create(config(variant, { matchLength: 7 }), 2, testCtx()), 1);
    s.cube = { value: 3, owner: 1, offer: null };
    const offer = ok(engine.apply(s, 1, { type: "double" }, testCtx()));
    expect(offer.cube.offer).toEqual({ from: 1, value: 4 });
    const take = ok(engine.apply(offer, 0, { type: "take" }, testCtx()));
    expect(take.cube).toEqual({ value: 4, owner: 0, offer: null });
    expect(take.toAct).toBe(1);
    expect(take.phase).toBe("preroll");
    const drop = ok(engine.apply(offer, 0, { type: "drop" }, testCtx()));
    expect(drop.scores).toEqual([0, 3]);
    expect(drop.lastGame).toMatchObject({ winner: 1, points: 3, kind: "dropped" });
  });

  it("scores Mars and Koks with the Georgian cube", () => {
    const k = nearlyWon(engine, variant, { 6: 14, 20: 1 });
    k.cube = { value: 3, owner: 0, offer: null };
    const r = ok(engine.apply(k, 0, { type: "step", move: { from: 1, to: 0 } }, testCtx()));
    expect(r.lastGame).toMatchObject({ kind: "koks", points: 9 });
    const m = nearlyWon(engine, variant, { 6: 15 });
    m.cube = { value: 5, owner: 1, offer: null };
    expect(ok(engine.apply(m, 0, { type: "step", move: { from: 1, to: 0 } }, testCtx())).lastGame).toMatchObject({ kind: "mars", points: 10 });
  });

  it("a reconnecting player sees the unfinished turn exactly as the server holds it", () => {
    const s = atMove(engine.create(config(variant), 2, testCtx()), 0, startPosition(), [6, 5]);
    const mid = ok(engine.apply(s, 0, { type: "step", move: { from: 24, to: 18 } }, testCtx()));
    const v = engine.view(structuredClone(mid), 0);
    expect(v.dice).toEqual([5]);
    expect(v.turnMoves).toEqual([{ from: 24, to: 18, die: 6 }]);
    expect(v.you?.steps.length).toBeGreaterThan(0);
    expect(v.you?.steps.every((m) => m.die === 5)).toBe(true);
    expect(engine.view(mid, 1).you?.steps).toEqual([]);
    expect(engine.view(mid, null).you).toBeNull();
  });
});

describe("match scoring", () => {
  it("adds each game once, moves to the next game, ends at the target", () => {
    const s = nearlyWon(internationalEngine, "international", { 6: 14 }, { matchLength: 3 });
    const a = ok(internationalEngine.apply(s, 0, { type: "move", moves: [{ from: 1, to: 0 }] }, testCtx()));
    expect(a.scores).toEqual([1, 0]);
    expect(a.history).toHaveLength(1);
    expect(a.game).toBe(s.game + 1);
    expect(a.phase).toBe("move");
    expectFifteen(a.pos);
    expect(a.pos.off).toEqual([0, 0]);
    // Replaying the same action on the new state is not a second award.
    expect(internationalEngine.apply(a, 0, { type: "move", moves: [{ from: 1, to: 0 }] }, testCtx()).ok).toBe(false);
    const b = nearlyWon(internationalEngine, "international", { 6: 15 }, { matchLength: 3 });
    b.scores = [1, 0];
    const end = ok(internationalEngine.apply(b, 0, { type: "move", moves: [{ from: 1, to: 0 }] }, testCtx()));
    expect(end.scores).toEqual([3, 0]);
    expect(end.phase).toBe("over");
    expect(internationalEngine.isOver(end)).toBe(true);
    expect(internationalEngine.outcome(end).placements).toEqual([1, 2]);
    expect(internationalEngine.apply(end, 1, { type: "roll" }, testCtx())).toEqual({ ok: false, error: "match_over" });
  });

  it("defaults to Georgian Nardi; legacy configs without a variant stay Long Nardi", () => {
    expect(backgammonEngine.configSchema.parse({}).variant).toBe("georgian");
    const legacy = backgammonEngine.create({ variant: "long", matchLength: 1 }, 2, testCtx()) as { config: { variant?: string } };
    delete legacy.config.variant;
    expect((backgammonEngine.view(legacy as never, 0) as { variant: string }).variant).toBe("long");
    expect(backgammonEngine.apply(legacy as never, 0, { type: "double" }, testCtx())).toEqual({ ok: false, error: "unsupported_action" });
  });
});
