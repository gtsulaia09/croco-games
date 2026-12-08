import type { z } from "zod";
import type { BotDifficulty, GameHostCommand, GameType } from "@corpo/shared";
import type { Rng } from "./rng";

export interface EngineContext {
  rng: Rng;
  now: number;
}

/** Public events are broadcast to every participant; they must never contain hidden data. */
export interface PublicEvent {
  type: string;
  seat?: number;
  [key: string]: unknown;
}

export type ApplyResult<S> =
  | { ok: true; state: S; events: PublicEvent[] }
  | { ok: false; error: string };

export interface MatchOutcome {
  /**
   * Placement per seat, 1 = best; ties share a placement. Only the order is meaningful (ratings
   * compare seats pairwise): ties may skip places (1, 1, 3) or not (team games: winners 1, losers 2).
   */
  placements: number[];
  /** final score per seat (game-specific meaning). */
  scores: number[];
}

export interface BotInput<V, A> {
  view: V;
  legal: A[];
  seat: number;
  difficulty: BotDifficulty;
  rng: Rng;
}

/**
 * Contract implemented by every game. Engines are pure: no I/O, no clocks other than
 * `ctx.now`, randomness only through `ctx.rng`. The caller (RoomDO) owns persistence.
 */
export interface GameEngine<S = unknown, A = unknown, C = unknown, V = unknown> {
  readonly type: GameType;
  /** Strict schema with defaults for room-level game configuration. */
  readonly configSchema: z.ZodType<C>;
  /** Strict schema for client-submitted actions. */
  readonly actionSchema: z.ZodType<A>;
  seatLimits(config: C): { min: number; max: number };
  create(config: C, players: number, ctx: EngineContext): S;
  /**
   * Seats whose input is awaited right now; empty once the match is over. The first seat is the
   * one the turn timer runs for (timeouts, bot turns, forfeits); any further seats may act
   * optionally meanwhile (e.g. Durak throw-ins) and are never timed out.
   */
  actors(state: S): number[];
  /** Legal actions for a seat (possibly templates, e.g. raise ranges). Derivable from that seat's view. */
  legalActions(state: S, seat: number): A[];
  apply(state: S, seat: number, action: A, ctx: EngineContext): ApplyResult<S>;
  /** Redacted view for a seat, or the public spectator view when seat is null. */
  view(state: S, seat: number | null): V;
  /** View handed to bots: never more than a human with perfect memory of their own observations would know. */
  botView?(state: S, seat: number): V;
  isOver(state: S): boolean;
  outcome(state: S): MatchOutcome;
  /**
   * Action taken when the turn timer of `actors(state)[0]` expires (conservative, never forfeits
   * the match). Must be accepted by `apply` for that seat.
   */
  timeoutAction(state: S, seat: number, ctx: EngineContext): A;
  bot(input: BotInput<V, A>): A;
  /** Short public description of the stage, e.g. "hand 3/24" or "flop". */
  stage(state: S): string;
  /**
   * Rule-defined chess clock. When present, the room gives every turn `turnMs`; time used beyond
   * that drains the seat's own `bankMs`, which is kept across turns (never reset per move). When
   * the turn time and the bank are both used up the room calls `forfeit` (or plays
   * `timeoutAction` if the game has no forfeit rule). Without `clock` the room's own turn timer
   * applies and a timeout plays `timeoutAction`.
   */
  clock?(config: C): GameClock | null;
  /**
   * Result of a seat running out of time (turn + bank), when the rules say that loses: e.g. the
   * player loses the match. Must end the match or otherwise move the game on; never a no-op.
   */
  forfeit?(state: S, seat: number, ctx: EngineContext): ApplyResult<S>;
  /**
   * Team of every seat for team games (partners share a team index, e.g. [0, 1, 0, 1]), or null
   * for an individual game. Used by the room to show teams and let players pick a team seat.
   */
  teams?(config: C, players: number): number[] | null;

  // ── Phase-timed games (Mafia). Optional: turn-based games leave all of these out. ──

  /**
   * Absolute end of the current phase, or null while no timer runs (e.g. paused). When present,
   * the room treats the game as phase-timed: several seats act at once, so the room
   *  - runs this deadline instead of its own per-turn timer;
   *  - lets every bot (or bot-held) seat in `actors` act, not only the first one;
   *  - when the deadline passes, plays `timeoutAction` for every seat still in `actors`;
   *  - leaves legality to `apply` alone: the seat need not be in `actors` (a vote may be changed,
   *    a day ability used) and the action need not carry the current revision (it names its phase);
   *  - sends a seat a new frame only when that seat's view changed, so other seats' secret
   *    actions cannot be timed from the traffic.
   */
  phaseDeadline?(state: S): number | null;
  /**
   * Phase-timed games: the deadline from `phaseDeadline` has passed. Ends the phase for everyone
   * still awaited, and also a phase the rules hold open until its timer runs out although nobody is
   * awaited (Mafia's "full timers"). When absent the room plays `timeoutAction` for each awaited seat.
   */
  expire?(state: S, ctx: EngineContext): ApplyResult<S>;
  /**
   * Who may write to and read which table chat channel during the match. Without it everyone at
   * the table uses the public chat. Messages on a private channel reach only seats whose `read`
   * names it; spectators are asked with seat null.
   */
  chatPolicy?(state: S, seat: number | null): ChatPolicy;
  /** Host controls of a running match (pause, resume, skip, extend, restart). Must be authorised by the room. */
  hostCommand?(state: S, command: GameHostCommand, ctx: EngineContext): ApplyResult<S>;
  /**
   * Why a match cannot start with this config and table size (an error code), or null. Lets the
   * room refuse a start with a precise reason instead of a generic one (e.g. Mafia: the chosen
   * roles do not add up to the players at the table).
   */
  startIssue?(config: C, players: number): string | null;
  /**
   * Social games (Mafia) keep the table after a match: the room goes back to its waiting room with
   * the same people, voice call and settings, ready for a rematch. Other games close the table.
   */
  readonly keepsTable?: boolean;
}

/** Table chat rights of one seat during a match (see `GameEngine.chatPolicy`). */
export interface ChatPolicy {
  /** Where this seat's messages go now: "public", a private channel name, or null (may not write). */
  send: string | null;
  /** Private channels this seat may read (the public chat is always readable). */
  read: string[];
}

/**
 * Erases an engine's state / action / config / view types for the type-keyed registries
 * (`allEngines`, `engineLoaders`). Sound because every caller only hands an engine values that
 * engine produced or validated itself: its own state, and config / actions parsed by its schemas.
 */
export function erasedEngine<S, A, C, V>(engine: GameEngine<S, A, C, V>): GameEngine {
  return engine as unknown as GameEngine;
}

/** Per-seat clock defined by a game's rules (see `GameEngine.clock`). */
export interface GameClock {
  /** Time every turn gets before the bank starts to drain. */
  turnMs: number;
  /** Extra time per seat for the whole match (or game), shared by all of that seat's turns. */
  bankMs: number;
}

/** Standard team layout: partners sit opposite (seats 0+2 against 1+3). */
export function oppositeTeams(players: number): number[] {
  return Array.from({ length: players }, (_, s) => s % 2);
}

export function deepClone<T>(value: T): T {
  return structuredClone(value);
}

export function fail(error: string): { ok: false; error: string } {
  return { ok: false, error };
}

/** Assign placements from scores (higher is better unless `lowerIsBetter`). Ties share placement. */
export function placementsFromScores(scores: readonly number[], lowerIsBetter = false): number[] {
  return scores.map((s) => 1 + scores.filter((o) => (lowerIsBetter ? o < s : o > s)).length);
}

/** Next seat clockwise among `active` seats (or all seats when active is omitted). */
export function nextSeat(seat: number, count: number, active?: (s: number) => boolean): number {
  for (let i = 1; i <= count; i++) {
    const s = (seat + i) % count;
    if (!active || active(s)) return s;
  }
  return seat;
}
