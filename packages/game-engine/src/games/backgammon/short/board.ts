/**
 * Shared board infrastructure for the two "short" rule sets with hitting (International
 * Backgammon and Georgian Nardi). Rule-set differences are NOT decided here: they come in through
 * a `ShortRules` object (see ./rules.ts, ../international.ts and ../georgian.ts).
 *
 * Coordinates in actions and moves are RELATIVE to the moving player: 24 → 1 is the direction of
 * play, 1..6 is the player's own home board, 19..24 the opponent's home board (where hit checkers
 * re-enter), 25 = the bar, 0 = borne off. A player's point r is the opponent's point 25 − r, so the
 * two players move in opposite directions.
 */

/** Relative "from" of a checker entering from the bar. */
export const BAR = 25;
/** Relative "to" of a checker being borne off. */
export const OFF = 0;
export const CHECKERS = 15;

export interface ShortPosition {
  /** Absolute points, index 0..23. Positive = player 0 checkers, negative = player 1. */
  points: number[];
  /** Checkers on the bar: [player 0, player 1]. */
  bar: [number, number];
  /** Checkers borne off: [player 0, player 1]. */
  off: [number, number];
}

export interface ShortMove {
  from: number;
  to: number;
  /** The die this move uses (always set by the engine; optional in client actions). */
  die?: number;
}

/** Absolute index (0..23) of a relative point (1..24). Player 0's point r is player 1's point 25 − r. */
export const absPoint = (player: number, rel: number) => (player === 0 ? rel - 1 : 24 - rel);
/** Relative point (1..24) of an absolute index for a player. */
export const relPointOf = (player: number, abs: number) => (player === 0 ? abs + 1 : 24 - abs);
const sign = (player: number) => (player === 0 ? 1 : -1);

/**
 * Standard international starting layout, identical for both players relative to their own
 * direction: 2 on the 24-point, 5 on the 13-point, 3 on the 8-point, 5 on the 6-point.
 * Georgian Nardi uses the same layout (no different distribution is established).
 */
export const START_LAYOUT: Readonly<Record<number, number>> = { 24: 2, 13: 5, 8: 3, 6: 5 };

export function startPosition(): ShortPosition {
  const points = new Array<number>(24).fill(0);
  for (const player of [0, 1]) for (const [rel, n] of Object.entries(START_LAYOUT)) points[absPoint(player, Number(rel))]! += n * sign(player);
  return { points, bar: [0, 0], off: [0, 0] };
}

/** Signed count from the player's perspective: >0 own checkers, <0 opponent's. */
export function countAt(pos: ShortPosition, player: number, rel: number): number {
  return pos.points[absPoint(player, rel)]! * sign(player);
}

/** Checkers of a player on the board + bar + off (must always be 15). */
export function checkerTotal(pos: ShortPosition, player: number): number {
  let n = pos.bar[player]! + pos.off[player]!;
  for (let rel = 1; rel <= 24; rel++) n += Math.max(0, countAt(pos, player, rel));
  return n;
}

export function pipCount(pos: ShortPosition, player: number): number {
  let pips = pos.bar[player]! * 25;
  for (let rel = 1; rel <= 24; rel++) {
    const c = countAt(pos, player, rel);
    if (c > 0) pips += c * rel;
  }
  return pips;
}

/** All of the player's checkers are in their own home board (nothing on the bar or outside). */
export function allHome(pos: ShortPosition, player: number): boolean {
  if (pos.bar[player]! > 0) return false;
  for (let rel = 7; rel <= 24; rel++) if (countAt(pos, player, rel) > 0) return false;
  return true;
}

function highestPoint(pos: ShortPosition, player: number): number {
  for (let rel = 24; rel >= 1; rel--) if (countAt(pos, player, rel) > 0) return rel;
  return 0;
}

export function positionKey(pos: ShortPosition): string {
  return `${pos.points.join(",")}|${pos.bar.join(",")}|${pos.off.join(",")}`;
}

export function clonePosition(pos: ShortPosition): ShortPosition {
  return { points: pos.points.slice(), bar: [pos.bar[0], pos.bar[1]], off: [pos.off[0], pos.off[1]] };
}

export interface SingleMove {
  pos: ShortPosition;
  move: ShortMove & { die: number };
  /** An opposing lone checker was hit and sent to the bar. */
  hit: boolean;
}

/**
 * Board legality of moving one checker by one die (no turn-level rules): a checker on the bar
 * must enter first; a point with two or more opposing checkers is blocked; landing on a lone
 * opposing checker hits it; bearing off needs all 15 checkers home and either the exact die or a
 * higher die with no checker on a higher point.
 */
export function singleMove(pos: ShortPosition, player: number, from: number, die: number): SingleMove | null {
  const opp = 1 - player;
  let to: number;
  if (pos.bar[player]! > 0) {
    if (from !== BAR) return null;
    to = BAR - die;
  } else {
    if (from < 1 || from > 24 || countAt(pos, player, from) <= 0) return null;
    to = from - die;
  }
  let hit = false;
  if (to <= 0) {
    if (!allHome(pos, player)) return null;
    if (to < 0 && highestPoint(pos, player) > from) return null;
    to = OFF;
  } else {
    const c = countAt(pos, player, to);
    if (c <= -2) return null;
    hit = c === -1;
  }
  const next = clonePosition(pos);
  if (from === BAR) next.bar[player]! -= 1;
  else next.points[absPoint(player, from)]! -= sign(player);
  if (hit) {
    next.points[absPoint(player, to)] = 0;
    next.bar[opp]! += 1;
  }
  if (to === OFF) next.off[player]! += 1;
  else next.points[absPoint(player, to)]! += sign(player);
  return { pos: next, move: { from, to, die }, hit };
}

/** Rolled pair → dice to play (doubles are played four times). */
export function diceToPlay(a: number, b: number): number[] {
  return a === b ? [a, a, a, a] : [a, b];
}

/**
 * The two players can never move again: both have a checker on the bar and every entry point of
 * both is closed. Practically unreachable, but without this guard such a game would never end.
 */
export function mutualLock(pos: ShortPosition): boolean {
  for (const player of [0, 1]) {
    if (pos.bar[player]! === 0) return false;
    for (let die = 1; die <= 6; die++) if (countAt(pos, player, BAR - die) > -2) return false;
  }
  return true;
}
