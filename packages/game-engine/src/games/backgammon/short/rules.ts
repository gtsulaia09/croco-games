import type { ShortMove, ShortPosition } from "./board";

/** The state of the turn being played: what the move generator needs. */
export interface Turn {
  pos: ShortPosition;
  player: number;
  /** Dice still to be played this turn. */
  dice: number[];
  /** Relative points on which the player has hit an opposing checker earlier in this turn. */
  hits: number[];
}

/**
 * Everything in which International Backgammon and Georgian Nardi differ. Each rule set is a
 * separate object (InternationalRules in ../international.ts, GeorgianRules in ../georgian.ts);
 * the shared engine never branches on the variant name.
 */
export interface ShortRules {
  readonly variant: "international" | "georgian";
  /** Doubling-cube values, starting with the centred cube (1). */
  readonly cubeLevels: readonly number[];
  /** Mandatory Crawford rule (the game after a player first reaches match point − 1 has no cube). */
  readonly crawford: boolean;
  /**
   * How a turn is completed:
   *  - "removeDice": the client stages the moves; the whole turn is submitted at once when the
   *    player removes the dice (staged moves can be taken back until then);
   *  - "everyMoveFinal": every single checker move is committed by the server immediately and can
   *    never be undone; the turn ends automatically once every playable die is used.
   */
  readonly turnCompletion: "removeDice" | "everyMoveFinal";
  /** Variant-specific restriction on one step of a turn (true = allowed). */
  stepAllowed(turn: Turn, move: ShortMove, hit: boolean): boolean;
  /** The part of the turn that `stepAllowed` depends on (move-generator memo key). */
  restrictionKey(turn: Turn): string;
  /** Error code returned when `stepAllowed` refuses a move. */
  readonly restrictionError: string;
}

/** Next cube value after `value`, or null at the configured maximum. */
export function nextCubeValue(rules: ShortRules, value: number): number | null {
  const i = rules.cubeLevels.indexOf(value);
  return i >= 0 && i + 1 < rules.cubeLevels.length ? rules.cubeLevels[i + 1]! : null;
}
