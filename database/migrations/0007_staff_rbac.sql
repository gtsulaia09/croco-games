-- Staff RBAC: roles, role permissions, multi-role assignments with game scopes and expiry,
-- individual allow/deny grants (temporary privileges), two-person approvals, staff settings and
-- internal player notes. Permission keys are defined in packages/shared/src/permissions.ts.
--
-- The legacy `roles` table (admin / moderator) stays as the derived public staff tier used for
-- badges and target protection: the Worker rewrites it from the assignments below. Privilege
-- history is the existing hash-chained admin_audit_logs (actions "staff.*"), not a new table.

CREATE TABLE staff_roles (
  id                TEXT PRIMARY KEY CHECK (length(id) BETWEEN 2 AND 40),
  builtin           INTEGER NOT NULL DEFAULT 0 CHECK (builtin IN (0, 1)),
  -- Custom roles carry their own name; built-in templates are named by the client translation unless renamed.
  name              TEXT CHECK (name IS NULL OR length(name) BETWEEN 2 AND 40),
  description       TEXT CHECK (description IS NULL OR length(description) <= 200),
  max_suspend_days  INTEGER CHECK (max_suspend_days IS NULL OR max_suspend_days BETWEEN 0 AND 3650),
  max_mute_hours    INTEGER CHECK (max_mute_hours IS NULL OR max_mute_hours BETWEEN 0 AND 87600),
  created_by        TEXT NOT NULL,
  created_at        INTEGER NOT NULL,
  updated_at        INTEGER NOT NULL,
  archived_at       INTEGER,
  CHECK (builtin = 1 OR id GLOB 'cr_*')
);

CREATE TABLE staff_role_permissions (
  role_id     TEXT NOT NULL REFERENCES staff_roles(id) ON DELETE CASCADE,
  permission  TEXT NOT NULL CHECK (length(permission) BETWEEN 3 AND 64),
  PRIMARY KEY (role_id, permission)
);

CREATE TABLE staff_assignments (
  id          TEXT PRIMARY KEY CHECK (id GLOB 'sa_*'),
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_id     TEXT NOT NULL REFERENCES staff_roles(id),
  games_json  TEXT CHECK (games_json IS NULL OR json_valid(games_json)),
  expires_at  INTEGER,
  note        TEXT CHECK (note IS NULL OR length(note) <= 300),
  granted_by  TEXT NOT NULL,
  granted_at  INTEGER NOT NULL,
  revoked_at  INTEGER,
  revoked_by  TEXT
);
CREATE UNIQUE INDEX staff_assignments_one_active ON staff_assignments(user_id, role_id) WHERE revoked_at IS NULL;
-- There is exactly one Owner at a time.
CREATE UNIQUE INDEX staff_assignments_one_owner ON staff_assignments(role_id) WHERE role_id = 'owner' AND revoked_at IS NULL;
CREATE INDEX staff_assignments_user ON staff_assignments(user_id, revoked_at);

CREATE TABLE staff_permission_grants (
  id          TEXT PRIMARY KEY CHECK (id GLOB 'sg_*'),
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  permission  TEXT NOT NULL CHECK (length(permission) BETWEEN 3 AND 64),
  effect      TEXT NOT NULL CHECK (effect IN ('allow', 'deny')),
  games_json  TEXT CHECK (games_json IS NULL OR json_valid(games_json)),
  expires_at  INTEGER,
  reason      TEXT CHECK (reason IS NULL OR length(reason) <= 300),
  granted_by  TEXT NOT NULL,
  granted_at  INTEGER NOT NULL,
  revoked_at  INTEGER,
  revoked_by  TEXT
);
CREATE INDEX staff_permission_grants_user ON staff_permission_grants(user_id, revoked_at);

-- Optional two-person approval for the most sensitive staff changes.
CREATE TABLE staff_approval_requests (
  id            TEXT PRIMARY KEY CHECK (id GLOB 'ap_*'),
  kind          TEXT NOT NULL CHECK (kind IN ('assign_role', 'grant_permission', 'staff_config')),
  payload_json  TEXT NOT NULL CHECK (json_valid(payload_json)),
  target_id     TEXT,
  requested_by  TEXT NOT NULL REFERENCES users(id),
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled', 'expired')),
  decided_by    TEXT,
  decided_at    INTEGER,
  created_at    INTEGER NOT NULL,
  expires_at    INTEGER NOT NULL
);
CREATE INDEX staff_approval_requests_status ON staff_approval_requests(status, created_at DESC);

-- Staff security configuration (kept out of platform_settings, whose schema is strict).
CREATE TABLE staff_config (
  key         TEXT PRIMARY KEY,
  value_json  TEXT NOT NULL CHECK (json_valid(value_json)),
  updated_by  TEXT,
  updated_at  INTEGER NOT NULL
);

-- Internal staff notes on player profiles (users.manage_internal_notes). Never shown to players.
CREATE TABLE staff_notes (
  id          TEXT PRIMARY KEY CHECK (id GLOB 'nt_*'),
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  author_id   TEXT NOT NULL,
  body        TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 1000),
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL,
  deleted_at  INTEGER
);
CREATE INDEX staff_notes_user ON staff_notes(user_id, created_at DESC);

-- Reports can be assigned to a staff member (reports.assign).
ALTER TABLE reports ADD COLUMN assigned_to TEXT;
CREATE INDEX reports_assigned ON reports(assigned_to, status);

-- Built-in role templates (generated from BUILTIN_ROLES; the Owner role holds every permission implicitly).
INSERT INTO staff_roles (id, builtin, max_suspend_days, max_mute_hours, created_by, created_at, updated_at) VALUES
  ('owner', 1, NULL, NULL, 'system', 0, 0),
  ('administrator', 1, NULL, NULL, 'system', 0, 0),
  ('senior_moderator', 1, 30, 336, 'system', 0, 0),
  ('moderator', 1, 7, 72, 'system', 0, 0),
  ('support', 1, 0, 0, 'system', 0, 0),
  ('game_operator', 1, 0, 0, 'system', 0, 0),
  ('analyst', 1, 0, 0, 'system', 0, 0);

INSERT INTO staff_role_permissions (role_id, permission) VALUES
  ('administrator', 'users.view_email'),
  ('administrator', 'users.view_match_history'),
  ('administrator', 'users.view_punishment_history'),
  ('administrator', 'users.manage_internal_notes'),
  ('administrator', 'users.change_username'),
  ('administrator', 'users.change_avatar'),
  ('administrator', 'users.mute'),
  ('administrator', 'users.temporary_ban'),
  ('administrator', 'users.permanent_ban'),
  ('administrator', 'users.unban'),
  ('administrator', 'users.force_disconnect'),
  ('administrator', 'users.revoke_sessions'),
  ('administrator', 'users.view_connection_details'),
  ('administrator', 'users.modify_rating'),
  ('administrator', 'rooms.view_active'),
  ('administrator', 'rooms.spectate'),
  ('administrator', 'matches.view_game_events'),
  ('administrator', 'rooms.kick_players'),
  ('administrator', 'rooms.close'),
  ('administrator', 'matches.force_terminate'),
  ('administrator', 'matches.void_finished'),
  ('administrator', 'rooms.create_advanced'),
  ('administrator', 'games.manage_bots'),
  ('administrator', 'games.toggle'),
  ('administrator', 'tournaments.create'),
  ('administrator', 'tournaments.manage_participants'),
  ('administrator', 'reports.view'),
  ('administrator', 'reports.resolve'),
  ('administrator', 'chat.delete_messages'),
  ('administrator', 'users.warn'),
  ('administrator', 'messages.direct'),
  ('administrator', 'messages.room'),
  ('administrator', 'messages.broadcast'),
  ('administrator', 'staff.view_moderation_history'),
  ('administrator', 'staff.access_chat'),
  ('administrator', 'reports.assign'),
  ('administrator', 'analytics.view'),
  ('administrator', 'system.view_technical_logs'),
  ('administrator', 'security.view_events'),
  ('administrator', 'audit.view'),
  ('administrator', 'data.export_csv'),
  ('administrator', 'settings.registration'),
  ('administrator', 'settings.room_creation'),
  ('administrator', 'settings.global'),
  ('administrator', 'settings.maintenance'),
  ('administrator', 'content.translations'),
  ('administrator', 'games.edit_rules'),
  ('administrator', 'announcements.manage'),
  ('administrator', 'cosmetics.avatar_frames'),
  ('administrator', 'cosmetics.staff_badge'),
  ('administrator', 'cosmetics.table_themes'),
  ('administrator', 'staff.manage_moderators'),
  ('administrator', 'staff.view_activity'),
  ('administrator', 'chat.pin_message'),
  ('administrator', 'chat.winner_congratulations'),
  ('administrator', 'chat.mini_celebrations'),
  ('administrator', 'cosmetics.personal_card_collection'),
  ('administrator', 'voice.moderate'),
  ('administrator', 'voice.mute_players'),
  ('administrator', 'voice.remove_players'),
  ('administrator', 'voice.manage_settings'),
  ('senior_moderator', 'users.view_match_history'),
  ('senior_moderator', 'users.view_punishment_history'),
  ('senior_moderator', 'users.manage_internal_notes'),
  ('senior_moderator', 'users.change_username'),
  ('senior_moderator', 'users.change_avatar'),
  ('senior_moderator', 'users.mute'),
  ('senior_moderator', 'users.temporary_ban'),
  ('senior_moderator', 'users.unban'),
  ('senior_moderator', 'users.revoke_sessions'),
  ('senior_moderator', 'users.warn'),
  ('senior_moderator', 'rooms.view_active'),
  ('senior_moderator', 'rooms.spectate'),
  ('senior_moderator', 'rooms.kick_players'),
  ('senior_moderator', 'rooms.close'),
  ('senior_moderator', 'matches.view_game_events'),
  ('senior_moderator', 'matches.force_terminate'),
  ('senior_moderator', 'reports.view'),
  ('senior_moderator', 'reports.resolve'),
  ('senior_moderator', 'chat.delete_messages'),
  ('senior_moderator', 'messages.direct'),
  ('senior_moderator', 'messages.room'),
  ('senior_moderator', 'staff.access_chat'),
  ('senior_moderator', 'chat.pin_message'),
  ('senior_moderator', 'analytics.view'),
  ('senior_moderator', 'cosmetics.staff_badge'),
  ('senior_moderator', 'voice.moderate'),
  ('senior_moderator', 'voice.mute_players'),
  ('senior_moderator', 'voice.remove_players'),
  ('senior_moderator', 'users.force_disconnect'),
  ('senior_moderator', 'reports.assign'),
  ('senior_moderator', 'staff.view_moderation_history'),
  ('senior_moderator', 'chat.winner_congratulations'),
  ('senior_moderator', 'chat.mini_celebrations'),
  ('senior_moderator', 'voice.manage_settings'),
  ('senior_moderator', 'cosmetics.avatar_frames'),
  ('moderator', 'users.view_match_history'),
  ('moderator', 'users.view_punishment_history'),
  ('moderator', 'users.manage_internal_notes'),
  ('moderator', 'users.change_username'),
  ('moderator', 'users.change_avatar'),
  ('moderator', 'users.mute'),
  ('moderator', 'users.temporary_ban'),
  ('moderator', 'users.unban'),
  ('moderator', 'users.revoke_sessions'),
  ('moderator', 'users.warn'),
  ('moderator', 'rooms.view_active'),
  ('moderator', 'rooms.spectate'),
  ('moderator', 'rooms.kick_players'),
  ('moderator', 'rooms.close'),
  ('moderator', 'matches.view_game_events'),
  ('moderator', 'matches.force_terminate'),
  ('moderator', 'reports.view'),
  ('moderator', 'reports.resolve'),
  ('moderator', 'chat.delete_messages'),
  ('moderator', 'messages.direct'),
  ('moderator', 'messages.room'),
  ('moderator', 'staff.access_chat'),
  ('moderator', 'chat.pin_message'),
  ('moderator', 'analytics.view'),
  ('moderator', 'cosmetics.staff_badge'),
  ('moderator', 'voice.moderate'),
  ('moderator', 'voice.mute_players'),
  ('moderator', 'voice.remove_players'),
  ('support', 'users.view_match_history'),
  ('support', 'users.view_punishment_history'),
  ('support', 'users.manage_internal_notes'),
  ('support', 'users.change_username'),
  ('support', 'users.change_avatar'),
  ('support', 'users.revoke_sessions'),
  ('support', 'users.warn'),
  ('support', 'reports.view'),
  ('support', 'messages.direct'),
  ('support', 'staff.access_chat'),
  ('support', 'cosmetics.staff_badge'),
  ('game_operator', 'rooms.view_active'),
  ('game_operator', 'rooms.spectate'),
  ('game_operator', 'rooms.kick_players'),
  ('game_operator', 'rooms.close'),
  ('game_operator', 'matches.view_game_events'),
  ('game_operator', 'matches.force_terminate'),
  ('game_operator', 'rooms.create_advanced'),
  ('game_operator', 'games.manage_bots'),
  ('game_operator', 'tournaments.create'),
  ('game_operator', 'tournaments.manage_participants'),
  ('game_operator', 'messages.room'),
  ('game_operator', 'chat.winner_congratulations'),
  ('game_operator', 'chat.mini_celebrations'),
  ('game_operator', 'staff.access_chat'),
  ('game_operator', 'cosmetics.staff_badge'),
  ('analyst', 'analytics.view'),
  ('analyst', 'matches.view_game_events'),
  ('analyst', 'users.view_match_history'),
  ('analyst', 'rooms.view_active'),
  ('analyst', 'staff.access_chat');

-- Carry existing staff over: the bootstrap admin becomes the Owner, other admins Administrators,
-- moderators Moderators. Nobody loses access during the migration.
INSERT INTO staff_assignments (id, user_id, role_id, granted_by, granted_at)
  SELECT 'sa_' || lower(hex(randomblob(10))), user_id, 'owner', 'migration', granted_at
  FROM roles WHERE role = 'admin' AND granted_by = 'bootstrap' ORDER BY granted_at LIMIT 1;
INSERT INTO staff_assignments (id, user_id, role_id, granted_by, granted_at)
  SELECT 'sa_' || lower(hex(randomblob(10))), r.user_id, 'administrator', 'migration', r.granted_at
  FROM roles r WHERE r.role = 'admin'
    AND NOT EXISTS (SELECT 1 FROM staff_assignments a WHERE a.user_id = r.user_id AND a.role_id = 'owner');
INSERT INTO staff_assignments (id, user_id, role_id, granted_by, granted_at)
  SELECT 'sa_' || lower(hex(randomblob(10))), r.user_id, 'moderator', 'migration', r.granted_at
  FROM roles r WHERE r.role = 'moderator'
    AND NOT EXISTS (SELECT 1 FROM roles x WHERE x.user_id = r.user_id AND x.role = 'admin');

INSERT INTO staff_config (key, value_json, updated_by, updated_at) VALUES
  ('twoPersonApproval', 'false', 'system', 0),
  ('elevatedModeMinutes', '10', 'system', 0);
