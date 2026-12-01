import { z } from "zod";
import { DECK_52, type Card } from "../../core/cards";
import {
  deepClone,
  fail,
  type ApplyResult,
  type EngineContext,
  type GameEngine,
  type MatchOutcome,
  type PublicEvent,
} from "../../core/engine";
import { shuffle } from "../../core/rng";
import { bestHand, type HandCategory, type PokerGame } from "./evaluator";
import { buildPots, splitPot, uncalledExcess, type Pot } from "./pots";
import { buyInRange, POKER_TABLE_STAKES } from "./table";
import { pokerBot } from "./bot";

/**
 * One shared poker engine for Texas Hold'em (2 hole cards) and Omaha (4 hole cards, exactly 2 + 3).
 * Betting, blinds, pots and showdown are common; only the deal size and the hand selection differ.
 */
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

function activeSeats(state: PokerState): number[] {
  return state.players.map((_, i) => i).filter((i) => !state.players[i]!.busted);
}

function nextActive(state: PokerState, from: number, pred: (p: PokerPlayer, i: number) => boolean): number | null {
  const n = state.players.length;
  for (let k = 1; k <= n; k++) {
    const i = (from + k) % n;
    if (pred(state.players[i]!, i)) return i;
  }
  return null;
}

const inHand = (p: PokerPlayer) => !p.busted && !p.folded;
const canAct = (p: PokerPlayer) => !p.busted && !p.folded && !p.allIn;

function potTotal(state: PokerState): number {
  return state.players.reduce((s, p) => s + p.total, 0);
}

function commit(p: PokerPlayer, amount: number): number {
  const a = Math.max(0, Math.min(amount, p.chips));
  p.chips -= a;
  p.street += a;
  p.total += a;
  if (p.chips === 0) p.allIn = true;
  return a;
}

function fixedBetSize(state: PokerState): number {
  return state.phase === "turn" || state.phase === "river" ? state.blinds.big * 2 : state.blinds.big;
}

function othersCanAct(state: PokerState, seat: number): boolean {
  return state.players.some((o, i) => i !== seat && canAct(o));
}

/**
 * The street total this seat must reach to call. Normally the current bet; when nobody else can
 * act any more (everyone else folded or is all-in), only what an opponent actually put in counts —
 * e.g. a big blind all-in for less than the small blind leaves the small blind nothing to call.
 */
function callTarget(state: PokerState, seat: number): number {
  const p = state.players[seat]!;
  if (othersCanAct(state, seat)) return state.currentBet;
  const maxOther = Math.max(0, ...state.players.filter((o, i) => i !== seat && inHand(o)).map((o) => o.street));
  return Math.max(p.street, Math.min(state.currentBet, maxOther));
}

function toCallOf(state: PokerState, seat: number): number {
  const p = state.players[seat]!;
  return Math.max(0, Math.min(callTarget(state, seat) - p.street, p.chips));
}

/** Range of legal "bet/raise to" amounts for a seat, or null if betting/raising is not allowed. */
export function raiseRange(state: PokerState, seat: number): { min: number; max: number } | null {
  const p = state.players[seat]!;
  if (!canAct(p) || state.toAct !== seat || state.phase === "over") return null;
  const allInTo = p.street + p.chips;
  if (allInTo <= state.currentBet) return null; // can only call (possibly all-in for less)
  // Nobody left who could respond to a raise.
  if (!othersCanAct(state, seat)) return null;

  const structure = state.config.bettingStructure;
  if (structure === "fixed_limit") {
    const lastFull = state.lastFullBet ?? state.currentBet;
    // A player who already acted may raise again only after a full bet/raise since then.
    if (p.hasActed && lastFull <= p.lastActedBet) return null;
    if (state.raisesThisStreet >= FIXED_LIMIT_MAX_BETS && activeSeats(state).length > 2) return null;
    const target = Math.min(lastFull + fixedBetSize(state), allInTo);
    return { min: target, max: target };
  }
  // No-/Pot-Limit: an incomplete (short all-in) raise does not reopen the betting for players who
  // already acted, unless the raises since they acted add up to a full raise.
  if (p.hasActed && state.currentBet - p.lastActedBet < state.minRaise) return null;
  const minTo = Math.min(state.currentBet + Math.max(state.minRaise, state.blinds.big), allInTo);
  let maxTo = allInTo;
  if (structure === "pot_limit") {
    // Pot-Limit: call first, then raise by at most the pot as it stands after the call
    // (every chip in the middle including all bets on this street, plus the call amount).
    const toCall = state.currentBet - p.street;
    maxTo = Math.min(allInTo, state.currentBet + potTotal(state) + toCall);
  }
  return { min: Math.min(minTo, maxTo), max: maxTo };
}

/** Street total of an all-in when going all-in is legal for the seat now, else null. */
function allInTarget(state: PokerState, seat: number): number | null {
  const p = state.players[seat]!;
  if (!canAct(p) || state.toAct !== seat || state.phase === "over" || p.chips <= 0) return null;
  const allInTo = p.street + p.chips;
  if (allInTo <= callTarget(state, seat)) return allInTo; // calling with everything
  const range = raiseRange(state, seat);
  return range && allInTo <= range.max && allInTo >= range.min ? allInTo : null;
}

function startHand(state: PokerState, ctx: EngineContext, events: PublicEvent[]): void {
  state.handNumber += 1;
  if (state.config.blindLevelHands > 0) {
    const level = Math.floor((state.handNumber - 1) / state.config.blindLevelHands);
    const mult = 2 ** level;
    state.blinds = { small: state.config.smallBlind * mult, big: state.config.bigBlind * mult, ante: state.config.ante * mult };
  }
  for (const p of state.players) {
    p.hole = [];
    p.folded = p.busted;
    p.allIn = false;
    p.street = 0;
    p.total = 0;
    p.acted = false;
    p.hasActed = false;
    p.lastActedBet = 0;
  }
  state.board = [];
  state.deck = shuffle(DECK_52, ctx.rng);
  const active = activeSeats(state);
  const headsUp = active.length === 2;
  const alive = (p: PokerPlayer) => !p.busted;
  const prevSb = state.sbSeat ?? null;
  const prevBb = state.bbSeat ?? null;
  let sb: number | null;
  let bb: number;
  if (state.handNumber === 1 || prevBb === null) {
    // First hand (and games saved before blind positions were kept): the button moves one seat on.
    if (state.handNumber > 1 || state.players[state.dealer]!.busted) state.dealer = nextActive(state, state.dealer, alive) ?? state.dealer;
    sb = headsUp ? state.dealer : nextActive(state, state.dealer, alive)!;
    bb = nextActive(state, sb, alive)!;
  } else if (headsUp) {
    // Heads-up the button posts the small blind, and nobody posts the big blind twice in a row
    // (TDA rule 34, Robert's Rules 4.3): last hand's big blind takes the button.
    state.dealer = state.players[prevBb]!.busted ? nextActive(state, state.dealer, alive)! : prevBb;
    sb = state.dealer;
    bb = nextActive(state, sb, alive)!;
  } else {
    // Dead button (TDA rule 32): the big blind moves on to the next player in line, so nobody skips
    // it; the small blind goes to last hand's big blind seat and the button to last hand's small
    // blind seat. Either may belong to a player who has just busted (dead small blind / button).
    bb = nextActive(state, prevBb, alive)!;
    sb = prevBb;
    state.dealer = prevSb ?? state.dealer;
  }

  // Antes (dead money, not part of the street bet).
  if (state.blinds.ante > 0) {
    for (const i of active) {
      const p = state.players[i]!;
      const a = Math.min(state.blinds.ante, p.chips);
      p.chips -= a;
      p.total += a;
      if (p.chips === 0) p.allIn = true;
    }
  }

  state.phase = "preflop";
  // A player who cannot cover a blind posts what he has and is all-in. A dead small blind is not posted.
  const sbLive = sb !== null && !state.players[sb]!.busted;
  if (sbLive) commit(state.players[sb!]!, state.blinds.small);
  commit(state.players[bb]!, state.blinds.big);
  state.sbSeat = sb;
  state.bbSeat = bb;
  // The amount to call is the full big blind even if the big blind is short.
  state.currentBet = state.blinds.big;
  state.minRaise = state.blinds.big;
  state.lastFullBet = state.blinds.big;
  state.raisesThisStreet = 1; // the big blind is the first bet
  state.lastAggressor = null;

  const holeCount = HOLE_CARDS[state.variant];
  for (let r = 0; r < holeCount; r++) {
    for (let k = 1; k <= state.players.length; k++) {
      const i = (state.dealer + k) % state.players.length;
      if (!state.players[i]!.busted) state.players[i]!.hole.push(state.deck.pop()!);
    }
  }
  events.push({ type: "hand_start", handNumber: state.handNumber, dealer: state.dealer, sb: sbLive ? sb : null, bb });
  // Preflop the player left of the big blind acts first (heads-up: the button / small blind).
  state.toAct = nextActive(state, bb, canAct);
  if (state.toAct === null || bettingDone(state)) advance(state, events);
}

function bettingDone(state: PokerState): boolean {
  const live = state.players.filter(inHand);
  if (live.length <= 1) return true;
  const actors = state.players.map((p, i) => (canAct(p) ? i : -1)).filter((i) => i >= 0);
  if (actors.length === 0) return true;
  if (actors.length === 1) {
    // The last player with chips only acts when facing more than he has put in.
    const seat = actors[0]!;
    return state.players[seat]!.street >= callTarget(state, seat);
  }
  return actors.every((i) => state.players[i]!.acted && state.players[i]!.street === state.currentBet);
}

const needsAction = (state: PokerState) => (p: PokerPlayer) => canAct(p) && (!p.acted || p.street < state.currentBet);

function dealStreet(state: PokerState, street: Street, events: PublicEvent[]): void {
  state.deck.pop(); // burn
  const count = street === "flop" ? 3 : 1;
  for (let i = 0; i < count; i++) state.board.push(state.deck.pop()!);
  state.phase = street;
  events.push({ type: "street", street, board: [...state.board] });
}

function advance(state: PokerState, events: PublicEvent[]): void {
  for (;;) {
    if (state.players.filter(inHand).length <= 1) {
      finishHand(state, events);
      return;
    }
    const next: Record<Street, Street | null> = { preflop: "flop", flop: "turn", turn: "river", river: null };
    const street = next[state.phase as Street];
    if (!street) {
      finishHand(state, events);
      return;
    }
    for (const p of state.players) {
      p.street = 0;
      p.acted = false;
      p.hasActed = false;
      p.lastActedBet = 0;
    }
    state.currentBet = 0;
    state.minRaise = state.blinds.big;
    state.lastFullBet = 0;
    state.raisesThisStreet = 0;
    state.lastAggressor = null;
    dealStreet(state, street, events);
    if (state.players.filter(canAct).length >= 2) {
      // After the flop the first active player left of the button acts first (heads-up: the big blind).
      state.toAct = nextActive(state, state.dealer, canAct);
      return;
    }
    // Everyone (or all but one) is all-in: run out the board.
  }
}

/** Seats ordered clockwise starting from the first seat left of the button. */
function fromButton(state: PokerState, seats: readonly number[]): number[] {
  const n = state.players.length;
  return seats.slice().sort((a, b) => ((a - state.dealer - 1 + n) % n) - ((b - state.dealer - 1 + n) % n));
}

/** Showdown order: the last aggressor of the final betting round first, else the first player left of the button. */
function showdownOrder(state: PokerState, liveSeats: readonly number[]): number[] {
  const ordered = fromButton(state, liveSeats);
  const aggressor = state.lastAggressor ?? null;
  const start = aggressor !== null ? ordered.indexOf(aggressor) : -1;
  return start > 0 ? [...ordered.slice(start), ...ordered.slice(0, start)] : ordered;
}

function finishHand(state: PokerState, events: PublicEvent[]): void {
  // Uncalled chips go back before the pots are built.
  const refunded: HandSummary["refunded"] = [];
  const excess = uncalledExcess(state.players.map((p) => p.total));
  if (excess) {
    const p = state.players[excess.seat]!;
    p.total -= excess.amount;
    p.chips += excess.amount;
    if (p.chips > 0) p.allIn = false;
    refunded.push(excess);
  }
  const live = state.players.map(inHand);
  const liveSeats = live.map((l, i) => (l ? i : -1)).filter((i) => i >= 0);
  const pots = buildPots(
    state.players.map((p) => p.total),
    live,
  );
  const summary: HandSummary = {
    handNumber: state.handNumber,
    board: [...state.board],
    pots: pots.map((p) => ({ amount: p.amount, eligible: [...p.eligible] })),
    awards: [],
    revealed: {},
    hands: {},
    showOrder: [],
    refunded,
    uncontested: liveSeats.length === 1,
  };

  if (liveSeats.length === 1) {
    // Everybody else folded: the hand is not shown.
    const winner = liveSeats[0]!;
    const amount = pots.reduce((s, p) => s + p.amount, 0);
    state.players[winner]!.chips += amount;
    summary.awards.push({ seat: winner, amount, pot: 0 });
  } else {
    const hands = new Map(liveSeats.map((s) => [s, bestHand(state.variant, state.players[s]!.hole, state.board)] as const));
    summary.showOrder = showdownOrder(state, liveSeats);
    summary.mucked = [];
    // With a player all-in every hand is tabled (TDA rule 16). Otherwise hands are shown in order
    // and a hand that cannot beat or tie one already shown is mucked unseen (owner's rules).
    const allInShowdown = liveSeats.some((s) => state.players[s]!.allIn);
    let bestShown = -Infinity;
    for (const s of summary.showOrder) {
      const h = hands.get(s)!;
      if (!allInShowdown && h.value < bestShown) {
        summary.mucked.push(s);
        continue;
      }
      bestShown = Math.max(bestShown, h.value);
      summary.revealed[s] = [...state.players[s]!.hole];
      summary.hands![s] = { category: h.category, cards: [...h.cards] };
    }
    // Every pot is awarded on its own, only among the players eligible for it.
    pots.forEach((pot, potIndex) => {
      const best = Math.max(...pot.eligible.map((s) => hands.get(s)!.value));
      const winners = fromButton(
        state,
        pot.eligible.filter((s) => hands.get(s)!.value === best),
      );
      for (const [s, a] of splitPot(pot.amount, winners)) {
        state.players[s]!.chips += a;
        summary.awards.push({ seat: s, amount: a, pot: potIndex, category: hands.get(s)!.category });
      }
    });
  }

  for (let i = 0; i < state.players.length; i++) {
    const p = state.players[i]!;
    if (!p.busted && p.chips === 0) {
      p.busted = true;
      p.bustedAtHand = state.handNumber;
      // Everything a busted player had went into this hand (uncalled chips were returned above).
      p.bustStack = p.total;
      state.bustOrder.push(i);
    }
    p.total = 0;
    p.street = 0;
  }
  state.lastHand = summary;
  events.push({ type: "hand_end", summary });
  state.toAct = null;
  if (activeSeats(state).length <= 1 || state.handNumber >= state.config.maxHands) state.phase = "over";
}

function applyAction(state: PokerState, seat: number, action: PokerAction): string | null {
  const p = state.players[seat]!;
  const toCall = callTarget(state, seat) - p.street;
  switch (action.type) {
    case "fold":
      p.folded = true;
      break;
    case "check":
      if (toCall > 0) return "cannot_check";
      break;
    case "call":
      if (toCall <= 0) return "nothing_to_call";
      commit(p, toCall);
      break;
    case "allin":
    case "raise": {
      const allInTo = p.street + p.chips;
      if (action.type === "allin") {
        if (allInTarget(state, seat) === null) return "allin_not_allowed";
        if (allInTo <= callTarget(state, seat)) {
          // All-in for no more than the call: a call with every remaining chip.
          commit(p, p.chips);
          break;
        }
      }
      const to = action.type === "allin" ? allInTo : action.to;
      if (to <= state.currentBet) return "raise_too_small";
      const range = raiseRange(state, seat);
      if (!range) return "raise_not_allowed";
      if (to > range.max) return to > allInTo ? "not_enough_chips" : "raise_too_large";
      if (to < range.min) return "raise_too_small";
      const raiseSize = to - state.currentBet;
      commit(p, to - p.street);
      let full: boolean;
      if (state.config.bettingStructure === "fixed_limit") {
        const lastFull = state.lastFullBet ?? state.currentBet;
        // A completed bet, or an all-in of at least half a bet, counts as a full raise.
        full = to === lastFull + fixedBetSize(state) || raiseSize * 2 >= fixedBetSize(state);
      } else {
        full = raiseSize >= state.minRaise;
        if (full) state.minRaise = raiseSize;
      }
      if (full) {
        state.lastFullBet = to;
        state.raisesThisStreet += 1;
      }
      state.currentBet = to;
      state.lastAggressor = seat;
      for (const [i, o] of state.players.entries()) if (i !== seat && canAct(o)) o.acted = false;
      break;
    }
  }
  p.acted = true;
  p.hasActed = true;
  p.lastActedBet = state.currentBet;
  return null;
}

function makeEngine(type: PokerVariant): GameEngine<PokerState, PokerAction, PokerConfig, PokerView> {
  return {
    type,
    configSchema: pokerConfigSchema as unknown as z.ZodType<PokerConfig>,
    actionSchema: pokerActionSchema,
    seatLimits: () => ({ min: 2, max: 10 }),

    create(config, players, ctx) {
      if (config.smallBlind > config.bigBlind) throw new Error("small blind must not exceed big blind");
      const state: PokerState = {
        variant: type,
        config: { ...config, bettingStructure: config.bettingStructure ?? DEFAULT_STRUCTURE[type] },
        players: Array.from({ length: players }, () => ({
          chips: config.startingChips,
          hole: [],
          folded: false,
          allIn: false,
          busted: false,
          street: 0,
          total: 0,
          acted: false,
          hasActed: false,
          lastActedBet: 0,
          bustedAtHand: null,
        })),
        dealer: FIRST_BUTTON_SEAT % players,
        sbSeat: null,
        bbSeat: null,
        handNumber: 0,
        deck: [],
        board: [],
        phase: "preflop",
        toAct: null,
        currentBet: 0,
        minRaise: config.bigBlind,
        lastFullBet: 0,
        raisesThisStreet: 0,
        lastAggressor: null,
        blinds: { small: config.smallBlind, big: config.bigBlind, ante: config.ante },
        lastHand: null,
        bustOrder: [],
      };
      startHand(state, ctx, []);
      while (state.toAct === null && state.phase !== "over") startHand(state, ctx, []);
      return state;
    },

    actors: (state) => (state.phase !== "over" && state.toAct !== null ? [state.toAct] : []),

    legalActions(state, seat) {
      if (state.toAct !== seat || state.phase === "over") return [];
      const out: PokerAction[] = [{ type: "fold" }];
      out.push(toCallOf(state, seat) > 0 ? { type: "call" } : { type: "check" });
      const range = raiseRange(state, seat);
      if (range) {
        out.push({ type: "raise", to: range.min });
        if (range.max !== range.min) out.push({ type: "raise", to: range.max });
      }
      if (allInTarget(state, seat) !== null) out.push({ type: "allin" });
      return out;
    },

    apply(state, seat, action, ctx): ApplyResult<PokerState> {
      if (state.phase === "over") return fail("match_over");
      if (state.toAct !== seat) return fail("not_your_turn");
      const next = deepClone(state);
      const err = applyAction(next, seat, action);
      if (err) return fail(err);
      const events: PublicEvent[] = [{ type: "action", seat, action: action.type, ...(action.type === "raise" ? { to: action.to } : {}) }];
      if (bettingDone(next)) advance(next, events);
      else next.toAct = nextActive(next, seat, needsAction(next)) ?? nextActive(next, seat, canAct);
      // Start the next hand automatically; the previous hand stays visible in `lastHand`.
      while (next.toAct === null && next.phase !== "over") startHand(next, ctx, events);
      return { ok: true, state: next, events };
    },

    view(state, seat) {
      const live = state.players.map(inHand);
      const collected = buildPots(
        state.players.map((p) => p.total - p.street),
        live,
      );
      const me = seat === null ? null : state.players[seat]!;
      return {
        variant: state.variant,
        handNumber: state.handNumber,
        maxHands: state.config.maxHands,
        phase: state.phase,
        board: [...state.board],
        dealer: state.dealer,
        sb: state.phase === "over" || state.sbSeat == null || state.players[state.sbSeat]!.busted ? null : state.sbSeat,
        bb: state.phase === "over" ? null : (state.bbSeat ?? null),
        toAct: state.toAct,
        currentBet: state.currentBet,
        pot: potTotal(state),
        pots: state.phase === "over" ? [] : collected,
        blinds: { ...state.blinds },
        structure: state.config.bettingStructure,
        holeCards: HOLE_CARDS[state.variant],
        players: state.players.map((p, i) => ({
          seat: i,
          chips: p.chips,
          street: p.street,
          total: p.total,
          folded: p.folded,
          allIn: p.allIn,
          busted: p.busted,
          holeCount: p.hole.length,
          hole: i === seat ? [...p.hole] : null,
        })),
        you:
          seat === null || !me
            ? null
            : {
                seat,
                hole: [...me.hole],
                toCall: toCallOf(state, seat),
                raise: raiseRange(state, seat),
                canCheck: toCallOf(state, seat) <= 0,
                allInTo: allInTarget(state, seat),
              },
        // Only cards that were actually shown down are public.
        lastHand: state.lastHand ? structuredClone(state.lastHand) : null,
      };
    },

    isOver: (state) => state.phase === "over",

    outcome(state): MatchOutcome {
      const n = state.players.length;
      const placements = new Array<number>(n).fill(0);
      const alive = state.players
        .map((p, i) => ({ i, chips: p.chips }))
        .filter((x) => !state.players[x.i]!.busted)
        .sort((a, b) => b.chips - a.chips);
      let place = 1;
      for (let k = 0; k < alive.length; k++) {
        const prev = alive[k - 1];
        if (prev && prev.chips === alive[k]!.chips) placements[alive[k]!.i] = placements[prev.i]!;
        else placements[alive[k]!.i] = place;
        place++;
      }
      // Busted players: a later bust is better; in the same hand the larger starting stack finishes
      // higher (Robert's Rules, tournaments 35); equal stacks share the place.
      const busted = state.players
        .map((p, i) => ({ i, hand: p.bustedAtHand ?? 0, stack: p.bustStack ?? 0 }))
        .filter((x) => state.players[x.i]!.busted);
      busted.sort((a, b) => b.hand - a.hand || b.stack - a.stack);
      for (let k = 0; k < busted.length; k++) {
        const prev = busted[k - 1];
        if (prev && prev.hand === busted[k]!.hand && prev.stack === busted[k]!.stack) placements[busted[k]!.i] = placements[prev.i]!;
        else placements[busted[k]!.i] = place;
        place++;
      }
      return { placements, scores: state.players.map((p) => p.chips) };
    },

    timeoutAction(state, seat) {
      return toCallOf(state, seat) <= 0 ? { type: "check" } : { type: "fold" };
    },

    bot: (input) => pokerBot(input),

    stage: (state) => (state.phase === "over" ? "finished" : `hand ${state.handNumber} · ${state.phase}`),
  };
}

export const holdemEngine = makeEngine("holdem");
export const omahaEngine = makeEngine("omaha");
