/** Erti — the redacted view of one seat (or a spectator). */
import { placementsFromScores } from "../../core/engine";
import { actorsOf } from "./rules";
import type { UnoState, UnoSummary, UnoView } from "./types";

/**
 * Placements: classic / teams — higher total is better (partners share a place); elimination —
 * the survivor first, then whoever was knocked out later, ties broken by the lower total.
 */
export function unoPlacements(state: UnoState): number[] {
  if (state.config.mode !== "elimination") return placementsFromScores(state.totals);
  const key = (s: number) => [state.eliminatedIn[s] ?? Number.POSITIVE_INFINITY, -state.totals[s]!] as const;
  const better = (a: number, b: number) => {
    const [ra, ta] = key(a);
    const [rb, tb] = key(b);
    return ra > rb || (ra === rb && ta > tb);
  };
  return state.totals.map((_, s) => 1 + state.totals.filter((__, o) => better(o, s)).length);
}

function summary(state: UnoState): UnoSummary | null {
  if (!state.over) return null;
  return {
    placements: unoPlacements(state),
    totals: [...state.totals],
    winner: state.winner,
    winningTeam: state.teams && state.winner !== null ? state.teams[state.winner]! : null,
    rounds: state.round,
  };
}

export function buildView(state: UnoState, seat: number | null): UnoView {
  const mine = seat !== null && seat >= 0 && seat < state.players ? seat : null;
  const c = state.challenge;
  return {
    mode: state.config.mode,
    target: state.config.target,
    specialWild: state.config.specialWild,
    customWild: state.config.customWild,
    players: state.players,
    teams: state.teams ? [...state.teams] : null,
    round: state.round,
    dealer: state.dealer,
    direction: state.direction,
    phase: state.phase,
    turn: state.over ? null : state.turn,
    actors: actorsOf(state),
    color: state.color,
    top: state.discard[state.discard.length - 1]!,
    discardCount: state.discard.length,
    deckCount: state.deck.length,
    handCounts: state.hands.map((h) => h.length),
    unoCalled: [...state.unoCalled],
    exposed: state.exposed,
    totals: [...state.totals],
    eliminated: [...state.eliminated],
    pending: state.pending ? { by: state.pending.by, victim: state.pending.victim, prevColor: state.pending.prevColor } : null,
    challenge: c ? { seq: c.seq, challenger: c.challenger, challenged: c.challenged, success: c.success, drew: c.drew, prevColor: c.prevColor, hand: mine !== null && (mine === c.challenger || mine === c.challenged) ? [...c.hand] : null } : null,
    openingSwap: state.openingSwap,
    history: state.history.map((e) => ({ ...e })),
    lastRound: state.lastRound ? structuredClone(state.lastRound) : null,
    summary: summary(state),
    startedAt: state.startedAt,
    you: mine !== null ? { seat: mine, hand: [...state.hands[mine]!], drawn: state.turn === mine && state.phase === "drawn" ? state.drawn : null } : null,
  };
}
