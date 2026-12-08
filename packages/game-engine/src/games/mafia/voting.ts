/**
 * VotingEngine — nominations and the day vote: who may vote (living, not silenced or charmed),
 * one ballot per voter (changeable only when the rules allow), vote weights (a revealed Mayor),
 * hypnosis (the hypnotized player's ballot follows the Hypnotist's), the majority rule and ties
 * (the Leader's casting vote, then revote / nobody / all tied / random).
 */
import type { Rng } from "../../core/rng";
import { canVoteToday, voteWeight } from "./players";
import type { MafiaState } from "./types";

export function eligibleVoters(state: MafiaState): number[] {
  return state.players.filter((p) => canVoteToday(state, p.seat)).map((p) => p.seat);
}

/** Nominations a seat has left today. */
export function nominationsLeft(state: MafiaState, seat: number): number {
  return Math.max(0, state.config.rules.nominationLimit - state.nominations.filter((n) => n.by === seat).length);
}

/** Seats `seat` may nominate now. */
export function nominationOptions(state: MafiaState, seat: number): number[] {
  if (!canVoteToday(state, seat) || nominationsLeft(state, seat) === 0) return [];
  return state.players
    .filter((p) => p.alive && (p.seat !== seat || state.config.rules.selfNomination) && !state.nominations.some((n) => n.by === seat && n.target === p.seat))
    .map((p) => p.seat);
}

export function nominate(state: MafiaState, seat: number, target: number): string | null {
  if (!nominationOptions(state, seat).includes(target)) return canVoteToday(state, seat) ? "invalid_target" : "cannot_vote";
  state.nominations.push({ by: seat, target });
  if (!state.nominees.includes(target)) state.nominees.push(target);
  state.log.push({ kind: "nominated", day: state.day, by: seat, target });
  return null;
}

export function castVote(state: MafiaState, seat: number, target: number | null): string | null {
  const vote = state.vote;
  if (!vote) return "invalid_state";
  if (!canVoteToday(state, seat)) return "cannot_vote";
  if (target === null && !state.config.rules.allowAbstain) return "abstain_not_allowed";
  if (target !== null && !vote.candidates.includes(target)) return "invalid_target";
  if (seat in vote.ballots && !state.config.rules.allowVoteChange) return "vote_locked";
  vote.ballots[seat] = target;
  return null;
}

export interface TallyResult {
  tallies: Record<number, number>;
  /** Ballots as counted (after hypnosis). */
  counted: Record<number, number | null>;
  executed: number[];
  tie: boolean;
  revote: boolean;
}

export function tally(state: MafiaState, rng: Rng): TallyResult {
  const vote = state.vote!;
  const rules = state.config.rules;
  const counted: Record<number, number | null> = {};
  for (const [voterKey, target] of Object.entries(vote.ballots)) {
    const voter = Number(voterKey);
    const h = state.players[voter]!.hypnotizedBy;
    const master = h !== null && state.players[h]!.alive ? vote.ballots[h] : undefined;
    counted[voter] = master !== undefined && master !== null && vote.candidates.includes(master) ? master : target;
  }
  const tallies: Record<number, number> = Object.fromEntries(vote.candidates.map((c) => [c, 0]));
  for (const [voterKey, target] of Object.entries(counted)) {
    if (target === null) continue;
    tallies[target] = (tallies[target] ?? 0) + voteWeight(state, Number(voterKey));
  }
  const max = Math.max(0, ...Object.values(tallies));
  const none = { tallies, counted, executed: [], tie: false, revote: false };
  if (max === 0) return none;
  if (rules.majority === "majority") {
    const total = eligibleVoters(state).reduce((s, v) => s + voteWeight(state, v), 0);
    if (max * 2 <= total) return none;
  }
  const top = vote.candidates.filter((c) => tallies[c] === max);
  if (top.length === 1) return { tallies, counted, executed: top, tie: false, revote: false };
  // The Leader's casting vote decides a tie between candidates they voted for.
  const leader = state.players.find((p) => p.alive && p.role === "leader" && canVoteToday(state, p.seat));
  const cast = leader ? counted[leader.seat] : undefined;
  if (cast !== undefined && cast !== null && top.includes(cast)) return { tallies, counted, executed: [cast], tie: true, revote: false };
  switch (rules.tie) {
    case "revote":
      return vote.round === 1 ? { tallies, counted, executed: [], tie: true, revote: true } : { ...none, tie: true };
    case "all":
      return { tallies, counted, executed: top, tie: true, revote: false };
    case "random":
      return { tallies, counted, executed: [top[rng.int(top.length)]!], tie: true, revote: false };
    default:
      return { ...none, tie: true };
  }
}
