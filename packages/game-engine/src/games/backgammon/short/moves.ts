/**
 * Legal-move generation for the short rule sets. The engine evaluates complete move SEQUENCES,
 * never a single die in isolation:
 *  - the maximum number of dice that can be played must be played (all four on doubles);
 *  - if only one of two different dice can be played and either could be, the higher one;
 *  - a checker on the bar must enter before any other move (enforced by `singleMove`);
 *  - the rule set's own step restriction (Georgian hit-and-cover) prunes the tree, so the maximum
 *    is computed over the sequences that are legal under that rule set.
 * A single step is legal exactly when, after it, the remaining dice can still be played to the
 * turn's maximum — so committing moves one by one (Georgian) and submitting the whole sequence
 * (International) are validated by the same function.
 */
import { BAR, positionKey, singleMove, type ShortMove, type ShortPosition } from "./board";
import type { ShortRules, Turn } from "./rules";

export interface Step {
  move: ShortMove & { die: number };
  hit: boolean;
  turn: Turn;
}

type Memo = Map<string, number>;

function turnKey(turn: Turn, rules: ShortRules): string {
  return `${positionKey(turn.pos)}#${[...turn.dice].sort().join("")}#${rules.restrictionKey(turn)}`;
}

function removeDie(dice: number[], die: number): number[] {
  const i = dice.indexOf(die);
  return [...dice.slice(0, i), ...dice.slice(i + 1)];
}

/** Every single move that is board-legal and allowed by the rule set's restriction. */
function candidates(turn: Turn, rules: ShortRules, ignoreRestriction = false): Step[] {
  const out: Step[] = [];
  const { pos, player } = turn;
  for (const die of new Set(turn.dice)) {
    const sources = pos.bar[player]! > 0 ? [BAR] : Array.from({ length: 24 }, (_, i) => 24 - i);
    for (const from of sources) {
      const r = singleMove(pos, player, from, die);
      if (!r) continue;
      if (!ignoreRestriction && !rules.stepAllowed(turn, r.move, r.hit)) continue;
      out.push({
        move: r.move,
        hit: r.hit,
        turn: { pos: r.pos, player, dice: removeDie(turn.dice, die), hits: r.hit ? [...turn.hits, r.move.to] : turn.hits },
      });
    }
  }
  return out;
}

function depth(turn: Turn, rules: ShortRules, memo: Memo): number {
  if (turn.dice.length === 0) return 0;
  const key = turnKey(turn, rules);
  const known = memo.get(key);
  if (known !== undefined) return known;
  let best = 0;
  for (const c of candidates(turn, rules)) {
    best = Math.max(best, 1 + depth(c.turn, rules, memo));
    if (best === turn.dice.length) break;
  }
  memo.set(key, best);
  return best;
}

function steps(turn: Turn, rules: ShortRules, memo: Memo): Step[] {
  const d = depth(turn, rules, memo);
  if (d === 0) return [];
  let out = candidates(turn, rules).filter((c) => depth(c.turn, rules, memo) === d - 1);
  // Higher-die rule: only one of two different dice can be played → the higher one if possible.
  if (d === 1 && turn.dice.length === 2 && turn.dice[0] !== turn.dice[1]) {
    const higher = Math.max(...turn.dice);
    const withHigher = out.filter((c) => c.move.die === higher);
    if (withHigher.length) out = withHigher;
  }
  return out;
}

/** Number of dice that can still be played this turn (0 = the turn is over / passes). */
export function maxDiceToPlay(turn: Turn, rules: ShortRules): number {
  return depth(turn, rules, new Map());
}

/** Legal next single moves (each keeps the maximum-dice and higher-die rules satisfiable). */
export function legalSteps(turn: Turn, rules: ShortRules): Step[] {
  return steps(turn, rules, new Map());
}

/** Every legal complete way to play the turn, one representative per distinct final position. */
export function legalSequences(turn: Turn, rules: ShortRules): Array<{ moves: Array<ShortMove & { die: number }>; turn: Turn }> {
  const memo: Memo = new Map();
  const finals = new Map<string, { moves: Array<ShortMove & { die: number }>; turn: Turn }>();
  const seen = new Set<string>();
  const visit = (t: Turn, moves: Array<ShortMove & { die: number }>) => {
    const next = steps(t, rules, memo);
    if (next.length === 0) {
      const key = positionKey(t.pos);
      if (!finals.has(key)) finals.set(key, { moves, turn: t });
      return;
    }
    const key = turnKey(t, rules);
    if (seen.has(key)) return;
    seen.add(key);
    for (const s of next) visit(s.turn, [...moves, s.move]);
  };
  visit(turn, []);
  return [...finals.values()];
}

const sameMove = (step: Step, m: ShortMove) => step.move.from === m.from && step.move.to === m.to && (m.die === undefined || m.die === step.move.die);

/** Why a single move is not legal now (error code). */
function stepError(turn: Turn, rules: ShortRules, m: ShortMove): string {
  const all = candidates(turn, rules, true).filter((c) => sameMove(c, m));
  if (all.length === 0) return turn.pos.bar[turn.player]! > 0 && m.from !== BAR ? "must_enter_from_bar" : "illegal_move";
  if (all.every((c) => !rules.stepAllowed(turn, c.move, c.hit))) return rules.restrictionError;
  return "must_use_maximum_dice";
}

/**
 * Plays one move of the turn. If the client gave no die and two dice could make the same move
 * (bearing off), the smaller die that keeps the turn legal is used.
 */
export function playStep(turn: Turn, rules: ShortRules, m: ShortMove): { ok: true; step: Step } | { ok: false; error: string } {
  const legal = steps(turn, rules, new Map())
    .filter((s) => sameMove(s, m))
    .sort((a, b) => a.move.die - b.move.die);
  if (legal[0]) return { ok: true, step: legal[0] };
  return { ok: false, error: stepError(turn, rules, m) };
}

/**
 * Replays a complete submitted turn. The moves must be a legal sequence that plays the maximum
 * number of dice; dice are assigned by backtracking when a move could use either die.
 */
export function playSequence(turn: Turn, rules: ShortRules, moves: ShortMove[]): { ok: true; turn: Turn; steps: Step[] } | { ok: false; error: string } {
  const memo: Memo = new Map();
  const required = depth(turn, rules, memo);
  if (moves.length !== required) return { ok: false, error: "must_use_maximum_dice" };
  let firstError: string | null = null;
  const go = (t: Turn, i: number, acc: Step[]): Step[] | null => {
    if (i === moves.length) return acc;
    const m = moves[i]!;
    const options = steps(t, rules, memo).filter((s) => sameMove(s, m));
    if (options.length === 0 && firstError === null) firstError = stepError(t, rules, m);
    for (const s of options) {
      const r = go(s.turn, i + 1, [...acc, s]);
      if (r) return r;
    }
    return null;
  };
  const played = go(turn, 0, []);
  if (!played) return { ok: false, error: firstError ?? "illegal_move_sequence" };
  return { ok: true, turn: played.length ? played[played.length - 1]!.turn : turn, steps: played };
}

/** Position after a list of already validated moves (used by bots and the board preview). */
export function positionAfter(turn: Turn, rules: ShortRules, moves: ShortMove[]): ShortPosition {
  let t = turn;
  for (const m of moves) {
    const r = playStep(t, rules, m);
    if (!r.ok) break;
    t = r.step.turn;
  }
  return t.pos;
}
