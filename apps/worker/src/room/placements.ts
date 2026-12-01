/**
 * Final placements of a match whose seats may have forfeited (left or were removed mid-match).
 *
 * A forfeited seat always loses: forfeited seats share the last places. The remaining seats keep
 * the order the engine gave them, counted only among themselves, so the bot that finished a
 * forfeited seat can never turn the leaver's loss into a draw or the opponents' win into a loss.
 * With leave times, forfeited seats are ordered among themselves by who left first.
 */
export function forfeitAwarePlacements(forfeited: readonly boolean[], enginePlacements: readonly number[], forfeitedAt?: readonly (number | null)[]): number[] {
  const kept = enginePlacements.filter((_, i) => !forfeited[i]);
  return enginePlacements.map((p, i) => {
    if (!forfeited[i]) return 1 + kept.filter((o) => o < p).length;
    if (!forfeitedAt) return kept.length + 1;
    // Among the forfeited seats, whoever left later ranks higher: the first to leave is last.
    const t = forfeitedAt[i] ?? 0;
    return kept.length + 1 + forfeited.filter((f, j) => f && (forfeitedAt[j] ?? 0) > t).length;
  });
}
