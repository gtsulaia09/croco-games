-- Indexes that keep frequent queries from reading whole tables (D1 bills and limits rows read).
--
-- Leaderboard "recent form": the latest results of the listed players in one game. Without it the
-- query walked every result ever recorded for the game (match_participants_game).
CREATE INDEX IF NOT EXISTS match_participants_user_game ON match_participants(user_id, game_type, finished_at DESC);

-- Daily retention (apps/worker/src/retention.ts) finds old rows by date instead of reading the
-- whole table. The partial indexes hold only rows that still carry an IP hash or a country, so
-- rows already anonymised are not read again every day.
CREATE INDEX IF NOT EXISTS security_events_ts ON security_events(ts);
CREATE INDEX IF NOT EXISTS security_events_ts_identifying ON security_events(ts) WHERE ip_hash IS NOT NULL OR country IS NOT NULL;
CREATE INDEX IF NOT EXISTS user_sessions_last_seen ON user_sessions(last_seen_at);
CREATE INDEX IF NOT EXISTS user_sessions_last_seen_identifying ON user_sessions(last_seen_at) WHERE ip_hash IS NOT NULL OR country IS NOT NULL;
