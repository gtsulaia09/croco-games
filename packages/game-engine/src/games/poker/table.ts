/**
 * Table-stakes configuration shared by Texas Hold'em and Omaha — the ONE place that defines the
 * buy-in limits. The engine schema, the room-creation form and the rules doc all read it.
 *
 * The supplied rules contradict themselves ("minimum buy-in is 20× the big blind", but the example
 * computes 10 × 2). The owner's decision: 20× the big blind. Change it here only.
 *
 * On this platform the buy-in is the starting stack every player receives (`startingChips`); the
 * room seats everybody at the start of the match, so there are no individual or mid-match buy-ins.
 */
export const POKER_TABLE_STAKES = {
  /** Minimum buy-in, in big blinds. */
  minBuyInBigBlinds: 20,
  /**
   * Maximum buy-in, in big blinds. `null` = no maximum (the source rules: "there is no maximum
   * buy-in requirement"); set a number to cap deep-stacked tables.
   */
  maxBuyInBigBlinds: null as number | null,
  /** Absolute engine limits for a stack (and therefore for the buy-in). */
  minStack: 20,
  maxStack: 100_000,
} as const;

/** Legal buy-in (starting stack) range for a table whose big blind is `bigBlind`. */
export function buyInRange(bigBlind: number): { min: number; max: number } {
  const { minBuyInBigBlinds, maxBuyInBigBlinds, minStack, maxStack } = POKER_TABLE_STAKES;
  const min = Math.max(minStack, bigBlind * minBuyInBigBlinds);
  const max = maxBuyInBigBlinds === null ? maxStack : Math.min(maxStack, bigBlind * maxBuyInBigBlinds);
  return { min, max };
}
