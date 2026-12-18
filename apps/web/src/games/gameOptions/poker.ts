// The light table-stakes module, not the engine index, so the lobby never downloads the poker engine.
import { buyInRange, POKER_TABLE_STAKES } from "@corpo/game-engine/games/poker/table";
import { withDefault, type OptionSpec } from "./types";

/**
 * Hold'em / Omaha room options. The number ranges are static, so they are chosen to be consistent
 * with the table-stakes rule at their extremes (startingChips ≥ 20 × bigBlind, see
 * `POKER_TABLE_STAKES`); the cross-field rule itself is checked by `pokerOptionsIssue` and, on the
 * server, by the engine config schema.
 */
const MAX_BIG_BLIND = Math.floor(POKER_TABLE_STAKES.maxStack / POKER_TABLE_STAKES.minBuyInBigBlinds);

const poker: OptionSpec[] = [
  { key: "startingChips", kind: "number", min: 2 * POKER_TABLE_STAKES.minBuyInBigBlinds, max: POKER_TABLE_STAKES.maxStack, step: 10, default: 1000 },
  { key: "smallBlind", kind: "number", min: 1, max: MAX_BIG_BLIND, default: 5 },
  { key: "bigBlind", kind: "number", min: 2, max: MAX_BIG_BLIND, default: 10 },
  { key: "ante", kind: "number", min: 0, max: MAX_BIG_BLIND, default: 0 },
  { key: "bettingStructure", kind: "select", options: ["no_limit", "pot_limit", "fixed_limit"], default: "no_limit" },
  { key: "maxHands", kind: "number", min: 5, max: 500, default: 100 },
  { key: "blindLevelHands", kind: "number", min: 0, max: 100, default: 0 },
];

export const holdemOptions: OptionSpec[] = poker;
export const omahaOptions: OptionSpec[] = withDefault(poker, "bettingStructure", "pot_limit");

/**
 * Cross-field check of the poker options (the form's number inputs only know static ranges).
 * Returns an i18n key and its params, or null when the options are valid.
 */
export function pokerOptionsIssue(config: Record<string, unknown>): { key: string; params: Record<string, number> } | null {
  const sb = Number(config["smallBlind"] ?? 5);
  const bb = Number(config["bigBlind"] ?? 10);
  const chips = Number(config["startingChips"] ?? 1000);
  if (sb > bb) return { key: "gx.poker.optErrors.smallAboveBig", params: {} };
  const range = buyInRange(bb);
  if (chips < range.min) return { key: "gx.poker.optErrors.buyInTooSmall", params: { min: range.min, bb: POKER_TABLE_STAKES.minBuyInBigBlinds } };
  if (chips > range.max) return { key: "gx.poker.optErrors.buyInTooLarge", params: { max: range.max } };
  return null;
}
