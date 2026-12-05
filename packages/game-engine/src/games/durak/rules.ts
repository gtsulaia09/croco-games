/**
 * Duraka rules that do not change state: card strength, limits, whose turn it is, and the
 * validation of every action. Validation and the legal-move list work on a seat's VIEW, so the
 * server, the bots and the board all use exactly the same checks.
 */
import { RANKS_36, rankOf, suitOf, type Card, type Suit } from "../../core/cards";
import {
  FIRST_BATTLE_MAX_ATTACK,
  MAX_ATTACK,
  throwInEnabled,
  transferEnabled,
  type DurakAction,
  type DurakBattle,
  type DurakPhase,
  type DurakState,
  type DurakView,
} from "./types";

// ───────────────────────────── cards ─────────────────────────────

/** 0 (six) … 8 (ace). */
export const rankIndex = (c: Card) => RANKS_36.indexOf(rankOf(c) as (typeof RANKS_36)[number]);

/**
 * Whether `defense` covers `attack`: a higher card of the same suit, or any trump on a
 * non-trump. A trump is covered only by a higher trump.
 */
export function beats(attack: Card, defense: Card, trump: Suit): boolean {
  if (suitOf(defense) === suitOf(attack)) return rankIndex(defense) > rankIndex(attack);
  return suitOf(defense) === trump && suitOf(attack) !== trump;
}

/** Error code for a cover that does not beat, or null when it does. */
export function coverError(attack: Card, defense: Card, trump: Suit): string | null {
  if (beats(attack, defense, trump)) return null;
  const at = suitOf(attack) === trump;
  const dt = suitOf(defense) === trump;
  if (at && dt) return "trump_too_low";
  if (at) return "trump_needed";
  if (suitOf(attack) === suitOf(defense)) return "cover_too_low";
  return "wrong_suit";
}

/** Strength used for "lowest" choices: ranks, every trump above every plain card. */
export const strength = (c: Card, trump: Suit) => rankIndex(c) + (suitOf(c) === trump ? 9 : 0);

export const sortByStrength = (cards: readonly Card[], trump: Suit) => cards.slice().sort((a, b) => strength(a, trump) - strength(b, trump) || a.localeCompare(b));

// ───────────────────────────── limits ─────────────────────────────

/** Most attacking cards a battle may hold before the defender's hand is considered. */
export const attackCap = (firstBattle: boolean) => (firstBattle ? FIRST_BATTLE_MAX_ATTACK : MAX_ATTACK);

/** The battle limit: min(6 — 5 in the first battle —, the defender's hand size). */
export const battleLimit = (firstBattle: boolean, defenderHand: number) => Math.max(0, Math.min(attackCap(firstBattle), defenderHand));

/** Ranks present on the table (attacking and covering cards). */
export function tableRanks(battle: Pick<DurakBattle, "pairs"> | null): Set<string> {
  const out = new Set<string>();
  for (const p of battle?.pairs ?? []) {
    out.add(rankOf(p.attack));
    if (p.defense) out.add(rankOf(p.defense));
  }
  return out;
}

// ───────────────────────────── turn order (public information only) ─────────────────────────────

export const isOut = (state: DurakState, seat: number) => state.stock.length === 0 && state.hands[seat]!.length === 0;

/** Next seat clockwise after `from` that is still in the game (never `from` itself; -1 if none). */
export function nextActive(state: DurakState, from: number): number {
  for (let i = 1; i < state.players; i++) {
    const s = (from + i) % state.players;
    if (!isOut(state, s)) return s;
  }
  return -1;
}

/**
 * Seats adjacent to the defender (left and right). With two players this is only the attacker.
 * With 5–6 players, distant seats are not neighbours and cannot throw in.
 */
export function defenderNeighbors(players: number, defender: number): number[] {
  const left = (defender + players - 1) % players;
  const right = (defender + 1) % players;
  return left === right ? [left] : [left, right];
}

/**
 * Throw-in order (Pagat-style priority):
 *  1. The attacker side (`battle.lead`) throws in first.
 *  2. Neighbours of the defender may throw in only after the lead has passed, or when the lead
 *     has no cards left (public hand count — does not leak private ranks).
 * Eligible seats are always lead ∪ neighbours(defender); never “any non-defender anytime”.
 */
export function throwerOrder(state: DurakState, battle: DurakBattle): number[] {
  const eligible = new Set<number>([battle.lead, ...defenderNeighbors(state.players, battle.defender)]);
  eligible.delete(battle.defender);
  const leadDone = battle.passed.includes(battle.lead) || state.hands[battle.lead]!.length === 0;
  const out: number[] = [];
  for (let i = 0; i < state.players; i++) {
    const s = (battle.lead + i) % state.players;
    if (!eligible.has(s) || state.hands[s]!.length === 0) continue;
    // Neighbours wait until the lead has acted (passed) or is empty.
    if (s !== battle.lead && !leadDone) continue;
    out.push(s);
  }
  return out;
}

export function phaseOf(state: DurakState): DurakPhase {
  if (state.over) return "over";
  const b = state.battle;
  if (!b) return "attack";
  if (!b.taking && b.pairs.some((p) => !p.defense)) return "defend";
  return "throwIn";
}

/** The seat the table waits for (timer and bots act only for this seat). */
export function primaryOf(state: DurakState): number | null {
  const phase = phaseOf(state);
  if (phase === "over") return null;
  if (phase === "attack") return state.attacker;
  const b = state.battle!;
  if (phase === "defend") return b.defender;
  return throwerOrder(state, b).find((s) => !b.passed.includes(s)) ?? null;
}

/** Every seat whose action is accepted now: the primary first, then out-of-turn throwers. */
export function actorsOf(state: DurakState): number[] {
  const primary = primaryOf(state);
  if (primary === null) return [];
  const b = state.battle;
  const out = [primary];
  if (b && throwInEnabled(state.config.variant) && b.pairs.length < b.limit) {
    for (const s of throwerOrder(state, b)) if (!out.includes(s)) out.push(s);
  }
  return out;
}

// ───────────────────────────── validation (on a seat's view) ─────────────────────────────

function cardsError(hand: readonly Card[], cards: readonly Card[]): string | null {
  if (new Set(cards).size !== cards.length) return "duplicate_cards";
  for (const c of cards) if (!hand.includes(c)) return "card_not_in_hand";
  return null;
}

const sameRank = (cards: readonly Card[]) => cards.every((c) => rankOf(c) === rankOf(cards[0]!));

/** Why `action` is illegal for the viewing seat (view.you), or null when it is legal. */
export function actionError(v: DurakView, a: DurakAction): string | null {
  if (v.phase === "over") return "match_over";
  if (!v.you) return "not_your_turn";
  const seat = v.you.seat;
  const hand = v.you.hand;
  const b = v.battle;
  const isDefender = b !== null && b.defender === seat;
  switch (a.type) {
    case "attack": {
      if (v.phase !== "attack") return isDefender ? "not_your_turn" : "table_not_empty";
      if (seat !== v.attacker) return "not_your_turn";
      const err = cardsError(hand, a.cards);
      if (err) return err;
      if (!sameRank(a.cards)) return "mixed_ranks";
      if (a.cards.length > v.limit) return "attack_limit";
      return null;
    }
    case "cover": {
      if (!b || !isDefender) return "not_your_turn";
      if (b.taking) return "already_taking";
      if (v.phase !== "defend") return "nothing_to_cover";
      const attacks = a.covers.map((c) => c.attack);
      const cards = a.covers.map((c) => c.card);
      if (new Set(attacks).size !== attacks.length) return "duplicate_cards";
      const err = cardsError(hand, cards);
      if (err) return err;
      for (const c of a.covers) {
        const pair = b.pairs.find((p) => p.attack === c.attack);
        if (!pair) return "not_on_table";
        if (pair.defense) return "already_covered";
        const e = coverError(c.attack, c.card, v.trump);
        if (e) return e;
      }
      return null;
    }
    case "throwIn": {
      if (!throwInEnabled(v.variant)) return "throw_in_off";
      if (!b) return "table_empty";
      if (isDefender) return "defender_cannot_throw";
      const err = cardsError(hand, a.cards);
      if (err) return err;
      const ranks = tableRanks(b);
      if (a.cards.some((c) => !ranks.has(rankOf(c)))) return "rank_not_on_table";
      if (b.pairs.length + a.cards.length > b.limit) return "attack_limit";
      // Attacker side first; neighbours only once the lead has passed (see throwerOrder).
      if (!v.actors.includes(seat)) return "not_your_turn";
      return null;
    }
    case "transfer": {
      if (!transferEnabled(v.variant)) return "transfer_off";
      if (!b || !isDefender) return "not_your_turn";
      if (b.taking) return "already_taking";
      if (b.pairs.some((p) => p.defense)) return "transfer_after_cover";
      const err = cardsError(hand, a.cards);
      if (err) return err;
      const rank = rankOf(b.pairs[0]!.attack);
      if (a.cards.some((c) => rankOf(c) !== rank)) return "transfer_rank";
      const total = b.pairs.length + a.cards.length;
      if (total > attackCap(v.firstBattle)) return "attack_limit";
      const target = v.transferTarget;
      if (target === null || (v.handCounts[target] ?? 0) < total) return "transfer_not_enough_cards";
      return null;
    }
    case "take": {
      if (!b || !isDefender) return "not_your_turn";
      if (b.taking) return "already_taking";
      if (v.phase !== "defend") return "nothing_to_take";
      return null;
    }
    case "pass": {
      if (isDefender) return "defender_cannot_pass";
      if (v.phase !== "throwIn" || v.primary !== seat) return "not_your_turn";
      return null;
    }
  }
}

/** Every non-empty subset of `cards` with at most `max` elements. */
function subsets(cards: readonly Card[], max: number): Card[][] {
  const out: Card[][] = [];
  const n = cards.length;
  for (let mask = 1; mask < 1 << n; mask++) {
    const pick = cards.filter((_, i) => mask & (1 << i));
    if (pick.length <= max) out.push(pick);
  }
  return out;
}

/**
 * Legal actions of the viewing seat. Covers and throw-ins are listed one card at a time (apply
 * also accepts several in one action); initial attacks and transfers list every same-rank set.
 */
export function legalFromView(v: DurakView): DurakAction[] {
  if (!v.you || v.phase === "over" || !v.actors.includes(v.you.seat)) return [];
  const seat = v.you.seat;
  const hand = v.you.hand;
  const out: DurakAction[] = [];
  const b = v.battle;
  if (v.phase === "attack") {
    if (seat !== v.attacker) return [];
    const byRank = new Map<string, Card[]>();
    for (const c of hand) byRank.set(rankOf(c), [...(byRank.get(rankOf(c)) ?? []), c]);
    for (const group of byRank.values()) for (const cards of subsets(group, v.limit)) out.push({ type: "attack", cards });
    return out;
  }
  if (!b) return out;
  if (seat === b.defender) {
    if (v.phase !== "defend") return out;
    for (const p of b.pairs) {
      if (p.defense) continue;
      for (const c of hand) if (beats(p.attack, c, v.trump)) out.push({ type: "cover", covers: [{ attack: p.attack, card: c }] });
    }
    if (transferEnabled(v.variant) && !b.pairs.some((p) => p.defense)) {
      const rank = rankOf(b.pairs[0]!.attack);
      for (const cards of subsets(
        hand.filter((c) => rankOf(c) === rank),
        4,
      )) {
        const a: DurakAction = { type: "transfer", cards };
        if (!actionError(v, a)) out.push(a);
      }
    }
    out.push({ type: "take" });
    return out;
  }
  if (throwInEnabled(v.variant) && b.pairs.length < b.limit) {
    const ranks = tableRanks(b);
    for (const c of hand) if (ranks.has(rankOf(c))) out.push({ type: "throwIn", cards: [c] });
  }
  if (v.phase === "throwIn" && v.primary === seat) out.push({ type: "pass" });
  return out;
}
