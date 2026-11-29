# Admin panel

The staff console lives at `/admin` (web: `apps/web/src/pages/Admin.tsx` and `apps/web/src/pages/admin/*`;
API: `apps/worker/src/routes/admin.ts` and `apps/worker/src/admin/*`).

## Access rules

- Every `/api/admin/*` route needs a signed-in player with a profile, the `admin` or `moderator` role,
  an enrolled authenticator (TOTP) and a valid step-up token (`X-Admin-Step-Up`, one day, ended by
  "Lock panel").
- **Fresh proof** (sign-in or authenticator code from the last 10 minutes) is also required for:
  role changes, platform settings, recovery codes, platform-wide broadcasts, voiding a finished
  match and CSV exports. The panel asks for a new code automatically.
- Every mutation is rate-limited and written to the hash-chained, append-only audit log.
- Moderators never see email addresses.

## Features

| Feature | Route | Role |
| --- | --- | --- |
| Overview (totals, 7 days) | `GET /admin/overview` | staff |
| Activity by game (finished matches per day, voided, average length, open tables) | `GET /admin/stats/games?days=7\|14\|30` | staff |
| Users: search, suspend, sessions, roles, mute, rename, rating | `/admin/users…` | staff (roles, rating: admin) |
| Player detail: ratings, matches, reports, sessions, friends | `GET /admin/users/:id` | staff |
| Moderation history (audit rows about the player) and reports filed by the player | `GET /admin/users/:id/history` | staff |
| Message one player (stored notification "announcement") | `POST /admin/announcements` `{audience:"user", userId, title, text}` | staff |
| Broadcast to every player (stored for every active player and pushed live; max 5 per hour in total) | `POST /admin/announcements` `{audience:"all", title, text}` | admin + fresh proof |
| Announcement history | `GET /admin/announcements` | staff |
| Matches with filters (game, status, player id, from/to UTC day, paging) | `GET /admin/matches?game&status&user&from&to&cursor` | staff |
| Void the running match of a room (technical failure: no result, no rating/stat change) | `POST /admin/rooms/:id/void-match` `{reason}` | staff |
| Void a finished match (status `void`, rating changes and W/D/L taken back, idempotent) | `POST /admin/matches/:id/void` `{reason}` | admin + fresh proof |
| CSV export of users / matches (max 5000 rows, same filters as the list) | `GET /admin/export/users`, `GET /admin/export/matches?…` | admin + fresh proof |
| Rooms: list, kick, close | `/admin/rooms…` | staff |
| Games on/off, reports, integrity flags, audit (+verify), security events, settings | existing routes | see routes |

The site-wide banner (`announcement`), the maintenance message and the "room creation open" switch are
platform settings (Settings tab).

### Voiding a finished match

Each `match_participants` row stores that player's own `rating_delta`. Voiding subtracts that delta
from the player's current rating (it does not restore `rating_before`, which would erase later
games), decrements matches / rated / win / draw / loss, clears `rating_delta` (so period
leaderboards drop it) and sets `game_sessions.status = 'void'`. Everything runs in one D1 batch; each
statement is guarded by "the match is still finished" and the status flip runs last, so repeated or
concurrent requests change nothing. Later matches are not recalculated (Elo is path dependent).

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
