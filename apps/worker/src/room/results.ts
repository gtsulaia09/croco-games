/**
 * The result of a finished match as the room records and announces it: who placed where (with
 * forfeits), and the `MatchResult` frame sent to the table. Pure; recording (D1, ratings) stays
 * with the room Durable Object and `ratings.ts`.
 */
import type { MatchOutcome } from "@corpo/game-engine";
import type { MatchResult } from "@corpo/shared";
import type { FinalizeResult, RatedParticipant } from "../ratings";
import { forfeitAwarePlacements } from "./placements";
import type { GameData, RoomData, SeatData } from "./state";

/**
 * Every human left a running match. Humans are placed by leave order (whoever stayed longest
 * ranks highest, the first to leave last); bots come after them and never affect ratings.
 */
export function placementsByLeaveOrder(seats: readonly SeatData[]): number[] {
  const humans = seats.filter((s) => s.kind === "human").sort((a, b) => (b.forfeitedAt ?? 0) - (a.forfeitedAt ?? 0));
  const placements = seats.map(() => humans.length + 1);
  humans.forEach((s, i) => (placements[s.seat] = i + 1));
  return placements;
}

/**
 * Participants of the finished match. `engineOutcome` is the engine's result, read only when the
 * server did not fix the result itself (`game.forcedResult`, every human left).
 */
export function matchParticipants(room: RoomData, game: GameData, engineOutcome: () => MatchOutcome): RatedParticipant[] {
  const forced = game.forcedResult ?? null;
  const outcome = forced ? { placements: forced.placements, scores: room.seats.map(() => 0) } : engineOutcome();
  const placements = forced
    ? forced.placements
    : forfeitAwarePlacements(
        room.seats.map((s) => s.forfeited),
        room.seats.map((_, i) => outcome.placements[i]!),
        room.seats.map((s) => s.forfeitedAt ?? null),
      );
  return room.seats.map((s, i) => ({
    seat: i,
    userId: s.kind === "human" ? (s.userId ?? null) : null,
    isBot: s.kind === "bot",
    forfeited: s.forfeited,
    placement: placements[i]!,
    score: outcome.scores[i] ?? 0,
  }));
}

/** The `match.end` result; unrated (and without deltas) when the match could not be recorded. */
export function matchResult(room: RoomData, game: GameData, participants: readonly RatedParticipant[], finishedAt: number, recorded: FinalizeResult | null): MatchResult {
  const changes = recorded?.changes ?? [];
  return {
    matchId: game.matchId,
    gameType: room.gameType,
    rated: recorded?.rated ?? false,
    finishedAt,
    entries: participants.map((p) => ({
      seat: p.seat,
      userId: p.userId ?? undefined,
      username: p.userId ? room.members[p.userId]?.user.username : undefined,
      isBot: p.isBot,
      placement: p.placement,
      score: p.score,
      ratingDelta: changes.find((c) => c.userId === p.userId)?.delta,
    })),
  };
}
