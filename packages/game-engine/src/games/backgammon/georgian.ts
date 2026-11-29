/**
 * GeorgianRules — Georgian Nardi (ნარდი, variant "georgian").
 *  - one pair of dice, the standard short-backgammon layout, hitting and re-entry;
 *  - doubling cube ("დავის კუბი") 1 (centred) → 2 → 3 → 4 → 5 → 6, only in matches longer than one
 *    point; there is NO Crawford rule;
 *  - every checker move is committed by the server at once and can never be undone; the turn
 *    ends automatically when every playable die has been used;
 *  - hit-and-cover prohibition (see `georgianHitAndCover`).
 */
import type { ShortMove } from "./short/board";
import { makeShortEngine } from "./short/engine";
import type { ShortRules, Turn } from "./short/rules";

/** The player's own home board (relative points). */
const OWN_HOME_MAX = 6;

/**
 * Georgian hit-and-cover prohibition. Interpretation (documented in docs/games/rules/backgammon.md):
 * once a player has hit an opposing checker on a point of their OWN home board (points 1..6),
 * no later move of the same turn may land on that point — i.e. the hitting checker may not be
 * covered (made into a protected point) in the same turn, with the second die or with any of the
 * remaining moves of a double. The hit itself is legal, hits elsewhere are unaffected, and the
 * point may be covered on a later turn.
 */
export function georgianHitAndCover(turn: Turn, move: ShortMove): boolean {
  return !turn.hits.some((p) => p <= OWN_HOME_MAX && p === move.to);
}

export const GeorgianRules: ShortRules = {
  variant: "georgian",
  cubeLevels: [1, 2, 3, 4, 5, 6],
  crawford: false,
  turnCompletion: "everyMoveFinal",
  stepAllowed: (turn, move) => georgianHitAndCover(turn, move),
  restrictionKey: (turn) =>
    turn.hits
      .filter((p) => p <= OWN_HOME_MAX)
      .sort((a, b) => a - b)
      .join(","),
  restrictionError: "georgian_hit_and_cover",
};

export const georgianEngine = makeShortEngine(GeorgianRules);
