/**
 * Japanese Joker (იაპონური ჯოკერი) — a two-player Georgian game, distinct from Joker:
 *  - 36-card pack, black sixes are jokers (18 pairs: every trick takes one card of each player);
 *  - 3 cards dealt, one player names trump or "bez" (no trump) and leads — the first declarer is
 *    random, then the right alternates; then each player receives 5 face-down table cards covered
 *    by 5 face-up cards and 5 more cards to the hand (3 + 5 in hand + 10 on the table = 18 each);
 *  - each player's first card of a deal comes from the hand, so the whole first trick is played
 *    from hands (owner's rule, 2026-12-08); after that a player may also play their open table
 *    cards; when an open table card is played the card beneath goes to that player's HAND (owner's
 *    rule, 2026-11-29) — the opponent only sees the hand count grow; when a player's table is down
 *    to its last stack, both of its cards go to the hand automatically (owner's rule, 2026-12-08);
 *  - following suit is compulsory, then trumping; a joker beats everything (a joker played on a
 *    joker wins); house option `jokerLow` (off by default): a following joker may instead be played
 *    low ("გატანება") and gives the trick away;
 *  - a led joker demands the highest card of a named suit; without that (non-trump) suit the
 *    opponent must trump, and the trump beats the joker;
 *  - 18 tricks per deal; the player with more tricks scores the difference (11:7 gives 4, 9:9 is a
 *    draw), times the deal's Party Doubling multiplier (./doubling.ts); first to the chosen target
 *    (1 / 3 / 7 / 11 / 21) wins.
 * Source: game-rulesPrompt.md, the owner's rules handbook (2026-11-25) and mygame.ge; see
 * docs/games/rules/japanese_joker.md.
 */
import { z } from "zod";
import { DECK_36_JOKERS, isJoker, rankValue, suitOf, SUITS, type Card, type Suit } from "../../core/cards";
import { deepClone, fail, placementsFromScores, type EngineContext, type GameEngine, type PublicEvent } from "../../core/engine";
import { pick, shuffle } from "../../core/rng";
import { answerOffer, canOffer, DOUBLING_SETTINGS, freshDoubling, makeOffer, maxMultiplier, type DoublingState } from "./doubling";

export { DOUBLING_SETTINGS, maxMultiplier, type DoublingSetting } from "./doubling";

export const japaneseJokerConfigSchema = z.strictObject({
  targetPoints: z.union([z.literal(1), z.literal(3), z.literal(7), z.literal(11), z.literal(21)]).default(11),
  /**
   * Legacy key (rooms created before 2026-11-29, when "flip" turned the covered card face up).
   * The covered card now always goes to the hand; the key is accepted and ignored.
   */
  revealMode: z.enum(["flip", "toHand"]).optional(),
  /**
   * Legacy key (rooms created before 2026-12-08, when this was a house option). The last stack on
   * a player's table now always goes to the hand; the key is accepted and ignored.
   */
  lastPileToHand: z.boolean().optional(),
  /**
   * House rule from the owner's handbook: a following joker may be played "low" (gives the trick
   * away). Off by default — the spec says a joker beats every card, including the other joker.
   */
  jokerLow: z.boolean().default(false),
  /** Party Doubling: off, or the highest multiplier a deal can be raised to (×2 / ×3 / ×4). */
  doubling: z.enum(DOUBLING_SETTINGS).default("off"),
});
export type JapaneseJokerConfig = z.infer<typeof japaneseJokerConfigSchema>;

const suitSchema = z.enum(SUITS);
const cardSchema = z.enum(DECK_36_JOKERS as [string, ...string[]]);
/** A led joker asks for the highest card of a named suit. */
const demandSchema = z.strictObject({ kind: z.literal("highest"), suit: suitSchema });
export const japaneseJokerActionSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("trump"), suit: z.union([suitSchema, z.literal("none")]) }),
  z.strictObject({
    type: z.literal("play"),
    card: cardSchema,
    demand: demandSchema.optional(),
    /** Following joker only: "high" takes the trick (default), "low" gives it away. */
    joker: z.strictObject({ mode: z.enum(["high", "low"]) }).optional(),
  }),
  /** Party Doubling: offer the next multiplier of this deal (own turn, before leading). */
  z.strictObject({ type: z.literal("double") }),
  /** Party Doubling: the opponent's answer to an offer. */
  z.strictObject({ type: z.literal("doubleAnswer"), accept: z.boolean() }),
]);
export type JapaneseJokerAction = z.infer<typeof japaneseJokerActionSchema>;
type Demand = z.infer<typeof demandSchema>;
type PlayAction = Extract<JapaneseJokerAction, { type: "play" }>;

export interface Pile {
  up: Card | null;
  down: Card | null;
}

interface Play {
  seat: number;
  card: Card;
  from: "hand" | "table";
  demand?: Demand;
  joker?: { mode: "high" | "low" };
}

export interface JapaneseJokerState {
  config: JapaneseJokerConfig;
  dealer: number;
  round: number;
  phase: "trump" | "play" | "over";
  hands: Card[][];
  table: Pile[][];
  /** Cards dealt after the trump choice. */
  pending: { hands: Card[][]; table: Pile[][] } | null;
  trump: Suit | null;
  trumpChosen: boolean;
  leader: number;
  toAct: number;
  trick: Play[];
  lastTrick: { plays: Play[]; winner: number } | null;
  /** Tricks taken this deal. */
  won: number[];
  scores: number[];
  /**
   * Whether each player has played a card this deal. A player's table cards open once that player
   * has played their first card (from the hand) this deal.
   */
  playedThisDeal: [boolean, boolean];
  /** Party Doubling of the current deal (missing on matches saved before it existed). */
  doubling?: DoublingState;
  lastRound: { round: number; won: number[]; points: number[]; multiplier?: number } | null;
}

export interface JapaneseJokerView {
  phase: JapaneseJokerState["phase"];
  round: number;
  dealer: number;
  trump: Suit | null;
  trumpChosen: boolean;
  /** Seat whose input is awaited (the answering player while a doubling offer is open). */
  toAct: number | null;
  leader: number;
  trick: Play[];
  lastTrick: JapaneseJokerState["lastTrick"];
  won: number[];
  scores: number[];
  targetPoints: number;
  /** A following joker may be played low. */
  jokerLow: boolean;
  table: Array<Array<{ up: Card | null; hasDown: boolean }>>;
  handCounts: number[];
  /** Party Doubling, or null when the table plays without it. */
  doubling: { max: number; multiplier: number; offer: { by: number; multiplier: number } | null } | null;
  you: {
    seat: number;
    hand: Card[];
    playable: Card[];
    /** The deal's first card has not been played yet: it must come from the hand. */
    firstFromHand: boolean;
    /** This seat may offer the next multiplier now. */
    canDouble: boolean;
    /** This seat must answer the opponent's offer. */
    mustAnswer: boolean;
  } | null;
  lastRound: JapaneseJokerState["lastRound"];
}

const other = (s: number) => 1 - s;

/**
 * A player's open table cards can be played once that player has played their first card of the
 * deal — from the hand. So the whole first trick (lead and answer) is played from hands.
 */
const tableOpen = (state: Pick<JapaneseJokerState, "playedThisDeal">, seat: number) => state.playedThisDeal[seat] === true;
const doublingOf = (state: JapaneseJokerState): DoublingState => state.doubling ?? freshDoubling();
/** Seat that must answer a pending Party Doubling offer, or null. */
const responder = (state: JapaneseJokerState): number | null => (state.doubling?.offer ? other(state.doubling.offer.by) : null);
const tricksPlayed = (state: JapaneseJokerState) => state.won[0]! + state.won[1]!;

/** Party Doubling: on your own turn, before leading a trick, within the table's limit. */
function mayOffer(state: JapaneseJokerState, seat: number): boolean {
  if (state.config.doubling === "off" || state.phase !== "play") return false;
  if (state.toAct !== seat || state.trick.length !== 0) return false;
  return canOffer(doublingOf(state), state.config.doubling, seat, tricksPlayed(state));
}

function deal(state: JapaneseJokerState, ctx: EngineContext, events: PublicEvent[]): void {
  const deck = shuffle(DECK_36_JOKERS, ctx.rng);
  const first = other(state.dealer);
  const order = [first, state.dealer];
  state.hands = [[], []];
  state.table = [[], []];
  for (let r = 0; r < 3; r++) for (const s of order) state.hands[s]!.push(deck.pop()!);
  const table: Pile[][] = [
    Array.from({ length: 5 }, () => ({ up: null, down: null })),
    Array.from({ length: 5 }, () => ({ up: null, down: null })),
  ];
  for (let i = 0; i < 5; i++) for (const s of order) table[s]![i]!.down = deck.pop()!;
  for (let i = 0; i < 5; i++) for (const s of order) table[s]![i]!.up = deck.pop()!;
  const hands: Card[][] = [[], []];
  for (let r = 0; r < 5; r++) for (const s of order) hands[s]!.push(deck.pop()!);
  state.pending = { hands, table };
  state.trump = null;
  state.trumpChosen = false;
  state.phase = "trump";
  state.toAct = first;
  state.leader = first;
  state.trick = [];
  // lastTrick is kept from the previous deal (presentation only): tables show the final
  // trick being collected before the new cards arrive. It never affects play or scoring.
  state.won = [0, 0];
  state.playedThisDeal = [false, false];
  state.doubling = freshDoubling();
  events.push({ type: "deal", round: state.round, dealer: state.dealer });
}

function playable(state: Pick<JapaneseJokerState, "hands" | "table" | "trick" | "trump" | "playedThisDeal">, seat: number): Card[] {
  const tableUp = tableOpen(state, seat) ? state.table[seat]!.map((p) => p.up).filter((c): c is Card => c !== null) : [];
  const pool = [...state.hands[seat]!, ...tableUp];
  const lead = state.trick[0];
  if (!lead) return pool;
  const jokers = pool.filter(isJoker);
  const normal = pool.filter((c) => !isJoker(c));
  const trumps = state.trump ? normal.filter((c) => suitOf(c) === state.trump) : [];
  if (isJoker(lead.card) && lead.demand) {
    const suit = lead.demand.suit;
    const ofSuit = normal.filter((c) => suitOf(c) === suit);
    if (ofSuit.length) {
      const highest = ofSuit.reduce((a, b) => (rankValue(b) > rankValue(a) ? b : a));
      return [highest, ...jokers];
    }
    // Without the demanded (non-trump) suit the opponent must trump; the trump then beats the joker.
    if (suit !== state.trump && trumps.length) return [...trumps, ...jokers];
    return pool;
  }
  const suit = suitOf(lead.card);
  const ofSuit = normal.filter((c) => suitOf(c) === suit);
  if (ofSuit.length) return [...ofSuit, ...jokers];
  if (trumps.length) return [...trumps, ...jokers];
  return pool;
}

/** Centralised card comparison: the seat that takes a two-card trick. */
export function japaneseTrickWinner(trick: Play[], trump: Suit | null): number {
  const [lead, follow] = trick as [Play, Play];
  if (isJoker(follow.card)) return follow.joker?.mode === "low" ? lead.seat : follow.seat; // a joker played on a joker wins, unless played low
  if (isJoker(lead.card)) {
    const demanded = lead.demand?.suit ?? null;
    if (trump && demanded !== trump && suitOf(follow.card) === trump) return follow.seat;
    return lead.seat;
  }
  const ls = suitOf(lead.card);
  const fs = suitOf(follow.card);
  if (fs === ls) return rankValue(follow.card) > rankValue(lead.card) ? follow.seat : lead.seat;
  if (trump && fs === trump) return follow.seat;
  return lead.seat;
}

function removeCard(state: JapaneseJokerState, seat: number, card: Card): "hand" | "table" | null {
  const hand = state.hands[seat]!;
  const hi = hand.indexOf(card);
  if (hi >= 0) {
    hand.splice(hi, 1);
    return "hand";
  }
  const pile = state.table[seat]!.find((p) => p.up === card);
  if (!pile) return null;
  pile.up = null;
  // The covered card goes to the player's hand; only its owner ever sees it.
  if (pile.down) {
    hand.push(pile.down);
    pile.down = null;
  }
  // The last stack on the table (an open card over a covered one) goes to the hand by itself.
  const remaining = state.table[seat]!.filter((p) => p.up || p.down);
  if (remaining.length === 1 && remaining[0]!.up && remaining[0]!.down) {
    hand.push(remaining[0]!.up, remaining[0]!.down);
    remaining[0]!.up = null;
    remaining[0]!.down = null;
  }
  return "table";
}

function cardsLeft(state: JapaneseJokerState): number {
  return state.hands.reduce((s, h) => s + h.length, 0) + state.table.flat().reduce((s, p) => s + (p.up ? 1 : 0) + (p.down ? 1 : 0), 0);
}

/** Deal points: the player with more tricks scores the difference, times the deal's multiplier. */
export function roundPoints(won: readonly number[], multiplier = 1): number[] {
  const diff = won[0]! - won[1]!;
  return [Math.max(0, diff) * multiplier, Math.max(0, -diff) * multiplier];
}

function finishRound(state: JapaneseJokerState, ctx: EngineContext, events: PublicEvent[]): void {
  const multiplier = doublingOf(state).multiplier;
  const points = roundPoints(state.won, multiplier);
  state.scores[0]! += points[0]!;
  state.scores[1]! += points[1]!;
  state.lastRound = { round: state.round, won: [...state.won], points, multiplier };
  events.push({ type: "round_end", ...state.lastRound });
  // Only one player scores per deal and both were below the target before it, so the scorer is
  // always strictly ahead when the target is reached; the tie guard only protects odd saved states.
  if (state.scores.some((s) => s >= state.config.targetPoints) && state.scores[0] !== state.scores[1]) {
    state.phase = "over";
    return;
  }
  state.round += 1;
  state.dealer = other(state.dealer);
  deal(state, ctx, events);
}

function legal(state: JapaneseJokerState, seat: number): JapaneseJokerAction[] {
  if (state.phase === "over") return [];
  const answering = responder(state);
  if (answering !== null) return answering === seat ? [{ type: "doubleAnswer", accept: true }, { type: "doubleAnswer", accept: false }] : [];
  if (state.toAct !== seat) return [];
  if (state.phase === "trump") return [...SUITS.map((suit) => ({ type: "trump" as const, suit })), { type: "trump", suit: "none" }];
  const out: JapaneseJokerAction[] = [];
  const leading = state.trick.length === 0;
  for (const card of playable(state, seat)) {
    if (isJoker(card) && leading) {
      for (const suit of SUITS) out.push({ type: "play", card, demand: { kind: "highest", suit } });
    } else if (isJoker(card) && state.config.jokerLow) {
      out.push({ type: "play", card, joker: { mode: "high" } }, { type: "play", card, joker: { mode: "low" } });
    } else {
      out.push({ type: "play", card });
    }
  }
  if (mayOffer(state, seat)) out.push({ type: "double" });
  return out;
}

export const japaneseJokerEngine: GameEngine<JapaneseJokerState, JapaneseJokerAction, JapaneseJokerConfig, JapaneseJokerView> = {
  type: "japanese_joker",
  configSchema: japaneseJokerConfigSchema as unknown as z.ZodType<JapaneseJokerConfig>,
  actionSchema: japaneseJokerActionSchema,
  seatLimits: () => ({ min: 2, max: 2 }),

  create(config, players, ctx) {
    if (players !== 2) throw new Error("Japanese Joker is a two-player game");
    const state: JapaneseJokerState = {
      config,
      // The first trump declarer (the non-dealer) is chosen at random; then it alternates.
      dealer: ctx.rng.int(2),
      round: 1,
      phase: "trump",
      hands: [[], []],
      table: [[], []],
      pending: null,
      trump: null,
      trumpChosen: false,
      leader: 0,
      toAct: 0,
      trick: [],
      lastTrick: null,
      won: [0, 0],
      scores: [0, 0],
      playedThisDeal: [false, false],
      doubling: freshDoubling(),
      lastRound: null,
    };
    deal(state, ctx, []);
    return state;
  },

  actors: (state) => (state.phase === "over" ? [] : [responder(state) ?? state.toAct]),
  legalActions: legal,

  apply(state, seat, action, ctx) {
    if (state.phase === "over") return fail("match_over");
    const answering = responder(state);
    if (action.type === "doubleAnswer") {
      if (answering === null) return fail("no_offer");
      if (answering !== seat) return fail("not_your_turn");
      const next = deepClone(state);
      const offered = next.doubling!.offer!.multiplier;
      next.doubling = answerOffer(next.doubling!, action.accept);
      return { ok: true, state: next, events: [{ type: action.accept ? "double_accepted" : "double_declined", seat, multiplier: offered }] };
    }
    if (answering !== null) return fail(answering === seat ? "answer_offer_first" : "offer_pending");
    if (state.toAct !== seat) return fail("not_your_turn");
    const next = deepClone(state);
    const events: PublicEvent[] = [];
    if (action.type === "double") {
      if (next.config.doubling === "off") return fail("doubling_disabled");
      if (next.phase !== "play") return fail("not_play_phase");
      if (next.trick.length !== 0) return fail("double_before_lead");
      const offered = makeOffer(doublingOf(next), next.config.doubling, seat, tricksPlayed(next));
      if (!offered) return fail("double_not_allowed");
      next.doubling = offered;
      events.push({ type: "double_offered", seat, multiplier: offered.offer!.multiplier });
      return { ok: true, state: next, events };
    }
    if (action.type === "trump") {
      if (next.phase !== "trump") return fail("not_trump_phase");
      next.trump = action.suit === "none" ? null : action.suit;
      next.trumpChosen = true;
      for (const s of [0, 1]) {
        next.hands[s]!.push(...next.pending!.hands[s]!);
        next.table[s] = next.pending!.table[s]!;
      }
      next.pending = null;
      next.phase = "play";
      next.toAct = other(next.dealer);
      next.leader = next.toAct;
      events.push({ type: "trump_chosen", seat, suit: action.suit });
      return { ok: true, state: next, events };
    }
    if (next.phase !== "play") return fail("not_play_phase");
    if (!playable(next, seat).includes(action.card)) {
      const inHand = next.hands[seat]!.includes(action.card);
      const onTable = next.table[seat]!.some((p) => p.up === action.card);
      if (onTable && !inHand && !tableOpen(next, seat)) return fail("first_card_from_hand");
      return fail(inHand || onTable ? "must_follow_rules" : "card_not_available");
    }
    const leading = next.trick.length === 0;
    if (isJoker(action.card) && leading) {
      if (!action.demand) return fail("demand_required");
      if (action.joker) return fail("joker_mode_not_allowed");
    } else if (action.demand) {
      return fail("demand_not_allowed");
    }
    if (action.joker && (!isJoker(action.card) || leading)) return fail("joker_mode_not_allowed");
    if (action.joker?.mode === "low" && !next.config.jokerLow) return fail("joker_low_disabled");
    const from = removeCard(next, seat, action.card)!;
    next.playedThisDeal[seat] = true;
    const play: Play = {
      seat,
      card: action.card,
      from,
      ...(action.demand ? { demand: deepClone(action.demand) } : {}),
      ...(isJoker(action.card) && !leading ? { joker: { mode: action.joker?.mode ?? "high" } } : {}),
    };
    next.trick.push(play);
    events.push({ type: "play", ...play });
    if (next.trick.length < 2) {
      next.toAct = other(seat);
      return { ok: true, state: next, events };
    }
    const winner = japaneseTrickWinner(next.trick, next.trump);
    next.won[winner]! += 1;
    next.lastTrick = { plays: next.trick, winner };
    next.trick = [];
    next.leader = winner;
    next.toAct = winner;
    events.push({ type: "trick_won", seat: winner });
    if (cardsLeft(next) === 0) finishRound(next, ctx, events);
    return { ok: true, state: next, events };
  },

  view(state, seat) {
    const answering = responder(state);
    const d = doublingOf(state);
    const tableFor = (s: number) =>
      (state.phase === "trump" ? [] : state.table[s]!).map((p) => ({ up: p.up, hasDown: p.down !== null }));
    return {
      phase: state.phase,
      round: state.round,
      dealer: state.dealer,
      trump: state.trump,
      trumpChosen: state.trumpChosen,
      toAct: state.phase === "over" ? null : (answering ?? state.toAct),
      leader: state.leader,
      trick: deepClone(state.trick),
      lastTrick: state.lastTrick ? deepClone(state.lastTrick) : null,
      won: [...state.won],
      scores: [...state.scores],
      targetPoints: state.config.targetPoints,
      jokerLow: state.config.jokerLow,
      table: [tableFor(0), tableFor(1)],
      handCounts: state.hands.map((h) => h.length),
      doubling:
        state.config.doubling === "off" ? null : { max: maxMultiplier(state.config.doubling), multiplier: d.multiplier, offer: d.offer ? { ...d.offer } : null },
      you:
        seat === null
          ? null
          : {
              seat,
              hand: [...state.hands[seat]!],
              playable: state.phase === "play" && state.toAct === seat && answering === null ? playable(state, seat) : [],
              firstFromHand: state.phase === "play" && !tableOpen(state, seat),
              canDouble: answering === null && mayOffer(state, seat),
              mustAnswer: answering === seat,
            },
      lastRound: state.lastRound ? deepClone(state.lastRound) : null,
    };
  },

  isOver: (state) => state.phase === "over",
  outcome: (state) => ({ placements: placementsFromScores(state.scores), scores: [...state.scores] }),
  // A timed-out answer declines the offer (nothing changes); a timed-out turn never offers.
  timeoutAction: (state, seat, ctx) => {
    if (responder(state) === seat) return { type: "doubleAnswer", accept: false };
    const options = legal(state, seat).filter((a) => a.type !== "double");
    return japaneseJokerEngine.bot({ view: japaneseJokerEngine.view(state, seat), legal: options, seat, difficulty: "easy", rng: ctx.rng });
  },

  bot({ view, legal: options, difficulty, rng }) {
    const you = view.you!;
    const opp = other(you.seat);
    const trickLead = (view.won[you.seat] ?? 0) - (view.won[opp] ?? 0);
    if (you.mustAnswer) {
      if (difficulty === "easy") return { type: "doubleAnswer", accept: rng.int(2) === 0 };
      // Accept when not behind in tricks this deal; hard bots also count jokers and trumps in hand.
      const strong = you.hand.filter((c) => isJoker(c) || (view.trump !== null && suitOf(c) === view.trump)).length;
      return { type: "doubleAnswer", accept: difficulty === "hard" ? trickLead + strong >= 2 : trickLead >= 0 };
    }
    if (difficulty !== "easy" && options.some((o) => o.type === "double") && trickLead >= (difficulty === "hard" ? 3 : 5)) return { type: "double" };
    if (view.phase === "trump") {
      if (difficulty === "easy") return pick(options, rng);
      const best = SUITS.map((s) => ({ s, v: you.hand.filter((c) => !isJoker(c) && suitOf(c) === s).reduce((t, c) => t + rankValue(c), 0) })).sort(
        (a, b) => b.v - a.v,
      )[0]!;
      return best.v >= 18 ? { type: "trump", suit: best.s } : { type: "trump", suit: "none" };
    }
    const plays = options.filter((o): o is PlayAction => o.type === "play");
    if (difficulty === "easy") return pick(plays, rng);
    const trump = view.trump;
    const value = (c: Card) => (isJoker(c) ? 30 : rankValue(c) + (trump && suitOf(c) === trump ? 10 : 0));
    if (view.trick.length === 0) {
      // Hard bots use a joker to pull the suit of the opponent's best visible card.
      const oppUp = (view.table[opp] ?? []).map((p) => p.up).filter((c): c is Card => c !== null && !isJoker(c));
      const target = oppUp.sort((a, b) => value(b) - value(a))[0];
      const jokerDemand = target ? plays.find((p) => isJoker(p.card) && p.demand?.suit === suitOf(target)) : undefined;
      if (difficulty === "hard" && jokerDemand && target && rankValue(target) >= 13) return jokerDemand;
      const normals = plays.filter((p) => !isJoker(p.card));
      if (normals.length) {
        const sorted = normals.sort((a, b) => value(a.card) - value(b.card));
        return difficulty === "hard" ? sorted[sorted.length - 1]! : sorted[0]!;
      }
      return plays[0]!;
    }
    const lead = view.trick[0]!;
    const asPlay = (p: PlayAction): Play => ({ seat: you.seat, card: p.card, from: "hand", ...(p.joker ? { joker: p.joker } : {}) });
    const winners = plays.filter((p) => japaneseTrickWinner([lead, asPlay(p)], trump) === you.seat);
    if (winners.length) {
      const cheap = winners.filter((p) => !isJoker(p.card));
      return (cheap.length ? cheap : winners).sort((a, b) => value(a.card) - value(b.card))[0]!;
    }
    // Losing anyway: throw the cheapest card; never waste a joker played high.
    const losers = plays.filter((p) => !isJoker(p.card) || p.joker?.mode === "low");
    return (losers.length ? losers : plays).sort((a, b) => value(a.card) - value(b.card))[0]!;
  },

  stage: (state) => (state.phase === "over" ? "finished" : `round ${state.round}`),
};
