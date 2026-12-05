/**
 * Erti (ერთი) — schemas, constants and the shapes of state and view.
 * See ./index.ts for the rules summary and docs/games/rules/uno.md for the full rules.
 */
import { z } from "zod";
import { ALL_CARDS, COLORS, type Color } from "./cards";

/**
 * classic:     every player for themselves; the round winner scores the cards left in the other hands.
 * teams:       four players, partners opposite (seats 0+2 against 1+3); a team scores both opposing hands.
 * elimination: every player adds the points left in their own hand; reaching the target knocks a
 *              player out; the last player left wins.
 */
export const UNO_MODES = ["classic", "teams", "elimination"] as const;
export type UnoMode = (typeof UNO_MODES)[number];

/** Optional newer wild (never part of the classic 108-card deck): one Swap Hands or one Shuffle Hands card. */
export const UNO_SPECIAL_WILDS = ["none", "swap", "shuffle"] as const;
export type UnoSpecialWild = (typeof UNO_SPECIAL_WILDS)[number];

/** Optional customizable wild cards and the house rule the table agreed for them before the game. */
export const UNO_CUSTOM_RULES = ["none", "draw3", "allDraw2", "skip"] as const;
export type UnoCustomRule = (typeof UNO_CUSTOM_RULES)[number];

export const unoConfigSchema = z.strictObject({
  mode: z.enum(UNO_MODES).default("classic"),
  /** Points that win the game (classic, teams) or knock a player out (elimination). */
  target: z.union([z.literal(100), z.literal(200), z.literal(300), z.literal(500)]).default(500),
  specialWild: z.enum(UNO_SPECIAL_WILDS).default("none"),
  customWild: z.enum(UNO_CUSTOM_RULES).default("none"),
  /** How many of the three customizable cards are used (only with a custom rule). */
  customCount: z.union([z.literal(1), z.literal(2), z.literal(3)]).default(3),
});
export type UnoConfig = z.infer<typeof unoConfigSchema>;

const cardSchema = z.enum(ALL_CARDS as unknown as [string, ...string[]]);
const colorSchema = z.enum(COLORS);
const seatSchema = z.number().int().min(0).max(9);

/**
 * Actions:
 *  - play:      play one card (wilds name a colour; Swap Hands names a player; `uno` announces the last card);
 *  - draw:      draw one card instead of playing (`keep`: end the turn even if the drawn card could be played);
 *  - keep:      after drawing a playable card, keep it and end the turn;
 *  - color:     the first player names the colour when a wild card opens the round;
 *  - challenge: the player hit by a Wild Draw Four challenges it;
 *  - accept:    the player hit by a Wild Draw Four draws four without a challenge;
 *  - uno:       announce "Erti!" (one card left) before anybody catches you;
 *  - catch:     catch a player who did not announce their last card (they draw two).
 */
export const unoActionSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("play"), card: cardSchema, color: colorSchema.optional(), target: seatSchema.optional(), uno: z.boolean().optional() }),
  z.strictObject({ type: z.literal("draw"), keep: z.boolean().optional() }),
  z.strictObject({ type: z.literal("keep") }),
  z.strictObject({ type: z.literal("color"), color: colorSchema, target: seatSchema.optional() }),
  z.strictObject({ type: z.literal("challenge") }),
  z.strictObject({ type: z.literal("accept") }),
  z.strictObject({ type: z.literal("uno") }),
  z.strictObject({ type: z.literal("catch"), seat: seatSchema }),
]);
export type UnoAction = z.infer<typeof unoActionSchema>;

export const HAND_SIZE = 7;
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 10;
/** Most entries kept in the public table log. */
export const LOG_SIZE = 16;

/**
 * color:   the opening card is a wild: the first player names the colour (Swap Hands: and a player);
 * play:    the player to move plays a card or draws;
 * drawn:   the player drew a playable card: play that card or keep it;
 * respond: a Wild Draw Four was played: its victim challenges or accepts;
 * over:    the game is finished.
 */
export type UnoPhase = "color" | "play" | "drawn" | "respond" | "over";

/** A Wild Draw Four waiting for its victim's answer. `illegal` is secret until a challenge. */
export interface UnoPendingFour {
  by: number;
  victim: number;
  /** The colour that was active before the card (public). */
  prevColor: Color;
  /** The player held a card of `prevColor` (hidden information). */
  illegal: boolean;
}

/** The last Wild Draw Four challenge. The challenged hand is shown to the challenger only. */
export interface UnoChallenge {
  seq: number;
  challenger: number;
  challenged: number;
  success: boolean;
  /** Cards drawn as the penalty (4 by the challenged player, or 6 by the challenger). */
  drew: number;
  /** The colour that was active before the Wild Draw Four (the one that decides the challenge). */
  prevColor: Color;
  hand: string[];
}

export type UnoLogKind =
  | "play"
  | "draw"
  | "keep"
  | "penalty"
  | "skip"
  | "reverse"
  | "color"
  | "uno"
  | "catch"
  | "challenge"
  | "accept"
  | "swap"
  | "shuffle"
  | "reshuffle"
  | "round";

export type UnoPenaltyReason = "draw2" | "draw4" | "challenge" | "uno" | "custom" | "opening";

/** One public line of the table log (what happened, never a hidden card). */
export interface UnoLogEntry {
  seq: number;
  kind: UnoLogKind;
  seat: number;
  card?: string;
  color?: Color;
  n?: number;
  target?: number;
  reason?: UnoPenaltyReason;
  success?: boolean;
}

export interface UnoRoundResult {
  round: number;
  winner: number;
  /** Every hand at the end of the round (revealed to everybody). */
  hands: string[][];
  /** Points of the cards left in each hand. */
  handPoints: number[];
  /** Points added to each seat's total this round. */
  gained: number[];
  totals: number[];
  /** Seats knocked out this round (elimination). */
  eliminated: number[];
}

export interface UnoState {
  config: UnoConfig;
  players: number;
  /** Team of every seat (teams mode), else null. */
  teams: number[] | null;
  round: number;
  dealer: number;
  /** 1 = clockwise (to the left), -1 = counterclockwise. */
  direction: 1 | -1;
  /** Draw pile; cards are drawn from the END. */
  deck: string[];
  /** Discard pile; the top card is the LAST one. */
  discard: string[];
  hands: string[][];
  /** Active colour (null only while the opening wild waits for its colour). */
  color: Color | null;
  turn: number;
  phase: UnoPhase;
  /** The card drawn this turn that may still be played (phase "drawn"). */
  drawn: string | null;
  pending: UnoPendingFour | null;
  /** The opening card is Swap Hands: the first player also names a player to swap with. */
  openingSwap: boolean;
  /** Seat holds one card and has announced it. */
  unoCalled: boolean[];
  /** Seat that went down to one card without announcing it; open to a catch until the next turn is taken. */
  exposed: number | null;
  /** Running score per seat (teams: both partners carry the team total; elimination: penalty points). */
  totals: number[];
  eliminated: boolean[];
  /** Round in which each seat was knocked out (elimination). */
  eliminatedIn: Array<number | null>;
  seq: number;
  history: UnoLogEntry[];
  challenge: UnoChallenge | null;
  lastRound: UnoRoundResult | null;
  over: boolean;
  /** Game winner (teams: the seat whose partnership won; it went out last). */
  winner: number | null;
  startedAt: number;
  finishedAt: number | null;
}

export interface UnoSummary {
  placements: number[];
  totals: number[];
  winner: number | null;
  winningTeam: number | null;
  rounds: number;
}

export interface UnoView {
  mode: UnoMode;
  target: number;
  specialWild: UnoSpecialWild;
  customWild: UnoCustomRule;
  players: number;
  teams: number[] | null;
  round: number;
  dealer: number;
  direction: 1 | -1;
  phase: UnoPhase;
  /** Seat the table waits for (timer, bots), or null when over. */
  turn: number | null;
  /** Seats whose actions are accepted now: the player to move first, then catch / announce. */
  actors: number[];
  color: Color | null;
  top: string;
  discardCount: number;
  deckCount: number;
  handCounts: number[];
  unoCalled: boolean[];
  exposed: number | null;
  totals: number[];
  eliminated: boolean[];
  /** The pending Wild Draw Four (whether it was legal stays secret). */
  pending: { by: number; victim: number; prevColor: Color } | null;
  /** Last challenge; `hand` is shown to the challenger and the challenged player only. */
  challenge: (Omit<UnoChallenge, "hand"> & { hand: string[] | null }) | null;
  openingSwap: boolean;
  history: UnoLogEntry[];
  lastRound: UnoRoundResult | null;
  summary: UnoSummary | null;
  startedAt: number;
  you: { seat: number; hand: string[]; drawn: string | null } | null;
}
