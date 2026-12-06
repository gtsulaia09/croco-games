/** Poker types, schemas and table constants shared by the engine, its bot and the boards. */
import { z } from "zod";
import type { Card } from "../../core/cards";
import type { HandCategory, PokerGame } from "./evaluator";
import type { Pot } from "./pots";
import { buyInRange, POKER_TABLE_STAKES } from "./table";

export type PokerVariant = PokerGame;
export type BettingStructure = "no_limit" | "pot_limit" | "fixed_limit";
export type Street = "preflop" | "flop" | "turn" | "river";

/** Hole cards per player. */
export const HOLE_CARDS: Record<PokerVariant, number> = { holdem: 2, omaha: 4 };
/** Default betting structure when a table does not choose one. */
export const DEFAULT_STRUCTURE: Record<PokerVariant, BettingStructure> = { holdem: "no_limit", omaha: "pot_limit" };
/**
 * Fixed-Limit: at most this many bets per street (bet + 3 raises; the big blind is the first
 * preflop). The cap stays on heads-up until the whole match is down to two players (TDA rule 48).
 */
export const FIXED_LIMIT_MAX_BETS = 4;
/** The first player to sit (seat 0, the table creator) takes the dealer button for the first hand. */
export const FIRST_BUTTON_SEAT = 0;

export const pokerConfigSchema = z
  .strictObject({
    /** The buy-in: every player starts the match with this stack (see `table.ts`). */
    startingChips: z.number().int().min(POKER_TABLE_STAKES.minStack).max(POKER_TABLE_STAKES.maxStack).default(1000),
    smallBlind: z.number().int().min(0).max(10_000).default(5),
    bigBlind: z.number().int().min(1).max(20_000).default(10),
    ante: z.number().int().min(0).max(10_000).default(0),
    bettingStructure: z.enum(["no_limit", "pot_limit", "fixed_limit"]).optional(),
    maxHands: z.number().int().min(5).max(500).default(100),
    /** 0 = blinds never increase; otherwise blinds and ante double every N hands. */
    blindLevelHands: z.number().int().min(0).max(100).default(0),
    /** Legacy keys of the removed Short Deck variant: accepted in old saved rooms and ignored. */
    tripsBeatStraight: z.boolean().optional(),
    shortDeckBlinds: z.enum(["button", "blinds"]).optional(),
  })
  .superRefine((c, ctx) => {
    if (c.smallBlind > c.bigBlind) ctx.addIssue({ code: "custom", path: ["smallBlind"], message: "small_blind_above_big_blind" });
    const range = buyInRange(c.bigBlind);
    if (c.startingChips < range.min) ctx.addIssue({ code: "custom", path: ["startingChips"], message: "buy_in_too_small" });
    if (c.startingChips > range.max) ctx.addIssue({ code: "custom", path: ["startingChips"], message: "buy_in_too_large" });
  });
export type PokerConfig = z.infer<typeof pokerConfigSchema>;

export const pokerActionSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("fold") }),
  z.strictObject({ type: z.literal("check") }),
  z.strictObject({ type: z.literal("call") }),
  /** Bet (no bet yet on the street) or raise; `to` is the player's TOTAL bet on this street. */
  z.strictObject({ type: z.literal("raise"), to: z.number().int().min(1).max(100_000_000) }),
  z.strictObject({ type: z.literal("allin") }),
]);
export type PokerAction = z.infer<typeof pokerActionSchema>;

export interface PokerPlayer {
  chips: number;
  hole: Card[];
  folded: boolean;
  allIn: boolean;
  busted: boolean;
  /** Chips committed on the current street. */
  street: number;
  /** Chips committed in the whole hand (antes + all streets). */
  total: number;
  /** Needs no further action until someone bets/raises (reset by any raise). */
  acted: boolean;
  /** Has voluntarily acted at least once on this street (NOT reset by raises; blinds do not count). */
  hasActed: boolean;
  /** Current bet level when this player last acted (for re-raise rights after short all-ins). */
  lastActedBet: number;
  bustedAtHand: number | null;
  /** Stack the player started the hand they busted in with (ranks players busting in the same hand). */
  bustStack?: number;
}

export interface HandSummary {
  handNumber: number;
  board: Card[];
  /** Main pot (index 0) and side pots, after uncalled chips were returned. */
  pots?: Array<{ amount: number; eligible: number[] }>;
  awards: Array<{ seat: number; amount: number; pot: number; category?: HandCategory }>;
  /** Hole cards shown at showdown (players who folded are never listed). */
  revealed: Record<number, Card[]>;
  /** Best five-card hand of every player at showdown. */
  hands?: Record<number, { category: HandCategory; cards: Card[] }>;
  /** Order in which the hands were shown: last aggressor of the final round first, else the first player left of the button. */
  showOrder?: number[];
  /** Players who reached the showdown but mucked a hand that could not win (cards never shown). */
  mucked?: number[];
  refunded: Array<{ seat: number; amount: number }>;
  /** Won without showdown (everybody else folded). */
  uncontested?: boolean;
}

export interface PokerState {
  variant: PokerVariant;
  config: PokerConfig & { bettingStructure: BettingStructure };
  players: PokerPlayer[];
  dealer: number;
  /** Small blind position of the current hand (a busted player's seat when the small blind is dead). */
  sbSeat?: number | null;
  bbSeat?: number | null;
  handNumber: number;
  deck: Card[];
  board: Card[];
  phase: Street | "over";
  toAct: number | null;
  currentBet: number;
  /** Size of the last full bet/raise on this street (minimum raise increment, No-/Pot-Limit). */
  minRaise: number;
  /** Bet level reached by the last FULL bet/raise on this street (Fixed-Limit raise base). */
  lastFullBet?: number;
  /** Full bets/raises on this street (Fixed-Limit cap). */
  raisesThisStreet: number;
  /** Seat that made the last bet/raise on the current street. */
  lastAggressor?: number | null;
  blinds: { small: number; big: number; ante: number };
  lastHand: HandSummary | null;
  bustOrder: number[];
}

export interface PokerView {
  variant: PokerVariant;
  handNumber: number;
  maxHands: number;
  phase: PokerState["phase"];
  board: Card[];
  dealer: number;
  sb: number | null;
  bb: number | null;
  toAct: number | null;
  currentBet: number;
  /** Everything in the middle, including this street's bets. */
  pot: number;
  /** Pots already collected from previous streets: main pot first, then side pots. */
  pots: Pot[];
  blinds: PokerState["blinds"];
  structure: BettingStructure;
  holeCards: number;
  players: Array<{
    seat: number;
    chips: number;
    street: number;
    total: number;
    folded: boolean;
    allIn: boolean;
    busted: boolean;
    holeCount: number;
    hole: Card[] | null;
  }>;
  you: {
    seat: number;
    hole: Card[];
    toCall: number;
    /** Legal "bet/raise to" range, or null when the seat may not bet or raise. */
    raise: { min: number; max: number } | null;
    canCheck: boolean;
    /** Total street bet of an all-in, when going all-in is legal right now. */
    allInTo: number | null;
  } | null;
  lastHand: HandSummary | null;
}
