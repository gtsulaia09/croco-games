-- Room voice chat (Cloudflare Realtime SFU + TURN). Audio never touches D1: these tables only hold
-- the monthly egress estimate that keeps voice inside Cloudflare's free allowance, the Owner's
-- voice settings and a list of live voice sessions for the admin panel.

-- One row per billing period (UTC calendar month, "YYYY-MM").
CREATE TABLE voice_usage (
  period TEXT PRIMARY KEY CHECK (period GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
  -- Server-side estimate: received streams × bitrate × time × safety margin.
  estimated_bytes INTEGER NOT NULL DEFAULT 0 CHECK (estimated_bytes >= 0),
  -- Voice time of all participants (for the admin panel).
  session_seconds INTEGER NOT NULL DEFAULT 0 CHECK (session_seconds >= 0),
  -- Cloudflare's own figure from the GraphQL Analytics API (optional; NULL when not configured).
  measured_bytes INTEGER CHECK (measured_bytes IS NULL OR measured_bytes >= 0),
  measured_at INTEGER,
  -- Last time a worker claimed the (rate-limited) measurement refresh.
  measure_claimed_at INTEGER NOT NULL DEFAULT 0,
  -- Set when Cloudflare itself refused for quota / billing reasons: voice stays off for the period
  -- (the Owner can clear it in the admin panel).
  provider_blocked_at INTEGER,
  updated_at INTEGER NOT NULL
);

-- Single-row voice configuration.
CREATE TABLE voice_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  -- Global switch (voice.manage_settings).
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  -- Owner-only. Never above Cloudflare's 1,000 GB free allowance.
  monthly_budget_gb INTEGER NOT NULL DEFAULT 900 CHECK (monthly_budget_gb BETWEEN 1 AND 1000),
  updated_by TEXT,
  updated_at INTEGER NOT NULL
);
INSERT INTO voice_settings (id, enabled, monthly_budget_gb, updated_by, updated_at) VALUES (1, 1, 900, NULL, 0);

-- Live voice sessions (one per user; refreshed every minute by the room, removed on leave).
CREATE TABLE voice_sessions (
  user_id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL,
  joined_at INTEGER NOT NULL,
  last_seen INTEGER NOT NULL
);
CREATE INDEX idx_voice_sessions_room ON voice_sessions (room_id);
