/**
 * Phurti (ფურთი) — a Georgian fishing card game for two players or two teams of two.
 *  - standard 52-card deck, no jokers; 4 or 2 players (partners sit opposite: seats 0+2 v 1+3);
 *  - each deal: 4 cards to every player and 4 face up on the table; a jack among the four table
 *    cards goes back into the deck (which is reshuffled) and is replaced until no jack is left;
 *  - on a turn a player plays one card and may capture with it (capturing is optional):
 *      · 2–10 and aces (= 1) take one or more independent, disjoint combinations of table number
 *        cards / aces, each combination plus the played card totalling exactly 11; no two of the
 *        combinations may be made of the same ranks (a 2 takes one 9, never every 9 on the table);
 *      · a queen takes exactly one queen, a king exactly one king; face cards never count in sums;
 *      · a jack ("phurti") always takes numbers, aces and other jacks, and kings and queens in
 *        pairs: the largest even number of queens and of kings (3 queens → 2, one stays; 4 → all
 *        4). With nothing it could take, the jack stays on the table (always takes what it can —
 *        not optional);
 *    a card that captures nothing stays face up on the table;
 *  - when all hands are empty, 4 more cards each (no new table cards) until the deck is used up;
 *    after the last card the side that made the last capture takes what is left on the table;
 *  - per deal (up to 5): most cards 2 (at least 27), most clubs 1 (at least 7), 10♦ 1, 2♣ 1;
 *    match to 11 (or 21); a tie at or over the target plays another deal.
 * Source: game-rulesPrompt.md "Phurti — Complete Game Rules"; see docs/games/rules/phurti.md.
 */
import { z } from "zod";
import { DECK_52, rankOf, suitOf, type Card } from "../../core/cards";
import { deepClone, fail, nextSeat, oppositeTeams, placementsFromScores, type EngineContext, type GameEngine, type PublicEvent } from "../../core/engine";
import { pick, shuffle, type Rng } from "../../core/rng";

export const phurtiConfigSchema = z.strictObject({
  targetPoints: z.union([z.literal(11), z.literal(21)]).default(11),
});
export type PhurtiConfig = z.infer<typeof phurtiConfigSchema>;

const cardSchema = z.enum(DECK_52 as unknown as [string, ...string[]]);
export const phurtiActionSchema = z.strictObject({
  type: z.literal("play"),
  card: cardSchema,
  /**
   * Number cards: the independent 11-combinations taken from the table (absent or empty = place
   * the card on the table). Queen / king: one group holding the single same-rank card. A jack
   * takes everything it may automatically and sends no groups.
   */
  captures: z.array(z.array(cardSchema).max(10)).max(20).optional(),
});
export type PhurtiAction = z.infer<typeof phurtiActionSchema>;

/** Cards dealt to each player per round of dealing, and face-up cards on the table at the start. */
export const HAND_SIZE = 4;
export const TABLE_SIZE = 4;
/** Sum every number-card capture must make together with the played card. */
export const CAPTURE_SUM = 11;
/** "Most cards" scores only from this many captured cards (26–26 gives nobody the points). */
export const MOST_CARDS_MIN = 27;
export const MOST_CARDS_POINTS = 2;
/** "Most clubs" scores only from this many captured clubs. */
export const MOST_CLUBS_MIN = 7;
export const TEN_OF_DIAMONDS = "TD";
export const TWO_OF_CLUBS = "2C";
/**
 * Ambiguity (spec silent): when nobody captured anything in a whole deal, the cards left on the
 * table stay unclaimed (counted for nobody).
 */
export const UNCLAIMED_WHEN_NO_CAPTURE = true;
/** Ambiguity: legalActions lists at most this many capture choices per card (apply accepts any valid one). */
const MAX_OPTIONS_PER_CARD = 24;

export type PlayKind = "place" | "sum" | "pair" | "sweep";

export interface PhurtiPlay {
  seat: number;
  card: Card;
  kind: PlayKind;
  /** Table cards taken (the played card is not included). */
  groups: Card[][];
}

export interface PileSummary {
  cards: number;
  clubs: number;
  tenDiamonds: boolean;
  twoClubs: boolean;
}

export interface DealResult {
  deal: number;
  /** Per side: captured cards, captured clubs. */
  cards: number[];
  clubs: number[];
  /** Side that holds the card, or null. */
  tenDiamonds: number | null;
  twoClubs: number | null;
  /** Points per side for each category. */
  points: { cards: number[]; clubs: number[]; tenDiamonds: number[]; twoClubs: number[] };
  total: number[];
  /** Cards left on the table at the end and the side that took them (last capture), or null when unclaimed. */
  remainder: { side: number | null; cards: Card[] };
  /** Match score per side after this deal. */
  scores: number[];
}

export interface PhurtiState {
  config: PhurtiConfig;
  players: number;
  /** Side (scoring unit) per seat: the seat itself for two players, seat % 2 for teams. */
  sideOf: number[];
  dealer: number;
  deal: number;
  phase: "play" | "over";
  deck: Card[];
  hands: Card[][];
  table: Card[];
  /** Captured cards per side for the current deal. */
  piles: Card[][];
  toAct: number;
  lastCapture: { seat: number; side: number } | null;
  lastPlay: PhurtiPlay | null;
  scores: number[];
  lastDeal: DealResult | null;
}

export interface PhurtiView {
  phase: PhurtiState["phase"];
  players: number;
  /** Team per seat for four players (0+2 v 1+3), null for a duel. */
  teams: number[] | null;
  sideOf: number[];
  dealer: number;
  deal: number;
  toAct: number | null;
  table: Card[];
  deckCount: number;
  handCounts: number[];
  /** Public summary of each side's captured pile (every capture is seen by everybody). */
  piles: PileSummary[];
  scores: number[];
  targetPoints: number;
  lastCapture: PhurtiState["lastCapture"];
  lastPlay: PhurtiPlay | null;
  lastDeal: DealResult | null;
  you: { seat: number; side: number; hand: Card[] } | null;
}

const SIDES = 2;

// ───────────────────────────── card helpers ─────────────────────────────

export const isFace = (c: Card) => {
  const r = rankOf(c);
  return r === "J" || r === "Q" || r === "K";
};
export const isJack = (c: Card) => rankOf(c) === "J";
/** Capture value of a number card or ace (A = 1, T = 10); null for face cards. */
export function captureValue(c: Card): number | null {
  const r = rankOf(c);
  if (r === "A") return 1;
  if (r === "T") return 10;
  if (r === "J" || r === "Q" || r === "K") return null;
  return Number(r);
}
/**
 * Table cards a jack (phurti) takes.
 * - Always: number cards, aces, and other jacks already on the table.
 * - Queens and kings in pairs: the largest even number of each (owner's ruling, 2026-12):
 *   2 queens → 2, 3 → 2 (one stays), 4 → 4. Kings the same, counted apart from the queens. With
 *   an odd count the queen (king) placed last on the table stays.
 * Empty table → nothing (jack is placed).
 */
export function jackTakes(table: readonly Card[]): Card[] {
  const pairs = (r: string) => {
    const same = table.filter((c) => rankOf(c) === r);
    return same.slice(0, same.length - (same.length % 2));
  };
  const faces = new Set([...pairs("Q"), ...pairs("K")]);
  return table.filter((c) => (rankOf(c) !== "Q" && rankOf(c) !== "K") || faces.has(c));
}

/** Every subset of table number cards whose values make `need` (a combination for one capture). */
export function sumCombinations(table: readonly Card[], need: number): Card[][] {
  const nums = table.filter((c) => captureValue(c) !== null).sort((a, b) => captureValue(b)! - captureValue(a)!);
  const out: Card[][] = [];
  const cur: Card[] = [];
  const walk = (i: number, left: number) => {
    if (left === 0) {
      out.push(cur.slice());
      return;
    }
    for (let j = i; j < nums.length; j++) {
      const v = captureValue(nums[j]!)!;
      if (v > left) continue;
      cur.push(nums[j]!);
      walk(j + 1, left - v);
      cur.pop();
    }
  };
  if (need >= 1) walk(0, need);
  return out;
}

/**
 * The ranks a combination is made of (by capture value, order-free): "9", "5+4", "1+10"… Two
 * combinations with the same key are alternatives for one capture — a 2 facing three 9s may take
 * one of them, not all three — so one play never holds two groups with the same key.
 */
export function comboKey(group: readonly Card[]): string {
  return group
    .map((c) => captureValue(c) ?? 0)
    .sort((a, b) => a - b)
    .join("+");
}

/** Tie-break among captures of the same size: the scoring cards (10♦, 2♣, clubs) first. */
function packingValue(p: readonly (readonly Card[])[]): number {
  return p.flat().reduce((s, c) => s + (c === TEN_OF_DIAMONDS || c === TWO_OF_CLUBS ? 10 : 0) + (suitOf(c) === "C" ? 1 : 0), 0);
}
const packingKey = (p: readonly (readonly Card[])[]) => p.flat().slice().sort().join(",");

/**
 * Maximal sets of disjoint combinations (bounded). Each set holds at most one combination per
 * rank pattern (`comboKey`). Order: most cards taken first, then the more valuable capture
 * (`packingValue`), then card order — deterministic, so every client ranks the same table alike.
 */
function maximalPackings(groups: Card[][], limit: number): Card[][][] {
  const sorted = groups.slice().sort((a, b) => b.length - a.length);
  const out: Card[][][] = [];
  const seen = new Set<string>();
  const chosen: Card[][] = [];
  const used = new Set<Card>();
  const keys = new Set<string>();
  let budget = 4000;
  const addable = (g: Card[]) => g.every((c) => !used.has(c)) && !keys.has(comboKey(g));
  const walk = (start: number) => {
    if (out.length >= limit || budget-- <= 0) return;
    let extended = false;
    for (let i = start; i < sorted.length; i++) {
      const g = sorted[i]!;
      if (!addable(g)) continue;
      extended = true;
      chosen.push(g);
      g.forEach((c) => used.add(c));
      keys.add(comboKey(g));
      walk(i + 1);
      keys.delete(comboKey(g));
      g.forEach((c) => used.delete(c));
      chosen.pop();
      if (out.length >= limit) return;
    }
    if (!extended && chosen.length > 0 && sorted.every((g) => !addable(g))) {
      const key = chosen
        .map((g) => g.slice().sort().join(","))
        .sort()
        .join("|");
      if (!seen.has(key)) {
        seen.add(key);
        out.push(chosen.map((g) => g.slice()));
      }
    }
  };
  walk(0);
  return out.sort((a, b) => b.flat().length - a.flat().length || packingValue(b) - packingValue(a) || (packingKey(a) < packingKey(b) ? -1 : packingKey(a) > packingKey(b) ? 1 : 0));
}

// ───────────────────────────── validation ─────────────────────────────

type Resolved = { ok: true; kind: PlayKind; groups: Card[][] } | { ok: false; error: string };

/** Checks a play against the table: what it captures, or the error code. */
export function resolvePlay(table: readonly Card[], card: Card, captures: readonly (readonly Card[])[] | undefined): Resolved {
  const groups = (captures ?? []).map((g) => g.slice());
  if (isJack(card)) {
    if (groups.length > 0) return { ok: false, error: "jack_takes_all" };
    const taken = jackTakes(table);
    return taken.length ? { ok: true, kind: "sweep", groups: [taken] } : { ok: true, kind: "place", groups: [] };
  }
  if (groups.length === 0) return { ok: true, kind: "place", groups: [] };
  const flat = groups.flat();
  if (groups.some((g) => g.length === 0)) return { ok: false, error: "capture_empty_group" };
  if (new Set(flat).size !== flat.length) return { ok: false, error: "capture_overlap" };
  if (!flat.every((c) => table.includes(c))) return { ok: false, error: "capture_not_on_table" };
  const r = rankOf(card);
  if (r === "Q" || r === "K") {
    if (groups.length !== 1 || groups[0]!.length !== 1) return { ok: false, error: "face_takes_one" };
    if (rankOf(groups[0]![0]!) !== r) return { ok: false, error: "face_takes_same_rank" };
    return { ok: true, kind: "pair", groups };
  }
  const v = captureValue(card)!;
  for (const g of groups) {
    if (g.some((c) => captureValue(c) === null)) return { ok: false, error: "capture_face_card" };
    if (g.reduce((s, c) => s + captureValue(c)!, v) !== CAPTURE_SUM) return { ok: false, error: "capture_wrong_sum" };
  }
  // Identical combinations are alternatives: one played card takes only one of them.
  if (new Set(groups.map(comboKey)).size !== groups.length) return { ok: false, error: "capture_duplicate_combination" };
  return { ok: true, kind: "sum", groups };
}

/** Representative legal choices for one card: no capture, plus maximal sets of combinations. */
export function optionsFor(table: readonly Card[], card: Card): PhurtiAction[] {
  if (isJack(card)) return [{ type: "play", card }];
  const place: PhurtiAction = { type: "play", card };
  const r = rankOf(card);
  if (r === "Q" || r === "K") {
    return [place, ...table.filter((c) => rankOf(c) === r).map((c): PhurtiAction => ({ type: "play", card, captures: [[c]] }))];
  }
  const groups = sumCombinations(table, CAPTURE_SUM - captureValue(card)!);
  return [place, ...maximalPackings(groups, MAX_OPTIONS_PER_CARD).map((p): PhurtiAction => ({ type: "play", card, captures: p }))];
}

/**
 * The "Best" (საუკეთესო) capture for a number card, queen or king: exactly ONE combination
 * (owner's ruling, 2026-12) — never several alternatives merged into one play. Among every
 * combination the card could take: the most cards, then the more valuable (10♦, 2♣, clubs), then
 * card order, so every client picks the same one. Null when the card takes nothing. A jack needs
 * no choice (it always takes `jackTakes`). Taking several different combinations by hand stays
 * legal (`resolvePlay`).
 */
export function bestCapture(table: readonly Card[], card: Card): Card[][] | null {
  if (isJack(card)) return null;
  const r = rankOf(card);
  if (r === "Q" || r === "K") {
    const same = table.find((c) => rankOf(c) === r);
    return same ? [[same]] : null;
  }
  const groups = sumCombinations(table, CAPTURE_SUM - captureValue(card)!);
  const best = groups.map((g) => [g]).sort((a, b) => b[0]!.length - a[0]!.length || packingValue(b) - packingValue(a) || (packingKey(a) < packingKey(b) ? -1 : packingKey(a) > packingKey(b) ? 1 : 0))[0];
  return best ?? null;
}

// ───────────────────────────── scoring ─────────────────────────────

export function summarise(pile: readonly Card[]): PileSummary {
  return {
    cards: pile.length,
    clubs: pile.filter((c) => suitOf(c) === "C").length,
    tenDiamonds: pile.includes(TEN_OF_DIAMONDS),
    twoClubs: pile.includes(TWO_OF_CLUBS),
  };
}

/** Strictly most, and at least `min`; otherwise nobody. */
function bestSide(values: number[], min: number): number | null {
  const top = Math.max(...values);
  if (top < min || values.filter((v) => v === top).length > 1) return null;
  return values.indexOf(top);
}

/** Points of one finished deal per side (piles already include the table remainder). */
export function scoreDeal(piles: readonly (readonly Card[])[]): Omit<DealResult, "deal" | "remainder" | "scores"> {
  const sums = piles.map(summarise);
  const cards = sums.map((s) => s.cards);
  const clubs = sums.map((s) => s.clubs);
  const zero = () => piles.map(() => 0);
  const points = { cards: zero(), clubs: zero(), tenDiamonds: zero(), twoClubs: zero() };
  const mostCards = bestSide(cards, MOST_CARDS_MIN);
  if (mostCards !== null) points.cards[mostCards] = MOST_CARDS_POINTS;
  const mostClubs = bestSide(clubs, MOST_CLUBS_MIN);
  if (mostClubs !== null) points.clubs[mostClubs] = 1;
  const td = sums.findIndex((s) => s.tenDiamonds);
  const tc = sums.findIndex((s) => s.twoClubs);
  if (td >= 0) points.tenDiamonds[td] = 1;
  if (tc >= 0) points.twoClubs[tc] = 1;
  const total = piles.map((_, i) => points.cards[i]! + points.clubs[i]! + points.tenDiamonds[i]! + points.twoClubs[i]!);
  return { cards, clubs, tenDiamonds: td >= 0 ? td : null, twoClubs: tc >= 0 ? tc : null, points, total };
}

// ───────────────────────────── dealing ─────────────────────────────

/** Seats in dealing / playing order, starting with the player after the dealer. */
const order = (state: PhurtiState) => Array.from({ length: state.players }, (_, i) => (state.dealer + 1 + i) % state.players);

function dealHands(state: PhurtiState): void {
  for (let r = 0; r < HAND_SIZE; r++) for (const s of order(state)) state.hands[s]!.push(state.deck.pop()!);
}

/**
 * The four face-up table cards, drawn from the top (end) of the deck. A jack goes back into the
 * deck, which is reshuffled, and another card is drawn until four non-jacks lie on the table.
 */
export function layTable(deck: readonly Card[], rng: Rng): { table: Card[]; deck: Card[]; returned: number } {
  let rest = deck.slice();
  const table: Card[] = [];
  let returned = 0;
  while (table.length < TABLE_SIZE) {
    const c = rest.pop()!;
    if (isJack(c)) {
      rest = shuffle([...rest, c], rng);
      returned++;
      continue;
    }
    table.push(c);
  }
  return { table, deck: rest, returned };
}

function startDeal(state: PhurtiState, ctx: EngineContext, events: PublicEvent[]): void {
  state.deck = shuffle(DECK_52, ctx.rng);
  state.hands = Array.from({ length: state.players }, () => []);
  state.piles = Array.from({ length: SIDES }, () => []);
  state.table = [];
  state.lastCapture = null;
  state.lastPlay = null;
  dealHands(state);
  const laid = layTable(state.deck, ctx.rng);
  state.deck = laid.deck;
  state.table = laid.table;
  state.toAct = nextSeat(state.dealer, state.players);
  events.push({ type: "deal", deal: state.deal, dealer: state.dealer, table: [...state.table] });
}

function finishDeal(state: PhurtiState, ctx: EngineContext, events: PublicEvent[]): void {
  const left = state.table.slice();
  const taker = state.lastCapture?.side ?? null;
  if (taker !== null) state.piles[taker]!.push(...left);
  else if (!UNCLAIMED_WHEN_NO_CAPTURE && left.length) state.piles[0]!.push(...left);
  state.table = [];
  if (left.length) events.push({ type: "remainder", side: taker, by: state.lastCapture?.seat ?? null, cards: left });
  const result = scoreDeal(state.piles);
  for (let i = 0; i < SIDES; i++) state.scores[i]! += result.total[i]!;
  state.lastDeal = { deal: state.deal, ...result, remainder: { side: taker, cards: left }, scores: [...state.scores] };
  events.push({ type: "deal_end", ...deepClone(state.lastDeal) });
  const target = state.config.targetPoints;
  const top = Math.max(...state.scores);
  // A tie at or over the target plays another deal until one side leads.
  if (top >= target && state.scores.filter((s) => s === top).length === 1) {
    state.phase = "over";
    events.push({ type: "match_over", scores: [...state.scores] });
    return;
  }
  state.deal += 1;
  state.dealer = nextSeat(state.dealer, state.players);
  startDeal(state, ctx, events);
}

function legal(state: PhurtiState, seat: number): PhurtiAction[] {
  if (state.phase !== "play" || state.toAct !== seat) return [];
  const out: PhurtiAction[] = [];
  const seen = new Set<string>();
  for (const card of state.hands[seat]!) {
    if (seen.has(card)) continue;
    seen.add(card);
    out.push(...optionsFor(state.table, card));
  }
  return out;
}

// ───────────────────────────── bots ─────────────────────────────

function worth(c: Card, difficulty: "medium" | "hard"): number {
  let v = 1;
  if (c === TEN_OF_DIAMONDS || c === TWO_OF_CLUBS) v += difficulty === "hard" ? 6 : 3;
  if (difficulty === "hard") {
    if (suitOf(c) === "C") v += 0.7;
    if (isJack(c)) v += 0.8;
  }
  return v;
}

function scoreOption(view: PhurtiView, a: PhurtiAction, difficulty: "medium" | "hard"): number {
  const r = resolvePlay(view.table, a.card, a.captures);
  if (!r.ok) return -1e9;
  const handLeft = (view.you?.hand.length ?? 1) - 1;
  if (r.kind === "place") {
    let penalty = worth(a.card, difficulty);
    if (difficulty === "hard") {
      if (isFace(a.card) && !isJack(a.card)) penalty -= 0.4; // kings / queens are hard for the opponent to take
      if (isJack(a.card)) penalty += 3; // a wasted phurti
    }
    return -penalty;
  }
  const taken = r.groups.flat();
  let gain = taken.reduce((s, c) => s + worth(c, difficulty), worth(a.card, difficulty));
  if (difficulty === "hard") {
    if (view.table.length === taken.length) gain += 0.8; // a clean table leaves nothing to take
    // Keep the phurti for a richer table, unless the deal is ending.
    if (isJack(a.card) && handLeft > 0 && view.deckCount > 0) gain -= 4;
  }
  return gain;
}

// ───────────────────────────── engine ─────────────────────────────

export const phurtiEngine: GameEngine<PhurtiState, PhurtiAction, PhurtiConfig, PhurtiView> = {
  type: "phurti",
  configSchema: phurtiConfigSchema as unknown as z.ZodType<PhurtiConfig>,
  actionSchema: phurtiActionSchema,
  seatLimits: () => ({ min: 2, max: 4 }),
  teams: (_config, players) => (players === 4 ? oppositeTeams(players) : null),

  create(config, players, ctx) {
    if (players !== 2 && players !== 4) throw new Error("Phurti is played by two players or two teams of two");
    const state: PhurtiState = {
      config,
      players,
      sideOf: players === 4 ? oppositeTeams(4) : [0, 1],
      dealer: ctx.rng.int(players),
      deal: 1,
      phase: "play",
      deck: [],
      hands: [],
      table: [],
      piles: [],
      toAct: 0,
      lastCapture: null,
      lastPlay: null,
      scores: [0, 0],
      lastDeal: null,
    };
    startDeal(state, ctx, []);
    return state;
  },

  actors: (state) => (state.phase === "over" ? [] : [state.toAct]),
  legalActions: legal,

  apply(state, seat, action, ctx) {
    if (state.phase === "over") return fail("match_over");
    if (state.toAct !== seat) return fail("not_your_turn");
    if (!state.hands[seat]!.includes(action.card)) return fail("card_not_in_hand");
    const r = resolvePlay(state.table, action.card, action.captures);
    if (!r.ok) return fail(r.error);
    const next = deepClone(state);
    const events: PublicEvent[] = [];
    const hand = next.hands[seat]!;
    hand.splice(hand.indexOf(action.card), 1);
    const side = next.sideOf[seat]!;
    const taken = r.groups.flat();
    if (taken.length) {
      next.table = next.table.filter((c) => !taken.includes(c));
      next.piles[side]!.push(...taken, action.card);
      next.lastCapture = { seat, side };
    } else {
      next.table.push(action.card);
    }
    next.lastPlay = { seat, card: action.card, kind: r.kind, groups: deepClone(r.groups) };
    events.push({ type: "play", seat, card: action.card, kind: r.kind, groups: deepClone(r.groups) });
    next.toAct = nextSeat(seat, next.players);
    if (next.hands.every((h) => h.length === 0)) {
      if (next.deck.length > 0) {
        dealHands(next);
        events.push({ type: "redeal", deckCount: next.deck.length });
      } else {
        finishDeal(next, ctx, events);
      }
    }
    return { ok: true, state: next, events };
  },

  view(state, seat) {
    return {
      phase: state.phase,
      players: state.players,
      teams: state.players === 4 ? oppositeTeams(4) : null,
      sideOf: [...state.sideOf],
      dealer: state.dealer,
      deal: state.deal,
      toAct: state.phase === "over" ? null : state.toAct,
      table: [...state.table],
      deckCount: state.deck.length,
      handCounts: state.hands.map((h) => h.length),
      piles: state.piles.map(summarise),
      scores: [...state.scores],
      targetPoints: state.config.targetPoints,
      lastCapture: state.lastCapture ? { ...state.lastCapture } : null,
      lastPlay: state.lastPlay ? deepClone(state.lastPlay) : null,
      lastDeal: state.lastDeal ? deepClone(state.lastDeal) : null,
      you: seat === null ? null : { seat, side: state.sideOf[seat]!, hand: [...state.hands[seat]!] },
    };
  },

  isOver: (state) => state.phase === "over",
  outcome(state) {
    const scores = state.sideOf.map((side) => state.scores[side]!);
    return { placements: placementsFromScores(scores), scores };
  },
  /** Conservative: the medium bot's choice (always one of the legal options). */
  timeoutAction: (state, seat, ctx) => phurtiEngine.bot({ view: phurtiEngine.view(state, seat), legal: legal(state, seat), seat, difficulty: "medium", rng: ctx.rng }),

  bot({ view, legal: options, difficulty, rng }) {
    if (difficulty === "easy") {
      const captures = options.filter((a) => (a.captures?.length ?? 0) > 0 || (isJack(a.card) && jackTakes(view.table).length > 0));
      return captures.length && rng.int(10) < 7 ? pick(captures, rng) : pick(options, rng);
    }
    let best = options[0]!;
    let bestScore = -Infinity;
    for (const a of options) {
      const s = scoreOption(view, a, difficulty);
      if (s > bestScore) {
        best = a;
        bestScore = s;
      }
    }
    return best;
  },

  stage: (state) => (state.phase === "over" ? "finished" : `deal ${state.deal}`),
};
