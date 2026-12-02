# Authorization Matrix

Every row is enforced **server-side** in the Worker or Durable Object. Hiding a button in the UI
is never relied upon. Columns answer the five questions from the spec (§7):
who is authenticated, permission, ownership, valid state, allowed now (rate/recency).

Legend: **Anon** = no token · **User** = verified token + active profile ·
**Verified** = User whose identity is verified (provider google/facebook, or password with
`email_verified`) · **Guest** = User signed in with Firebase anonymous auth (never Verified, never
staff; only while the `guestAccess` setting is on) · **Player** = Verified or Guest ·
**Staff(p)** = active staff access holding permission `p` (RBAC, see below) + enrolled MFA + valid
step-up token · **Fresh** = sign-in or authenticator code within the elevated-mode window
(`staff_config.elevatedModeMinutes`, default 10) · **Recent** = `auth_time` ≤ 10 minutes ago.

## REST API

| Endpoint | Min. principal | Ownership / resource rule | State rule | Rate limit key |
|---|---|---|---|---|
| `GET /api/health`, `GET /api/config/public`, `GET /api/games` | Anon | — | — | IP |
| `GET /api/me` | Token (profile optional) | self | account not deleted | user |
| `POST /api/me/profile` | Token | self; one profile per Firebase uid | no existing profile; username unique & not reserved | user + IP (strict) |
| `PATCH /api/me/profile` | User | self; only `username`, `avatar`, `locale`, `showOnline` | username unique & not reserved | user |
| `DELETE /api/me` | User + Recent (guests: User, Firebase cannot re-authenticate them) | self | a seat in a running match is forfeited (the user leaves first); staff access is revoked; open sockets are closed | user (strict) |
| `GET /api/me/sessions`, `GET /api/me/login-history` | User | self | — | user |
| `POST /api/me/sessions/revoke` | User | session.user_id = self | not already revoked | user |
| `POST /api/me/sessions/revoke-all` | User | self | — | user |
| `GET /api/me/active-game` | User | self | member row active | user |
| `GET /api/me/matches`, `GET /api/me/stats` | User | self | — | user |
| `GET /api/users/:id` | User | public fields only; blocked-by-target → 404 | target active | user |
| `GET /api/users/search` | User | public fields; excludes users who blocked caller | `q` ≥ 3 chars | user (search) |
| `GET /api/friends`, `DELETE /api/friends/:id` | User | friendship row contains self | friendship exists | user |
| `GET /api/friend-requests` | User | from or to = self | — | user |
| `POST /api/friend-requests` | Verified (guests: `guest_restricted`) | to ≠ self; no block either way | not already friends / pending; ≤ 50 pending outgoing | user (social) |
| `POST /api/friend-requests/:id/accept` `/reject` | Verified | request.to = self | status pending | user (social) |
| `POST /api/friend-requests/:id/cancel` | User | request.from = self | status pending | user |
| `GET/POST/DELETE /api/blocks` | User | blocker = self; target ≠ self | — | user |
| `GET /api/notifications`, `POST /api/notifications/read` | User | notification.user_id = self | — | user |
| `GET /api/invitations` | User | to = self | not expired | user |
| `POST /api/invitations` | Verified | caller is an active member of the room; target is a friend (any member, if the table allows invites) or anyone (host / site admin at the table); not blocked by the caller **or the host** | room open / joinable; ≤ 1 pending per (room,target) | user (social) |
| `POST /api/invitations/:id/accept` `/reject` | Verified | invitation.to = self; accept refused when the host and the invitee blocked each other | pending, not expired | user |
| `POST /api/invite-links` | Verified | caller is host of room | room not finished | user (social) |
| `GET /api/invite-links/:code` | User | code valid for that room only | not expired, uses left | user (join) |
| `GET /api/presence/online` | User | public presence of users with `showOnline` | — | user |
| `GET /api/rooms` | User | invite-only rooms only if member/invitee | — | user |
| `POST /api/rooms` | Player | host = self | caller has no other active room; ≤ 3 rooms created / 10 min | user (room create) |
| `GET /api/rooms/:id` | User | public info; never password/hash/hidden state | — | user |
| `POST /api/rooms/:id/join` | Player | — | capacity; password or invite grant; not banned; not blocked by host | user (join) + room-local password limiter |
| `POST /api/rooms/:id/leave` | User | member = self | — | user |
| `POST /api/rooms/:id/ticket` | User | member = self | room not closed | user (ticket) |
| `GET /api/rooms/:id/ws` | Ticket + Origin | ticket.user is member | ticket unused, ≤ 30 s | IP (ws) |
| `POST /api/lobby/ticket`, `GET /api/lobby/ws` | User / Ticket + Origin | self | — | user (ticket) |
| `POST /api/reports` | User | reporter = self; target ≠ self and exists; `roomId` only for a room the reporter was in | ≤ 10 reports / day | user (report) |
| `GET /api/leaderboards/*`, `GET /api/leaders` | User | public fields | — | user |
| `GET /api/admin/mfa/status` | admin/mod role (no step-up) | self | — | user (admin) |
| `POST /api/admin/mfa/enroll/start` `/confirm` | admin/mod role + Recent | self | not enrolled (or re-enroll with step-up) | user (mfa) |
| `POST /api/admin/mfa/verify` `/recover` | admin/mod role | self | enrolled; ≤ 5 failures / 15 min | user (mfa) |
| `GET /api/admin/overview`, `/users`, `/users/:id`, `/games`, `/me/access` | Staff (any permission) | `/users/:id` returns each section only with its permission: email `users.view_email`, matches `users.view_match_history`, reports `users.view_punishment_history` or `reports.view`, sessions/devices/countries `users.view_connection_details` | — | user (admin) |
| `POST /api/admin/users/:id/suspend` | Staff(`users.temporary_ban`) ≤ role limit; `permanent: true` needs Staff(`users.permanent_ban`) | see **Target protection** | — | user (admin write) |
| `POST /api/admin/users/:id/unsuspend` | Staff(`users.unban`); a permanent ban also needs Staff(`users.permanent_ban`) | see **Target protection** (`users.unban` is a platform permission, not game-scoped) | — | user (admin write) |
| `POST /api/admin/users/:id/mute` `/unmute` | Staff(`users.mute`) ≤ role limit | target protection | — | user (admin write) |
| `POST /api/admin/users/:id/revoke-sessions` | Staff(`users.revoke_sessions`) | self always allowed; others: target protection | — | user (admin write) |
| `POST /api/admin/users/:id/disconnect` | Staff(`users.force_disconnect`) | target protection; game scope = the target's current table | target seated | user (admin write) |
| `POST /api/admin/users/:id/rename` `/avatar` | Staff(`users.change_username` / `users.change_avatar`) | target protection | — | user (admin write) |
| `POST /api/admin/users/:id/rating` | Staff(`users.modify_rating`, game) + Fresh | target ≠ self | — | user (admin write) |
| `GET/POST/PUT/DELETE /api/admin/users/:id/notes` | Staff(`users.manage_internal_notes`) | edit/delete own notes (Owner: any) | — | user (admin write) |
| `GET /api/admin/users/:id/history` | Staff(`users.view_punishment_history`) | — | — | user (admin) |
| `GET /api/admin/online`, `/rooms` | Staff(`rooms.view_active`) | list filtered to the permission's games | — | user (admin) |
| `POST /api/admin/rooms/:id/kick` | Staff(`rooms.kick_players`, room game) | target not Owner / administrator-level / self | room active | user (admin write) |
| `POST /api/admin/rooms/:id/close` | Staff(`rooms.close`, room game) | — | room active | user (admin write) |
| `POST /api/admin/rooms/:id/void-match` | Staff(`matches.force_terminate`, room game) | — | match running | user (admin write) |
| `GET /api/admin/matches` | Staff(`matches.view_game_events`) | filtered to the permission's games | — | user (admin) |
| `POST /api/admin/matches/:id/void` | Staff(`matches.void_finished`, match game) + Fresh | — | finished | user (admin write) |
| `GET /api/admin/stats/games` | Staff(`analytics.view`) | — | — | user (admin) |
| `PUT /api/admin/games/:id` | Staff(`games.toggle`, game) | — | — | user (admin write) |
| `GET /api/admin/reports` | Staff(`reports.view`) | reports from rooms of the permission's games (reports without a room: global holders only) | — | user (admin) |
| `POST /api/admin/reports/:id/resolve` | Staff(`reports.resolve`, report game) | — | open | user (admin write) |
| `POST /api/admin/reports/:id/assign` | Staff(`reports.assign`, report game) | assignee must hold `reports.view` for that game | open | user (admin write) |
| `GET /api/admin/integrity`, `POST /integrity/:id/resolve` | Staff(`matches.view_game_events` / `reports.resolve`), global | — | open | user (admin write) |
| `POST /api/admin/announcements` | `audience: user` Staff(`messages.direct`); `audience: all` Staff(`messages.broadcast`) + Fresh, ≤ 5 / hour | — | — | user (admin write) |
| `GET /api/admin/audit`, `/audit/verify` | Staff(`audit.view`) | — | — | user (admin) |
| `GET /api/admin/security-events` | Staff(`security.view_events`) | — | — | user (admin) |
| `GET /api/admin/export/users`, `/export/matches` | Staff(`data.export_csv`) + Fresh | — | — | user (export) |
| `GET /api/admin/settings` | Staff(any settings permission) | response lists the editable keys | — | user (admin) |
| `PUT /api/admin/settings` | Staff + Fresh; each **changed** key needs its permission (`registrationOpen`/`guestAccess`: `settings.registration`; `roomCreationOpen`/`maxRoomsPerUser`: `settings.room_creation`; `maintenanceMessage`: `settings.maintenance`; `announcement`: `announcements.manage`; or `settings.global`) | — | — | user (admin write) |
| `GET /api/admin/staff`, `/staff/:id`, `/approvals` | Owner, Staff(`staff.manage_moderators`) or Staff(`staff.view_activity`) | — | — | user (admin) |
| `GET /api/admin/roles` | Staff | — | — | user (admin) |
| `POST/PUT/DELETE /api/admin/roles[/:id]` | Staff(`roles.create`) = Owner + Fresh | no owner-only permission in a role; Owner role not editable; built-in templates cannot be archived | — | user (admin write) |
| `POST/DELETE /api/admin/staff/:id/assignments[/:aid]` | Fresh + delegation rule (below) | target ≠ self, not Owner, not guest; administrator-level target only by the Owner; never the `owner` role | — | user (admin write) |
| `POST /api/admin/users/:id/roles` (legacy) | as above, for the built-in Moderator role | — | — | user (admin write) |
| `POST/DELETE /api/admin/staff/:id/grants[/:gid]` | Fresh + Staff(`permissions.grant`) = Owner | as above | — | user (admin write) |
| `POST /api/admin/approvals/:id/approve` `/reject` | Fresh + administrator-level staff (Owner or `staff.manage_moderators`) | approver ≠ requester and ≠ target; the requester's rights are re-checked before the change runs | pending, not expired | user (admin write) |
| `GET/PUT /api/admin/staff-config` | Staff(`staff.manage_permissions`) = Owner (+ Fresh for PUT) | enabling two-person approval needs a second administrator; while on, weakening it needs approval | — | user (admin write) |
| `GET /api/admin/staff-activity` | Staff(`staff.view_activity`): all actions; Staff(`staff.view_moderation_history`): moderation actions only; `scope=permissions` needs `staff.view_activity` | — | — | user (admin) |

### Staff RBAC rules

- **Default deny.** Every `/api/admin/*` route declares its permission (`perm(...)` or `staffGuard` +
  `assertCan`); access is resolved from D1 on every request (`apps/worker/src/staff/access.ts`), never
  from the client. The decision logic is the pure, unit-tested `StaffAccess` / `delegationError` in
  `packages/shared/src/permissions.ts`.
- **Additive roles, individual grants.** A staff member may hold several roles (optionally limited to
  games and/or with an expiry). An individual `allow` grant adds one permission; a `deny` grant removes
  one permission from every role (never from the Owner). Expired assignments and grants are ignored
  at query time.
- **Game scopes.** A game-scoped permission satisfies only checks for a resource of that game (room,
  match, report). Player-level actions with a scoped permission work only while the player sits at a
  table of that game.
- **Owner-only permissions** (`roles.create`, `permissions.grant`, `staff.manage_admins`,
  `staff.manage_permissions`, `staff.configure_ban_limits`, `staff.grant_temporary_privileges`,
  `staff.manage_fun_privileges`) are never part of a role or a grant. The Owner comes only from the
  trusted bootstrap (configured UID **and** verified email, once, while no Owner exists; a partial
  unique index allows one active Owner).
- **Delegation (no escalation).** Handing out (or taking away) access needs `staff.manage_moderators`
  for a role or `permissions.grant` for a grant; administrator-level (`elevated`) permissions need
  `staff.manage_admins`; the actor must hold every permission for every game in question; temporary
  access needs `staff.grant_temporary_privileges`.
- **Target protection** for moderation actions: never yourself or the Owner; administrator-level staff
  only by the Owner; other staff only with `staff.manage_moderators`.
- **Revocation.** Every access change (assignment, grant, role edit, role archive) rotates the target's sign-in sessions (`sessions_valid_after`),
  deletes their admin step-up tokens, re-derives their public tier and writes `staff.*` audit rows
  and a `privilege.changed` security event.
- **Working modes** (Read-only, Moderation, Game operations, Elevated) only change the panel. Elevated
  mode asks for a fresh authenticator code; the server enforces the fresh-proof window itself.

## WebSocket messages (RoomDO)

| Message | Who | Rule |
|---|---|---|
| `ping` | any socket | — |
| `sync` | member/spectator | returns caller's own view only |
| `chat.send` | room member or spectator | chat enabled; not muted; ≤ 300 chars; 5 / 10 s |
| `room.ready` | seated member | phase = waiting |
| `room.start` | host | phase = waiting; min players satisfied (bots count) |
| `room.addBot` / `room.removeBot` | host or site admin at the table (admin tier checked live) | phase = waiting; bots allowed; seat free |
| `room.kick` | host (not admin/self) | phase = waiting; during a match only a site admin at the table (the seat is forfeited and a bot finishes it) |
| `room.mute` | host | target is member; target not admin |
| `room.transferHost` | host | target is human member |
| `room.updateSettings` | host | phase = waiting; settings validated by game config schema |
| `game.action` | the seat owner (human, not bot-controlled) | engine says it is this seat's turn; `rev` matches; action id unseen; action legal |
| `room.leave` | member | during match: the seat is forfeited (last place, rated) and a bot finishes it; the member can no longer reconnect to that match. If every human has left, the match is recorded with placements by leave order |
| `room.seat` | seated member | phase = waiting; target seat empty |

Bot table talk (`kind: "bot"`) is produced by the RoomDO alarm only; clients cannot send it, and it carries a line key from `BOT_CHAT_LINES`, never free text.

## GameChatDO messages (one chat room per game type)

| Message | Who | Rule |
|---|---|---|
| ticket `POST /api/chat/:game/ticket` | signed-in user with a profile | `:game` must be a known game type; `RL_TICKET` |
| `chat.send` | the socket's user | sanitised text 1–300 chars; 5 per 10 s per user; socket token bucket 20 / 10 per s |
| server → `chat`, `online` | — | delivered only to sockets of the same game's chat room |

## LobbyDO messages

| Message | Who | Rule |
|---|---|---|
| `presence.set` | the socket's user | status ∈ {online, away}; 6 / min |
| server → `notification`, `presence.friend` | — | delivered only to the owning user / to that user's friends |
