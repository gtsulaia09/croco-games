import { CHECKERS, countAt, type ShortPosition } from "./board";

/**
 * Oin (single) 1×, Mars (gammon) 2×, Koks (backgammon) 3×, decided from the final board only.
 * "dropped": a refused cube offer (1× the pre-offer cube value). "deadlock": engine safeguard for
 * a position in which neither player can ever move again (see `mutualLock`).
 */
export type ResultKind = "single" | "mars" | "koks" | "dropped" | "deadlock";

export const RESULT_MULTIPLIER: Readonly<Record<ResultKind, number>> = { single: 1, mars: 2, koks: 3, dropped: 1, deadlock: 1 };

/** Result of a game the winner finished by bearing off all 15 checkers. */
export function bearOffResult(pos: ShortPosition, winner: number): "single" | "mars" | "koks" {
  if (pos.off[winner] !== CHECKERS) throw new Error("the winner has not borne off every checker");
  const loser = 1 - winner;
  if (pos.off[loser]! > 0) return "single";
  if (pos.bar[loser]! > 0) return "koks";
  // A loser checker still in the winner's home board (winner's points 1..6).
  for (let rel = 1; rel <= 6; rel++) if (countAt(pos, winner, rel) < 0) return "koks";
  return "mars";
}

/** Match points for a game result: multiplier × cube value. */
export function gamePoints(kind: ResultKind, cubeValue: number): number {
  return RESULT_MULTIPLIER[kind] * cubeValue;
}
