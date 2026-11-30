-- Guest players (Firebase anonymous sign-in). A guest can create a profile and play, but has no
-- email, no social writes (friend requests, invitations, invite links) and can never hold a staff role.
--
-- users.sign_in_provider has a CHECK constraint that predates guests. Rebuilding `users` in D1
-- would run an implicit DELETE on a table with ON DELETE CASCADE children, so instead guests are
-- stored with sign_in_provider = 'password' (the provider value is informational only: every
-- request re-derives the provider from the verified Firebase token) and flagged with is_guest = 1.
-- When a guest links Google/Facebook/email, the Worker clears is_guest and stores the new provider.
ALTER TABLE users ADD COLUMN is_guest INTEGER NOT NULL DEFAULT 0 CHECK (is_guest IN (0, 1));
CREATE INDEX IF NOT EXISTS users_guest ON users(is_guest, created_at DESC);
