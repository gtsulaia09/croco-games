/**
 * Card and trick mechanics of 5-Card Bura. Self-contained (deliberately not shared with 3-Card
 * Bura) so the two games can evolve independently.
 *
 * Card strength and card points are separate properties: strength is the rank order
 * A > T > K > Q > J > 9 > 8 > 7 > 6, points are A 11 · T 10 · K 4 · Q 3 · J 2 · 9–6 zero.
 */
import { makeDeck, suitOf, type Card, type Suit } from "../../core/cards";

/** Strength order, weakest first (ten ranks above king). Never derived from points. */
export const BURA5_RANK_ORDER = ["6", "7", "8", "9", "J", "Q", "K", "T", "A"] as const;
export const BURA5_POINTS: Readonly<Record<string, number>> = { A: 11, T: 10, K: 4, Q: 3, J: 2, "9": 0, "8": 0, "7": 0, "6": 0 };

/** The 36-card pack: four suits × nine ranks (A, T, K, Q, J, 9, 8, 7, 6). No jokers, no 2–5. */
export const BURA5_DECK: readonly Card[] = makeDeck(["6", "7", "8", "9", "T", "J", "Q", "K", "A"]);

export type CardColor = "red" | "black";
export const colorOf = (card: Card): CardColor => (suitOf(card) === "H" || suitOf(card) === "D" ? "red" : "black");

export function rankStrength(card: Card): number {
  return BURA5_RANK_ORDER.indexOf(card[0] as (typeof BURA5_RANK_ORDER)[number]);
}

export function cardPoints(card: Card): number {
  return BURA5_POINTS[card[0]!] ?? 0;
}

export function sumPoints(cards: readonly Card[]): number {
  return cards.reduce((s, c) => s + cardPoints(c), 0);
}

/**
 * The single card-comparison rule: a higher card of the same suit beats a lower one; any trump
 * beats any non-trump; a trump is beaten only by a higher trump; a different non-trump suit never beats.
 */
export function beats(attacker: Card, defender: Card, trump: Suit): boolean {
  const a = suitOf(attacker);
  const d = suitOf(defender);
  if (a === d) return rankStrength(attacker) > rankStrength(defender);
  return a === trump && d !== trump;
}

export function combos<T>(items: readonly T[], k: number): T[][] {
  const out: T[][] = [];
  const pick = (start: number, acc: T[]) => {
    if (acc.length === k) {
      out.push([...acc]);
      return;
    }
    for (let i = start; i < items.length; i++) {
      acc.push(items[i]!);
      pick(i + 1, acc);
      acc.pop();
    }
  };
  if (k >= 0 && k <= items.length) pick(0, []);
  return out;
}

function permutations<T>(items: T[]): T[][] {
  if (items.length <= 1) return [items];
  const out: T[][] = [];
  items.forEach((item, i) => {
    const rest = [...items.slice(0, i), ...items.slice(i + 1)];
    for (const p of permutations(rest)) out.push([item, ...p]);
  });
  return out;
}

/** One-for-one: every card of `best` is beaten by a distinct card of `response`. */
export function canBeatSet(response: readonly Card[], best: readonly Card[], trump: Suit): boolean {
  if (response.length !== best.length) return false;
  return permutations([...response]).some((perm) => perm.every((c, i) => beats(c, best[i]!, trump)));
}

/** A move is 1–`max` cards of one suit (established rule of this engine; answers may mix suits). */
export function isValidLead(cards: readonly Card[], max: number): boolean {
  if (cards.length < 1 || cards.length > max) return false;
  return cards.every((c) => suitOf(c) === suitOf(cards[0]!));
}

export interface TrickPlay {
  seat: number;
  /** Every card of a 5-Card Bura trick is face up (kept for the view shape). */
  faceUp: Card[];
  cards: Card[];
}

export interface Trick {
  leader: number;
  /** Cards every player puts into this trick (five after a malutka). */
  count: number;
  plays: TrickPlay[];
  bestSeat: number;
  best: Card[];
  /** Seats that still have to answer, in order. */
  pending: number[];
}

export const trickCards = (trick: Trick): Card[] => trick.plays.flatMap((p) => p.cards);

export function playedBy(trick: Trick, seat: number): Card[] {
  return trick.plays.filter((p) => p.seat === seat).flatMap((p) => p.cards);
}

/** Cards a seat still owes this trick (a malutka makes earlier players top up to five). */
export function owedBy(trick: Trick, seat: number, handSize: number): number {
  return Math.max(0, Math.min(trick.count - playedBy(trick, seat).length, handSize));
}

/** Do `added` plus the seat's earlier cards beat the best set one-for-one? */
export function answerBeats(trick: Trick, seat: number, added: readonly Card[], trump: Suit): boolean {
  const answer = [...playedBy(trick, seat), ...added];
  return answer.length === trick.count && canBeatSet(answer, trick.best, trump);
}

/** Record an answer face up; a beating answer becomes the set to beat. */
export function addAnswer(trick: Trick, seat: number, added: readonly Card[], beat: boolean): void {
  const earlier = trick.plays.find((p) => p.seat === seat);
  if (!earlier) trick.plays.push({ seat, faceUp: [...added], cards: [...added] });
  else {
    earlier.cards = [...earlier.cards, ...added];
    earlier.faceUp = [...earlier.cards];
  }
  if (beat) {
    trick.best = [...playedBy(trick, seat)];
    trick.bestSeat = seat;
  }
}

/** Five cards of one suit (malutka). Five trumps are a bura, not a malutka. */
export function isMalutkaHand(hand: readonly Card[], size: number, trump: Suit): boolean {
  if (hand.length !== size) return false;
  if (!hand.every((c) => suitOf(c) === suitOf(hand[0]!))) return false;
  return suitOf(hand[0]!) !== trump;
}

/** Five trumps in hand (bura). */
export function isBuraHand(hand: readonly Card[], size: number, trump: Suit): boolean {
  return hand.length === size && hand.every((c) => suitOf(c) === trump);
}

export function cheapestBeat(hand: readonly Card[], best: readonly Card[], trump: Suit): Card[] | null {
  let bestOption: Card[] | null = null;
  let bestCost = Infinity;
  for (const option of combos(hand, best.length)) {
    if (!canBeatSet(option, best, trump)) continue;
    const cost = option.reduce((s, c) => s + cardPoints(c) + (suitOf(c) === trump ? 6 + rankStrength(c) : rankStrength(c) * 0.1), 0);
    if (cost < bestCost) {
      bestCost = cost;
      bestOption = option;
    }
  }
  return bestOption;
}

export function cheapestDiscard(hand: readonly Card[], count: number, trump: Suit): Card[] {
  return hand
    .slice()
    .sort((a, b) => cardPoints(a) + (suitOf(a) === trump ? 20 : 0) - (cardPoints(b) + (suitOf(b) === trump ? 20 : 0)) || rankStrength(a) - rankStrength(b))
    .slice(0, count);
}

/** Every legal lead: singles and same-suit groups up to `max` cards. */
export function leadOptions(hand: readonly Card[], max: number): Card[][] {
  const out: Card[][] = [];
  for (let k = 1; k <= Math.min(max, hand.length); k++) for (const option of combos(hand, k)) if (isValidLead(option, max)) out.push(option);
  return out;
}
