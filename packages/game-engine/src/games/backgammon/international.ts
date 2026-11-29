/**
 * InternationalRules — International Backgammon (variant "international").
 *  - doubling cube 1 (centred) → 2 → 4 → 8 → 16 → 32 → 64, only in matches longer than one point;
 *  - mandatory Crawford rule: the game after a player first reaches match point − 1 is played
 *    without the cube;
 *  - the turn ends when the player removes the dice: moves are staged in the client (and can be
 *    taken back) and the whole turn is submitted and validated at once;
 *  - no hit-and-cover restriction: ordinary international move legality applies.
 */
import { makeShortEngine } from "./short/engine";
import type { ShortRules } from "./short/rules";

export const InternationalRules: ShortRules = {
  variant: "international",
  cubeLevels: [1, 2, 4, 8, 16, 32, 64],
  crawford: true,
  turnCompletion: "removeDice",
  stepAllowed: () => true,
  restrictionKey: () => "",
  restrictionError: "illegal_move",
};

export const internationalEngine = makeShortEngine(InternationalRules);
