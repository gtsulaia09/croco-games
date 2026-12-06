/**
 * Server-side rating computation. Ratings are ONLY changed here, from match results produced
 * by the authoritative RoomDO — never from client input.
 *
 * Multi-player Elo: every pair of human players is treated as a head-to-head result derived
 * from placements; bots never affect ratings. Anti-farming: the same pair contributes to rated
 * results at most N times per day per game; excess games are recorded but unrated for that pair
 * and raise an integrity flag for review. A match with a guest account is never rated.
 */
import { randomId } from "@croco/security";
import { LIMITS, type GameType } from "@croco/shared";
import { all, one, stmt } from "./db";

export interface RatedParticipant {
  seat: number;
  userId: string | null;
  isBot: boolean;
  forfeited: boolean;
  placement: number;
  score: number;
}

export interface RatingChange {
  userId: string;
  before: number;
  after: number;
  delta: number;
}

export function expectedScore(ra: number, rb: number): number {
  return 1 / (1 + 10 ** ((rb - ra) / 400));
}

/** Pure computation, unit-tested. `excludedPairs` contains "a|b" keys (sorted ids) that must not count. */
export function computeRatingChanges(
  humans: Array<{ userId: string; rating: number; placement: number }>,
  excludedPairs: Set<string> = new Set(),
  k: number = LIMITS.rating.kFactor,
): Map<string, number> {
  const deltas = new Map<string, number>();
  if (humans.length < 2) return deltas;
  const factor = k / (humans.length - 1);
  for (const a of humans) {
    let sum = 0;
    for (const b of humans) {
      if (a.userId === b.userId) continue;
      const key = a.userId < b.userId ? `${a.userId}|${b.userId}` : `${b.userId}|${a.userId}`;
      if (excludedPairs.has(key)) continue;
      const actual = a.placement < b.placement ? 1 : a.placement === b.placement ? 0.5 : 0;
      sum += actual - expectedScore(a.rating, b.rating);
    }
    deltas.set(a.userId, Math.round(factor * sum));
  }
  return deltas;
}

export type Standing = "win" | "draw" | "loss";

/**
 * Win, draw or loss of every seat (by seat number). The best placement wins when one side holds it
 * alone: one player, or the partners of one team. When several sides share it, each of them drew.
 * A seat without a team (an individual game, or a match recorded before teams were stored) is its
 * own side, so older matches keep the result they were counted with.
 */
export function standings(parts: ReadonlyArray<{ seat: number; placement: number; team: number | null }>): Map<number, Standing> {
  const best = Math.min(...parts.map((p) => p.placement));
  const sides = new Set(parts.filter((p) => p.placement === best).map((p) => (p.team === null ? `seat:${p.seat}` : `team:${p.team}`)));
  return new Map(parts.map((p): [number, Standing] => [p.seat, p.placement !== best ? "loss" : sides.size === 1 ? "win" : "draw"]));
}

export interface FinalizeInput {
  matchId: string;
  roomId: string;
  gameType: GameType;
  startedAt: number;
  finishedAt: number;
  finalRev: number;
  participants: RatedParticipant[];
  eventsJson: string;
  eventsTruncated: boolean;
  /** Team of every seat when the match was played in teams (`engine.teams`); absent or null otherwise. */
  teams?: readonly number[] | null;
}

export interface FinalizeResult {
  rated: boolean;
  changes: RatingChange[];
  /** The match was already finished (or voided by staff) before this call: nothing was written. */
  alreadyRecorded?: boolean;
}

/**
 * Persists a finished match, statistics and ratings atomically (single D1 batch).
 *
 * Idempotent per match: a match that is already finished (a retry after a restart) or voided by
 * staff is never written again, so ratings and statistics are applied at most once.
 */
export async function finalizeMatch(db: D1Database, input: FinalizeInput): Promise<FinalizeResult> {
  const session = await one<{ status: string; rated: number }>(db, "SELECT status, rated FROM game_sessions WHERE id = ?", input.matchId);
  if (session && session.status !== "active") {
    const rows = await all<{ user_id: string; rating_before: number | null; rating_after: number | null; rating_delta: number | null }>(
      db,
      "SELECT user_id, rating_before, rating_after, rating_delta FROM match_participants WHERE match_id = ? AND user_id IS NOT NULL",
      input.matchId,
    );
    const rated = session.status === "finished" && session.rated === 1;
    return {
      rated,
      alreadyRecorded: true,
      changes: rated
        ? rows.map((r) => ({ userId: r.user_id, before: r.rating_before ?? 0, after: r.rating_after ?? 0, delta: r.rating_delta ?? 0 }))
        : [],
    };
  }
  const humans = input.participants.filter((p) => !p.isBot && p.userId);
  const humanIds = [...new Set(humans.map((h) => h.userId!))];
  // Guest accounts cost nothing to create: they play unrated, and never count towards making a
  // match rated (otherwise fresh guests would be an endless supply of opponents to farm).
  const guestIds = new Set(
    humanIds.length
      ? (await all<{ id: string }>(db, "SELECT id FROM users WHERE is_guest = 1 AND id IN (SELECT value FROM json_each(?))", JSON.stringify(humanIds))).map((r) => r.id)
      : [],
  );
  const rated = humanIds.length >= LIMITS.rating.minHumansForRated && guestIds.size === 0;

  const current = new Map<string, number>(
    (
      await all<{ user_id: string; rating: number }>(
        db,
        "SELECT user_id, rating FROM game_ratings WHERE game_type = ? AND user_id IN (SELECT value FROM json_each(?))",
        input.gameType,
        JSON.stringify(humanIds),
      )
    ).map((r) => [r.user_id, r.rating]),
  );

  // Anti-farming: count today's rated games between each pair in this game type.
  const excluded = new Set<string>();
  const flags: Array<{ userId: string; details: Record<string, unknown> }> = [];
  if (rated) {
    const since = input.finishedAt - 24 * 60 * 60_000;
    const pairRows = await all<{ a: string; b: string; n: number }>(
      db,
      `SELECT x.user_id AS a, y.user_id AS b, COUNT(*) AS n
       FROM match_participants x JOIN match_participants y ON y.match_id = x.match_id AND y.user_id > x.user_id
       JOIN game_sessions g ON g.id = x.match_id
       WHERE g.rated = 1 AND g.status = 'finished' AND g.game_type = ? AND g.finished_at >= ?
         AND x.user_id IN (SELECT value FROM json_each(?)) AND y.user_id IN (SELECT value FROM json_each(?))
       GROUP BY x.user_id, y.user_id`,
      input.gameType,
      since,
      JSON.stringify(humanIds),
      JSON.stringify(humanIds),
    );
    for (const r of pairRows) {
      if (r.n >= LIMITS.rating.maxRatedMatchesPerPairPerDay) {
        excluded.add(`${r.a}|${r.b}`);
        if (r.n >= LIMITS.rating.maxRatedMatchesPerPairPerDay * 2) flags.push({ userId: r.a, details: { kind: "pair_farming", with: r.b, count: r.n } });
      }
    }
  }

  const ratingInput = humans.map((h) => ({
    userId: h.userId!,
    rating: current.get(h.userId!) ?? LIMITS.rating.initial,
    placement: h.placement,
  }));
  const deltas = rated ? computeRatingChanges(ratingInput, excluded) : new Map<string, number>();
  const changes: RatingChange[] = ratingInput.map((h) => {
    const delta = deltas.get(h.userId) ?? 0;
    return { userId: h.userId, before: h.rating, after: h.rating + delta, delta };
  });
  const changeBy = new Map(changes.map((c) => [c.userId, c]));
  const teamOf = (seat: number): number | null => input.teams?.[seat] ?? null;
  const standingBySeat = standings(input.participants.map((p) => ({ seat: p.seat, placement: p.placement, team: teamOf(p.seat) })));

  const statements: D1PreparedStatement[] = [
    stmt(
      db,
      "INSERT INTO game_sessions (id, room_id, game_type, status, rated, players, humans, started_at, finished_at, final_rev) VALUES (?, ?, ?, 'finished', ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET status = 'finished', rated = excluded.rated, finished_at = excluded.finished_at, final_rev = excluded.final_rev WHERE game_sessions.status = 'active'",
      input.matchId,
      input.roomId,
      input.gameType,
      rated ? 1 : 0,
      input.participants.length,
      humanIds.length,
      input.startedAt,
      input.finishedAt,
      input.finalRev,
    ),
    stmt(db, "INSERT OR REPLACE INTO match_events (match_id, events_json, truncated) VALUES (?, ?, ?)", input.matchId, input.eventsJson, input.eventsTruncated ? 1 : 0),
  ];
  for (const p of input.participants) {
    const ch = p.userId ? changeBy.get(p.userId) : undefined;
    statements.push(
      stmt(
        db,
        "INSERT OR REPLACE INTO match_participants (match_id, seat, user_id, is_bot, forfeited, placement, score, rating_before, rating_after, rating_delta, finished_at, game_type, team) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        input.matchId,
        p.seat,
        p.userId,
        p.isBot ? 1 : 0,
        p.forfeited ? 1 : 0,
        p.placement,
        Math.round(p.score),
        rated && ch ? ch.before : null,
        rated && ch ? ch.after : null,
        rated && ch ? ch.delta : null,
        input.finishedAt,
        input.gameType,
        teamOf(p.seat),
      ),
    );
  }
  for (const h of humans) {
    const ch = changeBy.get(h.userId!)!;
    const win = standingBySeat.get(h.seat) === "win" ? 1 : 0;
    const draw = standingBySeat.get(h.seat) === "draw" ? 1 : 0;
    statements.push(
      stmt(
        db,
        `INSERT INTO game_ratings (user_id, game_type, rating, matches, rated, wins, draws, losses, updated_at)
         VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id, game_type) DO UPDATE SET rating = excluded.rating, matches = matches + 1, rated = rated + excluded.rated,
           wins = wins + excluded.wins, draws = draws + excluded.draws, losses = losses + excluded.losses, updated_at = excluded.updated_at`,
        h.userId,
        input.gameType,
        rated ? ch.after : ch.before,
        rated ? 1 : 0,
        win,
        draw,
        win || draw ? 0 : 1,
        input.finishedAt,
      ),
    );
  }
  for (const f of flags) {
    statements.push(
      stmt(db, "INSERT INTO integrity_flags (id, match_id, user_id, kind, details_json, created_at) VALUES (?, ?, ?, ?, ?, ?)", randomId("if"), input.matchId, f.userId, "pair_farming", JSON.stringify(f.details), input.finishedAt),
    );
  }
  await db.batch(statements);

  // Abnormal win-rate signal (investigation aid only, never an automatic punishment). The match is
  // recorded at this point, so a failure here must not make the caller think it was not.
  if (rated) await flagAbnormalWinRates(db, input, humanIds).catch((e) => console.error(JSON.stringify({ level: "error", msg: "win_rate_flag_failed", match: input.matchId, error: String(e) })));
  return { rated, changes };
}

async function flagAbnormalWinRates(db: D1Database, input: FinalizeInput, humanIds: string[]): Promise<void> {
  const suspicious = await all<{ user_id: string; rated: number; wins: number }>(
    db,
    "SELECT user_id, rated, wins FROM game_ratings WHERE game_type = ? AND rated >= 30 AND wins * 100 >= rated * 90 AND user_id IN (SELECT value FROM json_each(?))",
    input.gameType,
    JSON.stringify(humanIds),
  );
  if (suspicious.length) {
    await db.batch(
      suspicious.map((s) =>
        stmt(
          db,
          "INSERT INTO integrity_flags (id, match_id, user_id, kind, details_json, created_at) SELECT ?, ?, ?, 'abnormal_win_rate', ?, ? WHERE NOT EXISTS (SELECT 1 FROM integrity_flags WHERE user_id = ? AND kind = 'abnormal_win_rate' AND status = 'open')",
          randomId("if"),
          input.matchId,
          s.user_id,
          JSON.stringify({ rated: s.rated, wins: s.wins, gameType: input.gameType }),
          input.finishedAt,
          s.user_id,
        ),
      ),
    );
  }
}
