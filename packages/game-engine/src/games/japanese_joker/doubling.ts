/**
 * Party Doubling (პარტიის გაორმაგება) for Japanese Joker — kept apart from the trick engine.
 *
 * Rules as implemented (spec §7 leaves acceptance / refusal details open; nothing is invented):
 *  - the table creator picks the highest multiplier before the game: off, up to ×2, ×3 or ×4;
 *  - on their own turn, before leading a trick, a player may offer the NEXT multiplier of the
 *    current deal (×1 → ×2 → ×3 → ×4, never skipping a step, never above the table's limit);
 *  - the opponent accepts (the deal's points are multiplied by the new value) or declines (the
 *    offer is withdrawn and nothing else happens — no penalty, the deal goes on unchanged);
 *  - anti-spam only: a player makes at most one offer per leading turn (`ONE_OFFER_PER_LEAD`);
 *  - the multiplier is reset to ×1 at every new deal.
 */
export const DOUBLING_SETTINGS = ["off", "x2", "x3", "x4"] as const;
export type DoublingSetting = (typeof DOUBLING_SETTINGS)[number];

/** A player may make at most one offer per leading turn (prevents offer / decline loops). */
export const ONE_OFFER_PER_LEAD = true;

export interface DoublingState {
  /** Multiplier of the current deal (1 = not doubled). */
  multiplier: number;
  /** Offer waiting for the opponent's answer. */
  offer: { by: number; multiplier: number } | null;
  /** Trick index (tricks already played this deal) of each seat's last offer, or null. */
  offeredAt: Array<number | null>;
}

export function maxMultiplier(setting: DoublingSetting): number {
  return setting === "off" ? 1 : Number(setting.slice(1));
}

export function freshDoubling(): DoublingState {
  return { multiplier: 1, offer: null, offeredAt: [null, null] };
}

/** The multiplier a new offer would propose, or null when the limit is reached. */
export function nextMultiplier(d: DoublingState, setting: DoublingSetting): number | null {
  const next = d.multiplier + 1;
  return next <= maxMultiplier(setting) ? next : null;
}

/**
 * Whether `seat` may offer now. The caller checks the turn itself (the seat's own turn, before
 * leading a trick); `trickIndex` is the number of tricks already played this deal.
 */
export function canOffer(d: DoublingState, setting: DoublingSetting, seat: number, trickIndex: number): boolean {
  if (d.offer) return false;
  if (nextMultiplier(d, setting) === null) return false;
  if (ONE_OFFER_PER_LEAD && d.offeredAt[seat] === trickIndex) return false;
  return true;
}

export function makeOffer(d: DoublingState, setting: DoublingSetting, seat: number, trickIndex: number): DoublingState | null {
  if (!canOffer(d, setting, seat, trickIndex)) return null;
  const offeredAt = [...d.offeredAt];
  offeredAt[seat] = trickIndex;
  return { multiplier: d.multiplier, offer: { by: seat, multiplier: nextMultiplier(d, setting)! }, offeredAt };
}

/** The opponent's answer: accept raises the deal's multiplier; decline only withdraws the offer. */
export function answerOffer(d: DoublingState, accept: boolean): DoublingState {
  if (!d.offer) return d;
  return { multiplier: accept ? d.offer.multiplier : d.multiplier, offer: null, offeredAt: [...d.offeredAt] };
}
