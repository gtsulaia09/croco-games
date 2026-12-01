/**
 * Final placements of a match whose seats may have forfeited (left or were removed mid-match).
 *
 * A forfeited seat always loses: forfeited seats share the last places. The remaining seats keep
 * the order the engine gave them, counted only among themselves, so the bot that finished a
 * forfeited seat can never turn the leaver's loss into a draw or the opponents' win into a loss.
 */
export function forfeitAwarePlacements(forfeited: readonly boolean[], enginePlacements: readonly number[]): number[] {
  const kept = enginePlacements.filter((_, i) => !forfeited[i]);
  return enginePlacements.map((p, i) => (forfeited[i] ? kept.length + 1 : 1 + kept.filter((o) => o < p).length));
}
