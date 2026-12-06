# Admin panel

The staff console lives at `/admin` (web: `apps/web/src/pages/Admin.tsx` and `apps/web/src/pages/admin/*`;
API: `apps/worker/src/routes/admin.ts` and `apps/worker/src/admin/*`).

## Access rules

- Every `/api/admin/*` route needs a signed-in player with a profile, **staff access** (at least one
  active role assignment or permission grant), an enrolled authenticator (TOTP) and a valid step-up
  token (`X-Admin-Step-Up`, one day, ended by "Lock panel"). Guests are never staff.
- Each route then checks its own **permission** (default deny); see
  [AUTHORIZATION_MATRIX.md](security/AUTHORIZATION_MATRIX.md) for the permission behind every route.
- **Fresh proof** (sign-in or authenticator code within the elevated-mode window, 10 minutes by
  default, configurable 5–60 by the Owner) is also required for permissions marked `fresh` and for
  every staff change: roles, assignments, grants, approvals, platform and staff settings, broadcasts,
  rating changes, voiding a finished match and CSV exports. The panel asks for a new code automatically.
- Every mutation is rate-limited and written to the hash-chained, append-only audit log.
- Email addresses, devices and countries are shown only with `users.view_email` /
  `users.view_connection_details`.

## Staff roles and permissions (RBAC)

The permission catalog (68 keys in 8 groups) and the built-in role templates live in
`packages/shared/src/permissions.ts`; the Worker side is `apps/worker/src/staff/access.ts` (loading,
guards, target protection) and `apps/worker/src/admin/staff.ts` (management API). Tables: migration
`0007_staff_rbac.sql` (see [DATABASE.md](architecture/DATABASE.md)).

| Template | Summary | Suspend / mute limit |
| --- | --- | --- |
| Owner | Everything, including Owner-only staff and security controls. Exactly one; only from the trusted bootstrap. | none |
| Administrator | Every permission except the Owner-only ones. | none |
| Senior Moderator | Moderator + force disconnect, report assignment, staff moderation history, chat privileges. | 30 days / 14 days |
| Moderator | Chat and table moderation, reports, short punishments, internal notes, direct messages. | 7 days / 72 h |
| Support | Player history, notes, sign-outs, renames, warnings, direct messages. | none allowed |
| Game Operator | Rooms, kicks, closing rooms, stopping matches. No private account data. | none allowed |
| Analyst | Read-only analytics and match activity. | none allowed |

- **Custom roles** (Owner): any assignable permissions, a name, a description and punishment limits.
  Built-in templates can be edited (not archived); custom roles can be archived (their assignments are
  revoked).
- **Assignments**: several roles per person, each optionally limited to games and/or temporary.
- **Individual permissions** (Owner): `allow` adds one permission (optionally temporary or per game);
  `deny` removes one permission from all roles without removing the role.
- **Owner-only permissions** never enter a role or grant. **Administrator-level** permissions (email,
  connection details, permanent bans, ratings, settings, audit, exports, broadcasts, …) are handed out
  only by the Owner, and their holders are protected like administrators.
- **No escalation**: nobody changes their own access or the Owner's, and nobody hands out a
  permission (or a game) they do not hold.
- **Two-person approval** (optional, Owner setting): appointing administrator-level staff, granting
  administrator-level permissions and weakening the staff security settings create a pending request
  that a second administrator-level staff member must approve within 3 days. The requester's rights
  are checked again when it is approved.
- **Revocation**: every change signs the target out (session rotation), ends their admin step-up and
  re-derives their public staff badge. Expired access stops working immediately (it is ignored when
  permissions are resolved on each request).
- The legacy `roles` table (admin / moderator) is now only the public badge tier, derived from RBAC.
  Existing staff were carried over by the migration: bootstrap admin → Owner, other admins →
  Administrator, moderators → Moderator.

### Working modes

The panel header offers **Read-only** (the panel refuses its own changes), **Moderation** and
**Game operations** (fewer tabs) and **Elevated privileges** (asks for a fresh authenticator code and
shows a countdown). Modes never grant anything: the server checks permissions on every request.

### Staff & Permissions tab

Staff members (roles, temporary access, missing authenticator), member detail (effective permissions
with their sources, assignments, individual permissions, permission history), roles and the grouped
**Permission Manager** (toggles per group, Owner-only / administrator-level / per-game / "feature
coming" markers, punishment limits), role comparison, temporary privileges, approvals, staff activity,
permission history and staff security settings. Permissions whose feature is not built yet are marked
`planned` in the catalog and "Feature coming" in the panel; they can be assigned in advance but unlock
nothing today.

## Features

| Feature | Route | Permission |
| --- | --- | --- |
| Overview (totals, 7 days) | `GET /admin/overview` | any staff |
| Activity by game (finished matches per day, voided, average length, open tables) | `GET /admin/stats/games?days=7\|14\|30` | `analytics.view` |
| Users: search | `GET /admin/users` | any staff (email with `users.view_email`) |
| Suspend (temporary ≤ role limit / permanent), lift | `POST /admin/users/:id/suspend` `{days, reason, permanent}`, `/unsuspend` | `users.temporary_ban` / `users.permanent_ban`, `users.unban` |
| Mute chat, rename, reset avatar, sign out everywhere, disconnect from table | `/admin/users/:id/mute` `/rename` `/avatar` `/revoke-sessions` `/disconnect` | `users.mute`, `users.change_username`, `users.change_avatar`, `users.revoke_sessions`, `users.force_disconnect` |
| Set a rating | `POST /admin/users/:id/rating` | `users.modify_rating` (per game) + fresh proof |
| Player detail: ratings, matches, reports, sessions, friends | `GET /admin/users/:id` | any staff; sections need their permission |
| Internal staff notes | `/admin/users/:id/notes` | `users.manage_internal_notes` |
| Moderation history (audit rows about the player) and reports filed by the player | `GET /admin/users/:id/history` | `users.view_punishment_history` |
| Message one player (stored notification "announcement") | `POST /admin/announcements` `{audience:"user", userId, title, text}` | `messages.direct` |
| Broadcast to every player (max 5 per hour in total) | `POST /admin/announcements` `{audience:"all", title, text}` | `messages.broadcast` + fresh proof |
| Announcement history | `GET /admin/announcements` | `messages.direct`, `messages.broadcast` or `announcements.manage` |
| Matches with filters (game, status, player id, from/to UTC day, paging) | `GET /admin/matches?game&status&user&from&to&cursor` | `matches.view_game_events` (per game) |
| Void the running match of a room | `POST /admin/rooms/:id/void-match` `{reason}` | `matches.force_terminate` (per game) |
| Void a finished match (rating changes and W/D/L taken back, idempotent) | `POST /admin/matches/:id/void` `{reason}` | `matches.void_finished` (per game) + fresh proof |
| CSV export of users / matches (max 5000 rows) | `GET /admin/export/users`, `GET /admin/export/matches?…` | `data.export_csv` + fresh proof |
| Rooms: list, kick, close | `/admin/rooms…` | `rooms.view_active`, `rooms.kick_players`, `rooms.close` (per game) |
| Reports: list, resolve, assign, "assigned to me" | `/admin/reports…` | `reports.view`, `reports.resolve`, `reports.assign` (per game) |
| Games on/off | `PUT /admin/games/:id` | `games.toggle` (per game) |
| Audit (+verify), security events | `/admin/audit`, `/admin/security-events` | `audit.view`, `security.view_events` |
| Platform settings (incl. guest play) | `GET/PUT /admin/settings` | per key, see the authorization matrix; fresh proof |
| Staff, roles, assignments, grants, approvals, staff settings, staff activity | `/admin/staff…`, `/admin/roles…`, `/admin/approvals…`, `/admin/staff-config`, `/admin/staff-activity` | see "Staff roles and permissions" |

The site-wide banner (`announcement`), the maintenance message and the "room creation open" switch are
platform settings (Settings tab).

### Voiding a finished match

Each `match_participants` row stores that player's own `rating_delta`. Voiding subtracts that delta
from the player's current rating (it does not restore `rating_before`, which would erase later
games), decrements matches / rated / win / draw / loss (classified with the stored `team` exactly as the match was counted), clears `rating_delta` (so period
leaderboards drop it) and sets `game_sessions.status = 'void'`. Everything runs in one D1 batch; each
statement is guarded by "the match is still finished" and the status flip runs last, so repeated or
concurrent requests change nothing. Later matches are not recalculated (Elo is path dependent).

## Guest players

Players can choose **Play as guest** on the sign-in page (Firebase anonymous sign-in). A guest
creates a profile and can create/join tables and chat, but cannot send friend requests, invitations
or invite links (`guest_restricted`) and can never hold a staff role. Settings → "Link Google
account" turns the guest into a full account with the same uid (profile, ratings and history stay).
The Owner (or `settings.registration`) can switch guest play off with the `guestAccess` setting.
**Firebase Console → Authentication → Sign-in method → Anonymous must be enabled** for guest play to
work.

## Notifications for players

Live notifications arrive over the lobby socket and are shown as a toast stack at the top of every
page, game tables included (`apps/web/src/components/notify/*`): kind colour and icon, actor
avatar, ~8 s lifetime (invitations 15 s), paused on hover/focus and while the tab is hidden, with
Join/Decline (invitations) and Accept/Decline (friend requests) buttons. Optional Web Audio chime
(mute on the Notifications page, stored in localStorage), a pulsing unread badge, a `(N) …` tab
title and, after an explicit opt-in, system notifications while the tab is in the background.

## Not implemented

- Chat moderation (view/delete room or game chat messages): chat history lives inside `RoomDO` and
  `GameChatDO` storage, which have no admin RPC to list or delete messages.
