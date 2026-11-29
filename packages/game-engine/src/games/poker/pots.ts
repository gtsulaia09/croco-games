/** Main pot / side pots built from every seat's total contribution to the hand. */
export interface Pot {
  amount: number;
  /** Seats still in the hand that contributed at least this pot's level (may win it). */
  eligible: number[];
}

/**
 * Splits the chips into a main pot and side pots. Each distinct contribution level of a player
 * still in the hand closes a pot; a player is eligible only for pots up to his own contribution.
 * Folded players' chips are dead money in the pots they reached. Uncalled chips must be returned
 * BEFORE calling this (see `uncalledExcess`).
 */
export function buildPots(totals: readonly number[], live: readonly boolean[]): Pot[] {
  const levels = [...new Set(totals.filter((t, i) => live[i] && t > 0))].sort((a, b) => a - b);
  const pots: Pot[] = [];
  let prev = 0;
  for (const level of levels) {
    let amount = 0;
    for (const t of totals) amount += Math.max(0, Math.min(t, level) - prev);
    const eligible = totals.map((t, i) => (live[i] && t >= level ? i : -1)).filter((i) => i >= 0);
    if (amount > 0) pots.push({ amount, eligible });
    prev = level;
  }
  // Dead money above the highest live level (folded players only) goes to the last pot.
  const leftover = totals.reduce((s, t) => s + Math.max(0, t - prev), 0);
  if (leftover > 0 && pots.length > 0) pots[pots.length - 1]!.amount += leftover;
  return pots;
}

/**
 * The uncalled part of the largest contribution: when exactly one seat put in more than anybody
 * else, the excess over the second-largest contribution was never called and goes back to him.
 */
export function uncalledExcess(totals: readonly number[]): { seat: number; amount: number } | null {
  if (totals.length === 0) return null;
  const maxTotal = Math.max(...totals);
  if (totals.filter((t) => t === maxTotal).length !== 1) return null;
  const seat = totals.indexOf(maxTotal);
  const second = Math.max(0, ...totals.filter((_, i) => i !== seat));
  const amount = maxTotal - second;
  return amount > 0 ? { seat, amount } : null;
}

/**
 * Splits `amount` equally between `winnersInSeatOrder`. Odd chips (that cannot be split) go one
 * each to the first winners in the given order — the engine passes winners ordered clockwise from
 * the first seat left of the button (the standard odd-chip rule).
 */
export function splitPot(amount: number, winnersInSeatOrder: readonly number[]): Array<[seat: number, amount: number]> {
  const share = Math.floor(amount / winnersInSeatOrder.length);
  let odd = amount - share * winnersInSeatOrder.length;
  return winnersInSeatOrder.map((s) => {
    const extra = odd > 0 ? 1 : 0;
    odd -= extra;
    return [s, share + extra];
  });
}
