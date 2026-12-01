/**
 * Engine shared by International Backgammon and Georgian Nardi. Every rule-set difference comes
 * from the `ShortRules` object it is built with (cube progression, Crawford, turn completion,
 * step restriction); this file never tests the variant name.
 */
import type { z } from "zod";
import { deepClone, fail, placementsFromScores, type ApplyResult, type EngineContext, type GameEngine, type PublicEvent } from "../../../core/engine";
import { pick, rollDie } from "../../../core/rng";
import { backgammonActionSchema, type BackgammonAction } from "../actions";
import { backgammonConfigSchema, type BackgammonConfig } from "../config";
import { countAt, diceToPlay, mutualLock, pipCount, type ShortMove, type ShortPosition, startPosition } from "./board";
import { legalSequences, legalSteps, maxDiceToPlay, playSequence, playStep, positionAfter, type Step } from "./moves";
import { nextCubeValue, type ShortRules, type Turn } from "./rules";
import { bearOffResult, gamePoints, type ResultKind } from "./scoring";

export type ShortVariant = ShortRules["variant"];

export interface CubeState {
  /** Current game value (1 = centred cube). */
  value: number;
  /** Seat that owns the cube, or null while it is centred (either player may double). */
  owner: number | null;
  /** Pending offer: who offered and the proposed value. */
  offer: { from: number; value: number } | null;
}

export interface ShortGameResult {
  game: number;
  winner: number;
  points: number;
  kind: ResultKind;
  cube: number;
}

export interface ShortState {
  config: BackgammonConfig;
  pos: ShortPosition;
  /** preroll → (cube) → move → next player's preroll; "cube" = an offer awaits the answer. */
  phase: "preroll" | "cube" | "move" | "over";
  toAct: number;
  /** The pair rolled this turn (both values, even for doubles). */
  roll: number[];
  /** Dice still to be played this turn. */
  dice: number[];
  /** Moves already committed this turn (Georgian commits every move at once). */
  turnMoves: ShortMove[];
  /** Relative points hit this turn (needed by the Georgian hit-and-cover rule). */
  hits: number[];
  scores: [number, number];
  game: number;
  cube: CubeState;
  /** `game`: this game is the Crawford game; `used`: the Crawford game has already been played. */
  crawford: { game: boolean; used: boolean };
  lastMove: { player: number; dice: number[]; moves: ShortMove[] } | null;
  lastGame: ShortGameResult | null;
  /** Single dice that decided the opener of the current game: [player 0, player 1]. */
  openingRoll: [number, number] | null;
  /** Tied opening rolls that had to be repeated. */
  openingTies: Array<[number, number]>;
  /** Every game result of the match, in order (one entry per game: no duplicate awards). */
  history: ShortGameResult[];
}

export interface ShortView {
  variant: ShortVariant;
  phase: ShortState["phase"];
  points: number[];
  bar: [number, number];
  off: [number, number];
  toAct: number | null;
  /** Seat whose answer to a cube offer is awaited (phase "cube"). */
  responder: number | null;
  roll: number[];
  dice: number[];
  turnMoves: ShortMove[];
  hits: number[];
  scores: [number, number];
  matchLength: number;
  game: number;
  pips: [number, number];
  cube: CubeState & { enabled: boolean; crawford: boolean; next: number | null; levels: number[] };
  turnCompletion: ShortRules["turnCompletion"];
  lastMove: ShortState["lastMove"];
  lastGame: ShortGameResult | null;
  openingRoll: [number, number] | null;
  openingTies: Array<[number, number]>;
  you: { player: number; steps: Array<ShortMove & { die: number }>; canDouble: boolean } | null;
}

export function turnOf(state: Pick<ShortState, "pos" | "toAct" | "dice" | "hits">): Turn {
  return { pos: state.pos, player: state.toAct, dice: state.dice, hits: state.hits };
}

/** Whether the cube may be used in the current game (match > 1 point, not the Crawford game). */
export function cubeEnabled(rules: ShortRules, state: ShortState): boolean {
  return state.config.matchLength > 1 && !(rules.crawford && state.crawford.game);
}

/** Why `seat` may not offer the cube now, or null if it may. */
export function doubleError(rules: ShortRules, state: ShortState, seat: number): string | null {
  if (state.phase === "cube") return "offer_pending";
  if (state.toAct !== seat) return "not_your_turn";
  if (state.phase !== "preroll") return "double_before_roll";
  if (state.config.matchLength <= 1) return "cube_disabled";
  if (rules.crawford && state.crawford.game) return "crawford_no_double";
  if (state.cube.owner !== null && state.cube.owner !== seat) return "not_cube_owner";
  if (nextCubeValue(rules, state.cube.value) === null) return "cube_at_max";
  return null;
}

function actor(state: ShortState): number | null {
  if (state.phase === "over") return null;
  if (state.phase === "cube") return 1 - state.cube.offer!.from;
  return state.toAct;
}

export function makeShortEngine(rules: ShortRules): GameEngine<ShortState, BackgammonAction, BackgammonConfig, ShortView> {
  function passTurn(state: ShortState, player: number): void {
    state.toAct = player;
    state.phase = "preroll";
    state.dice = [];
    state.roll = [];
    state.turnMoves = [];
    state.hits = [];
  }

  /** Dice are set for `toAct`: pass at once when nothing can be played. */
  function beginMoves(state: ShortState, ctx: EngineContext, events: PublicEvent[]): void {
    state.phase = "move";
    state.turnMoves = [];
    state.hits = [];
    if (maxDiceToPlay(turnOf(state), rules) > 0) return;
    events.push({ type: "no_moves", seat: state.toAct, dice: [...state.roll] });
    state.lastMove = { player: state.toAct, dice: [...state.roll], moves: [] };
    if (mutualLock(state.pos)) {
      // The lower pip count wins; equal counts are drawn by the secure RNG (no seat is favoured).
      const [p0, p1] = [pipCount(state.pos, 0), pipCount(state.pos, 1)];
      const winner = p0 < p1 ? 0 : p1 < p0 ? 1 : ctx.rng.int(2);
      endGame(state, winner, "deadlock", ctx, events);
      return;
    }
    passTurn(state, 1 - state.toAct);
  }

  function startGame(state: ShortState, ctx: EngineContext, events: PublicEvent[]): void {
    state.game += 1;
    state.pos = startPosition();
    state.cube = { value: 1, owner: null, offer: null };
    state.lastMove = null;
    const L = state.config.matchLength;
    const crawfordGame = rules.crawford && L > 1 && !state.crawford.used && state.scores.some((s) => s === L - 1);
    state.crawford = { game: crawfordGame, used: state.crawford.used || crawfordGame };
    // Opening roll: one die each, ties are rolled again; the higher die opens with both dice.
    const ties: Array<[number, number]> = [];
    let a: number;
    let b: number;
    for (;;) {
      a = rollDie(ctx.rng);
      b = rollDie(ctx.rng);
      if (a !== b) break;
      ties.push([a, b]);
    }
    state.openingRoll = [a, b];
    state.openingTies = ties;
    const starter = a > b ? 0 : 1;
    events.push({ type: "opening_roll", dice: [a, b], ties, starter, game: state.game, crawford: crawfordGame });
    state.toAct = starter;
    state.roll = [a, b];
    state.dice = diceToPlay(a, b);
    beginMoves(state, ctx, events);
  }

  function endGame(state: ShortState, winner: number, kind: ResultKind, ctx: EngineContext, events: PublicEvent[]): void {
    const result: ShortGameResult = { game: state.game, winner, points: gamePoints(kind, state.cube.value), kind, cube: state.cube.value };
    state.scores[winner]! += result.points;
    state.lastGame = result;
    state.history.push({ ...result });
    events.push({ type: "game_end", ...result });
    state.cube.offer = null;
    if (state.scores[winner]! >= state.config.matchLength) {
      state.phase = "over";
      state.dice = [];
      state.roll = [];
      return;
    }
    startGame(state, ctx, events);
  }

  /** Records committed steps; ends the turn (or the game) when nothing more can be played. */
  function commit(state: ShortState, seat: number, steps: Step[], ctx: EngineContext, events: PublicEvent[]): void {
    for (const s of steps) {
      state.pos = s.turn.pos;
      state.dice = s.turn.dice;
      state.hits = s.turn.hits;
      state.turnMoves.push({ ...s.move });
    }
    events.push({ type: "move", seat, moves: steps.map((s) => ({ ...s.move })), hits: steps.filter((s) => s.hit).map((s) => s.move.to) });
    if (state.pos.off[seat] === 15) {
      state.lastMove = { player: seat, dice: [...state.roll], moves: state.turnMoves.map((m) => ({ ...m })) };
      endGame(state, seat, bearOffResult(state.pos, seat), ctx, events);
      return;
    }
    if (maxDiceToPlay(turnOf(state), rules) > 0) return;
    state.lastMove = { player: seat, dice: [...state.roll], moves: state.turnMoves.map((m) => ({ ...m })) };
    events.push({ type: "turn_end", seat });
    passTurn(state, 1 - seat);
  }

  function legal(state: ShortState, seat: number): BackgammonAction[] {
    if (actor(state) !== seat) return [];
    if (state.phase === "cube") return [{ type: "take" }, { type: "drop" }];
    if (state.phase === "preroll") return doubleError(rules, state, seat) === null ? [{ type: "roll" }, { type: "double" }] : [{ type: "roll" }];
    const turn = turnOf(state);
    if (rules.turnCompletion === "everyMoveFinal") return legalSteps(turn, rules).map((s) => ({ type: "step" as const, move: { ...s.move } }));
    return legalSequences(turn, rules).map((s) => ({ type: "move" as const, moves: s.moves.map((m) => ({ ...m })) }));
  }

  return {
    type: "backgammon",
    configSchema: backgammonConfigSchema as unknown as z.ZodType<BackgammonConfig>,
    actionSchema: backgammonActionSchema,
    seatLimits: () => ({ min: 2, max: 2 }),

    create(config, players, ctx) {
      if (players !== 2) throw new Error("Backgammon is a two-player game");
      const state: ShortState = {
        config,
        pos: startPosition(),
        phase: "preroll",
        toAct: 0,
        roll: [],
        dice: [],
        turnMoves: [],
        hits: [],
        scores: [0, 0],
        game: 0,
        cube: { value: 1, owner: null, offer: null },
        crawford: { game: false, used: false },
        lastMove: null,
        lastGame: null,
        openingRoll: null,
        openingTies: [],
        history: [],
      };
      startGame(state, ctx, []);
      return state;
    },

    actors: (state) => {
      const a = actor(state);
      return a === null ? [] : [a];
    },
    legalActions: legal,

    apply(state, seat, action, ctx): ApplyResult<ShortState> {
      if (state.phase === "over") return fail("match_over");
      if (actor(state) !== seat) return fail("not_your_turn");
      const next = deepClone(state);
      const events: PublicEvent[] = [];
      switch (action.type) {
        case "undo":
          return fail(rules.turnCompletion === "everyMoveFinal" ? "moves_are_final" : "nothing_to_undo");
        case "roll": {
          if (next.phase !== "preroll") return fail(next.phase === "cube" ? "offer_pending" : "cannot_roll_now");
          const a = rollDie(ctx.rng);
          const b = rollDie(ctx.rng);
          next.roll = [a, b];
          next.dice = diceToPlay(a, b);
          events.push({ type: "roll", seat, dice: [a, b] });
          beginMoves(next, ctx, events);
          return { ok: true, state: next, events };
        }
        case "double": {
          const err = doubleError(rules, next, seat);
          if (err) return fail(err);
          const value = nextCubeValue(rules, next.cube.value)!;
          next.cube.offer = { from: seat, value };
          next.phase = "cube";
          events.push({ type: "double", seat, value });
          return { ok: true, state: next, events };
        }
        case "take":
        case "drop": {
          if (next.phase !== "cube" || !next.cube.offer) return fail("no_offer");
          const offer = next.cube.offer;
          if (action.type === "take") {
            next.cube = { value: offer.value, owner: seat, offer: null };
            next.phase = "preroll";
            events.push({ type: "take", seat, value: offer.value });
          } else {
            events.push({ type: "drop", seat, value: offer.value });
            // The refuser loses the game at the value before the offer.
            endGame(next, offer.from, "dropped", ctx, events);
          }
          return { ok: true, state: next, events };
        }
        case "step": {
          if (next.phase !== "move") return fail("cannot_move_now");
          if (rules.turnCompletion !== "everyMoveFinal") return fail("remove_dice_to_finish");
          const r = playStep(turnOf(next), rules, action.move);
          if (!r.ok) return fail(r.error);
          commit(next, seat, [r.step], ctx, events);
          return { ok: true, state: next, events };
        }
        case "move": {
          if (next.phase !== "move") return fail("cannot_move_now");
          if (rules.turnCompletion === "removeDice") {
            const r = playSequence(turnOf(next), rules, action.moves);
            if (!r.ok) return fail(r.error);
            commit(next, seat, r.steps, ctx, events);
            return { ok: true, state: next, events };
          }
          // Every move is final: a batch is the same as single steps sent one after another.
          if (action.moves.length === 0) return fail("must_use_maximum_dice");
          const steps: Step[] = [];
          let turn = turnOf(next);
          for (const m of action.moves) {
            if (maxDiceToPlay(turn, rules) === 0) return fail("illegal_move");
            const r = playStep(turn, rules, m);
            if (!r.ok) return fail(r.error);
            steps.push(r.step);
            turn = r.step.turn;
          }
          commit(next, seat, steps, ctx, events);
          return { ok: true, state: next, events };
        }
      }
    },

    view(state, seat): ShortView {
      const act = actor(state);
      const mine = seat !== null && act === seat;
      return {
        variant: rules.variant,
        phase: state.phase,
        points: [...state.pos.points],
        bar: [...state.pos.bar] as [number, number],
        off: [...state.pos.off] as [number, number],
        toAct: state.phase === "over" ? null : state.toAct,
        responder: state.phase === "cube" ? act : null,
        roll: [...state.roll],
        dice: [...state.dice],
        turnMoves: state.turnMoves.map((m) => ({ ...m })),
        hits: [...state.hits],
        scores: [...state.scores] as [number, number],
        matchLength: state.config.matchLength,
        game: state.game,
        pips: [pipCount(state.pos, 0), pipCount(state.pos, 1)],
        cube: {
          ...deepClone(state.cube),
          enabled: cubeEnabled(rules, state),
          crawford: rules.crawford && state.crawford.game,
          next: nextCubeValue(rules, state.cube.value),
          levels: [...rules.cubeLevels],
        },
        turnCompletion: rules.turnCompletion,
        lastMove: state.lastMove ? deepClone(state.lastMove) : null,
        lastGame: state.lastGame ? { ...state.lastGame } : null,
        openingRoll: state.openingRoll ? [...state.openingRoll] : null,
        openingTies: state.openingTies.map((t) => [...t] as [number, number]),
        you:
          seat === null
            ? null
            : {
                player: seat,
                steps: mine && state.phase === "move" ? legalSteps(turnOf(state), rules).map((s) => ({ ...s.move })) : [],
                canDouble: doubleError(rules, state, seat) === null,
              },
      };
    },

    isOver: (state) => state.phase === "over",
    outcome: (state) => ({ placements: placementsFromScores(state.scores), scores: [...state.scores] }),

    timeoutAction(state, _seat, ctx) {
      if (state.phase === "cube") return { type: "take" };
      if (state.phase === "preroll") return { type: "roll" };
      // Moves: play a random complete legal turn (Georgian: the remaining moves, all final).
      const seqs = legalSequences(turnOf(state), rules);
      const chosen = pick(seqs, ctx.rng);
      return { type: "move", moves: chosen.moves.map((m) => ({ ...m })) };
    },

    bot({ view, legal: options, seat, difficulty, rng }) {
      if (options.length === 1) return options[0]!;
      const pos: ShortPosition = { points: [...view.points], bar: [...view.bar] as [number, number], off: [...view.off] as [number, number] };
      if (view.phase === "cube") return shouldTake(pos, seat, difficulty) ? { type: "take" } : { type: "drop" };
      if (view.phase === "preroll") return options.some((o) => o.type === "double") && shouldDouble(pos, seat, difficulty) ? { type: "double" } : { type: "roll" };
      if (difficulty === "easy") return pick(options, rng);
      const turn: Turn = { pos, player: seat, dice: [...view.dice], hits: [...view.hits] };
      const weights = difficulty === "hard" ? HARD : MEDIUM;
      const seqs = legalSequences(turn, rules);
      let best = seqs[0]!;
      let bestScore = -Infinity;
      for (const s of seqs) {
        const score = evaluate(positionAfter(turn, rules, s.moves), seat, weights) + rng.int(100) / 1000;
        if (score > bestScore) {
          bestScore = score;
          best = s;
        }
      }
      if (rules.turnCompletion === "removeDice") {
        return options.find((o) => o.type === "move" && sameSequence(o.moves, best.moves)) ?? { type: "move", moves: best.moves };
      }
      const first = best.moves[0]!;
      return options.find((o) => o.type === "step" && o.move.from === first.from && o.move.to === first.to && o.move.die === first.die) ?? pick(options, rng);
    },

    stage: (state) => (state.phase === "over" ? "finished" : `game ${state.game} · ${state.scores[0]}–${state.scores[1]}`),
  };
}

function sameSequence(a: ShortMove[], b: ShortMove[]): boolean {
  return a.length === b.length && a.every((m, i) => m.from === b[i]!.from && m.to === b[i]!.to && (m.die ?? 0) === (b[i]!.die ?? 0));
}

interface Weights {
  blot: number;
  point: number;
  home: number;
  hit: number;
}
const MEDIUM: Weights = { blot: 2, point: 1.5, home: 1, hit: 8 };
const HARD: Weights = { blot: 4, point: 2, home: 2, hit: 12 };

/** Heuristic position score for `player` (higher is better). */
function evaluate(pos: ShortPosition, player: number, w: Weights): number {
  const opp = 1 - player;
  let score = pipCount(pos, opp) - pipCount(pos, player) + pos.off[player]! * 3 + (pos.bar[opp]! - pos.bar[player]!) * w.hit;
  // Opposing checkers in my coordinates: opponent point q is my point 25 − q; they move upwards.
  const oppAt: number[] = [];
  if (pos.bar[opp]! > 0) oppAt.push(0);
  for (let rel = 1; rel <= 24; rel++) if (countAt(pos, player, rel) < 0) oppAt.push(rel);
  for (let rel = 1; rel <= 24; rel++) {
    const c = countAt(pos, player, rel);
    if (c >= 2) score += w.point + (rel <= 6 ? w.home : 0);
    else if (c === 1) {
      const shooters = oppAt.filter((q) => q < rel && rel - q <= 12).length;
      if (shooters > 0) score -= w.blot * (1 + Math.min(shooters, 3) * 0.3) * (rel <= 12 ? 1.2 : 1);
    }
  }
  return score;
}

function shouldDouble(pos: ShortPosition, seat: number, difficulty: string): boolean {
  if (difficulty === "easy") return false;
  const mine = pipCount(pos, seat);
  const theirs = pipCount(pos, 1 - seat);
  return mine <= theirs * (difficulty === "hard" ? 0.88 : 0.8);
}

function shouldTake(pos: ShortPosition, seat: number, difficulty: string): boolean {
  if (difficulty === "easy") return true;
  const mine = pipCount(pos, seat);
  const theirs = pipCount(pos, 1 - seat);
  return mine <= theirs * 1.22;
}

