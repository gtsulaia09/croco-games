/**
 * Pure helpers for the poker table (no React): bet-size presets, pre-selected actions and the
 * live best-hand preview. The rules themselves (blinds, the Omaha 2 + 3 rule, pot-limit caps,
 * side pots) live in the engine (`@corpo/game-engine/games/poker`); these helpers only read the
 * legal range the engine sends and never widen it.
 */
import { bestHand, HOLE_CARDS, type HandCategory, type HandSummary, type PokerAction, type PokerView } from "@corpo/game-engine/games/poker";

export type PresetId = "min" | "half" | "twoThirds" | "threeQuarters" | "pot" | "allin";
export interface BetPreset {
  id: PresetId;
  /** The player's total bet on this street ("bet/raise to"). */
  to: number;
}

const FRACTIONS: Array<[PresetId, number]> = [
  ["half", 1 / 2],
  ["twoThirds", 2 / 3],
  ["threeQuarters", 3 / 4],
  ["pot", 1],
];

/**
 * Sizing presets for the seat to act. Pot fractions are measured on the pot after calling, the
 * same base the Pot-Limit cap uses, so "Pot" in Omaha is exactly the largest legal raise.
 * Every value is clamped into the engine's legal range; presets that land on the same amount
 * are merged: the first label is kept ("Min" rather than "½ Pot"), except that "All-in" always
 * wins, so a short stack reads "All-in" rather than "Pot".
 */
export function betPresets(view: PokerView): BetPreset[] {
  const you = view.you;
  const range = you?.raise;
  if (!you || !range) return [];
  const clamp = (v: number) => Math.max(range.min, Math.min(range.max, Math.round(v)));
  const potAfterCall = view.pot + you.toCall;
  const list: BetPreset[] = [{ id: "min", to: range.min }];
  for (const [id, f] of FRACTIONS) list.push({ id, to: clamp(view.currentBet + potAfterCall * f) });
  if (you.allInTo !== null && you.allInTo >= range.min && you.allInTo <= range.max) list.push({ id: "allin", to: you.allInTo });
  const allIn = list.find((p) => p.id === "allin");
  return list.filter((p, i) => {
    if (p.id === "allin") return true;
    if (allIn && p.to === allIn.to) return false;
    return !list.slice(0, i).some((q) => q.to === p.to);
  });
}

/** The action that puts `to` in: an all-in when it is the whole stack, otherwise a bet/raise. */
export function wagerAction(view: PokerView, to: number): PokerAction {
  return view.you?.allInTo !== null && view.you?.allInTo === to ? { type: "allin" } : { type: "raise", to };
}

/** An action chosen before the player's turn; sent automatically when the turn comes. */
export type PreAction = { kind: "checkFold" } | { kind: "check" } | { kind: "call"; amount: number };

/**
 * What a pre-selected action becomes once it is the player's turn, or null to drop it:
 * Check/Fold checks if it can and folds otherwise; Check only checks; Call N calls only if the
 * amount to call is still exactly N (a raise in between cancels it, as on every major site).
 */
export function resolvePreAction(pre: PreAction, view: PokerView): PokerAction | null {
  const you = view.you;
  if (!you) return null;
  switch (pre.kind) {
    case "checkFold":
      return you.canCheck ? { type: "check" } : { type: "fold" };
    case "check":
      return you.canCheck ? { type: "check" } : null;
    case "call":
      return pre.amount > 0 && you.toCall === pre.amount ? { type: "call" } : null;
  }
}

export interface HandPreview {
  category: HandCategory;
  /** The five cards: hole cards first, then board cards. */
  cards: string[];
  hole: string[];
  board: string[];
}

/**
 * The player's best five-card hand right now (from the flop on), using the game's own selection
 * rule: any five of seven in Hold'em, exactly two hole + three board cards in Omaha.
 */
export function bestHandPreview(view: PokerView): HandPreview | null {
  const hole = view.you?.hole ?? [];
  if (view.board.length < 3 || hole.length !== HOLE_CARDS[view.variant]) return null;
  const best = bestHand(view.variant, hole, view.board);
  const fromHole = best.cards.filter((c) => hole.includes(c));
  const fromBoard = best.cards.filter((c) => view.board.includes(c));
  return { category: best.category, cards: [...fromHole, ...fromBoard], hole: fromHole, board: fromBoard };
}

/** Cards that made the winning hand(s) of a finished hand (for the showdown highlight). */
export function winningCards(last: HandSummary | null): Set<string> {
  const out = new Set<string>();
  if (!last?.hands) return out;
  for (const a of last.awards) for (const c of last.hands[a.seat]?.cards ?? []) out.add(c);
  return out;
}

/** One winner's five cards, split into the cards from their hand and the cards from the board. */
export interface WinningFive {
  category: HandCategory;
  hole: string[];
  board: string[];
}

/**
 * The five cards a seat won with, split by where they came from. In Hold'em that is any mix
 * (0, 1 or 2 hole cards); in Omaha the engine's evaluator always returns 2 hole + 3 board.
 * Null when the hand ended without a showdown for that seat.
 */
export function winningFive(last: HandSummary | null, seat: number): WinningFive | null {
  const hand = last?.hands?.[seat];
  if (!last || !hand) return null;
  const hole = last.revealed[seat] ?? [];
  return {
    category: hand.category,
    hole: hand.cards.filter((c) => hole.includes(c)),
    board: hand.cards.filter((c) => last.board.includes(c) && !hole.includes(c)),
  };
}

/** True when a pot was shared: two or more awards from the same pot. */
export function isSplit(last: HandSummary | null): boolean {
  if (!last) return false;
  const seen = new Set<number>();
  for (const a of last.awards) {
    if (seen.has(a.pot)) return true;
    seen.add(a.pot);
  }
  return false;
}

/**
 * A hand's name with the ranks that decide it, the way poker sites say it: "Flush, Ace high",
 * "Two pair, Kings and Sevens", "Full house, Kings full of Sevens". Display only.
 */
export function handDetail(hand: { category: HandCategory; cards: readonly string[] }, t: (key: string, params?: Record<string, string | number>) => string): string {
  const value = (c: string) => "23456789TJQKA".indexOf(c[0] ?? "") + 2;
  const ranks = hand.cards.map(value).sort((x, y) => y - x);
  const counts = new Map<number, number>();
  for (const r of ranks) counts.set(r, (counts.get(r) ?? 0) + 1);
  const groups = [...counts.entries()].sort((x, y) => y[1] - x[1] || y[0] - x[0]).map((g) => g[0]);
  const straight = hand.category === "straight" || hand.category === "straight_flush";
  // In a straight the ace plays low in A-2-3-4-5, which is five high.
  const a = straight && ranks[0] === 14 && ranks[1] === 5 ? 5 : (groups[0] ?? ranks[0] ?? 14);
  const b = groups[1] ?? a;
  return t(`gx.poker.why.${hand.category}`, {
    a: t(`gx.poker.rank.${a}`),
    as: t(`gx.poker.ranks.${a}`),
    b: t(`gx.poker.rank.${b}`),
    bs: t(`gx.poker.ranks.${b}`),
  });
}
