/**
 * Game id "backgammon" — three independent rule sets chosen by the table option `variant`:
 *  - "international": International Backgammon (InternationalRules, ./international.ts);
 *  - "georgian":      Georgian Nardi (GeorgianRules, ./georgian.ts) — the default;
 *  - "long":          Long Nardi (LongNardiRules, ./long.ts), the original implementation.
 * International and Georgian share the short-board infrastructure in ./short; Long Nardi has its
 * own board and move generator. The variant is part of the stored table config and can never be
 * changed by an action. Saved games from before the variant existed are Long Nardi.
 */
import type { z } from "zod";
import { fail, type GameEngine } from "../../core/engine";
import { backgammonActionSchema, type BackgammonAction } from "./actions";
import { backgammonConfigSchema, variantOf, type BackgammonConfig, type Variant } from "./config";
import { georgianEngine, GeorgianRules } from "./georgian";
import { internationalEngine, InternationalRules } from "./international";
import { longNardiEngine, type LongNardiAction, type LongNardiState, type LongNardiView } from "./long";
import type { ShortState, ShortView } from "./short/engine";
import type { ShortRules } from "./short/rules";

export * from "./config";
export * from "./actions";
export {
  HEAD,
  absIndex,
  relPoint,
  initialPosition,
  relCount,
  pipCount,
  illegalBlock,
  applySingle,
  positionKey,
  headLimit,
  analyseTurn,
  longNardiEngine,
  longNardiActionSchema,
  type Move,
  type Position,
  type GameKind,
  type LongNardiState,
  type LongNardiView,
  type LongNardiAction,
  type Step as LongStep,
  type TurnAnalysis,
} from "./long";
export { InternationalRules, internationalEngine } from "./international";
export { GeorgianRules, georgianEngine, georgianHitAndCover } from "./georgian";
export { BAR, OFF, CHECKERS, START_LAYOUT, absPoint, relPointOf, startPosition, countAt, checkerTotal, singleMove, type ShortMove, type ShortPosition } from "./short/board";
export { legalSteps, legalSequences, maxDiceToPlay, playStep, playSequence, positionAfter } from "./short/moves";
export { nextCubeValue, type ShortRules, type Turn } from "./short/rules";
export { bearOffResult, gamePoints, RESULT_MULTIPLIER, type ResultKind } from "./short/scoring";
export { makeShortEngine, cubeEnabled, doubleError, turnOf, type ShortState, type ShortView, type CubeState, type ShortGameResult, type ShortVariant } from "./short/engine";

export type BackgammonState = LongNardiState | ShortState;
export type BackgammonView = LongNardiView | ShortView;

/** Rule-set object of a short variant (for the board's client-side staging preview). */
export function shortRulesFor(variant: "international" | "georgian"): ShortRules {
  return variant === "international" ? InternationalRules : GeorgianRules;
}

type AnyEngine = GameEngine<BackgammonState, BackgammonAction, BackgammonConfig, BackgammonView>;
const ENGINES: Record<Variant, AnyEngine> = {
  international: internationalEngine as unknown as AnyEngine,
  georgian: georgianEngine as unknown as AnyEngine,
  long: longNardiEngine as unknown as AnyEngine,
};
const forConfig = (config: { variant?: Variant }) => ENGINES[variantOf(config)];
const forState = (state: BackgammonState) => forConfig(state.config);

/** Long Nardi only knows "roll" and whole-turn "move" actions (without dice annotations). */
function toLongAction(action: BackgammonAction): LongNardiAction | string {
  if (action.type === "roll") return action;
  if (action.type === "move") return { type: "move", moves: action.moves.map((m) => ({ from: m.from, to: m.to })) };
  return action.type === "undo" ? "nothing_to_undo" : "unsupported_action";
}

export const backgammonEngine: AnyEngine = {
  type: "backgammon",
  configSchema: backgammonConfigSchema as unknown as z.ZodType<BackgammonConfig>,
  actionSchema: backgammonActionSchema,
  seatLimits: () => ({ min: 2, max: 2 }),
  create: (config, players, ctx) => forConfig(config).create(config, players, ctx),
  actors: (state) => forState(state).actors(state),
  legalActions: (state, seat) => forState(state).legalActions(state, seat),
  apply(state, seat, action, ctx) {
    if (variantOf(state.config) === "long") {
      const a = toLongAction(action);
      if (typeof a === "string") return state.phase === "over" ? fail("match_over") : fail(a);
      return ENGINES.long.apply(state, seat, a as BackgammonAction, ctx);
    }
    return forState(state).apply(state, seat, action, ctx);
  },
  view: (state, seat) => forState(state).view(state, seat),
  isOver: (state) => forState(state).isOver(state),
  outcome: (state) => forState(state).outcome(state),
  timeoutAction: (state, seat, ctx) => forState(state).timeoutAction(state, seat, ctx),
  bot: (input) => ENGINES[input.view.variant ?? "long"].bot(input),
  stage: (state) => forState(state).stage(state),
};
