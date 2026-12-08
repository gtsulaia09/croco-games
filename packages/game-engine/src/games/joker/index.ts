/**
 * Joker (ჯოკერი) — Georgian trick-taking game for four players. Default ruleset follows the
 * pagat.com description (A. Tvaladze): 36-card pack with jokers instead of the black sixes,
 * 24 hands in four sets (1→8, 4×9, 8→1, 4×9), exact bidding with the dealer restriction,
 * high/low jokers, the ხიშტი penalty and the set premia, both chosen by the table creator. The "nines" game (ცხრიანები) plays four sets of
 * four nine-card deals (16 deals). Variations are configurable.
 *
 * Pairs (`pairs`, 2 v 2): partners sit opposite (seats 0+2 against 1+3). Every rule — bids, the
 * dealer restriction, khishti, premia and erasures — still applies to each player on their own;
 * a team's score is the sum of its two players' totals and the match is ranked by team.
 */
import { z } from "zod";
import { DECK_36_JOKERS, isJoker, rankValue, suitOf, SUITS, type Card, type Suit } from "../../core/cards";
import { deepClone, fail, oppositeTeams, placementsFromScores, type EngineContext, type GameEngine, type PublicEvent } from "../../core/engine";
import { pick, shuffle } from "../../core/rng";

const PLAYERS = 4;

export const jokerConfigSchema = z.strictObject({
  /** "standard": 24 deals (1→8, 4×9, 8→1, 4×9); "nines": 16 nine-card deals in four sets of four. */
  ruleset: z.enum(["standard", "nines"]).default("standard"),
  /**
   * ხიშტი — a player who bids ≥ 1 and takes no trick. Chosen by the table creator:
   * "perCard" (სტანდარტული) loses 100 × the cards dealt (9 cards → −900, 5 → −500, 3 → −300);
   * "fixedN" loses N in every deal. Legacy values: "classic" (−200, nine-card deals −500), "none".
   */
  hist: z.enum(["perCard", "fixed100", "fixed200", "fixed300", "fixed500", "classic", "none"]).default("perCard"),
  /**
   * პრემია — a player who makes every bid of a set adds their best deal of the set. Chosen by the
   * table creator, it also erases one deal from every other player of that set:
   * "eraseLast" (ბოლო იშლება) their last deal that scored points; "eraseHighest" (ბოლო არ იშლება)
   * their highest deal except the pulka's last deal, which is never erased. Legacy values:
   * "simple" (no erasing), "double" (= eraseHighest), "none".
   */
  setBonus: z.enum(["eraseLast", "eraseHighest", "simple", "double", "none"]).default("eraseLast"),
  /**
   * Nine-card hands: the player after the dealer declares trump (or no trump) after seeing three
   * cards — the rule of gogo.ge / parabura.ge and the default — or the dealer's last card shows it.
   */
  nineTrump: z.enum(["lastCard", "choose"]).default("choose"),
  /** When a high joker is led naming a non-trump suit and someone trumps: does the trump win? */
  ledJokerTrumped: z.enum(["trumpWins", "jokerWins"]).default("trumpWins"),
  /** Pairs (2 v 2): partners opposite, team score = sum of the partners' scores. */
  pairs: z.boolean().default(false),
});
export type JokerConfig = z.infer<typeof jokerConfigSchema>;

const suitSchema = z.enum(SUITS);
const cardSchema = z.enum(DECK_36_JOKERS as [string, ...string[]]);
export const jokerActionSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("trump"), suit: z.union([suitSchema, z.literal("none")]) }),
  z.strictObject({ type: z.literal("bid"), value: z.number().int().min(0).max(9) }),
  z.strictObject({
    type: z.literal("play"),
    card: cardSchema,
    joker: z.strictObject({ mode: z.enum(["high", "low"]), suit: suitSchema.optional() }).optional(),
  }),
]);
export type JokerAction = z.infer<typeof jokerActionSchema>;

interface JokerPlay {
  seat: number;
  card: Card;
  joker?: { mode: "high" | "low"; suit?: Suit };
}

export interface HandRecord {
  hand: number;
  set: number;
  cards: number;
  bids: number[];
  tricks: number[];
  scores: number[];
}

/**
 * A set-end adjustment on the score sheet: a premia bonus (positive) or an erased deal (negative).
 * `hand` is the deal the amount was taken from. `kind`/`hand` are missing on matches saved before
 * they were recorded; a positive amount is then a premia and a negative one an erasure.
 */
export interface SetAdjustment {
  set: number;
  seat: number;
  amount: number;
  kind?: "premia" | "erase";
  hand?: number;
}

export interface JokerState {
  config: JokerConfig;
  schedule: number[][];
  setIndex: number;
  handInSet: number;
  handNumber: number;
  totalHands: number;
  dealer: number;
  cards: number;
  hands: Card[][];
  /** Cards still to be dealt after a trump choice (nine-card "choose" variant). */
  pendingDeal: Card[][] | null;
  trumpCard: Card | null;
  trump: Suit | null;
  /** Seat that declared this deal's trump (nine-card "choose" deals); null when a card shows it. */
  trumpBy?: number | null;
  phase: "trump" | "bid" | "play" | "over";
  bids: Array<number | null>;
  tricks: number[];
  toAct: number;
  leader: number;
  trick: JokerPlay[];
  lastTrick: { plays: JokerPlay[]; winner: number } | null;
  totals: number[];
  history: HandRecord[];
  bonuses: SetAdjustment[];
}

export interface JokerView {
  ruleset: JokerConfig["ruleset"];
  phase: JokerState["phase"];
  handNumber: number;
  totalHands: number;
  set: number;
  cards: number;
  dealer: number;
  trumpCard: Card | null;
  trump: Suit | null;
  /** Seat that declared this deal's trump, or null when a turned card shows it. */
  trumpBy: number | null;
  toAct: number | null;
  leader: number;
  bids: Array<number | null>;
  tricks: number[];
  trick: JokerPlay[];
  lastTrick: JokerState["lastTrick"];
  totals: number[];
  history: HandRecord[];
  bonuses: JokerState["bonuses"];
  /** The table's scoring rules, shown on the score sheet. */
  rules: { hist: JokerConfig["hist"]; setBonus: JokerConfig["setBonus"] };
  /** Table option: does a trump beat a high joker led in a plain suit (public, needed to play it right)? */
  ledJokerTrumped: JokerConfig["ledJokerTrumped"];
  handCounts: number[];
  /** Team index per seat in a pairs game ([0, 1, 0, 1]), or null when everyone plays alone. */
  teams: number[] | null;
  /** Team totals (sum of the partners' totals) in a pairs game, or null. */
  teamTotals: number[] | null;
  you: { seat: number; hand: Card[]; forbiddenBid: number | null; playable: Card[] } | null;
}

export function jokerSchedule(ruleset: JokerConfig["ruleset"]): number[][] {
  if (ruleset === "nines") return [[9, 9, 9, 9], [9, 9, 9, 9], [9, 9, 9, 9], [9, 9, 9, 9]];
  return [[1, 2, 3, 4, 5, 6, 7, 8], [9, 9, 9, 9], [8, 7, 6, 5, 4, 3, 2, 1], [9, 9, 9, 9]];
}

const seatAfter = (s: number, k = 1) => (s + k) % PLAYERS;

/** Team per seat for a pairs game, or null. Saved matches from before pairs have no `pairs` key. */
export function jokerTeams(config: Pick<JokerConfig, "pairs">): number[] | null {
  return config.pairs ? oppositeTeams(PLAYERS) : null;
}

/** Sum of the partners' totals per team. */
export function teamTotals(totals: readonly number[], teams: readonly number[]): number[] {
  const out = [0, 0];
  totals.forEach((v, s) => (out[teams[s]!]! += v));
  return out;
}

/**
 * Match placements. Alone: by total (ties share). Pairs: by team total — both partners get their
 * team's placement, the better team 1 and the other 2 (a tie places both teams first).
 */
export function jokerPlacements(totals: readonly number[], teams: readonly number[] | null): number[] {
  if (!teams) return placementsFromScores(totals);
  const byTeam = teamTotals(totals, teams);
  return teams.map((team) => 1 + byTeam.filter((v) => v > byTeam[team]!).length);
}

function startHand(state: JokerState, ctx: EngineContext, events: PublicEvent[]): void {
  state.cards = state.schedule[state.setIndex]![state.handInSet]!;
  const deck = shuffle(DECK_36_JOKERS, ctx.rng);
  state.hands = [[], [], [], []];
  state.bids = [null, null, null, null];
  state.tricks = [0, 0, 0, 0];
  state.trick = [];
  // lastTrick is kept from the previous deal (presentation only): tables show the final
  // trick being collected before the new cards arrive. It never affects play or scoring.
  state.trumpCard = null;
  state.trump = null;
  state.trumpBy = null;
  state.pendingDeal = null;
  const dealOrder = [1, 2, 3, 4].map((k) => seatAfter(state.dealer, k));
  if (state.cards === 9 && state.config.nineTrump === "choose") {
    for (let r = 0; r < 3; r++) for (const s of dealOrder) state.hands[s]!.push(deck.pop()!);
    state.pendingDeal = [[], [], [], []];
    for (let r = 3; r < 9; r++) for (const s of dealOrder) state.pendingDeal[s]!.push(deck.pop()!);
    state.phase = "trump";
    state.toAct = seatAfter(state.dealer);
  } else {
    for (let r = 0; r < state.cards; r++) for (const s of dealOrder) state.hands[s]!.push(deck.pop()!);
    // Short hands: the next card is turned. Full deals: the dealer's last card shows trump.
    state.trumpCard = state.cards < 9 ? deck.pop()! : state.hands[state.dealer]![state.cards - 1]!;
    state.trump = isJoker(state.trumpCard) ? null : suitOf(state.trumpCard);
    state.phase = "bid";
    state.toAct = seatAfter(state.dealer);
  }
  state.leader = seatAfter(state.dealer);
  events.push({ type: "hand_start", hand: state.handNumber, cards: state.cards, dealer: state.dealer, trumpCard: state.trumpCard });
}

/** Bid the dealer may not make (total bids would equal the number of cards), or null. */
export function forbiddenDealerBid(state: Pick<JokerState, "bids" | "cards" | "dealer">, seat: number): number | null {
  if (seat !== state.dealer) return null;
  const others = state.bids.reduce<number>((s, b, i) => (i === seat ? s : s + (b ?? 0)), 0);
  const forbidden = state.cards - others;
  return forbidden >= 0 && forbidden <= state.cards ? forbidden : null;
}

/** Points a ხიშტი costs under the table's rule (0 when there is no ხიშტი). */
export function khishtiPenalty(cards: number, hist: JokerConfig["hist"]): number {
  switch (hist) {
    case "perCard":
      return 100 * cards;
    case "fixed100":
      return 100;
    case "fixed200":
      return 200;
    case "fixed300":
      return 300;
    case "fixed500":
      return 500;
    case "classic":
      return cards === 9 ? 500 : 200;
    case "none":
      return 0;
  }
}

export function handScore(bid: number, tricks: number, cards: number, hist: JokerConfig["hist"]): number {
  if (bid === tricks) {
    if (bid === cards) return 100 * cards;
    if (bid === 0) return 50;
    return 50 * bid + 50;
  }
  if (bid >= 1 && tricks === 0) {
    const penalty = khishtiPenalty(cards, hist);
    return penalty ? -penalty : 0;
  }
  return 10 * tricks;
}

function ledSuitFor(trick: JokerPlay[]): Suit | null {
  const lead = trick[0];
  if (!lead) return null;
  if (isJoker(lead.card)) return lead.joker?.suit ?? null;
  return suitOf(lead.card);
}

/** Cards a seat may legally play now. */
export function playableCards(state: Pick<JokerState, "hands" | "trick" | "trump">, seat: number): Card[] {
  const hand = state.hands[seat]!;
  const lead = state.trick[0];
  if (!lead) return [...hand];
  const jokers = hand.filter(isJoker);
  const normal = hand.filter((c) => !isJoker(c));
  const suit = ledSuitFor(state.trick)!;
  const ofSuit = normal.filter((c) => suitOf(c) === suit);
  const trumps = state.trump ? normal.filter((c) => suitOf(c) === state.trump) : [];
  if (isJoker(lead.card) && lead.joker?.mode === "high") {
    if (ofSuit.length) {
      const highest = ofSuit.reduce((a, b) => (rankValue(b) > rankValue(a) ? b : a));
      return [highest, ...jokers];
    }
    if (suit === state.trump) return [...hand];
    if (trumps.length) return [...trumps, ...jokers];
    return [...hand];
  }
  if (ofSuit.length) return [...ofSuit, ...jokers];
  if (trumps.length) return [...trumps, ...jokers];
  return [...hand];
}

export function trickWinner(trick: JokerPlay[], trump: Suit | null, ledJokerTrumped: JokerConfig["ledJokerTrumped"]): number {
  const lead = trick[0]!;
  const followingHigh = trick.slice(1).filter((p) => isJoker(p.card) && p.joker?.mode === "high");
  if (followingHigh.length) return followingHigh[followingHigh.length - 1]!.seat;
  const normals = trick.filter((p) => !isJoker(p.card));
  const trumps = trump ? normals.filter((p) => suitOf(p.card) === trump) : [];
  const highestOf = (ps: JokerPlay[]) => ps.reduce((a, b) => (rankValue(b.card) > rankValue(a.card) ? b : a)).seat;
  if (isJoker(lead.card) && lead.joker?.mode === "high") {
    const namedTrump = lead.joker.suit === trump;
    if (ledJokerTrumped === "trumpWins" && !namedTrump && trumps.length) return highestOf(trumps);
    return lead.seat;
  }
  if (trumps.length) return highestOf(trumps);
  const suit = ledSuitFor(trick);
  const followers = normals.filter((p) => suitOf(p.card) === suit);
  if (followers.length) return highestOf(followers);
  return lead.seat; // low joker led and nobody followed, trumped or played a high joker
}

/**
 * The deal erased from a player who did not take the premia, or null. "last": their most recent
 * deal of the set that scored points; "highest" (ბოლო არ იშლება — "the last is not erased"): their
 * best deal of the set (the earliest on a tie) among all but the set's last deal, which is never
 * erased — when only the last deal scored, nothing is erased (owner's rule, 2026-12-08).
 */
export function erasedHand(setHands: HandRecord[], seat: number, mode: "last" | "highest"): HandRecord | null {
  const candidates = mode === "highest" ? setHands.slice(0, -1) : setHands;
  const scoring = candidates.filter((h) => (h.scores[seat] ?? 0) > 0);
  if (!scoring.length) return null;
  if (mode === "last") return scoring[scoring.length - 1]!;
  return scoring.reduce((best, h) => (h.scores[seat]! > best.scores[seat]! ? h : best));
}

function applySetBonus(state: JokerState, events: PublicEvent[]): void {
  const rule = state.config.setBonus;
  if (rule === "none") return;
  const setHands = state.history.filter((h) => h.set === state.setIndex);
  const premium = [0, 1, 2, 3].filter((s) => setHands.every((h) => h.bids[s] === h.tricks[s]));
  if (!premium.length) return;
  for (const s of premium) {
    // The premia repeats the player's best deal of the set (the earliest on a tie).
    const best = setHands.reduce((a, h) => (h.scores[s]! > a.scores[s]! ? h : a));
    const amount = best.scores[s]!;
    state.totals[s]! += amount;
    state.bonuses.push({ set: state.setIndex, seat: s, amount, kind: "premia", hand: best.hand });
  }
  const mode = rule === "eraseLast" ? "last" : rule === "eraseHighest" || rule === "double" ? "highest" : null;
  if (mode) {
    // Every other player loses one deal of the set, once, however many players took the premia.
    for (const s of [0, 1, 2, 3].filter((x) => !premium.includes(x))) {
      const erased = erasedHand(setHands, s, mode);
      if (!erased) continue;
      const amount = erased.scores[s]!;
      state.totals[s]! -= amount;
      state.bonuses.push({ set: state.setIndex, seat: s, amount: -amount, kind: "erase", hand: erased.hand });
    }
  }
  events.push({ type: "set_bonus", set: state.setIndex, seats: premium });
}

function finishHand(state: JokerState, ctx: EngineContext, events: PublicEvent[]): void {
  const scores = [0, 1, 2, 3].map((s) => handScore(state.bids[s]!, state.tricks[s]!, state.cards, state.config.hist));
  for (let s = 0; s < PLAYERS; s++) state.totals[s]! += scores[s]!;
  state.history.push({
    hand: state.handNumber,
    set: state.setIndex,
    cards: state.cards,
    bids: state.bids.map((b) => b ?? 0),
    tricks: [...state.tricks],
    scores,
  });
  events.push({ type: "hand_end", hand: state.handNumber, scores });
  const setDone = state.handInSet + 1 >= state.schedule[state.setIndex]!.length;
  if (setDone) applySetBonus(state, events);
  if (setDone && state.setIndex + 1 >= state.schedule.length) {
    state.phase = "over";
    return;
  }
  if (setDone) {
    state.setIndex += 1;
    state.handInSet = 0;
  } else {
    state.handInSet += 1;
  }
  state.handNumber += 1;
  state.dealer = seatAfter(state.dealer);
  startHand(state, ctx, events);
}

function legal(state: JokerState, seat: number): JokerAction[] {
  if (state.phase === "over" || state.toAct !== seat) return [];
  if (state.phase === "trump") return [...SUITS.map((suit) => ({ type: "trump" as const, suit })), { type: "trump", suit: "none" }];
  if (state.phase === "bid") {
    const forbidden = forbiddenDealerBid(state, seat);
    return Array.from({ length: state.cards + 1 }, (_, v) => v)
      .filter((v) => v !== forbidden)
      .map((value) => ({ type: "bid" as const, value }));
  }
  const leading = state.trick.length === 0;
  const out: JokerAction[] = [];
  for (const card of playableCards(state, seat)) {
    if (!isJoker(card)) out.push({ type: "play", card });
    else if (leading) {
      for (const mode of ["high", "low"] as const) for (const suit of SUITS) out.push({ type: "play", card, joker: { mode, suit } });
    } else {
      out.push({ type: "play", card, joker: { mode: "high" } }, { type: "play", card, joker: { mode: "low" } });
    }
  }
  return out;
}

export const jokerEngine: GameEngine<JokerState, JokerAction, JokerConfig, JokerView> = {
  type: "joker",
  configSchema: jokerConfigSchema as unknown as z.ZodType<JokerConfig>,
  actionSchema: jokerActionSchema,
  seatLimits: () => ({ min: 4, max: 4 }),

  create(config, players, ctx) {
    if (players !== PLAYERS) throw new Error("Joker is played by four players");
    const schedule = jokerSchedule(config.ruleset);
    const state: JokerState = {
      config,
      schedule,
      setIndex: 0,
      handInSet: 0,
      handNumber: 1,
      totalHands: schedule.reduce((s, set) => s + set.length, 0),
      dealer: ctx.rng.int(PLAYERS),
      cards: 0,
      hands: [],
      pendingDeal: null,
      trumpCard: null,
      trump: null,
      phase: "bid",
      bids: [],
      tricks: [],
      toAct: 0,
      leader: 0,
      trick: [],
      lastTrick: null,
      totals: [0, 0, 0, 0],
      history: [],
      bonuses: [],
    };
    startHand(state, ctx, []);
    return state;
  },

  actors: (state) => (state.phase === "over" ? [] : [state.toAct]),
  legalActions: legal,

  apply(state, seat, action, ctx) {
    if (state.phase === "over") return fail("match_over");
    if (state.toAct !== seat) return fail("not_your_turn");
    const next = deepClone(state);
    const events: PublicEvent[] = [];
    if (action.type === "trump") {
      if (next.phase !== "trump") return fail("not_trump_phase");
      next.trump = action.suit === "none" ? null : action.suit;
      next.trumpBy = seat;
      for (let s = 0; s < PLAYERS; s++) next.hands[s]!.push(...next.pendingDeal![s]!);
      next.pendingDeal = null;
      next.phase = "bid";
      next.toAct = seatAfter(next.dealer);
      events.push({ type: "trump_chosen", seat, suit: action.suit });
      return { ok: true, state: next, events };
    }
    if (action.type === "bid") {
      if (next.phase !== "bid") return fail("not_bidding_phase");
      if (action.value > next.cards) return fail("bid_too_high");
      if (action.value === forbiddenDealerBid(next, seat)) return fail("dealer_bid_forbidden");
      next.bids[seat] = action.value;
      events.push({ type: "bid", seat, value: action.value });
      next.toAct = seatAfter(seat);
      if (next.bids.every((b) => b !== null)) {
        next.phase = "play";
        next.toAct = next.leader;
      }
      return { ok: true, state: next, events };
    }
    if (next.phase !== "play") return fail("not_play_phase");
    const hand = next.hands[seat]!;
    if (!hand.includes(action.card)) return fail("card_not_in_hand");
    if (!playableCards(next, seat).includes(action.card)) return fail("must_follow_rules");
    const leading = next.trick.length === 0;
    if (isJoker(action.card)) {
      if (!action.joker) return fail("joker_mode_required");
      if (leading && !action.joker.suit) return fail("joker_suit_required");
      if (!leading && action.joker.suit) return fail("joker_suit_not_allowed");
    } else if (action.joker) {
      return fail("not_a_joker");
    }
    next.hands[seat] = hand.filter((c) => c !== action.card);
    const play: JokerPlay = { seat, card: action.card, ...(action.joker ? { joker: { ...action.joker } } : {}) };
    next.trick.push(play);
    events.push({ type: "play", ...play });
    if (next.trick.length < PLAYERS) {
      next.toAct = seatAfter(seat);
      return { ok: true, state: next, events };
    }
    const winner = trickWinner(next.trick, next.trump, next.config.ledJokerTrumped);
    next.tricks[winner]! += 1;
    next.lastTrick = { plays: next.trick, winner };
    next.trick = [];
    next.leader = winner;
    next.toAct = winner;
    events.push({ type: "trick_won", seat: winner });
    if (next.hands.every((h) => h.length === 0)) finishHand(next, ctx, events);
    return { ok: true, state: next, events };
  },

  view(state, seat) {
    return {
      ruleset: state.config.ruleset,
      phase: state.phase,
      handNumber: state.handNumber,
      totalHands: state.totalHands,
      set: state.setIndex + 1,
      cards: state.cards,
      dealer: state.dealer,
      trumpCard: state.trumpCard,
      trump: state.trump,
      trumpBy: state.trumpBy ?? null,
      toAct: state.phase === "over" ? null : state.toAct,
      leader: state.leader,
      bids: [...state.bids],
      tricks: [...state.tricks],
      trick: deepClone(state.trick),
      lastTrick: state.lastTrick ? deepClone(state.lastTrick) : null,
      totals: [...state.totals],
      history: deepClone(state.history),
      bonuses: deepClone(state.bonuses),
      rules: { hist: state.config.hist, setBonus: state.config.setBonus },
      ledJokerTrumped: state.config.ledJokerTrumped,
      handCounts: state.hands.map((h) => h.length),
      teams: jokerTeams(state.config),
      teamTotals: state.config.pairs ? teamTotals(state.totals, oppositeTeams(PLAYERS)) : null,
      you:
        seat === null
          ? null
          : {
              seat,
              hand: [...state.hands[seat]!],
              forbiddenBid: state.phase === "bid" ? forbiddenDealerBid(state, seat) : null,
              playable: state.phase === "play" && state.toAct === seat ? playableCards(state, seat) : [],
            },
    };
  },

  isOver: (state) => state.phase === "over",
  outcome: (state) => ({ placements: jokerPlacements(state.totals, jokerTeams(state.config)), scores: [...state.totals] }),
  teams: (config) => jokerTeams(config),
  timeoutAction: (state, seat, ctx) => jokerEngine.bot({ view: jokerEngine.view(state, seat), legal: legal(state, seat), seat, difficulty: "easy", rng: ctx.rng }),

  bot({ view, legal: options, difficulty, rng }) {
    const you = view.you!;
    if (difficulty === "easy" && view.phase !== "play") return pick(options, rng);
    const trump = view.trump;
    const strength = (c: Card) => {
      if (isJoker(c)) return 1;
      const r = rankValue(c);
      const isTrump = trump !== null && suitOf(c) === trump;
      if (isTrump) return r >= 12 ? 0.9 : r >= 10 ? 0.6 : 0.35;
      return r === 14 ? 0.7 : r === 13 ? 0.35 : 0.05;
    };
    if (view.phase === "trump") {
      const bySuit = SUITS.map((s) => ({ s, v: you.hand.filter((c) => !isJoker(c) && suitOf(c) === s).reduce((t, c) => t + rankValue(c), 0) }));
      const best = bySuit.sort((a, b) => b.v - a.v)[0]!;
      return best.v >= 20 ? { type: "trump", suit: best.s } : { type: "trump", suit: "none" };
    }
    if (view.phase === "bid") {
      const estimate = Math.round(you.hand.reduce((t, c) => t + strength(c), 0));
      const allowed = options.map((o) => (o as { value: number }).value);
      const target = Math.max(0, Math.min(view.cards, estimate));
      const choice = allowed.slice().sort((a, b) => Math.abs(a - target) - Math.abs(b - target) || a - b)[0]!;
      return { type: "bid", value: choice };
    }
    // Play.
    const need = (view.bids[you.seat] ?? 0) - view.tricks[you.seat]!;
    const wantTrick = need > 0;
    const plays = options as Array<Extract<JokerAction, { type: "play" }>>;
    if (difficulty === "easy") return pick(plays, rng);
    const wouldWin = (p: Extract<JokerAction, { type: "play" }>) => {
      const trick = [...view.trick, { seat: you.seat, card: p.card, ...(p.joker ? { joker: p.joker } : {}) }];
      // Assume remaining players cannot beat if we are last; otherwise use the current winner.
      return trickWinner(trick, trump, view.ledJokerTrumped ?? "trumpWins") === you.seat;
    };
    const value = (p: Extract<JokerAction, { type: "play" }>) => (isJoker(p.card) ? 20 : rankValue(p.card) + (trump && suitOf(p.card) === trump ? 9 : 0));
    if (view.trick.length === 0) {
      if (wantTrick) {
        const highJoker = plays.find((p) => isJoker(p.card) && p.joker?.mode === "high" && p.joker.suit === (trump ?? "S"));
        if (highJoker && (difficulty === "hard" || need >= 2)) return highJoker;
        const normals = plays.filter((p) => !isJoker(p.card));
        if (normals.length) return normals.sort((a, b) => value(b) - value(a))[0]!;
        return plays[0]!;
      }
      const normals = plays.filter((p) => !isJoker(p.card));
      if (normals.length) return normals.sort((a, b) => value(a) - value(b))[0]!;
      return plays.find((p) => p.joker?.mode === "low") ?? plays[0]!;
    }
    const winning = plays.filter(wouldWin);
    const losing = plays.filter((p) => !wouldWin(p));
    if (wantTrick && winning.length) {
      // Win as cheaply as possible; save jokers unless last to play or hard.
      const nonJoker = winning.filter((p) => !isJoker(p.card));
      const pool = nonJoker.length ? nonJoker : winning;
      return pool.sort((a, b) => value(a) - value(b))[0]!;
    }
    if (!wantTrick && losing.length) {
      const lowJoker = losing.find((p) => p.joker?.mode === "low");
      const nonJoker = losing.filter((p) => !isJoker(p.card));
      if (nonJoker.length) return nonJoker.sort((a, b) => value(b) - value(a))[0]!; // dump highest losing card
      return lowJoker ?? losing[0]!;
    }
    return plays.filter((p) => !isJoker(p.card) || p.joker?.mode === "low").sort((a, b) => value(a) - value(b))[0] ?? plays[0]!;
  },

  stage: (state) => (state.phase === "over" ? "finished" : `hand ${state.handNumber}/${state.totalHands} · ${state.cards} cards`),
};
