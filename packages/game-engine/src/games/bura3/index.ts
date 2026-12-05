/**
 * Bura — three-card version, one against one (game-rulesPrompt.md, "3-Card Bura"; full rules as
 * implemented in docs/games/rules/bura3.md):
 *  - 20-card pack (T, J, Q, K, A in four suits), A 11 · T 10 · K 4 · Q 3 · J 2 = 120 card points;
 *    strength inside a suit A > T > K > Q > J, any trump beats any non-trump (strength ≠ points);
 *  - at the start of the match a randomly drawn player calls RED or BLACK (on the clock; with no
 *    call in time the starter is drawn at random). Three cards each are dealt one at a time,
 *    alternating, and the next card is turned for trump (it lies at the bottom of the stock). A
 *    correct call (colour of the trump card) gives the caller the first move, a wrong one gives it
 *    to the opponent. Every later hand is started by the winner of the previous hand (after a
 *    drawn hand, by the same starter);
 *  - lead 1–3 cards of one suit; the opponent answers with the same number. The answer takes the
 *    trick only if every led card is beaten one-for-one by a distinct higher card of its suit or a
 *    trump; otherwise the leader takes it. Cards that do not beat are surrendered FACE DOWN: nobody
 *    (not even the taker) sees them until the hand ends; they still count for the taker;
 *  - "var" immediately after taking a trick, before refill: 31+ captured points (hidden cards
 *    included) win the hand, fewer lose it. Nothing is automatic at 31. Decline with "pass" to
 *    draw/refill and continue. If the cards run out without a var, more points win (equal: draw);
 *  - bura (three trumps in hand) may be shown at any time, even out of turn: it wins the hand;
 *  - royal bura (table option): three aces including the trump ace win the whole match at once;
 *  - malutka (three cards of one suit): "byTurn" — only as an ordinary three-card lead on your own
 *    turn; "outOfTurn" — also laid over a one- or two-card lead (the leader tops up to three and
 *    takes the trick only by beating all three);
 *  - calls (Party Davi game type; a Normal game has none): davi 2 → se 3 → chari 4 → fanji 5 →
 *    shashi 6, made on your own turn in sequence. The opponent accepts (the value rises; the
 *    accepting side calls next), counter-calls the next level (the caller must answer in turn), or
 *    surrenders: the hand ends and the caller wins the value from before the latest call (davi
 *    surrendered → 1; the owner's decision: a surrender loses the hand, not the match);
 *  - Crawford rule: when a player first comes one match point short of the target, the next hand
 *    is played without calls (once per match);
 *  - a won hand scores its current value (1 or the called value); first to the target
 *    (1/3/5/7/9/11) wins the match. Clock: 30 s per turn (15 s fast) + a 60 s bank; a player
 *    whose turn time and bank run out loses the match.
 */
import { z } from "zod";
import { suitOf, type Card, type Suit } from "../../core/cards";
import { deepClone, fail, placementsFromScores, type ApplyResult, type EngineContext, type GameClock, type GameEngine, type PublicEvent } from "../../core/engine";
import { pick, shuffle } from "../../core/rng";
import { combos } from "../poker/evaluator";
import {
  addAnswer,
  answerBeats,
  BURA_DECK_20,
  BURA_DECK_36,
  cardPoints,
  cheapestBeat,
  cheapestDiscard,
  isMalutkaHand,
  isValidLead,
  leadOptions,
  owedBy,
  playedBy,
  seenByWinner,
  sumPoints,
  trickCards,
  type Trick,
} from "../_bura/core";

const PLAYERS = 2;
const HAND = 3;
const MAX_LEAD = 3;
/** Captured points a "var" needs to win the hand (the hand threshold, not the match target). */
export const VAR_POINTS = 31;
/** Party Davi levels: hand value → name. 1 is the plain hand. */
export const PARTY_DAVI_LEVELS = [
  { value: 2, name: "davi" },
  { value: 3, name: "se" },
  { value: 4, name: "chari" },
  { value: 5, name: "fanji" },
  { value: 6, name: "shashi" },
] as const;
export const MAX_VALUE = 6;
export const MATCH_TARGETS = [1, 3, 5, 7, 9, 11] as const;
/** Clock (rules §7): 30 s per turn, 15 s in fast mode, plus one 60 s bank per player per match. */
export const TURN_MS = 30_000;
export const FAST_TURN_MS = 15_000;
export const BANK_MS = 60_000;
const RED_SUITS: readonly Suit[] = ["H", "D"];

export type Bura3Color = "red" | "black";
export const colorOfSuit = (suit: Suit): Bura3Color => (RED_SUITS.includes(suit) ? "red" : "black");

/** Old room configs (targets 6/21, deck/raises/closedDiscards options) map onto the current rules. */
const LEGACY_TARGET: Record<number, number> = { 6: 5, 21: 11 };

const configObject = z.strictObject({
  /** Match target in match points (hands won × their value). */
  targetPoints: z.union([z.literal(1), z.literal(3), z.literal(5), z.literal(7), z.literal(9), z.literal(11)]).default(11),
  /** "partyDavi": calls (davi … shashi) are allowed; "normal": a plain game without calls. */
  gameType: z.enum(["normal", "partyDavi"]).default("partyDavi"),
  /** "byTurn": a malutka is only an ordinary lead; "outOfTurn": it may also answer a shorter lead. */
  malutkaMode: z.enum(["byTurn", "outOfTurn"]).default("outOfTurn"),
  /** Three aces including the trump ace win the whole match. */
  royalBura: z.boolean().default(false),
  /** Fast game: 15 s per turn instead of 30 s (the 60 s bank is the same). */
  fast: z.boolean().default(false),
  /** Show players the known points in their own pile (hidden cards are never counted). */
  memoryAid: z.boolean().default(false),
});

export const bura3ConfigSchema = z.preprocess((raw) => {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
  const o: Record<string, unknown> = { ...(raw as Record<string, unknown>) };
  if (typeof o["targetPoints"] === "number" && LEGACY_TARGET[o["targetPoints"]] !== undefined) o["targetPoints"] = LEGACY_TARGET[o["targetPoints"]];
  if (o["gameType"] === undefined && typeof o["raises"] === "boolean") o["gameType"] = o["raises"] ? "partyDavi" : "normal";
  delete o["raises"];
  delete o["deck"];
  delete o["closedDiscards"];
  // The colour is now called live by a randomly drawn player; the old room option is dropped.
  delete o["firstColor"];
  return o;
}, configObject);
export type Bura3Config = z.output<typeof configObject>;

// Any Bura card is accepted by the schema (games saved with the old 32/36 packs); apply checks the hand.
const cardSchema = z.enum(BURA_DECK_36 as [string, ...string[]]);
const cardsSchema = z.array(cardSchema).min(1).max(MAX_LEAD);
export const bura3ActionSchema = z.discriminatedUnion("type", [
  /** The colour call; without a colour (only sent by the room's timeout) the starter is drawn at random. */
  z.strictObject({ type: z.literal("color"), color: z.enum(["red", "black"]).optional() }),
  z.strictObject({ type: z.literal("lead"), cards: cardsSchema }),
  z.strictObject({ type: z.literal("beat"), cards: cardsSchema }),
  /** Surrender cards face down (they do not beat). */
  z.strictObject({ type: z.literal("discard"), cards: cardsSchema }),
  /** All three cards of one suit over a one- or two-card lead ("outOfTurn" mode). */
  z.strictObject({ type: z.literal("malutka"), cards: z.array(cardSchema).length(HAND) }),
  /** "Var": end the hand claiming 31+ captured points (post-trick window, before refill). */
  z.strictObject({ type: z.literal("var") }),
  /** Decline the post-trick var window and refill (trick winner / primary only). */
  z.strictObject({ type: z.literal("pass") }),
  /** Show three trumps: wins the hand (any time, even out of turn). */
  z.strictObject({ type: z.literal("bura") }),
  /** Call the next level (davi … shashi). */
  z.strictObject({ type: z.literal("offer") }),
  z.strictObject({ type: z.literal("accept") }),
  /** Answer a call with the next level up. */
  z.strictObject({ type: z.literal("counter") }),
  /** Surrender: the hand ends; the caller wins the value from before the latest call. */
  z.strictObject({ type: z.literal("refuse") }),
]);
export type Bura3Action = z.infer<typeof bura3ActionSchema>;

export type Bura3EndReason = "points" | "draw" | "var" | "false_var" | "bura" | "royal_bura" | "surrender";
/** "refused" only appears in matches finished under the old rules (a refusal lost the match). */
export type Bura3MatchReason = "target" | "royal_bura" | "refused" | "timeout";
export type Bura3Phase = "color" | "lead" | "respond" | "offer" | "var" | "over";

export interface Bura3Offer {
  by: number;
  /** Value the hand would be worth after acceptance. */
  to: number;
  responder: number;
  resume: "lead" | "respond";
}

export interface Bura3ColorPick {
  seat: number;
  /** null: no call in time — the starter was drawn at random. */
  color: Bura3Color | null;
  trumpColor: Bura3Color;
  correct: boolean | null;
  starter: number;
}

export interface Bura3HandResult {
  handNumber: number;
  winner: number | null;
  reason: Bura3EndReason;
  claimer: number | null;
  claimedPoints: number | null;
  /** Captured points of both players (hidden cards included). */
  points: number[];
  /** Both captured piles, revealed when the hand is over. */
  revealed: Record<number, Card[]>;
  /** The face-down cards each player received, revealed when the hand is over. */
  hidden?: Record<number, Card[]>;
  /** The bura / royal bura hand that ended it. */
  shown?: Card[] | null;
  /** Match points the hand gave its winner. */
  value?: number;
}

export interface Bura3State {
  config: Bura3Config;
  players: number;
  hands: Card[][];
  stock: Card[];
  /** null while the colour is being called (nothing is dealt yet). */
  trumpCard: Card | null;
  trump: Suit | null;
  captured: Card[][];
  /** Cards each player saw go into their own pile (memory aid and bots). */
  known: Card[][];
  /** Face-down cards in each player's pile: identities hidden from everyone until the hand ends. */
  hidden: Card[][];
  tricksWon: number[];
  leader: number;
  /** Who made the first move of the current hand (the previous hand's winner starts the next). */
  starter?: number;
  /** Player calling the colour this hand (only games saved before the colour became a room option). */
  chooser: number | null;
  /** The first hand's colour call (null in later hands). */
  colorPick: Bura3ColorPick | null;
  phase: Bura3Phase;
  trick: Trick | null;
  /** Current hand value (1 = plain … 6 = shashi). */
  value: number;
  offer: Bura3Offer | null;
  /** Who may make the next offer: the side that accepted the last one (null = either). */
  offerRight: number | null;
  /** Crawford hand: no calls (a player has just come one match point short of the target). */
  crawford?: boolean;
  /** The Crawford hand has been played (it happens at most once per match). */
  crawfordUsed?: boolean;
  /** The last finished trick (presentation only). */
  lastTrick?: { plays: Trick["plays"]; winner: number } | null;
  scores: number[];
  handNumber: number;
  lastHand: Bura3HandResult | null;
  matchEnd: { winner: number; reason: Bura3MatchReason; by?: number } | null;
}

type ViewPlay = { seat: number; faceUp: Card[] | null; count: number };

export interface Bura3View {
  phase: Bura3Phase;
  handNumber: number;
  trumpCard: Card | null;
  trump: Suit | null;
  stockCount: number;
  leader: number;
  toAct: number | null;
  chooser: number | null;
  colorPick: Bura3ColorPick | null;
  scores: number[];
  targetPoints: number;
  gameType: Bura3Config["gameType"];
  malutkaMode: Bura3Config["malutkaMode"];
  royalBura: boolean;
  clock: GameClock;
  value: number;
  offer: Omit<Bura3Offer, "resume"> | null;
  offerRight: number | null;
  /** Crawford hand: no calls this hand. */
  crawford: boolean;
  players: Array<{ seat: number; handCount: number; capturedCount: number; hiddenCount: number; tricksWon: number }>;
  trick: { leader: number; count: number; bestSeat: number; plays: ViewPlay[] } | null;
  lastTrick: { winner: number; plays: ViewPlay[] } | null;
  you: {
    seat: number;
    hand: Card[];
    knownPoints: number | null;
    hiddenInPile: number;
    canOffer: boolean;
    canVar: boolean;
    canBura: boolean;
    malutka: Card[] | null;
  } | null;
  lastHand: Bura3HandResult | null;
  matchEnd: Bura3State["matchEnd"];
}

const other = (s: number) => 1 - s;
/** Seat that called the colour in games saved before the call moved into the match. */
const CREATOR_SEAT = 0;

function clockFor(config: Pick<Bura3Config, "fast">): GameClock {
  return { turnMs: config.fast ? FAST_TURN_MS : TURN_MS, bankMs: BANK_MS };
}

// ---------------------------------------------------------------------------------------------
// Hand flow
// ---------------------------------------------------------------------------------------------

/**
 * A new hand. Before the first hand a randomly drawn player calls the colour (nothing is dealt
 * until then); every later hand is started by the winner of the previous one (a drawn hand: the
 * same starter again).
 */
function startHand(state: Bura3State, ctx: EngineContext, events: PublicEvent[]): void {
  state.handNumber += 1;
  state.hands = [[], []];
  state.stock = [];
  state.trumpCard = null;
  state.trump = null;
  state.captured = [[], []];
  state.known = [[], []];
  state.hidden = [[], []];
  state.tricksWon = [0, 0];
  state.trick = null;
  state.lastTrick = null;
  state.value = 1;
  state.offer = null;
  state.offerRight = null;
  state.colorPick = null;
  state.chooser = null;
  // Crawford rule: once per match, the hand after a player first comes one point short of the
  // target is played without calls. A table without calls has nothing to suspend.
  const nearTarget = state.handNumber > 1 && state.scores.some((p) => p === state.config.targetPoints - 1);
  state.crawford = state.config.gameType === "partyDavi" && nearTarget && !state.crawfordUsed;
  if (state.crawford) state.crawfordUsed = true;
  if (state.handNumber === 1) {
    // The secure RNG draws who calls the colour; the call itself is the chooser's move.
    state.chooser = ctx.rng.int(PLAYERS);
    state.phase = "color";
    events.push({ type: "hand_start", handNumber: state.handNumber, chooser: state.chooser, crawford: false });
    return;
  }
  events.push({ type: "hand_start", handNumber: state.handNumber, chooser: null, crawford: state.crawford });
  const previous = state.lastHand?.winner ?? null;
  const starter = previous ?? state.starter ?? state.leader;
  deal(state, starter, ctx, events, () => starter);
}

/**
 * Deal three cards each (one at a time, alternating, the opponent of `receivesLast` first), turn
 * the next card for trump (it lies face up at the bottom of the stock and is drawn last) and give
 * the first move to `pickStarter(trump colour)`.
 */
function deal(state: Bura3State, receivesLast: number, ctx: EngineContext, events: PublicEvent[], pickStarter: (trumpColor: Bura3Color) => number): void {
  const deck = shuffle(BURA_DECK_20, ctx.rng);
  const first = other(receivesLast);
  for (let r = 0; r < HAND; r++) for (const s of [first, receivesLast]) state.hands[s]!.push(deck.pop()!);
  const trumpCard = deck.pop()!;
  state.trumpCard = trumpCard;
  state.trump = suitOf(trumpCard);
  state.stock = [trumpCard, ...deck];
  const starter = pickStarter(colorOfSuit(state.trump));
  state.leader = starter;
  state.starter = starter;
  state.phase = "lead";
  const pick = state.colorPick;
  if (pick) events.push({ type: "color", seat: pick.seat, color: pick.color, correct: pick.correct, starter, trumpCard });
  events.push({ type: "deal", handNumber: state.handNumber, trumpCard, starter });
  checkRoyalBura(state, events);
}

/**
 * The colour call before the first hand: the chooser's call (or, with no call in time, a secure
 * random draw) decides the starter; then the cards are dealt.
 */
function resolveColor(state: Bura3State, color: Bura3Color | null, ctx: EngineContext, events: PublicEvent[]): void {
  const chooser = state.chooser ?? CREATOR_SEAT;
  deal(state, chooser, ctx, events, (trumpColor) => {
    const correct = color === null ? null : color === trumpColor;
    const starter = correct === null ? ctx.rng.int(PLAYERS) : correct ? chooser : other(chooser);
    state.colorPick = { seat: chooser, color, trumpColor, correct, starter };
    return starter;
  });
  state.chooser = null;
}

const hasBura = (state: Bura3State, seat: number) =>
  state.trump !== null && state.hands[seat]!.length === HAND && state.hands[seat]!.every((c) => suitOf(c) === state.trump);

/** Three aces including the trump ace (only with the royal bura option). */
export function isRoyalBura(hand: readonly Card[], trump: Suit | null, enabled: boolean): boolean {
  if (!enabled || trump === null || hand.length !== HAND) return false;
  return hand.every((c) => c[0] === "A") && hand.includes(`A${trump}`);
}

/**
 * Royal bura is checked whenever hands receive cards (deal and refill), the player on turn first.
 * It is never a choice, so it is resolved at once and always before an ordinary bura can be shown.
 */
function checkRoyalBura(state: Bura3State, events: PublicEvent[]): boolean {
  for (const seat of [state.leader, other(state.leader)]) {
    const hand = state.hands[seat]!;
    if (!isRoyalBura(hand, state.trump, state.config.royalBura)) continue;
    events.push({ type: "royal_bura", seat, cards: [...hand] });
    state.lastHand = handResult(state, { winner: seat, reason: "royal_bura", shown: [...hand], value: 0 });
    events.push({ type: "hand_end", ...state.lastHand });
    endMatch(state, seat, "royal_bura", events);
    return true;
  }
  return false;
}

function handResult(
  state: Bura3State,
  r: { winner: number | null; reason: Bura3EndReason; claimer?: number; shown?: Card[]; value: number },
): Bura3HandResult {
  const points = state.captured.map(sumPoints);
  return {
    handNumber: state.handNumber,
    winner: r.winner,
    reason: r.reason,
    claimer: r.claimer ?? null,
    claimedPoints: r.claimer !== undefined ? points[r.claimer]! : null,
    points,
    revealed: { 0: [...state.captured[0]!], 1: [...state.captured[1]!] },
    hidden: { 0: [...state.hidden[0]!], 1: [...state.hidden[1]!] },
    shown: r.shown ?? null,
    value: r.value,
  };
}

function endMatch(state: Bura3State, winner: number, reason: Bura3MatchReason, events: PublicEvent[], by?: number): void {
  state.phase = "over";
  state.trick = null;
  state.offer = null;
  state.matchEnd = by === undefined ? { winner, reason } : { winner, reason, by };
  events.push({ type: "match_end", winner, reason });
}

/** End the hand: its winner scores the current value; the match ends at the target. */
function endHand(
  state: Bura3State,
  ctx: EngineContext,
  events: PublicEvent[],
  r: { winner: number | null; reason: Bura3EndReason; claimer?: number; shown?: Card[] },
): void {
  const award = r.winner === null ? 0 : state.value;
  if (r.winner !== null) state.scores[r.winner]! += award;
  state.lastHand = handResult(state, { ...r, value: award });
  events.push({ type: "hand_end", ...state.lastHand });
  state.trick = null;
  state.offer = null;
  if (r.winner !== null && state.scores[r.winner]! >= state.config.targetPoints) {
    endMatch(state, r.winner, "target", events);
    return;
  }
  startHand(state, ctx, events);
}

/** Refill both hands to three, trick winner first, sharing a short stock equally (trump card last). */
function refill(state: Bura3State, winner: number): void {
  const need = HAND - state.hands[winner]!.length;
  const each = Math.min(need, Math.floor(state.stock.length / PLAYERS));
  for (let k = 0; k < each; k++) for (const s of [winner, other(winner)]) state.hands[s]!.push(state.stock.pop()!);
}

function finishByPoints(state: Bura3State, ctx: EngineContext, events: PublicEvent[]): void {
  const [a, b] = state.captured.map(sumPoints) as [number, number];
  const winner = a > b ? 0 : b > a ? 1 : null;
  endHand(state, ctx, events, { winner, reason: winner === null ? "draw" : "points" });
}

/** After the post-trick var window: refill, then lead or end the hand on points. */
function afterVarWindow(state: Bura3State, ctx: EngineContext, events: PublicEvent[]): void {
  const winner = state.leader;
  refill(state, winner);
  if (state.hands[winner]!.length === 0) {
    finishByPoints(state, ctx, events);
    return;
  }
  state.phase = "lead";
  checkRoyalBura(state, events);
}

function resolveTrick(state: Bura3State, _ctx: EngineContext, events: PublicEvent[]): void {
  const trick = state.trick!;
  const winner = trick.bestSeat;
  const cards = trickCards(trick);
  // Cards the loser did not beat with were surrendered face down: nobody sees them.
  const hidden = trick.plays.filter((p) => p.seat !== winner).flatMap((p) => p.cards.filter((c) => !(p.faceUp ?? []).includes(c)));
  state.captured[winner]!.push(...cards);
  state.hidden[winner]!.push(...hidden);
  state.known[winner]!.push(...seenByWinner(trick, winner, true));
  state.tricksWon[winner]! += 1;
  events.push({ type: "trick_won", seat: winner, cards: cards.length, hidden: hidden.length });
  state.lastTrick = { plays: deepClone(trick.plays), winner };
  state.trick = null;
  state.leader = winner;
  // Var window: declare immediately after taking the trick, before drawing from the stock.
  state.phase = "var";
}

// ---------------------------------------------------------------------------------------------
// Turn rules
// ---------------------------------------------------------------------------------------------

function currentActor(state: Bura3State): number | null {
  switch (state.phase) {
    case "over":
      return null;
    case "color":
      return state.chooser;
    case "offer":
      return state.offer?.responder ?? null;
    case "respond":
      return state.trick?.pending[0] ?? null;
    case "var":
      return state.leader; // trick winner is timed; either seat may still declare var
    default:
      return state.leader;
  }
}

const inPlay = (state: Bura3State) => state.phase === "lead" || state.phase === "respond";

/** Bura may be shown at any time of the play, also out of turn and while an offer / var window is pending. */
const canShowBura = (state: Bura3State, seat: number) => (inPlay(state) || state.phase === "offer" || state.phase === "var") && hasBura(state, seat);

/** "Var" is declared in the post-trick window, before refill — either seat may call it. */
const canVar = (state: Bura3State, seat: number) => state.phase === "var" && (seat === 0 || seat === 1);

/** Calls (Party Davi only, never in the Crawford hand): own turn, next level, the accepting side calls next. */
function canOffer(state: Bura3State, seat: number): boolean {
  if (state.config.gameType !== "partyDavi" || state.crawford) return false;
  if (state.value >= MAX_VALUE) return false;
  if (!inPlay(state) || currentActor(state) !== seat) return false;
  return state.offerRight === null || state.offerRight === seat;
}

/** A pending call may be answered with the next level while shashi has not been reached. */
const canCounter = (state: Bura3State) => state.phase === "offer" && state.offer !== null && state.offer.to < MAX_VALUE;

/**
 * Malutka cards for the answering player, or null: "outOfTurn" mode only, all three cards of one
 * suit (three trumps are a bura) over a one- or two-card lead. Any suit — they need not beat it.
 * In "byTurn" mode a malutka is just an ordinary three-card lead on the holder's own turn.
 */
export function bura3MalutkaFor(state: Pick<Bura3State, "phase" | "trick" | "hands" | "trump" | "config">, seat: number): Card[] | null {
  if (state.config.malutkaMode !== "outOfTurn" || state.trump === null) return null;
  const trick = state.trick;
  if (state.phase !== "respond" || !trick || trick.pending[0] !== seat || trick.count >= HAND) return null;
  if (playedBy(trick, seat).length > 0) return null;
  const hand = state.hands[seat]!;
  return isMalutkaHand(hand, HAND, state.trump) ? [...hand] : null;
}

function legal(state: Bura3State, seat: number): Bura3Action[] {
  const out: Bura3Action[] = [];
  if (state.phase === "over") return out;
  if (state.phase === "color") return seat === state.chooser ? [{ type: "color", color: "red" }, { type: "color", color: "black" }] : [];
  if (canShowBura(state, seat)) out.push({ type: "bura" });
  if (state.phase === "offer") {
    if (state.offer?.responder === seat) {
      out.push({ type: "accept" });
      if (canCounter(state)) out.push({ type: "counter" });
      out.push({ type: "refuse" });
    }
    return out;
  }
  if (state.phase === "var") {
    if (canVar(state, seat)) out.push({ type: "var" });
    // Trick winner declines the window → refill and continue.
    if (seat === state.leader) out.push({ type: "pass" });
    return out;
  }
  if (currentActor(state) !== seat) return out;
  if (canOffer(state, seat)) out.push({ type: "offer" });
  const hand = state.hands[seat]!;
  if (state.phase === "lead") {
    for (const cards of leadOptions(hand, Math.min(MAX_LEAD, state.hands[other(seat)]!.length))) out.push({ type: "lead", cards });
    return out;
  }
  const trick = state.trick!;
  const mal = bura3MalutkaFor(state, seat);
  if (mal) out.push({ type: "malutka", cards: mal });
  for (const o of combos(hand, owedBy(trick, seat, hand.length))) {
    if (answerBeats(trick, seat, o, state.trump!)) out.push({ type: "beat", cards: o });
    out.push({ type: "discard", cards: o });
  }
  return out;
}

function holds(hand: readonly Card[], cards: readonly Card[]): boolean {
  if (new Set(cards).size !== cards.length) return false;
  return cards.every((c) => hand.includes(c));
}

/**
 * Games saved by the previous engine ("raise" phase, or a legacy "var" phase without `hidden`)
 * continue under the current rules. A modern post-trick `phase: "var"` (with `hidden` + `matchEnd`)
 * is kept as-is.
 */
function normalize(state: Bura3State): Bura3State {
  const s = state as Bura3State & { phase: string; raise?: { by: number; to: number; responder: number; resume: "lead" | "respond" } | null; lastRaiser?: number | null };
  if (s.hidden !== undefined && (s.phase as string) !== "raise" && s.matchEnd !== undefined) return state;
  const n = deepClone(s);
  n.config = bura3ConfigSchema.parse(n.config);
  n.hidden ??= n.captured.map((pile, i) => pile.filter((c) => !(n.known[i] ?? []).includes(c)));
  n.value ??= 1;
  n.offerRight ??= n.lastRaiser === undefined || n.lastRaiser === null ? null : other(n.lastRaiser);
  n.offer ??= null;
  n.chooser ??= null;
  n.colorPick ??= null;
  n.matchEnd ??= null;
  if ((n.phase as string) === "raise" && n.raise) n.offer = { by: n.raise.by, to: n.raise.to, responder: n.raise.responder, resume: n.raise.resume };
  if ((n.phase as string) === "raise") n.phase = n.offer ? "offer" : "lead";
  // Legacy mid-hand "var" (no hidden piles): skip the old window and refill.
  if ((n.phase as string) === "var") {
    refill(n, n.leader);
    n.phase = "lead";
  }
  delete n.raise;
  delete n.lastRaiser;
  delete (n as { dealer?: number }).dealer;
  return n;
}

// ---------------------------------------------------------------------------------------------
// Engine
// ---------------------------------------------------------------------------------------------

function redact(plays: Trick["plays"]): ViewPlay[] {
  // Face-down cards are hidden from every view, the thrower's included: on the felt they are backs.
  return plays.map((p) => ({ seat: p.seat, faceUp: p.faceUp ? [...p.faceUp] : null, count: p.cards.length }));
}

function applyAction(state: Bura3State, seat: number, action: Bura3Action, ctx: EngineContext): ApplyResult<Bura3State> {
  if (state.phase === "over") return fail("match_over");
  if (seat !== 0 && seat !== 1) return fail("not_your_turn");
  const next = deepClone(state);
  const events: PublicEvent[] = [];
  const done = (): ApplyResult<Bura3State> => ({ ok: true, state: next, events });

  if (action.type === "color") {
    if (next.phase !== "color") return fail("color_not_available");
    if (seat !== next.chooser) return fail("not_your_turn");
    resolveColor(next, action.color ?? null, ctx, events);
    return done();
  }
  if (next.phase === "color") return fail("color_pending");

  if (action.type === "bura") {
    if (!canShowBura(next, seat)) return fail(hasBura(next, seat) ? "bura_not_available" : "no_bura");
    const shown = [...next.hands[seat]!];
    events.push({ type: "bura", seat, cards: shown });
    endHand(next, ctx, events, { winner: seat, reason: "bura", shown });
    return done();
  }

  if (action.type === "accept" || action.type === "counter" || action.type === "refuse") {
    const o = next.offer;
    if (next.phase !== "offer" || !o) return fail("no_offer");
    if (seat !== o.responder) return fail("not_your_turn");
    if (action.type === "accept") {
      next.value = o.to;
      next.offerRight = seat;
      next.phase = o.resume;
      next.offer = null;
      events.push({ type: "davi_accept", seat, value: next.value });
    } else if (action.type === "counter") {
      if (!canCounter(next)) return fail("max_value");
      // Countering takes the call (its value now stands) and calls the next level back.
      next.value = o.to;
      next.offer = { by: seat, to: o.to + 1, responder: o.by, resume: o.resume };
      events.push({ type: "davi_counter", seat, to: next.offer.to });
    } else {
      // Surrender: the caller wins the hand at the value from before the latest call.
      events.push({ type: "davi_refuse", seat, value: next.value });
      endHand(next, ctx, events, { winner: o.by, reason: "surrender", claimer: seat });
    }
    return done();
  }
  if (next.phase === "offer") return fail("offer_pending");

  if (action.type === "offer") {
    if (next.config.gameType !== "partyDavi") return fail("normal_game");
    if (next.crawford) return fail("crawford_hand");
    if (!canOffer(next, seat)) return fail("cannot_offer");
    next.offer = { by: seat, to: next.value + 1, responder: other(seat), resume: next.phase as "lead" | "respond" };
    next.phase = "offer";
    events.push({ type: "davi_offer", seat, to: next.offer.to });
    return done();
  }

  if (action.type === "var") {
    if (!canVar(next, seat)) return fail("var_not_available");
    // The server counts the whole pile, face-down cards included.
    const points = sumPoints(next.captured[seat]!);
    const success = points >= VAR_POINTS;
    events.push({ type: "var", seat, points, success });
    endHand(next, ctx, events, { winner: success ? seat : other(seat), reason: success ? "var" : "false_var", claimer: seat });
    return done();
  }

  if (action.type === "pass") {
    if (next.phase !== "var") return fail("not_your_turn");
    if (seat !== next.leader) return fail("not_your_turn");
    events.push({ type: "pass", seat });
    afterVarWindow(next, ctx, events);
    return done();
  }

  const hand = next.hands[seat]!;
  if (action.type === "lead") {
    if (next.phase !== "lead" || seat !== next.leader) return fail("not_your_turn");
    if (!holds(hand, action.cards)) return fail("card_not_in_hand");
    if (!isValidLead(action.cards, Math.min(MAX_LEAD, next.hands[other(seat)]!.length))) return fail("lead_must_be_one_suit");
    next.hands[seat] = hand.filter((c) => !action.cards.includes(c));
    next.trick = {
      leader: seat,
      count: action.cards.length,
      plays: [{ seat, faceUp: [...action.cards], cards: [...action.cards] }],
      bestSeat: seat,
      best: [...action.cards],
      pending: [other(seat)],
    };
    next.phase = "respond";
    events.push({ type: "lead", seat, cards: [...action.cards] });
    return done();
  }

  const trick = next.trick;
  if (next.phase !== "respond" || !trick || trick.pending[0] !== seat) return fail("not_your_turn");

  if (action.type === "malutka") {
    const mal = bura3MalutkaFor(next, seat);
    if (!mal) return fail(next.config.malutkaMode === "byTurn" ? "malutka_by_turn" : "no_malutka");
    if (!holds(mal, action.cards)) return fail("no_malutka");
    next.hands[seat] = [];
    trick.plays.push({ seat, faceUp: [...action.cards], cards: [...action.cards] });
    trick.best = [...action.cards];
    trick.bestSeat = seat;
    trick.count = HAND;
    // The leader answers: the led cards plus enough to make three.
    trick.pending = owedBy(trick, trick.leader, next.hands[trick.leader]!.length) > 0 ? [trick.leader] : [];
    events.push({ type: "malutka", seat, cards: [...action.cards] });
    if (trick.pending.length === 0) resolveTrick(next, ctx, events);
    return done();
  }

  // beat / discard
  if (action.cards.length !== owedBy(trick, seat, hand.length)) return fail("wrong_card_count");
  if (!holds(hand, action.cards)) return fail("card_not_in_hand");
  if (action.type === "beat" && !answerBeats(trick, seat, action.cards, next.trump!)) return fail("does_not_beat");
  next.hands[seat] = hand.filter((c) => !action.cards.includes(c));
  addAnswer(trick, seat, action.cards, action.type === "beat", true);
  trick.pending.shift();
  events.push(action.type === "beat" ? { type: "beat", seat, cards: [...action.cards], count: action.cards.length } : { type: "discard", seat, count: action.cards.length });
  if (trick.pending.length === 0) resolveTrick(next, ctx, events);
  return done();
}

export const bura3Engine: GameEngine<Bura3State, Bura3Action, Bura3Config, Bura3View> = {
  type: "bura3",
  configSchema: bura3ConfigSchema as unknown as z.ZodType<Bura3Config>,
  actionSchema: bura3ActionSchema,
  seatLimits: () => ({ min: PLAYERS, max: PLAYERS }),

  create(config, players, ctx) {
    if (players !== PLAYERS) throw new Error("Three-card Bura is played one against one");
    const state: Bura3State = {
      config,
      players,
      hands: [[], []],
      stock: [],
      trumpCard: null,
      trump: null,
      captured: [[], []],
      known: [[], []],
      hidden: [[], []],
      tricksWon: [0, 0],
      leader: 0,
      chooser: null,
      colorPick: null,
      phase: "color",
      trick: null,
      value: 1,
      offer: null,
      offerRight: null,
      lastTrick: null,
      scores: [0, 0],
      handNumber: 0,
      lastHand: null,
      matchEnd: null,
    };
    startHand(state, ctx, []);
    return state;
  },

  /**
   * The player on turn first (the room times them); a player holding a bura is also accepted, so
   * it can be shown out of turn.
   */
  actors(raw) {
    const state = normalize(raw);
    const a = currentActor(state);
    if (a === null) return [];
    const out = [a];
    for (let s = 0; s < PLAYERS; s++) {
      if (s === a) continue;
      if (canShowBura(state, s) || canVar(state, s)) out.push(s);
    }
    return out;
  },

  legalActions: (state, seat) => legal(normalize(state), seat),

  apply: (state, seat, action, ctx) => applyAction(normalize(state), seat, action, ctx),

  view(raw, seat) {
    const state = normalize(raw);
    const you =
      seat === null
        ? null
        : {
            seat,
            hand: [...state.hands[seat]!],
            knownPoints: state.config.memoryAid ? sumPoints(state.known[seat]!) : null,
            hiddenInPile: state.hidden[seat]!.length,
            canOffer: canOffer(state, seat),
            canVar: canVar(state, seat),
            canBura: canShowBura(state, seat),
            malutka: bura3MalutkaFor(state, seat),
          };
    return {
      phase: state.phase,
      handNumber: state.handNumber,
      trumpCard: state.trumpCard,
      trump: state.trump,
      stockCount: state.stock.length,
      leader: state.leader,
      toAct: currentActor(state),
      chooser: state.chooser,
      colorPick: state.colorPick ? { ...state.colorPick } : null,
      scores: [...state.scores],
      targetPoints: state.config.targetPoints,
      gameType: state.config.gameType,
      malutkaMode: state.config.malutkaMode,
      royalBura: state.config.royalBura,
      clock: clockFor(state.config),
      value: state.value,
      offer: state.offer ? { by: state.offer.by, to: state.offer.to, responder: state.offer.responder } : null,
      offerRight: state.offerRight,
      crawford: state.crawford ?? false,
      players: state.hands.map((h, i) => ({
        seat: i,
        handCount: h.length,
        capturedCount: state.captured[i]!.length,
        hiddenCount: state.hidden[i]!.length,
        tricksWon: state.tricksWon[i]!,
      })),
      trick: state.trick ? { leader: state.trick.leader, count: state.trick.count, bestSeat: state.trick.bestSeat, plays: redact(state.trick.plays) } : null,
      lastTrick: state.lastTrick ? { winner: state.lastTrick.winner, plays: redact(state.lastTrick.plays) } : null,
      you,
      lastHand: state.lastHand ? deepClone(state.lastHand) : null,
      matchEnd: state.matchEnd ? { ...state.matchEnd } : null,
    };
  },

  botView(raw, seat) {
    // A bot knows exactly the face-up cards that went into its own pile — never the hidden ones.
    const state = normalize(raw);
    const v = bura3Engine.view(state, seat);
    if (v.you) v.you.knownPoints = sumPoints(state.known[seat]!);
    return v;
  },

  isOver: (state) => state.phase === "over",

  outcome(raw) {
    const state = normalize(raw);
    if (state.matchEnd) return { placements: state.scores.map((_, s) => (s === state.matchEnd!.winner ? 1 : 2)), scores: [...state.scores] };
    return { placements: placementsFromScores(state.scores), scores: [...state.scores] };
  },

  clock: (config) => clockFor(config),

  forfeit(raw, seat, ctx) {
    const state = normalize(raw);
    if (state.phase === "over") return fail("match_over");
    const next = deepClone(state);
    const events: PublicEvent[] = [];
    // No colour called in time: the engine draws the starter (rules §1) — not a loss.
    if (next.phase === "color") resolveColor(next, null, ctx, events);
    else {
      events.push({ type: "timeout", seat });
      endMatch(next, other(seat), "timeout", events);
    }
    return { ok: true, state: next, events };
  },

  timeoutAction(raw, seat, ctx) {
    const state = normalize(raw);
    if (state.phase === "color") return { type: "color" };
    if (state.phase === "offer") return { type: "accept" }; // a timeout never surrenders the hand
    if (state.phase === "var") {
      // Auto-var only when the pile clearly clears 31; otherwise continue (refill).
      if (canVar(state, seat) && sumPoints(state.captured[seat]!) >= VAR_POINTS) return { type: "var" };
      return { type: "pass" };
    }
    if (canShowBura(state, seat)) return { type: "bura" };
    if (state.phase === "respond" && state.trick) {
      const hand = state.hands[seat]!;
      return { type: "discard", cards: cheapestDiscard(hand, owedBy(state.trick, seat, hand.length), state.trump!) };
    }
    const options = legal(state, seat).filter((o) => o.type === "lead");
    const singles = options.filter((o) => o.type === "lead" && o.cards.length === 1) as Array<Extract<Bura3Action, { type: "lead" }>>;
    if (singles.length) return singles.sort((a, b) => sumPoints(a.cards) - sumPoints(b.cards))[0]!;
    return pick(options, ctx.rng);
  },

  bot({ view, legal: options, difficulty, rng }) {
    const you = view.you!;
    if (options.length === 1) return options[0]!;
    if (options.some((o) => o.type === "bura")) return { type: "bura" };
    if (view.phase === "color") return { type: "color", color: rng.int(2) === 0 ? "red" : "black" };
    if (view.phase === "offer") {
      // Counter with a strong hand, surrender a hopeless high-value call, otherwise accept.
      const tr = you.hand.filter((c) => suitOf(c) === view.trump).length;
      const power = tr + you.hand.filter((c) => c[0] === "A" || c[0] === "T").length * 0.5;
      if (difficulty !== "easy" && options.some((o) => o.type === "counter") && power >= (difficulty === "hard" ? 2.5 : 3)) return { type: "counter" };
      if (difficulty === "hard" && view.offer && view.offer.to >= 4 && power < 0.5 && (you.knownPoints ?? 0) < 15) return { type: "refuse" };
      return { type: "accept" };
    }
    if (view.phase === "var") {
      if (you.canVar) {
        const known = you.knownPoints ?? 0;
        const estimate = difficulty === "easy" ? known + rng.int(9) - 4 : known;
        if (estimate >= VAR_POINTS) return { type: "var" };
      }
      return options.find((o) => o.type === "pass") ?? options[0]!;
    }
    const trump = view.trump!;
    if (you.canVar) {
      const known = you.knownPoints ?? 0;
      const estimate = difficulty === "easy" ? known + rng.int(9) - 4 : known;
      if (estimate >= VAR_POINTS) return { type: "var" };
    }
    const strength = you.hand.filter((c) => suitOf(c) === trump).length + you.hand.filter((c) => c[0] === "A" || c[0] === "T").length * 0.5;
    if (difficulty !== "easy" && you.canOffer && strength >= (difficulty === "hard" ? 2.5 : 3) && view.value < 3) return { type: "offer" };
    if (difficulty !== "easy" && you.malutka) return { type: "malutka", cards: you.malutka };
    if (view.phase === "respond" && view.trick) {
      const mine = view.trick.plays.find((p) => p.seat === you.seat)?.count ?? 0;
      if (mine > 0) {
        // Answering a malutka with the led cards already down: beat it if the rules allow.
        const beats = options.filter((o): o is Extract<Bura3Action, { type: "beat" }> => o.type === "beat");
        if (beats.length) return beats.sort((a, b) => sumPoints(a.cards) - sumPoints(b.cards))[0]!;
        return { type: "discard", cards: cheapestDiscard(you.hand, Math.min(view.trick.count - mine, you.hand.length), trump) };
      }
      const best = view.trick.plays.find((p) => p.seat === view.trick!.bestSeat)?.faceUp ?? [];
      const atStake = view.trick.plays.reduce((s, p) => s + (p.faceUp ? sumPoints(p.faceUp) : 0), 0);
      const beat = cheapestBeat(you.hand, best, trump);
      if (beat) {
        const spendsTrump = beat.some((c) => suitOf(c) === trump);
        const worth = atStake + sumPoints(beat);
        const threshold = difficulty === "easy" ? rng.int(15) : spendsTrump ? 10 : 0;
        if (worth >= threshold) return { type: "beat", cards: beat };
      }
      return { type: "discard", cards: cheapestDiscard(you.hand, view.trick.count, trump) };
    }
    // Leading.
    const leads = options.filter((o): o is Extract<Bura3Action, { type: "lead" }> => o.type === "lead");
    if (!leads.length) return options.find((o) => o.type !== "var") ?? options[0]!;
    if (difficulty === "easy") return pick(leads, rng);
    const nonTrump = leads.filter((o) => o.cards.every((c) => suitOf(c) !== trump));
    // Strong multi-card leads of high cards grab points; otherwise lead a low single.
    const strong = nonTrump.filter((o) => o.cards.length > 1 && o.cards.every((c) => cardPoints(c) >= 10));
    if (strong.length && difficulty === "hard") return strong.sort((a, b) => b.cards.length - a.cards.length)[0]!;
    const pool = nonTrump.length ? nonTrump : leads;
    return pool.slice().sort((a, b) => a.cards.length - b.cards.length || sumPoints(a.cards) - sumPoints(b.cards))[0]!;
  },

  stage: (state) =>
    state.phase === "over"
      ? "finished"
      : state.phase === "color"
        ? `hand ${state.handNumber} · colour call`
        : state.phase === "var"
          ? `hand ${state.handNumber} · var window · ${state.stock.length} in stock`
          : `hand ${state.handNumber} · x${state.value ?? 1}${state.crawford ? " · crawford" : ""} · ${state.stock.length} in stock`,
};
