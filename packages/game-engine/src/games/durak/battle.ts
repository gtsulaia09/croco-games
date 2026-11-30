/**
 * Duraka state changes: the battle actions, the end of a battle (discard or take), drawing back
 * to the hand size, players going out and the end of the game. Every function mutates the
 * (already cloned) state it gets and appends public events — never a hidden card.
 */
import { removeCards, type Card } from "../../core/cards";
import type { EngineContext, PublicEvent } from "../../core/engine";
import { battleLimit, nextActive, phaseOf, primaryOf } from "./rules";
import { throwInEnabled, type DurakState } from "./types";

const firstBattle = (state: DurakState) => state.battles === 0;

function takeFromHand(state: DurakState, seat: number, cards: readonly Card[]): void {
  state.hands[seat] = removeCards(state.hands[seat]!, cards);
}

export function openAttack(state: DurakState, seat: number, cards: readonly Card[], events: PublicEvent[]): void {
  const defender = nextActive(state, seat);
  takeFromHand(state, seat, cards);
  state.battle = {
    attacker: seat,
    lead: seat,
    defender,
    pairs: cards.map((c) => ({ attack: c, by: seat, defense: null })),
    limit: battleLimit(firstBattle(state), state.hands[defender]!.length),
    taking: false,
    passed: [],
    transfers: 0,
  };
  if (state.battles === 0) events.push({ type: "first_attacker", ...state.firstAttacker });
  events.push({ type: "attack", seat, cards: [...cards], defender, limit: state.battle.limit });
}

export function cover(state: DurakState, seat: number, covers: readonly { attack: Card; card: Card }[], events: PublicEvent[]): void {
  const b = state.battle!;
  takeFromHand(
    state,
    seat,
    covers.map((c) => c.card),
  );
  for (const c of covers) b.pairs.find((p) => p.attack === c.attack)!.defense = c.card;
  b.passed = [];
  events.push({ type: "cover", seat, covers: covers.map((c) => ({ ...c })) });
}

export function throwIn(state: DurakState, seat: number, cards: readonly Card[], events: PublicEvent[]): void {
  const b = state.battle!;
  takeFromHand(state, seat, cards);
  for (const c of cards) b.pairs.push({ attack: c, by: seat, defense: null });
  b.passed = [];
  events.push({ type: "throw_in", seat, cards: [...cards] });
}

export function transfer(state: DurakState, seat: number, cards: readonly Card[], events: PublicEvent[]): void {
  const b = state.battle!;
  const target = nextActive(state, seat);
  takeFromHand(state, seat, cards);
  for (const c of cards) b.pairs.push({ attack: c, by: seat, defense: null });
  b.lead = seat;
  b.defender = target;
  b.limit = battleLimit(firstBattle(state), state.hands[target]!.length);
  b.passed = [];
  b.transfers += 1;
  events.push({ type: "transfer", seat, cards: [...cards], defender: target, limit: b.limit });
}

export function declareTake(state: DurakState, seat: number, events: PublicEvent[]): void {
  const b = state.battle!;
  b.taking = true;
  b.passed = [];
  events.push({ type: "take", seat });
}

export function pass(state: DurakState, seat: number, events: PublicEvent[]): void {
  state.battle!.passed.push(seat);
  events.push({ type: "pass", seat });
}

/** Ends the battle when nothing more can happen in it. */
export function settle(state: DurakState, ctx: EngineContext, events: PublicEvent[]): void {
  const b = state.battle;
  if (!b || phaseOf(state) !== "throwIn") return;
  const more = throwInEnabled(state.config.variant) && b.pairs.length < b.limit && primaryOf(state) !== null;
  if (!more) resolveBattle(state, ctx, events);
}

/** Draw order after a battle: the opening attacker, then clockwise, the defender last. */
export function drawOrder(players: number, attacker: number, defender: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < players; i++) {
    const s = (attacker + i) % players;
    if (s !== defender) out.push(s);
  }
  out.push(defender);
  return out;
}

function refill(state: DurakState, order: readonly number[], events: PublicEvent[]): void {
  for (const seat of order) {
    const hand = state.hands[seat]!;
    let n = 0;
    while (hand.length < state.handSize && state.stock.length > 0) {
      const c = state.stock.pop()!;
      hand.push(c);
      n++;
      // The face-up trump card is public: everybody sees who draws it.
      if (state.stock.length === 0 && c === state.trumpCard) events.push({ type: "trump_drawn", seat, card: c });
    }
    if (n > 0) events.push({ type: "draw", seat, count: n, stock: state.stock.length });
  }
}

export function resolveBattle(state: DurakState, ctx: EngineContext, events: PublicEvent[]): void {
  const b = state.battle!;
  const cards = b.pairs.flatMap((p) => (p.defense ? [p.attack, p.defense] : [p.attack]));
  const result = b.taking ? "taken" : "beaten";
  if (b.taking) state.hands[b.defender]!.push(...cards);
  else state.discard.push(...cards);
  state.battles += 1;
  state.lastBattle = { number: state.battles, attacker: b.attacker, defender: b.defender, result, cards: [...cards], transfers: b.transfers };
  state.battle = null;
  events.push({ type: "battle_end", result, number: state.battles, attacker: b.attacker, defender: b.defender, cards: [...cards] });

  refill(state, drawOrder(state.players, b.attacker, b.defender), events);

  // Once the stock is empty, a player without cards is out (players emptied in one battle share a place).
  if (state.stock.length === 0) {
    const done = new Set(state.finished.flat());
    const group = state.hands.map((h, s) => (h.length === 0 && !done.has(s) ? s : -1)).filter((s) => s >= 0);
    if (group.length > 0) {
      state.finished.push(group);
      events.push({ type: "out", seats: group, place: done.size + 1 });
    }
  }

  const active = state.hands.map((h, s) => (h.length > 0 ? s : -1)).filter((s) => s >= 0);
  if (state.stock.length === 0 && active.length <= 1) {
    state.over = true;
    state.durak = active[0] ?? null;
    state.draw = active.length === 0;
    state.finishedAt = ctx.now;
    events.push({ type: "game_over", durak: state.durak, draw: state.draw, battles: state.battles });
    return;
  }
  // Beaten: the defender attacks next; taken: the next player after the defender.
  state.attacker = result === "beaten" && state.hands[b.defender]!.length > 0 ? b.defender : nextActive(state, b.defender);
}
