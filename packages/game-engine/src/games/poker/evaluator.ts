import { rankValue, suitOf, type Card } from "../../core/cards";

/**
 * Standard high-hand poker evaluation (Texas Hold'em and Omaha share the rankings; only the card
 * SELECTION differs). Values are comparable integers: higher = better, equal = exact tie.
 */
export type HandCategory =
  | "high_card"
  | "one_pair"
  | "two_pair"
  | "three_of_a_kind"
  | "straight"
  | "flush"
  | "full_house"
  | "four_of_a_kind"
  | "straight_flush"
  | "royal_flush";

/** Weakest → strongest. A royal flush is simply the ace-high straight flush. */
export const CATEGORY_ORDER: readonly HandCategory[] = [
  "high_card",
  "one_pair",
  "two_pair",
  "three_of_a_kind",
  "straight",
  "flush",
  "full_house",
  "four_of_a_kind",
  "straight_flush",
  "royal_flush",
];

const BASE = 15;

export interface HandValue {
  value: number;
  category: HandCategory;
  /** The five cards forming the hand. */
  cards: Card[];
}

/** High card of a straight in five DISTINCT ranks sorted descending, or null. A-2-3-4-5 is 5-high. */
function straightHigh(distinctDesc: number[]): number | null {
  if (distinctDesc.length !== 5) return null;
  if (distinctDesc[0]! - distinctDesc[4]! === 4) return distinctDesc[0]!;
  // Wheel: the ace plays low.
  if (distinctDesc[0] === 14 && distinctDesc[1] === 5 && distinctDesc[4] === 2) return 5;
  return null;
}

/** Evaluate exactly five cards. */
export function evaluate5(cards: readonly Card[]): HandValue {
  if (cards.length !== 5) throw new Error("evaluate5 requires exactly five cards");
  if (new Set(cards).size !== 5) throw new Error("evaluate5 requires five different cards");
  const ranks = cards.map(rankValue).sort((a, b) => b - a);
  const flush = cards.every((c) => suitOf(c) === suitOf(cards[0]!));
  const sHigh = straightHigh([...new Set(ranks)]);

  const counts = new Map<number, number>();
  for (const r of ranks) counts.set(r, (counts.get(r) ?? 0) + 1);
  // Groups sorted by (count desc, rank desc): the comparison order of pairs, trips and kickers.
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const shape = groups.map((g) => g[1]).join("");
  const byGroups = groups.map((g) => g[0]);

  let category: HandCategory;
  let kickers: number[];
  if (sHigh !== null && flush) {
    category = sHigh === 14 ? "royal_flush" : "straight_flush";
    kickers = [sHigh];
  } else if (shape === "41") {
    category = "four_of_a_kind";
    kickers = byGroups;
  } else if (shape === "32") {
    category = "full_house";
    kickers = byGroups;
  } else if (flush) {
    category = "flush";
    kickers = ranks;
  } else if (sHigh !== null) {
    category = "straight";
    kickers = [sHigh];
  } else if (shape === "311") {
    category = "three_of_a_kind";
    kickers = byGroups;
  } else if (shape === "221") {
    category = "two_pair";
    kickers = byGroups;
  } else if (shape === "2111") {
    category = "one_pair";
    kickers = byGroups;
  } else {
    category = "high_card";
    kickers = ranks;
  }

  let value = CATEGORY_ORDER.indexOf(category);
  for (let i = 0; i < 5; i++) value = value * BASE + (kickers[i] ?? 0);
  return { value, category, cards: [...cards] };
}

/** Positive if `a` beats `b`, negative if `b` wins, 0 for a tie (split). */
export function compareHands(a: HandValue, b: HandValue): number {
  return a.value - b.value;
}

function* combinations<T>(items: readonly T[], k: number, start = 0, acc: T[] = []): Generator<T[]> {
  if (acc.length === k) {
    yield acc.slice();
    return;
  }
  for (let i = start; i <= items.length - (k - acc.length); i++) {
    acc.push(items[i]!);
    yield* combinations(items, k, i + 1, acc);
    acc.pop();
  }
}

export function combos<T>(items: readonly T[], k: number): T[][] {
  return [...combinations(items, k)];
}

/** Hold'em: exactly two hole cards; the best five of all seven (any 0, 1 or 2 hole cards). */
export function bestHoldemHand(hole: readonly Card[], board: readonly Card[]): HandValue {
  if (hole.length !== 2) throw new Error("Texas Hold'em hands have exactly two hole cards");
  if (board.length < 3 || board.length > 5) throw new Error("Board must have 3 to 5 cards");
  let best: HandValue | null = null;
  for (const five of combinations([...hole, ...board], 5)) {
    const v = evaluate5(five);
    if (!best || v.value > best.value) best = v;
  }
  return best!;
}

/** Omaha: exactly four hole cards; the hand is EXACTLY two of them plus EXACTLY three board cards. */
export function bestOmahaHand(hole: readonly Card[], board: readonly Card[]): HandValue {
  if (hole.length !== 4) throw new Error("Omaha hands have exactly four hole cards");
  if (board.length < 3 || board.length > 5) throw new Error("Board must have 3 to 5 cards");
  let best: HandValue | null = null;
  for (const h of combinations(hole, 2)) {
    for (const b of combinations(board, 3)) {
      const v = evaluate5([...h, ...b]);
      if (!best || v.value > best.value) best = v;
    }
  }
  return best!;
}

export type PokerGame = "holdem" | "omaha";

/** Game-specific card selection over the shared rankings. */
export function bestHand(game: PokerGame, hole: readonly Card[], board: readonly Card[]): HandValue {
  return game === "omaha" ? bestOmahaHand(hole, board) : bestHoldemHand(hole, board);
}
