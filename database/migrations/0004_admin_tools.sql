-- Admin tools: indexes for the new admin queries (no schema change).
-- Moderation history of one player (audit rows that target the player).
CREATE INDEX IF NOT EXISTS admin_audit_logs_target ON admin_audit_logs(target_type, target_id, id DESC);
-- Announcement history and the platform-wide broadcast cap.
CREATE INDEX IF NOT EXISTS admin_audit_logs_action ON admin_audit_logs(action, ts DESC);
-- Match list / CSV export filtered by date, and per-game statistics.
CREATE INDEX IF NOT EXISTS game_sessions_started ON game_sessions(started_at DESC);
-- Reports against one player (player detail).
CREATE INDEX IF NOT EXISTS reports_target ON reports(target_id, created_at DESC);
