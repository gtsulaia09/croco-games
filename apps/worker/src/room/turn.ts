/**
 * Turn timing of a running match: who must act by when (human deadline or bot move time) and the
 * rule-defined chess clock. Pure functions over the stored room / game state; the room Durable
 * Object calls them whenever the acting seat or its controller changes and persists the result.
 */
import type { GameClockInfo } from "@corpo/shared";
import type { ClockState, GameData, RoomData } from "./state";

/** A bot plays this long after its turn starts while a human watches … */
export const BOT_DELAY_MS = 900;
/** … and this long when no human is connected (nobody to follow the moves). */
export const IDLE_BOT_DELAY_MS = 2500;

/**
 * Sets the turn deadline / bot timing for the seat that must act (`actor`, undefined when nobody
 * does). `force` re-times the turn only when its controller changed (a bot took the acting seat
 * over, or its owner took it back); events at other seats leave the running timer alone.
 */
export function scheduleTurn(room: RoomData, game: GameData, actor: number | undefined, now: number, force: boolean): void {
  const clock = game.clock ?? null;
  if (actor === undefined) {
    if (clock) endClockTurn(clock, now);
    game.deadline = null;
    game.botActAt = null;
    return;
  }
  const key = `${game.rev}:${actor}`;
  const seat = room.seats[actor]!;
  const botTurn = seat.kind === "bot" || seat.botControlled;
  const sameKey = key === game.turnKey;
  if (sameKey && (!force || game.turnBot === botTurn)) return;
  game.turnKey = key;
  game.turnBot = botTurn;
  if (clock) {
    // A new turn starts when another seat (or a bot) has to act. The same human seat acting
    // again (e.g. one nardi move after another) continues its running turn, and so does a
    // turn whose seat a bot takes over (or hands back) before it is played.
    const running = clock.actor === actor && clock.turnStartedAt !== null;
    if (!(running && (!botTurn || sameKey))) {
      endClockTurn(clock, now);
      clock.actor = botTurn ? null : actor;
      clock.turnStartedAt = botTurn ? null : now;
    }
  }
  if (botTurn) {
    const humansOnline = room.seats.some((s) => s.kind === "human" && s.connected && !s.botControlled);
    game.botActAt = now + (humansOnline ? BOT_DELAY_MS : IDLE_BOT_DELAY_MS);
    game.deadline = null;
    if (!sameKey) game.humanDeadline = null;
  } else {
    game.botActAt = null;
    game.deadline =
      clock && clock.turnStartedAt !== null
        ? clock.turnStartedAt + clock.turnMs + (clock.banks[actor] ?? 0)
        : // An owner taking the seat back mid-turn keeps the deadline the turn already had.
          sameKey && game.humanDeadline
          ? game.humanDeadline
          : now + room.settings.turnSeconds * 1000;
    game.humanDeadline = game.deadline;
  }
}

/** Charges the time the finished turn used beyond its normal turn time to that seat's bank. */
export function endClockTurn(clock: ClockState, now: number): void {
  if (clock.actor !== null && clock.turnStartedAt !== null) {
    const over = Math.max(0, now - clock.turnStartedAt - clock.turnMs);
    clock.banks[clock.actor] = Math.max(0, (clock.banks[clock.actor] ?? 0) - over);
  }
  clock.actor = null;
  clock.turnStartedAt = null;
}

/** The clock as players see it (no internal bookkeeping). */
export function clockInfo(clock: ClockState | null | undefined): GameClockInfo | null {
  if (!clock) return null;
  return {
    turnMs: clock.turnMs,
    banks: [...clock.banks],
    actor: clock.actor,
    turnEndsAt: clock.turnStartedAt !== null ? clock.turnStartedAt + clock.turnMs : null,
  };
}
