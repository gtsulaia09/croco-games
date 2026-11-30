/** Redacted per-seat view of a Duraka game: only the seat's own hand is ever included. */
import { deepClone } from "../../core/engine";
import { actorsOf, battleLimit, nextActive, phaseOf, primaryOf } from "./rules";
import type { DurakState, DurakSummary, DurakView } from "./types";

function summary(state: DurakState): DurakSummary | null {
  if (!state.over) return null;
  return {
    finished: state.finished.map((g) => [...g]),
    durak: state.durak,
    draw: state.draw,
    finalCounts: state.hands.map((h) => h.length),
    durakCards: state.durak === null ? [] : [...state.hands[state.durak]!],
    battles: state.battles,
    startedAt: state.startedAt,
    finishedAt: state.finishedAt ?? state.startedAt,
  };
}

export function buildView(state: DurakState, seat: number | null): DurakView {
  const phase = phaseOf(state);
  const b = state.battle;
  const firstBattle = state.battles === 0;
  let attacker: number | null = null;
  let defender: number | null = null;
  let limit = 0;
  if (phase === "attack") {
    attacker = state.attacker;
    defender = nextActive(state, attacker);
    limit = battleLimit(firstBattle, state.hands[defender]?.length ?? 0);
  } else if (b) {
    attacker = b.lead;
    defender = b.defender;
    limit = b.limit;
  }
  const target = b ? nextActive(state, b.defender) : -1;
  return {
    variant: state.config.variant,
    players: state.players,
    handSize: state.handSize,
    dealer: state.dealer,
    phase,
    trump: state.trump,
    trumpCard: state.trumpCard,
    trumpInStock: state.stock.length > 0,
    stockCount: state.stock.length,
    discard: [...state.discard],
    handCounts: state.hands.map((h) => h.length),
    out: state.hands.map((h) => state.stock.length === 0 && h.length === 0),
    attacker,
    defender,
    battle: b ? deepClone(b) : null,
    limit,
    firstBattle,
    primary: primaryOf(state),
    actors: actorsOf(state),
    transferTarget: target >= 0 ? target : null,
    battles: state.battles,
    firstAttacker: { ...state.firstAttacker },
    lastBattle: state.lastBattle ? deepClone(state.lastBattle) : null,
    summary: summary(state),
    startedAt: state.startedAt,
    you: seat === null || seat < 0 || seat >= state.players ? null : { seat, hand: [...state.hands[seat]!] },
  };
}
