/**
 * Duraka (დურაკა) — schemas, constants and the shapes of state and view.
 * See ./index.ts for the rules summary and docs/games/rules/durak.md for the full rules.
 */
import { z } from "zod";
import { DECK_36, type Card, type Suit } from "../../core/cards";

export const DURAK_VARIANTS = ["classic", "throwIn", "transfer", "combined"] as const;
export type DurakVariant = (typeof DURAK_VARIANTS)[number];

export const durakConfigSchema = z.strictObject({
  variant: z.enum(DURAK_VARIANTS).default("combined"),
});
export type DurakConfig = z.infer<typeof durakConfigSchema>;

const cardSchema = z.enum(DECK_36 as unknown as [string, ...string[]]);

/**
 * Actions:
 *  - attack:   open a battle with one card or several cards of one rank (attacker, empty table);
 *  - cover:    the defender covers one or more uncovered attack cards, each with its own card;
 *  - throwIn:  the attacker side throws in first; neighbours of the defender may throw in after
 *              the lead has passed (or has no cards). Ranks must already be on the table;
 *  - transfer: the defender lays card(s) of the attacking rank and passes the attack on (transfer variants);
 *  - take:     the defender picks up every card on the table;
 *  - pass:     the primary thrower adds nothing more ("Beaten" / "Done").
 */
export const durakActionSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("attack"), cards: z.array(cardSchema).min(1).max(4) }),
  z.strictObject({ type: z.literal("cover"), covers: z.array(z.strictObject({ attack: cardSchema, card: cardSchema })).min(1).max(6) }),
  z.strictObject({ type: z.literal("throwIn"), cards: z.array(cardSchema).min(1).max(6) }),
  z.strictObject({ type: z.literal("transfer"), cards: z.array(cardSchema).min(1).max(4) }),
  z.strictObject({ type: z.literal("take") }),
  z.strictObject({ type: z.literal("pass") }),
]);
export type DurakAction = z.infer<typeof durakActionSchema>;

/** Most attacking cards in one battle. */
export const MAX_ATTACK = 6;
/** Most attacking cards in the very first battle of the game. */
export const FIRST_BATTLE_MAX_ATTACK = 5;
/** Cards per hand: 6 in every variant (Pagat-style / classic included). */
export const HAND_SIZE: Record<DurakVariant, number> = { classic: 6, throwIn: 6, transfer: 6, combined: 6 };
/** Seats allowed per variant. */
export const SEAT_LIMITS: Record<DurakVariant, { min: number; max: number }> = {
  classic: { min: 2, max: 5 },
  throwIn: { min: 2, max: 6 },
  transfer: { min: 2, max: 6 },
  combined: { min: 2, max: 6 },
};

export const throwInEnabled = (v: DurakVariant) => v === "throwIn" || v === "combined";
export const transferEnabled = (v: DurakVariant) => v === "transfer" || v === "combined";

/** One attacking card on the table and the card covering it (bound to it), if any. */
export interface DurakPair {
  attack: Card;
  /** Seat that put the attacking card down. */
  by: number;
  defense: Card | null;
}

export interface DurakBattle {
  /** The attacker who opened the battle: drawing after the battle starts with this seat. */
  attacker: number;
  /** The attacker side: first in the throw-in order (the opener, or the last player who transferred). */
  lead: number;
  defender: number;
  pairs: DurakPair[];
  /** Most attacking cards this battle: min(6 — 5 in the first battle —, defender's hand at the start / at the transfer). */
  limit: number;
  /** The defender has declared Take; throwers may still add cards. */
  taking: boolean;
  /** Throwers who passed since the last change on the table. */
  passed: number[];
  transfers: number;
}

export type FirstAttackerReason = "lowestTrump" | "noTrump" | "dealerLeft";

export interface DurakLastBattle {
  number: number;
  attacker: number;
  defender: number;
  result: "beaten" | "taken";
  /** Every card that was on the table (public). */
  cards: Card[];
  transfers: number;
}

export interface DurakState {
  config: DurakConfig;
  players: number;
  handSize: number;
  dealer: number;
  trump: Suit;
  /** The revealed trump card: under the stock (drawn last) or, with no stock, the last dealt card. */
  trumpCard: Card;
  /** Draw pile; cards are drawn from the END. While the trump card lies under the stock it is stock[0]. */
  stock: Card[];
  hands: Card[][];
  /** Beaten cards (public, never return). */
  discard: Card[];
  /** Seat that opens the next battle (phase "attack"). */
  attacker: number;
  battle: DurakBattle | null;
  /** Battles finished so far. */
  battles: number;
  over: boolean;
  /** Seats in the order they went out; seats in one group went out in the same battle (shared place). */
  finished: number[][];
  /** The loser, or null (game running, or a draw). */
  durak: number | null;
  draw: boolean;
  firstAttacker: { seat: number; card: Card | null; reason: FirstAttackerReason };
  lastBattle: DurakLastBattle | null;
  startedAt: number;
  finishedAt: number | null;
}

export type DurakPhase = "attack" | "defend" | "throwIn" | "over";

export interface DurakSummary {
  finished: number[][];
  durak: number | null;
  draw: boolean;
  /** Cards left in every hand at the end (only the durak can have any). */
  finalCounts: number[];
  /** The durak's remaining cards, revealed at the end. */
  durakCards: Card[];
  battles: number;
  startedAt: number;
  finishedAt: number;
}

export interface DurakView {
  variant: DurakVariant;
  players: number;
  handSize: number;
  dealer: number;
  phase: DurakPhase;
  trump: Suit;
  trumpCard: Card;
  /** True while the trump card still lies face up under the stock. */
  trumpInStock: boolean;
  stockCount: number;
  discard: Card[];
  handCounts: number[];
  /** Out of the game: no cards once the stock is empty. */
  out: boolean[];
  /** Phase "attack": who opens and who will defend; during a battle: the attacker side and the defender. */
  attacker: number | null;
  defender: number | null;
  battle: (Omit<DurakBattle, "passed"> & { passed: number[] }) | null;
  /** Most attacking cards allowed in the current (or next) battle. */
  limit: number;
  firstBattle: boolean;
  /** Seat the table is waiting for (timer, bots), or null when over. */
  primary: number | null;
  /** Seats whose actions are accepted now: the primary first, then out-of-turn throwers. */
  actors: number[];
  /** Next active seat after the defender: the one a transfer would pass the attack to. */
  transferTarget: number | null;
  battles: number;
  firstAttacker: DurakState["firstAttacker"];
  lastBattle: DurakLastBattle | null;
  summary: DurakSummary | null;
  startedAt: number;
  you: { seat: number; hand: Card[] } | null;
}
