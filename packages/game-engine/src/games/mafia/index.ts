/**
 * Mafia (მაფია) — a social deduction game for 4–16 players with host-chosen roles.
 *
 * The host picks a preset (Classic, Extended, City, Full) that scales with the table, or any custom
 * combination of the 40 roles in the registry (roles.ts). Roles are dealt secretly; the Mafia (and
 * the Triad) meet on the first night; then days (discussion, nominations, defence, vote) and nights
 * (secret actions resolved together by night.ts) alternate until a side wins (victory.ts).
 *
 * The engine is phase-timed (see `GameEngine.phaseDeadline`): several seats act at once and every
 * phase has its own timer. Chat channels (Mafia / Triad at night, the dead) come from `chatPolicy`.
 * Full rules as implemented: docs/games/rules/mafia.md.
 */
import type { z } from "zod";
import type { GameEngine } from "../../core/engine";
import { mafiaBot } from "./bot";
import { mafiaConfigSchema, MAX_PLAYERS, MIN_PLAYERS, setupIssue, type MafiaConfig } from "./config";
import { actorsOf, applyAction, expirePhase, hostCommand, legalActions, newGame } from "./game";
import { mafiaActionSchema, type MafiaAction, type MafiaState, type MafiaView } from "./types";
import { placementsOf } from "./victory";
import { buildView, chatPolicy } from "./view";

export * from "./roles";
export * from "./config";
export * from "./types";
export { EFFECT_PRIORITY, allowedTonight, nightAbilities, resolveNight, targetOptions, teamTarget } from "./night";
export { actorsOf, advance, dealRoles, expirePhase, forcePhase, heldByTimer, legalActions, newGame, newPlayer, participants, MAX_DAYS } from "./game";
export { checkVictory, placementsOf } from "./victory";
export { castVote, eligibleVoters, nominate, tally } from "./voting";
export { buildView, chatPolicy, knownRole, SPECTATORS } from "./view";
export { mafiaBot } from "./bot";

export const mafiaEngine: GameEngine<MafiaState, MafiaAction, MafiaConfig, MafiaView> = {
  type: "mafia",
  configSchema: mafiaConfigSchema as unknown as z.ZodType<MafiaConfig>,
  actionSchema: mafiaActionSchema,
  seatLimits: () => ({ min: MIN_PLAYERS, max: MAX_PLAYERS }),
  create: newGame,
  actors: actorsOf,
  legalActions,
  apply: applyAction,
  view: buildView,
  isOver: (s) => s.phase === "over",
  outcome: (s) => ({ placements: placementsOf(s), scores: s.players.map((p) => (s.result?.winners.includes(p.seat) ? 1 : 0)) }),
  timeoutAction: (s) => ({ type: "ready", phase: s.phaseId }),
  bot: mafiaBot,
  stage: (s) => (s.phase === "over" ? "over" : `day ${s.day} · ${s.phase}`),
  phaseDeadline: (s) => (s.phase === "over" ? null : s.endsAt),
  expire: expirePhase,
  chatPolicy,
  hostCommand,
  startIssue: setupIssue,
  keepsTable: true,
};
