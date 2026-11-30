/**
 * Duraka deal: 36-card pack, one card at a time clockwise starting left of the dealer, then the
 * trump card is turned up under the stock (drawn last). With six players there is no stock and the
 * last dealt card names the trump (it stays in the dealer's hand, shown to everybody).
 */
import { DECK_36, suitOf, type Card, type Suit } from "../../core/cards";
import { shuffle, type Rng } from "../../core/rng";
import { rankIndex } from "./rules";
import type { FirstAttackerReason } from "./types";

export interface Deal {
  hands: Card[][];
  /** Draw pile, drawn from the end; stock[0] is the trump card while any stock is left. */
  stock: Card[];
  trumpCard: Card;
  trump: Suit;
}

/** Deals `handSize` cards to each of `players` seats from an already ordered pack (top = end). */
export function dealFrom(pack: readonly Card[], players: number, dealer: number, handSize: number): Deal {
  const rest = pack.slice();
  const hands: Card[][] = Array.from({ length: players }, () => []);
  let last: Card | null = null;
  for (let r = 0; r < handSize; r++) {
    for (let i = 1; i <= players; i++) {
      const c = rest.pop()!;
      hands[(dealer + i) % players]!.push(c);
      last = c;
    }
  }
  if (rest.length === 0) return { hands, stock: [], trumpCard: last!, trump: suitOf(last!) };
  // The top card of what is left is turned face up and slid under the stock: it is drawn last.
  const trumpCard = rest.pop()!;
  return { hands, stock: [trumpCard, ...rest], trumpCard, trump: suitOf(trumpCard) };
}

export function deal(players: number, dealer: number, handSize: number, rng: Rng): Deal {
  return dealFrom(shuffle(DECK_36, rng), players, dealer, handSize);
}

/**
 * The first attacker: the holder of the lowest trump; with no trump in any hand (or in Classic)
 * the player to the dealer's left.
 */
export function firstAttacker(hands: readonly (readonly Card[])[], trump: Suit, dealer: number, classic: boolean): { seat: number; card: Card | null; reason: FirstAttackerReason } {
  const left = (dealer + 1) % hands.length;
  if (classic) return { seat: left, card: null, reason: "dealerLeft" };
  let best: { seat: number; card: Card } | null = null;
  hands.forEach((h, seat) => {
    for (const c of h) if (suitOf(c) === trump && (!best || rankIndex(c) < rankIndex(best.card))) best = { seat, card: c };
  });
  if (!best) return { seat: left, card: null, reason: "noTrump" };
  const b = best as { seat: number; card: Card };
  return { seat: b.seat, card: b.card, reason: "lowestTrump" };
}
