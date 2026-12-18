/**
 * Shared presentation timing for bot/auto moves and card flights.
 * Client-only — never invents server latency. Respects prefers-reduced-motion.
 */

import { TRICK_HOLD_MS, TRICK_SWEEP_MS } from "./useTrickStage";

/** Card flight onto the felt (keep in sync with `flyIn` in motion.ts). */
export const CARD_FLY_MS = 560;

/** Extra linger after a card lands so the eye can register seat + card. */
export const PLAY_SETTLE_MS = 640;

/** Brief “thinking” pause before a practice bot acts. */
export const BOT_THINK_MS = 420;

/** How long a seat keeps the “just acted” flash after leaving the turn. */
export const ACTED_FLASH_MS = CARD_FLY_MS + PLAY_SETTLE_MS;

/**
 * Poker: how long a finished hand stays on the table before the next hand is shown, so the winner,
 * the shown cards and the winning hand can be read. Reading time, so not shortened for reduced motion.
 */
export const POKER_RESULT_MS = 3600;
/** The same for a hand everyone else folded: nothing to compare, only who took the pot. */
export const POKER_QUIET_RESULT_MS = 2000;

/** True when the user has not asked for reduced motion. */
export function fullMotion(): boolean {
  if (typeof window === "undefined") return true;
  return !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/** Scale a duration down under prefers-reduced-motion (near-instant, not zero). */
export function paced(ms: number): number {
  if (fullMotion()) return ms;
  return Math.min(120, Math.max(40, Math.round(ms * 0.15)));
}

/** Practice: delay before the next bot action (thinking only; settle uses pauseUntil). */
export function botThinkMs(): number {
  return paced(BOT_THINK_MS);
}

/** Practice: hold the table after a finished trick (matches useTrickStage hold+sweep). */
export function trickPauseMs(): number {
  return paced(TRICK_HOLD_MS + TRICK_SWEEP_MS + 320);
}

/** Practice: hold after a visible table play so the flight can finish. */
export function playSettleMs(): number {
  return paced(CARD_FLY_MS + PLAY_SETTLE_MS);
}

/** Events that put something visible on the table (card, tile, chip, battle). */
const VISIBLE_PLAY = /^(play|action|cover|attack|throw|transfer|take|pass|fold|call|check|raise|all_in|move|roll)/i;

/**
 * How long practice bots should wait after applying an action, based on its public events.
 * Trick resolutions need the full hold+sweep; ordinary plays need fly+settle; other actions
 * still get a short think pause so multi-bot sequences are not machine-gunned.
 */
export function settleAfterEvents(events: ReadonlyArray<{ type: string; summary?: unknown }>, game?: string): number {
  // Practice poker: bots wait while the finished hand is on the table, as the player does.
  const handEnd = game === "poker" ? events.find((e) => e.type === "hand_end") : undefined;
  if (handEnd) return (handEnd.summary as { uncontested?: boolean } | undefined)?.uncontested ? POKER_QUIET_RESULT_MS : POKER_RESULT_MS;
  if (events.some((e) => e.type === "trick_won" || e.type === "battle_end")) return trickPauseMs();
  if (events.some((e) => VISIBLE_PLAY.test(e.type))) return playSettleMs();
  return paced(Math.round(BOT_THINK_MS * 0.75));
}
