/**
 * 5-Card Bura (owner's rules: game-rulesPrompt.md "5-Card Bura"; docs/games/rules/bura5.md).
 *
 *  - 1 against 1 (default) or 2 against 2 (partners opposite, seats 0+2 against 1+3); in a team
 *    game "player" in the rules means the team for points, var and the match score;
 *  - 36-card pack, A > T > K > Q > J > 9 > 8 > 7 > 6, points A 11 · T 10 · K 4 · Q 3 · J 2;
 *  - every hand starts with the colour challenge: the table creator's opponent (seat 1) calls red
 *    or black, then the card turned for trump is revealed — a correct call lets seat 1 lead, a wrong
 *    one gives the lead to the creator (seat 0). The trump is that card's suit;
 *  - five cards each, dealt one at a time from the starter; the trump card lies face up at the
 *    bottom of the stock; after every trick the hands are refilled, trick winner first;
 *  - a move is 1–5 cards of one suit; everyone answers with the same number of cards and takes the
 *    trick only by beating every card one-for-one; otherwise the cards go to the leader. All cards
 *    of a trick are face up, so both sides see exactly which cards were taken;
 *  - malutka (five cards of one suit) — table mode "outOfTurn" or "byTurn"; bura (five trumps) is
 *    always playable out of turn and wins the hand at once;
 *  - var: right after taking a trick (before leading) a player with 61+ for the side declares var and wins the hand; a false var
 *    (under 61) gives the hand to the opponents. 60 : 60 is a drawn hand;
 *  - calls in a Party Davi game (the default; a Normal game has none): davi 2, se 3, chari 4,
 *    fanji 5, shashi 6 in sequence, on your own turn. The next opponent accepts, counter-calls the
 *    next level, or surrenders: the hand ends and the calling side wins the value from before the
 *    latest call (davi surrendered → 1; the owner's decision: the hand is lost, not the match).
 *    Crawford rule always on (the hand after a side first comes within one point of the target is
 *    played without calls);
 *  - first side to the target (6 / 11 / 21 match points) wins the match.
 */
import { z } from "zod";
import { suitOf, type Card, type Suit } from "../../core/cards";
import { deepClone, fail, oppositeTeams, placementsFromScores, type EngineContext, type GameEngine, type PublicEvent } from "../../core/engine";
import { pick, shuffle } from "../../core/rng";
import {
  addAnswer,
  answerBeats,
  beats,
  BURA5_DECK,
  cardPoints,
  cheapestBeat,
  cheapestDiscard,
  colorOf,
  combos,
  isBuraHand,
  isMalutkaHand,
  isValidLead,
  leadOptions,
  owedBy,
  playedBy,
  rankStrength,
  sumPoints,
  trickCards,
  type CardColor,
  type Trick,
} from "./rules";

export { BURA5_DECK, beats, canBeatSet, cardPoints, colorOf, rankStrength, sumPoints } from "./rules";

export const HAND = 5;
/** Captured card points needed for a valid var (and to win a hand played to the end). */
export const VAR_POINTS = 61;
/** The hand value after shashi. */
export const MAX_VALUE = 6;
/** Names of the hand values 1..6 (1 = no davi). */
export const RAISE_NAMES = ["", "plain", "davi", "se", "chari", "fanji", "shashi"] as const;
/** The table creator sits at seat 0; the creator's opponent (seat 1) calls the colour every hand. */
export const CREATOR_SEAT = 0;
export const CHOOSER_SEAT = 1;
/**
 * Crawford rule (always on): when a side first comes within one match point of the target, the
 * next hand is played without davi. As in the standard Crawford rule it happens once per match;
 * davi is allowed again from the hand after it.
 */
export const CRAWFORD_ONCE_PER_MATCH = true;

export const MALUTKA_MODES = ["outOfTurn", "byTurn"] as const;
export const BURA5_GAME_TYPES = ["normal", "partyDavi"] as const;

export const bura5ConfigSchema = z.strictObject({
  targetPoints: z.union([z.literal(6), z.literal(11), z.literal(21)]).default(11),
  /** "partyDavi": calls (davi … shashi) are allowed; "normal": a plain game without calls. */
  gameType: z.enum(BURA5_GAME_TYPES).default("partyDavi"),
  /** "outOfTurn": a malutka may be played when it is not your turn; "byTurn": only on your turn. */
  malutkaMode: z.enum(MALUTKA_MODES).default("outOfTurn"),
  /** Host option (parabura.ge): a malutka goes down against a lead of any size (1–4 cards) and need not beat it. */
  malutkaAnySuit: z.boolean().default(false),
  /** Legacy keys of older tables; accepted and ignored (all cards are face up; calls follow `gameType`). */
  closedDiscards: z.boolean().optional(),
  raises: z.boolean().optional(),
  malutka: z.boolean().optional(),
});
export type Bura5Config = z.infer<typeof bura5ConfigSchema>;

const cardSchema = z.enum(BURA5_DECK as [string, ...string[]]);
const cardsSchema = z.array(cardSchema).min(1).max(HAND);
export const bura5ActionSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("color"), color: z.enum(["red", "black"]) }),
  z.strictObject({ type: z.literal("lead"), cards: cardsSchema }),
  /** Beat every card one-for-one and take the trick (the "Take" button; in 2 v 2 a later seat may still beat it). */
  z.strictObject({ type: z.literal("beat"), cards: cardsSchema }),
  /** Do not beat: the cards go face up to the side holding the trick. */
  z.strictObject({ type: z.literal("discard"), cards: cardsSchema }),
  z.strictObject({ type: z.literal("malutka"), cards: z.array(cardSchema).length(HAND) }),
  z.strictObject({ type: z.literal("bura") }),
  z.strictObject({ type: z.literal("var") }),
  z.strictObject({ type: z.literal("offer") }),
  z.strictObject({ type: z.literal("accept") }),
  /** Answer a call with the next level up. */
  z.strictObject({ type: z.literal("counter") }),
  /** Surrender: the hand ends; the calling side wins the value from before the latest call. */
  z.strictObject({ type: z.literal("refuse") }),
]);
export type Bura5Action = z.infer<typeof bura5ActionSchema>;

export type Bura5Phase = "color" | "lead" | "respond" | "offer" | "over";
/** "refused" only appears in hands finished under the old rules (a refusal lost the match). */
export type Bura5EndReason = "points" | "var" | "false_var" | "bura" | "draw" | "surrender" | "refused";

export interface PendingOffer {
  by: number;
  team: number;
  from: number;
  to: number;
  responder: number;
  resume: "lead" | "respond";
}

export interface ColorChallenge {
  chooser: number;
  guess: CardColor;
  /** The card turned for trump and its colour. */
  card: Card;
  actual: CardColor;
  correct: boolean;
  starter: number;
}

export interface HandRecord {
  handNumber: number;
  winnerTeam: number | null;
  reason: Bura5EndReason;
  value: number;
  crawford: boolean;
}

export interface Bura5State {
  config: Bura5Config;
  players: number;
  phase: Bura5Phase;
  hands: Card[][];
  stock: Card[];
  trumpCard: Card | null;
  trump: Suit | null;
  captured: Card[][];
  tricksWon: number[];
  leader: number;
  trick: Trick | null;
  /** The last finished trick (presentation only). */
  lastTrick?: { plays: Trick["plays"]; winner: number } | null;
  /** This hand's colour challenge (null while seat 1 is still choosing). */
  color: ColorChallenge | null;
  /** Current hand value in match points (1, or the accepted davi level 2…6). */
  value: number;
  offer: PendingOffer | null;
  /** Team whose offer was last accepted: the next offer must come from the other team. */
  lastOfferTeam: number | null;
  /** Match points per team (in 1 v 1 the team is the seat). */
  scores: [number, number];
  handNumber: number;
  /** This hand is the Crawford hand: no davi. */
  crawford: boolean;
  crawfordUsed: boolean;
  matchWinner: number | null;
  lastHand: {
    handNumber: number;
    winnerTeam: number | null;
    reason: Bura5EndReason;
    value: number;
    /** Captured card points per team at the end of the hand. */
    points: [number, number];
    by: number | null;
    revealed: Record<number, Card[]>;
  } | null;
  history: HandRecord[];
}

export interface Bura5PlayView {
  seat: number;
  faceUp: Card[];
  count: number;
}

export interface Bura5View {
  phase: Bura5Phase;
  players: number;
  /** Team table (2 v 2). */
  teams: boolean;
  handNumber: number;
  trumpCard: Card | null;
  trump: Suit | null;
  stockCount: number;
  leader: number;
  toAct: number | null;
  gameType: Bura5Config["gameType"];
  malutkaMode: Bura5Config["malutkaMode"];
  /** Host option: a malutka may be laid over any lead, not only a single card. */
  malutkaAnySuit: boolean;
  value: number;
  offer: Omit<PendingOffer, "resume"> | null;
  lastOfferTeam: number | null;
  crawford: boolean;
  scores: [number, number];
  /** Captured card points of each team this hand (all captured cards are face up). */
  handPoints: [number, number];
  targetPoints: number;
  color: ColorChallenge | null;
  seats: Array<{ seat: number; team: number; handCount: number; captured: Card[]; capturedCount: number; tricksWon: number }>;
  trick: { leader: number; count: number; bestSeat: number; plays: Bura5PlayView[] } | null;
  lastTrick: { winner: number; plays: Bura5PlayView[] } | null;
  you: { seat: number; team: number; hand: Card[]; canOffer: boolean; canBura: boolean; canVar: boolean; malutka: Card[] | null } | null;
  lastHand: Bura5State["lastHand"];
  history: HandRecord[];
  matchWinner: number | null;
}

/** Team of a seat: seats 0+2 against 1+3 (in 1 v 1 simply the seat). */
export const teamOf = (seat: number) => seat % 2;
const order = (from: number, players: number) => Array.from({ length: players }, (_, i) => (from + i) % players);
const handPoints = (state: Pick<Bura5State, "captured">): [number, number] => {
  const p: [number, number] = [0, 0];
  state.captured.forEach((c, s) => (p[teamOf(s)]! += sumPoints(c)));
  return p;
};
const IN_PLAY: readonly Bura5Phase[] = ["lead", "respond", "offer"];

/** Calls exist only in a Party Davi game (tables saved without the option keep them). */
const callsAllowed = (state: Pick<Bura5State, "config">) => state.config.gameType !== "normal";

/** Start a hand: seat 1 calls the colour first; cards are dealt after the call. */
function startHand(state: Bura5State, events: PublicEvent[]): void {
  state.handNumber += 1;
  state.phase = "color";
  state.hands = Array.from({ length: state.players }, () => []);
  state.captured = Array.from({ length: state.players }, () => []);
  state.tricksWon = new Array<number>(state.players).fill(0);
  state.stock = [];
  state.trumpCard = null;
  state.trump = null;
  state.trick = null;
  state.lastTrick = null;
  state.color = null;
  state.value = 1;
  state.offer = null;
  state.lastOfferTeam = null;
  state.leader = CHOOSER_SEAT;
  const nearTarget = state.scores.some((p) => p === state.config.targetPoints - 1);
  // A table without calls has nothing for the Crawford hand to suspend.
  state.crawford = callsAllowed(state) && nearTarget && !(CRAWFORD_ONCE_PER_MATCH && state.crawfordUsed);
  if (state.crawford) state.crawfordUsed = true;
  events.push({ type: "hand_start", handNumber: state.handNumber, crawford: state.crawford });
}

/** Resolve the colour call: shuffle, turn the trump card, pick the starter and deal from them. */
function dealAfterCall(state: Bura5State, guess: CardColor, ctx: EngineContext, events: PublicEvent[]): void {
  const deck = shuffle(BURA5_DECK, ctx.rng);
  const dealt = state.players * HAND;
  const trumpCard = deck[dealt]!;
  const actual = colorOf(trumpCard);
  const correct = guess === actual;
  const starter = correct ? CHOOSER_SEAT : CREATOR_SEAT;
  let i = 0;
  // One card at a time, alternating, starting with the player who leads.
  for (let r = 0; r < HAND; r++) for (const s of order(starter, state.players)) state.hands[s]!.push(deck[i++]!);
  state.trumpCard = trumpCard;
  state.trump = suitOf(trumpCard);
  // The trump card lies face up at the bottom of the stock: it is drawn last (draws pop from the end).
  state.stock = [trumpCard, ...deck.slice(dealt + 1)];
  state.leader = starter;
  state.color = { chooser: CHOOSER_SEAT, guess, card: trumpCard, actual, correct, starter };
  state.phase = "lead";
  events.push({ type: "color", seat: CHOOSER_SEAT, guess, actual, correct, starter, trumpCard, handNumber: state.handNumber });
}

function endHand(
  state: Bura5State,
  events: PublicEvent[],
  result: { winnerTeam: number | null; reason: Bura5EndReason; by?: number; revealed?: Record<number, Card[]> },
): void {
  const award = result.winnerTeam === null ? 0 : state.value;
  if (result.winnerTeam !== null) state.scores[result.winnerTeam]! += award;
  state.lastHand = {
    handNumber: state.handNumber,
    winnerTeam: result.winnerTeam,
    reason: result.reason,
    value: award,
    points: handPoints(state),
    by: result.by ?? null,
    revealed: result.revealed ?? {},
  };
  state.history = [...(state.history ?? []), { handNumber: state.handNumber, winnerTeam: result.winnerTeam, reason: result.reason, value: award, crawford: state.crawford }];
  events.push({ type: "hand_end", ...state.lastHand, crawford: state.crawford });
  state.trick = null;
  state.offer = null;
  const champion = state.scores.findIndex((p) => p >= state.config.targetPoints);
  if (champion >= 0) {
    state.matchWinner = champion;
    state.phase = "over";
    return;
  }
  startHand(state, events);
}

/** Refill hands to five, one card at a time, trick winner first then clockwise, while the stock lasts. */
function refill(state: Bura5State, winner: number): void {
  for (let round = 0; round < HAND; round++) {
    for (const s of order(winner, state.players)) if (state.hands[s]!.length < HAND && state.stock.length > 0) state.hands[s]!.push(state.stock.pop()!);
  }
}

function currentActor(state: Bura5State): number | null {
  switch (state.phase) {
    case "over":
      return null;
    case "color":
      return CHOOSER_SEAT;
    case "offer":
      return state.offer!.responder;
    case "respond":
      return state.trick?.pending[0] ?? null;
    case "lead":
      return state.leader;
  }
}

const hasBura = (state: Bura5State, seat: number) => state.trump !== null && isBuraHand(state.hands[seat] ?? [], HAND, state.trump);
/** Bura can be shown at any moment of play, in or out of turn. */
const canBura = (state: Bura5State, seat: number) => IN_PLAY.includes(state.phase) && hasBura(state, seat);

export function canOffer(state: Bura5State, seat: number): boolean {
  if (!callsAllowed(state) || state.crawford || state.value >= MAX_VALUE) return false;
  if (state.phase !== "lead" && state.phase !== "respond") return false;
  if (currentActor(state) !== seat) return false;
  return state.lastOfferTeam !== teamOf(seat);
}

/** A pending call may be answered with the next level while shashi has not been reached. */
export const canCounter = (state: Bura5State) => state.phase === "offer" && state.offer !== null && state.offer.to < MAX_VALUE;

/**
 * Var: only by the player who has just taken the trick, before they lead again (never before the
 * first trick, and not after taking the lead with a malutka).
 */
export function canVar(state: Bura5State, seat: number): boolean {
  return state.phase === "lead" && state.leader === seat && state.lastTrick?.winner === seat;
}

/**
 * The malutka a seat may lay now, or null.
 *  - Lead phase: the leader may lead it (a five-card lead); with "outOfTurn" any other seat may lay
 *    it instead of waiting, taking the lead.
 *  - Respond phase, before the seat has answered: laid over the trick it becomes the set to beat,
 *    and everyone else answers it with five cards (those who already played top up). Without the
 *    host option it needs a single card led by an opponent that all five cards beat; with
 *    `malutkaAnySuit` any lead of 1–4 cards. "byTurn" allows it only to the seat whose answer is
 *    due; "outOfTurn" to any seat still to answer.
 */
export function malutkaFor(state: Bura5State, seat: number): Card[] | null {
  if (state.trump === null) return null;
  const hand = state.hands[seat];
  if (!hand || !isMalutkaHand(hand, HAND, state.trump)) return null;
  const outOfTurn = state.config.malutkaMode !== "byTurn";
  if (state.phase === "lead") {
    if (state.hands.some((h) => h.length < HAND)) return null;
    return seat === state.leader || outOfTurn ? [...hand] : null;
  }
  if (state.phase !== "respond" || !state.trick) return null;
  const trick = state.trick;
  if (!trick.pending.includes(seat) || playedBy(trick, seat).length > 0) return null;
  if (!outOfTurn && trick.pending[0] !== seat) return null;
  if (trick.count >= HAND) return null;
  if (state.config.malutkaAnySuit) return [...hand];
  if (trick.count !== 1 || trick.plays.length !== 1 || teamOf(trick.leader) === teamOf(seat)) return null;
  const led = trick.best[0]!;
  return hand.every((c) => beats(c, led, state.trump!)) ? [...hand] : null;
}

function resolveTrick(state: Bura5State, events: PublicEvent[]): void {
  const trick = state.trick!;
  const winner = trick.bestSeat;
  const cards = trickCards(trick);
  state.captured[winner]!.push(...cards);
  state.tricksWon[winner]! += 1;
  // Face up: everyone sees exactly which cards went to whom.
  events.push({ type: "trick_won", seat: winner, team: teamOf(winner), cards, points: sumPoints(cards) });
  state.lastTrick = { plays: deepClone(trick.plays), winner };
  state.trick = null;
  state.leader = winner;
  refill(state, winner);
  if (state.hands.every((h) => h.length === 0)) {
    // Played out without a declaration: 61+ wins on points, 60 : 60 is a draw.
    const points = handPoints(state);
    const winnerTeam = points[0] >= VAR_POINTS ? 0 : points[1] >= VAR_POINTS ? 1 : null;
    endHand(state, events, { winnerTeam, reason: winnerTeam === null ? "draw" : "points" });
    return;
  }
  state.phase = "lead";
}

function inTurnLegal(state: Bura5State, seat: number): Bura5Action[] {
  if (state.phase === "color") return [{ type: "color", color: "red" }, { type: "color", color: "black" }];
  if (state.phase === "offer") return canCounter(state) ? [{ type: "accept" }, { type: "counter" }, { type: "refuse" }] : [{ type: "accept" }, { type: "refuse" }];
  const hand = state.hands[seat]!;
  const out: Bura5Action[] = [];
  if (canOffer(state, seat)) out.push({ type: "offer" });
  if (state.phase === "lead") {
    if (canVar(state, seat)) out.push({ type: "var" });
    const max = Math.min(HAND, ...state.hands.map((h) => h.length));
    for (const cards of leadOptions(hand, max)) out.push({ type: "lead", cards });
    return out;
  }
  const trick = state.trick!;
  for (const o of combos(hand, owedBy(trick, seat, hand.length))) {
    if (answerBeats(trick, seat, o, state.trump!)) out.push({ type: "beat", cards: o });
    out.push({ type: "discard", cards: o });
  }
  return out;
}

function legal(state: Bura5State, seat: number): Bura5Action[] {
  if (state.phase === "over" || seat < 0 || seat >= state.players) return [];
  const out: Bura5Action[] = [];
  if (canBura(state, seat)) out.push({ type: "bura" });
  const mal = malutkaFor(state, seat);
  if (mal) out.push({ type: "malutka", cards: mal });
  if (currentActor(state) === seat) out.push(...inTurnLegal(state, seat));
  return out;
}

const holds = (hand: readonly Card[], cards: readonly Card[]) => new Set(cards).size === cards.length && cards.every((c) => hand.includes(c));

function redactPlays(plays: Trick["plays"]): Bura5PlayView[] {
  return plays.map((p) => ({ seat: p.seat, faceUp: [...p.cards], count: p.cards.length }));
}

export const bura5Engine: GameEngine<Bura5State, Bura5Action, Bura5Config, Bura5View> = {
  type: "bura5",
  configSchema: bura5ConfigSchema as unknown as z.ZodType<Bura5Config>,
  actionSchema: bura5ActionSchema,
  seatLimits: () => ({ min: 2, max: 4 }),
  teams: (_config, players) => (players === 4 ? oppositeTeams(4) : null),

  create(config, players, _ctx) {
    if (players !== 2 && players !== 4) throw new Error("5-Card Bura is played one against one or two against two");
    const state: Bura5State = {
      config,
      players,
      phase: "color",
      hands: [],
      stock: [],
      trumpCard: null,
      trump: null,
      captured: [],
      tricksWon: [],
      leader: CHOOSER_SEAT,
      trick: null,
      lastTrick: null,
      color: null,
      value: 1,
      offer: null,
      lastOfferTeam: null,
      scores: [0, 0],
      handNumber: 0,
      crawford: false,
      crawfordUsed: false,
      matchWinner: null,
      lastHand: null,
      history: [],
    };
    startHand(state, []);
    return state;
  },

  /**
   * The seat whose move is due comes first (the room times it). During play every other seat is
   * listed as well, because bura (always) and malutka ("outOfTurn") may be played out of turn;
   * `apply` rejects anything else from them. Listing all seats reveals nothing about hands.
   */
  actors(state) {
    const a = currentActor(state);
    if (a === null) return [];
    if (!IN_PLAY.includes(state.phase)) return [a];
    return order(a, state.players);
  },

  legalActions: legal,

  apply(state, seat, action, ctx) {
    if (state.phase === "over") return fail("match_over");
    if (seat < 0 || seat >= state.players) return fail("not_your_turn");
    const next = deepClone(state);
    const events: PublicEvent[] = [];
    const inTurn = currentActor(next) === seat;

    switch (action.type) {
      case "bura": {
        if (!IN_PLAY.includes(next.phase)) return fail("not_your_turn");
        if (!hasBura(next, seat)) return fail("no_bura");
        events.push({ type: "bura", seat, cards: [...next.hands[seat]!] });
        endHand(next, events, { winnerTeam: teamOf(seat), reason: "bura", by: seat, revealed: { [seat]: [...next.hands[seat]!] } });
        return { ok: true, state: next, events };
      }
      case "malutka": {
        const mal = malutkaFor(next, seat);
        if (!mal) return fail(inTurn || next.config.malutkaMode !== "byTurn" ? "no_malutka" : "not_your_turn");
        if (!holds(mal, action.cards)) return fail("no_malutka");
        const cards = [...mal];
        next.hands[seat] = [];
        if (next.phase === "lead") {
          // Led on the seat's turn, or laid out of turn: the malutka holder takes the lead.
          next.leader = seat;
          next.trick = { leader: seat, count: HAND, plays: [{ seat, faceUp: [...cards], cards: [...cards] }], bestSeat: seat, best: [...cards], pending: order(seat, next.players).slice(1) };
          next.phase = "respond";
          events.push({ type: "malutka", seat, cards, outOfTurn: !inTurn });
          return { ok: true, state: next, events };
        }
        const trick = next.trick!;
        trick.plays.push({ seat, faceUp: [...cards], cards: [...cards] });
        trick.best = [...cards];
        trick.bestSeat = seat;
        trick.count = HAND;
        // Everyone else answers five cards; players who already played top up to five.
        trick.pending = order(seat, next.players)
          .slice(1)
          .filter((s) => owedBy(trick, s, next.hands[s]!.length) > 0);
        events.push({ type: "malutka", seat, cards, outOfTurn: !inTurn });
        if (trick.pending.length === 0) resolveTrick(next, events);
        return { ok: true, state: next, events };
      }
    }

    if (!inTurn) return fail("not_your_turn");
    const hand = next.hands[seat]!;

    switch (action.type) {
      case "color": {
        if (next.phase !== "color") return fail("not_your_turn");
        dealAfterCall(next, action.color, ctx, events);
        return { ok: true, state: next, events };
      }
      case "offer": {
        if (!callsAllowed(next)) return fail("normal_game");
        if (next.crawford) return fail("crawford_hand");
        if (next.value >= MAX_VALUE) return fail("max_value");
        if (!canOffer(next, seat)) return fail("cannot_offer");
        const responder = order(seat, next.players).find((s) => teamOf(s) !== teamOf(seat))!;
        next.offer = { by: seat, team: teamOf(seat), from: next.value, to: next.value + 1, responder, resume: next.phase as "lead" | "respond" };
        next.phase = "offer";
        events.push({ type: "offer", seat, to: next.offer.to, name: RAISE_NAMES[next.offer.to] });
        return { ok: true, state: next, events };
      }
      case "accept": {
        if (next.phase !== "offer" || !next.offer) return fail("no_offer");
        const o = next.offer;
        next.value = o.to;
        next.lastOfferTeam = o.team;
        next.phase = o.resume;
        next.offer = null;
        events.push({ type: "offer_accepted", seat, value: next.value, name: RAISE_NAMES[next.value] });
        return { ok: true, state: next, events };
      }
      case "counter": {
        if (next.phase !== "offer" || !next.offer) return fail("no_offer");
        if (!canCounter(next)) return fail("max_value");
        // Countering takes the call (its value now stands) and calls the next level back to the caller.
        const o = next.offer;
        next.value = o.to;
        next.offer = { by: seat, team: teamOf(seat), from: o.to, to: o.to + 1, responder: o.by, resume: o.resume };
        events.push({ type: "offer_countered", seat, to: next.offer.to, name: RAISE_NAMES[next.offer.to] });
        return { ok: true, state: next, events };
      }
      case "refuse": {
        if (next.phase !== "offer" || !next.offer) return fail("no_offer");
        // Surrender: the hand ends and the calling side wins the value from before the latest call.
        const o = next.offer;
        events.push({ type: "offer_refused", seat, value: next.value, winnerTeam: o.team });
        endHand(next, events, { winnerTeam: o.team, reason: "surrender", by: seat });
        return { ok: true, state: next, events };
      }
      case "var": {
        if (!canVar(next, seat)) return fail("var_not_allowed");
        const points = handPoints(next);
        const team = teamOf(seat);
        const valid = points[team]! >= VAR_POINTS;
        events.push({ type: "var", seat, points: points[team]!, valid });
        endHand(next, events, { winnerTeam: valid ? team : 1 - team, reason: valid ? "var" : "false_var", by: seat });
        return { ok: true, state: next, events };
      }
      case "lead": {
        if (next.phase !== "lead") return fail("not_your_turn");
        if (!holds(hand, action.cards)) return fail("card_not_in_hand");
        const max = Math.min(HAND, ...next.hands.map((h) => h.length));
        if (!isValidLead(action.cards, max)) return fail("invalid_lead");
        next.hands[seat] = hand.filter((c) => !action.cards.includes(c));
        next.trick = {
          leader: seat,
          count: action.cards.length,
          plays: [{ seat, faceUp: [...action.cards], cards: [...action.cards] }],
          bestSeat: seat,
          best: [...action.cards],
          pending: order(seat, next.players).slice(1),
        };
        next.phase = "respond";
        events.push({ type: "lead", seat, cards: [...action.cards] });
        return { ok: true, state: next, events };
      }
      case "beat":
      case "discard": {
        const trick = next.trick;
        if (next.phase !== "respond" || !trick) return fail("not_your_turn");
        if (action.cards.length !== owedBy(trick, seat, hand.length)) return fail("wrong_card_count");
        if (!holds(hand, action.cards)) return fail("card_not_in_hand");
        if (action.type === "beat" && !answerBeats(trick, seat, action.cards, next.trump!)) return fail("does_not_beat");
        next.hands[seat] = hand.filter((c) => !action.cards.includes(c));
        addAnswer(trick, seat, action.cards, action.type === "beat");
        trick.pending.shift();
        events.push({ type: action.type, seat, cards: [...action.cards], count: action.cards.length });
        if (trick.pending.length === 0) resolveTrick(next, events);
        return { ok: true, state: next, events };
      }
    }
    return fail("invalid_action");
  },

  view(state, seat) {
    const you = seat !== null && seat >= 0 && seat < state.players ? seat : null;
    return {
      phase: state.phase,
      players: state.players,
      teams: state.players === 4,
      handNumber: state.handNumber,
      trumpCard: state.trumpCard,
      trump: state.trump,
      stockCount: state.stock.length,
      leader: state.leader,
      toAct: currentActor(state),
      gameType: state.config.gameType ?? "normal",
      malutkaMode: state.config.malutkaMode ?? "outOfTurn",
      malutkaAnySuit: state.config.malutkaAnySuit ?? false,
      value: state.value,
      offer: state.offer ? { by: state.offer.by, team: state.offer.team, from: state.offer.from, to: state.offer.to, responder: state.offer.responder } : null,
      lastOfferTeam: state.lastOfferTeam,
      crawford: state.crawford ?? false,
      scores: [...state.scores] as [number, number],
      handPoints: handPoints(state),
      targetPoints: state.config.targetPoints,
      color: state.color ? { ...state.color } : null,
      seats: state.hands.map((h, i) => ({
        seat: i,
        team: teamOf(i),
        handCount: h.length,
        captured: [...(state.captured[i] ?? [])],
        capturedCount: state.captured[i]?.length ?? 0,
        tricksWon: state.tricksWon[i] ?? 0,
      })),
      trick: state.trick ? { leader: state.trick.leader, count: state.trick.count, bestSeat: state.trick.bestSeat, plays: redactPlays(state.trick.plays) } : null,
      lastTrick: state.lastTrick ? { winner: state.lastTrick.winner, plays: redactPlays(state.lastTrick.plays) } : null,
      you:
        you === null
          ? null
          : {
              seat: you,
              team: teamOf(you),
              hand: [...(state.hands[you] ?? [])],
              canOffer: canOffer(state, you),
              canBura: canBura(state, you),
              canVar: canVar(state, you),
              malutka: malutkaFor(state, you),
            },
      lastHand: state.lastHand ? deepClone(state.lastHand) : null,
      history: deepClone(state.history ?? []),
      matchWinner: state.matchWinner ?? null,
    };
  },

  isOver: (state) => state.phase === "over",
  outcome: (state) => {
    const seats = Array.from({ length: state.players }, (_, s) => s);
    const scores = seats.map((s) => state.scores[teamOf(s)]!);
    if (state.matchWinner !== null && state.matchWinner !== undefined) {
      return { placements: seats.map((s) => (teamOf(s) === state.matchWinner ? 1 : 2)), scores };
    }
    return { placements: placementsFromScores(scores), scores };
  },

  timeoutAction(state, seat, ctx) {
    // Colour call timed out: the engine picks at random, so the starter is random.
    if (state.phase === "color") return { type: "color", color: pick(["red", "black"] as const, ctx.rng) };
    // A timeout never surrenders the hand.
    if (state.phase === "offer") return { type: "accept" };
    const hand = state.hands[seat]!;
    if (state.phase === "respond" && state.trick) return { type: "discard", cards: cheapestDiscard(hand, owedBy(state.trick, seat, hand.length), state.trump!) };
    const leads = inTurnLegal(state, seat).filter((o): o is Extract<Bura5Action, { type: "lead" }> => o.type === "lead");
    const singles = leads.filter((o) => o.cards.length === 1).sort((a, b) => cardPoints(a.cards[0]!) - cardPoints(b.cards[0]!) || rankStrength(a.cards[0]!) - rankStrength(b.cards[0]!));
    return singles[0] ?? pick(leads, ctx.rng);
  },

  bot({ view, legal: options, difficulty, rng }) {
    const you = view.you!;
    if (options.some((o) => o.type === "bura")) return { type: "bura" };
    if (view.phase === "color") return { type: "color", color: rng.int(2) === 0 ? "red" : "black" };
    const trump = view.trump!;
    if (view.phase === "offer") {
      // Counter with a strong hand, surrender a hopeless high-value call, otherwise accept.
      const power = you.hand.filter((c) => suitOf(c) === trump).length + you.hand.filter((c) => c[0] === "A" || c[0] === "T").length * 0.5;
      if (difficulty !== "easy" && options.some((o) => o.type === "counter") && power >= (difficulty === "hard" ? 3.5 : 4)) return { type: "counter" };
      if (difficulty === "hard" && view.offer && view.offer.to >= 4 && power < 1 && view.handPoints[you.team]! < 30) return { type: "refuse" };
      return { type: "accept" };
    }
    if (options.some((o) => o.type === "var") && view.handPoints[you.team]! >= VAR_POINTS) return { type: "var" };
    const trumps = you.hand.filter((c) => suitOf(c) === trump);
    const strength = trumps.length + you.hand.filter((c) => c[0] === "A" || c[0] === "T").length * 0.5;
    if (difficulty !== "easy" && you.canOffer && strength >= (difficulty === "hard" ? 3.5 : 4) && view.value < 3) return { type: "offer" };
    const mal = options.find((o): o is Extract<Bura5Action, { type: "malutka" }> => o.type === "malutka");
    if (mal) return mal;

    if (view.phase === "respond" && view.trick) {
      const trick = view.trick;
      const best = trick.plays.find((p) => p.seat === trick.bestSeat)?.faceUp ?? [];
      const partnerWinning = teamOf(trick.bestSeat) === you.team;
      const mine = trick.plays.find((p) => p.seat === you.seat)?.count ?? 0;
      const count = Math.min(trick.count - mine, you.hand.length);
      const beatsList = options.filter((o): o is Extract<Bura5Action, { type: "beat" }> => o.type === "beat");
      if (mine > 0) {
        // Topping up against a malutka: beat it as cheaply as possible.
        if (beatsList.length && !partnerWinning) return beatsList.sort((a, b) => sumPoints(a.cards) - sumPoints(b.cards))[0]!;
        return { type: "discard", cards: cheapestDiscard(you.hand, count, trump) };
      }
      if (partnerWinning && difficulty !== "easy") {
        // Feed points to a winning partner when nobody after us can still take the trick.
        const lastToAnswer = trick.plays.length === view.players - 1;
        const feed = you.hand
          .filter((c) => suitOf(c) !== trump)
          .sort((a, b) => cardPoints(b) - cardPoints(a))
          .slice(0, count);
        if (lastToAnswer && feed.length === count) return { type: "discard", cards: feed };
        return { type: "discard", cards: cheapestDiscard(you.hand, count, trump) };
      }
      const atStake = trick.plays.reduce((s, p) => s + sumPoints(p.faceUp), 0);
      const beat = cheapestBeat(you.hand, best, trump);
      if (beat) {
        const spendsTrump = beat.some((c) => suitOf(c) === trump);
        const late = view.stockCount === 0;
        const threshold = difficulty === "easy" ? rng.int(12) : spendsTrump && !late ? 10 : 0;
        if (atStake + sumPoints(beat) >= threshold) return { type: "beat", cards: beat };
      }
      return { type: "discard", cards: cheapestDiscard(you.hand, count, trump) };
    }
    const leads = options.filter((o): o is Extract<Bura5Action, { type: "lead" }> => o.type === "lead");
    if (leads.length === 0) return options[0]!;
    if (difficulty === "easy") return pick(leads, rng);
    const nonTrump = leads.filter((o) => o.cards.every((c) => suitOf(c) !== trump));
    if (difficulty === "hard") {
      const strong = nonTrump.filter((o) => o.cards.length > 1 && o.cards.every((c) => cardPoints(c) >= 10));
      if (strong.length) return strong.sort((a, b) => b.cards.length - a.cards.length)[0]!;
    }
    const pool = nonTrump.length ? nonTrump : leads;
    return pool.slice().sort((a, b) => a.cards.length - b.cards.length || sumPoints(a.cards) - sumPoints(b.cards) || rankStrength(a.cards[0]!) - rankStrength(b.cards[0]!))[0]!;
  },

  stage: (state) =>
    state.phase === "over" ? "finished" : state.phase === "color" ? `hand ${state.handNumber} · colour call` : `hand ${state.handNumber} · x${state.value}${state.crawford ? " · crawford" : ""} · ${state.stock.length} in stock`,
};
