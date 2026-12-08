/**
 * Duraka bots. They see only their own view (own hand, table, discard pile, counts, trump card)
 * and every choice is checked with the same validator the server uses; anything doubtful falls
 * back to a listed legal action, so a bot never stalls the table.
 *
 *  - easy:   lowest legal cards, covers one card at a time, takes when it cannot cover;
 *  - medium: cheapest full cover, keeps trumps, takes when covering costs too much, throws in low
 *            plain cards, transfers when that saves cards;
 *  - hard:   also counts the discard pile and unseen cards, estimates the chance the defender can
 *            beat a card, saves high trumps while the stock lasts and empties its hand at the end.
 */
import type { BotDifficulty } from "@corpo/shared";
import { DECK_36, rankOf, suitOf, type Card, type Suit } from "../../core/cards";
import type { Rng } from "../../core/rng";
import { actionError, beats, rankIndex, sortByStrength, strength, tableRanks } from "./rules";
import { solveEndgame } from "./endgame";
import type { DurakAction, DurakPair, DurakView } from "./types";

interface BotArgs {
  view: DurakView;
  legal: DurakAction[];
  difficulty: BotDifficulty;
  rng: Rng;
}

const isTrump = (c: Card, trump: Suit) => suitOf(c) === trump;

/** Cards this seat has not seen: not in its hand, the discard pile, on the table or the visible trump under the stock. */
export function unseenCards(v: DurakView): Card[] {
  const seen = new Set<Card>([...(v.you?.hand ?? []), ...v.discard]);
  for (const p of v.battle?.pairs ?? []) {
    seen.add(p.attack);
    if (p.defense) seen.add(p.defense);
  }
  if (v.trumpInStock) seen.add(v.trumpCard);
  return DECK_36.filter((c) => !seen.has(c));
}

/** Chance that a hand of `h` cards drawn from `pool` unseen cards holds none of `good` of them. */
function chanceNone(pool: number, good: number, h: number): number {
  if (good <= 0) return 1;
  let p = 1;
  for (let i = 0; i < h; i++) {
    if (pool - i <= 0) return 0;
    p *= Math.max(0, pool - good - i) / (pool - i);
  }
  return p;
}

/** Hard: chance the defender cannot cover `card` (from what is unseen). */
function unbeatable(v: DurakView, card: Card, unseen: readonly Card[]): number {
  const defender = v.defender ?? -1;
  const h = v.handCounts[defender] ?? 0;
  const beaters = unseen.filter((c) => beats(card, c, v.trump)).length;
  return chanceNone(unseen.length, beaters, h);
}

// ───────────────────────────── cover planning ─────────────────────────────

function coverCost(c: Card, v: DurakView, hard: boolean): number {
  if (!isTrump(c, v.trump)) return 1 + rankIndex(c);
  let cost = 11 + rankIndex(c) * 1.5;
  if (hard && v.stockCount > 0 && rankIndex(c) >= 6) cost += 6; // queen, king or ace of trumps
  return cost;
}

/** Cheapest way to cover every uncovered card (each with a different card), or null. */
export function planCover(uncovered: readonly DurakPair[], hand: readonly Card[], trump: Suit, cost: (c: Card) => number): Array<{ attack: Card; card: Card }> | null {
  const options = uncovered
    .map((p) => ({ attack: p.attack, beaters: hand.filter((c) => beats(p.attack, c, trump)).sort((a, b) => cost(a) - cost(b)) }))
    .sort((a, b) => a.beaters.length - b.beaters.length);
  if (options.some((o) => o.beaters.length === 0)) return null;
  let best: Array<{ attack: Card; card: Card }> | null = null;
  let bestCost = Infinity;
  let budget = 20_000;
  const used = new Set<Card>();
  const cur: Array<{ attack: Card; card: Card }> = [];
  const walk = (i: number, spent: number) => {
    if (budget-- <= 0 || spent >= bestCost) return;
    if (i === options.length) {
      best = cur.slice();
      bestCost = spent;
      return;
    }
    const o = options[i]!;
    for (const c of o.beaters) {
      if (used.has(c)) continue;
      used.add(c);
      cur.push({ attack: o.attack, card: c });
      walk(i + 1, spent + cost(c));
      cur.pop();
      used.delete(c);
    }
  };
  walk(0, 0);
  return best;
}

// ───────────────────────────── choices ─────────────────────────────

function chooseAttack(v: DurakView, difficulty: BotDifficulty): DurakAction {
  const hand = sortByStrength(v.you!.hand, v.trump);
  if (difficulty === "easy") return { type: "attack", cards: [hand[0]!] };
  const endgame = v.stockCount === 0;
  const byRank = new Map<string, Card[]>();
  for (const c of hand) {
    if (isTrump(c, v.trump) && !endgame) continue;
    byRank.set(rankOf(c), [...(byRank.get(rankOf(c)) ?? []), c]);
  }
  if (byRank.size === 0) return { type: "attack", cards: [hand[0]!] };
  const unseen = difficulty === "hard" ? unseenCards(v) : [];
  let best: Card[] = [hand[0]!];
  let bestScore = Infinity;
  for (const group of byRank.values()) {
    const plain = group.filter((c) => !isTrump(c, v.trump));
    // Lead trumps only together with the plain cards of their rank, or alone at the very end.
    const cards = (plain.length ? (endgame ? group : plain) : group).slice(0, Math.max(1, v.limit));
    const avg = cards.reduce((s, c) => s + strength(c, v.trump), 0) / cards.length;
    let score = avg - (cards.length - 1) * (endgame ? 2.2 : rankIndex(cards[0]!) <= 4 ? 1.2 : 0.2);
    if (difficulty === "hard") {
      const pressure = cards.reduce((s, c) => s + unbeatable(v, c, unseen), 0);
      score -= pressure * (endgame ? 6 : 1.5);
    }
    if (score < bestScore) {
      bestScore = score;
      best = cards;
    }
  }
  // Medium keeps high pairs for later while the stock lasts.
  if (difficulty === "medium" && !endgame && best.length > 1 && rankIndex(best[0]!) > 4) best = best.slice(0, 1);
  return { type: "attack", cards: best };
}

function chooseDefense(v: DurakView, legal: DurakAction[], difficulty: BotDifficulty): DurakAction {
  const hand = v.you!.hand;
  const b = v.battle!;
  const uncovered = b.pairs.filter((p) => !p.defense);
  if (difficulty === "easy") {
    for (const p of uncovered) {
      const beater = sortByStrength(
        hand.filter((c) => beats(p.attack, c, v.trump)),
        v.trump,
      )[0];
      if (beater) return { type: "cover", covers: [{ attack: p.attack, card: beater }] };
    }
    return { type: "take" };
  }
  const hard = difficulty === "hard";
  const cost = (c: Card) => coverCost(c, v, hard);
  const plan = planCover(uncovered, hand, v.trump, cost);
  const spent = plan ? plan.reduce((s, p) => s + cost(p.card), 0) : Infinity;

  const transfers = legal.filter((a): a is Extract<DurakAction, { type: "transfer" }> => a.type === "transfer");
  if (transfers.length) {
    const single = transfers
      .filter((a) => a.cards.length === 1)
      .sort((x, y) => strength(x.cards[0]!, v.trump) - strength(y.cards[0]!, v.trump))[0];
    if (single) {
      const card = single.cards[0]!;
      const plainCard = !isTrump(card, v.trump);
      const target = v.transferTarget ?? -1;
      // Transfer when covering would cost trumps (or is impossible): one plain card instead.
      const needsTrump = !plan || plan.some((p) => isTrump(p.card, v.trump));
      const worth = needsTrump && (plainCard ? spent > cost(card) : !plan || spent > 22);
      // Hard: never hand the attack to a player who is about to go out with it; keep it for a heavy table.
      const sensible = !hard || plainCard || (v.handCounts[target] ?? 0) > uncovered.length + 1 || !plan;
      if (worth && sensible) return single;
    }
  }
  if (!plan) return { type: "take" };

  if (v.stockCount > 0) {
    const table = b.pairs.flatMap((p) => (p.defense ? [p.attack, p.defense] : [p.attack]));
    const gain = table.reduce((s, c) => s + rankIndex(c) * 0.3 + (isTrump(c, v.trump) ? 3 : 0), 0);
    const takeCost = table.length * (v.stockCount > 8 ? 2 : 3.5) - gain;
    const trumpsUsed = plan.filter((p) => isTrump(p.card, v.trump));
    const highTrump = trumpsUsed.some((p) => rankIndex(p.card) >= (hard ? 6 : 7));
    const threshold = hard ? 9 : 12;
    if (spent - takeCost > threshold && (trumpsUsed.length >= 2 || highTrump)) return { type: "take" };
  }
  return { type: "cover", covers: plan };
}

function chooseThrow(v: DurakView, difficulty: BotDifficulty): DurakAction | null {
  const b = v.battle!;
  const hand = v.you!.hand;
  const room = b.limit - b.pairs.length;
  const ranks = tableRanks(b);
  const cands = sortByStrength(
    hand.filter((c) => ranks.has(rankOf(c))),
    v.trump,
  );
  if (room <= 0 || cands.length === 0) return null;
  const endgame = v.stockCount === 0;
  // Going out: everything left fits on the table.
  if (difficulty !== "easy" && endgame && cands.length === hand.length && hand.length <= room) return { type: "throwIn", cards: [...hand] };
  const plain = cands.filter((c) => !isTrump(c, v.trump));
  if (difficulty === "easy") return plain[0] ? { type: "throwIn", cards: [plain[0]] } : null;
  // Every plain card that matches goes in: it either costs the defender a card or is taken.
  let picks = plain;
  if (difficulty === "hard" && !endgame && !b.taking) {
    // While the stock lasts, keep aces and kings unless the defender is unlikely to beat them.
    const unseen = unseenCards(v);
    picks = picks.filter((c) => rankIndex(c) <= 6 || unbeatable(v, c, unseen) > 0.5);
  }
  picks = picks.slice(0, room);
  return picks.length ? { type: "throwIn", cards: picks } : null;
}

function fallback(legal: DurakAction[]): DurakAction {
  return legal.find((a) => a.type === "take") ?? legal.find((a) => a.type === "pass") ?? legal[0] ?? { type: "pass" };
}

export function durakBot({ view: v, legal, difficulty }: BotArgs): DurakAction {
  if (!v.you || legal.length === 0) return fallback(legal);
  const seat = v.you.seat;
  let a: DurakAction | null = null;
  if (v.phase === "attack" && v.attacker === seat) a = chooseAttack(v, difficulty);
  else if (v.phase === "defend" && v.battle?.defender === seat) a = chooseDefense(v, legal, difficulty);
  else if (v.battle && v.battle.defender !== seat) a = chooseThrow(v, difficulty) ?? (legal.some((x) => x.type === "pass") ? { type: "pass" } : null);
  if (difficulty === "hard" && v.stockCount === 0) {
    const solved = solveEndgame(v, unseenCards(v), a && !actionError(v, a) ? a : null);
    if (solved && !actionError(v, solved)) return solved;
  }
  if (a && !actionError(v, a)) return a;
  return fallback(legal);
}
