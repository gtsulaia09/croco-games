/** Test-only helpers for the short rule sets. NEVER import from production code. */
import type { EngineContext } from "../../../core/engine";
import type { Rng } from "../../../core/rng";
import { seededRng } from "../../../testing";
import { backgammonConfigSchema, type BackgammonConfig } from "../config";
import { absPoint, checkerTotal, type ShortPosition } from "./board";
import type { ShortState } from "./engine";

/** Rng whose first die rolls are `values` (1..6), then a seeded sequence. */
export function scriptedRng(values: number[], seed = 1): Rng {
  const queue = [...values];
  const rest = seededRng(seed);
  return { int: (n) => (n === 6 && queue.length ? queue.shift()! - 1 : rest.int(n)) };
}

export function diceCtx(...values: number[]): EngineContext {
  return { rng: scriptedRng(values), now: 1_700_000_000_000 };
}

export const config = (variant: "international" | "georgian", o: Partial<BackgammonConfig> = {}) => backgammonConfigSchema.parse({ variant, ...o });

/**
 * Position from relative counts per player ({ 0: { 6: 2 }, 1: { 24: 1 } }). Checkers not placed on
 * the board or the bar are borne off, unless `off` is given explicitly.
 */
export function position(
  stones: Partial<Record<0 | 1, Record<number, number>>>,
  opts: { bar?: [number, number]; off?: [number, number] } = {},
): ShortPosition {
  const points = new Array<number>(24).fill(0);
  const bar: [number, number] = opts.bar ?? [0, 0];
  const placed = [bar[0], bar[1]];
  for (const player of [0, 1] as const) {
    for (const [rel, n] of Object.entries(stones[player] ?? {})) {
      points[absPoint(player, Number(rel))]! += n * (player === 0 ? 1 : -1);
      placed[player]! += n;
    }
  }
  const off: [number, number] = opts.off ?? [15 - placed[0]!, 15 - placed[1]!];
  return { points, bar, off };
}

/** Puts a state into the move phase for `player` with the given rolled pair. */
export function atMove(state: ShortState, player: number, pos: ShortPosition, roll: [number, number]): ShortState {
  state.pos = pos;
  state.toAct = player;
  state.phase = "move";
  state.roll = [...roll];
  state.dice = roll[0] === roll[1] ? [roll[0], roll[0], roll[0], roll[0]] : [...roll];
  state.turnMoves = [];
  state.hits = [];
  return state;
}

/** Puts a state into the pre-roll phase for `player`. */
export function atPreroll(state: ShortState, player: number, pos?: ShortPosition): ShortState {
  if (pos) state.pos = pos;
  state.toAct = player;
  state.phase = "preroll";
  state.roll = [];
  state.dice = [];
  state.turnMoves = [];
  state.hits = [];
  return state;
}

export function expectFifteen(pos: ShortPosition): void {
  for (const p of [0, 1]) if (checkerTotal(pos, p) !== 15) throw new Error(`player ${p} has ${checkerTotal(pos, p)} checkers: ${JSON.stringify(pos)}`);
}
