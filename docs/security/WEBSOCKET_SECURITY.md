# WebSocket & Real-Time Security

Real-time communication uses secure WebSockets (`wss://` in all deployed environments) terminating in Cloudflare Durable Objects (`RoomDO` per room and `LobbyDO` singleton) via the **WebSocket Hibernation API**.

## 1. Connection Authentication (No Tokens in URLs)

Long-lived Firebase ID tokens are **never** sent in WebSocket query strings (which leak into proxy/access logs and browser histories). Instead, Croco Games uses a two-step one-time ticket flow:

1. Client calls `POST /api/rooms/:id/ticket` (or `POST /api/lobby/ticket`, or `POST /api/chat/:game/ticket` for a game's chat room) with its Bearer Firebase ID token.
2. The Worker verifies the token, enforces rate limits (`RL_TICKET`), and calls `RoomDO.issueTicket(userId)` (or `LobbyDO.issueTicket(userId)`).
   - `RoomDO` verifies the room is open, the user is a current member, and the user has < 5 outstanding tickets.
   - Generates a 256-bit cryptographically random ticket (`randomToken(32)`), persists only `SHA-256(ticket)` + `userId` + `exp = now + 30s` in DO storage, and returns the raw ticket.
3. Client opens `wss://<api>/api/rooms/:id/ws` with `Sec-WebSocket-Protocol: croco.v1, t.<ticket>`.
4. Both the Worker (`assertWsOrigin`) and the Durable Object validate:
   - `Upgrade: websocket` header present.
   - `Origin` header matches the environment's exact `ALLOWED_ORIGINS` allowlist (**CSWSH defense**).
   - Subprotocol contains `croco.v1` and a syntactically valid `t.<ticket>`.
   - `SHA-256(ticket)` exists in DO storage, is immediately deleted (**strict single-use**, even if expired/invalid), is unexpired, and `room.members[userId]` is still valid.
5. On acceptance, the DO responds with `101 Switching Protocols` and `Sec-WebSocket-Protocol: croco.v1`, tags the socket with `[userId]`, and serializes `{ userId }` as the socket attachment.

## 2. Connection Lifecycle & Device Ownership

- **Per-room socket cap**: `RoomDO` rejects upgrades above `LIMITS.ws.maxSocketsPerRoom` (20) with `429`.
- **Single active device per seat**: in `RoomDO`, accepting a new authenticated socket for `userId` closes any older socket for the same `userId` with application code `4001` (`superseded`). Two devices can never race to control the same seat.
- **Lobby socket cap**: `LobbyDO` caps concurrent tabs/devices at 5 per user (closing the oldest with `4001`).
- **Zero-CPU heartbeats**: both DOs configure `setWebSocketAutoResponse('{"type":"hb"}', '{"type":"hb_ack"}')`. Clients send heartbeats every 25 seconds without waking hibernated Durable Objects or consuming CPU/request quotas.
- **Graceful reconnect**: `TicketSocket` (`apps/web/src/lib/socket.ts`) uses capped exponential backoff with random jitter and stops reconnecting permanently on terminal close codes (`4001` superseded, `4002` kicked, `4003` room closed, `4004` unauthorized).

## 3. Incoming Frame Validation & Flood Protection

Every frame reaching `webSocketMessage` goes through:

1. **Text-only check**: binary `ArrayBuffer` frames close the socket with `1008` (`policy`).
2. **Size limit** (UTF-8 bytes, checked before JSON parsing): frames > 4,096 bytes (`RoomDO`, `GameChatDO`) or > 1,024 bytes (`LobbyDO`) close the socket (`1009` / `1008`). Voice signaling frames in `RoomDO` may carry SDP up to the voice limit; any other message type above 4,096 bytes is still refused after parsing.
3. **Token-bucket flood limit**:
   - `RoomDO`: 20-message burst, 10 messages/sec refill; excess closes with `4008` (`rateLimited`) and logs `ws.rejected`.
   - `LobbyDO`: 6-message burst, 0.1/sec refill (`presence.set`).
   - Chat messages additionally pass through a per-user `SlidingWindowCounter` (5 messages / 10 seconds).
4. **Schema allowlist**: JSON parsed in `try/catch` and validated against strict discriminated unions (`clientRoomMessageSchema`, `clientLobbyMessageSchema`). Unknown message types or extra fields return `bad_message`; > 20 malformed frames disconnect the socket (`1008`).
5. **Membership & role authorization**: identity comes exclusively from `ws.deserializeAttachment().userId` — never from the message body. Host-only commands (`room.start`, `room.transferHost`, `room.updateSettings`) check `room.hostId === userId`. Table management (`room.kick`, `room.mute`, `room.addBot`, `room.removeBot`) is allowed to the host **or a site admin at the table** — the admin tier is re-checked live in D1 (cached 30 s), never taken from the badge cached at join. During a running match only site admins may remove players. Hosts cannot kick or mute administrators. Changing settings resets every Ready flag.
6. **Access ends with membership**: a member who left or was removed during a running match stays in the room record only for the result (`departed`); kicked users are `banned`. Neither gets a new ticket, a socket upgrade or an invitation. Suspension, "sign out everywhere", device revocation and account deletion close the user's open lobby, game-chat and room sockets (`apps/worker/src/sessions.ts`); chat sends also re-check the account status.
7. **Blocks**: a blocked pair (either direction) never sees each other's messages in table or game chats, never hears each other in voice, and cannot be seated together through another member's invitation.

## 4. Game Action Integrity & Private State Isolation

- **Seat binding**: `game.action` maps `userId → member.seat`. Spectators and bot-controlled/forfeited seats cannot submit moves.
- **Idempotency & replay defense**: `msg.id` is checked against the last 256 processed action IDs (`game.processed`). Duplicate IDs receive `ack` without re-executing.
- **Optimistic revision lock**: `msg.rev` must equal `game.rev`; stale revisions return `stale_revision` along with a fresh redacted state frame.
- **Per-seat redaction**: `broadcastGame` and `sendHello` compute `engine.view(game.state, seat)` per recipient seat (spectators receive `seat = null`). Private cards, face-down discards, deck order, and boneyard tiles are never serialized to unauthorized sockets.
- **Presence privacy (`LobbyDO`)**: live presence updates (`online`, `away`, `in_game`, `offline`) are pushed only to online friends and suppressed entirely when `profiles.show_online = 0`. Separately, the "online now" list (`GET /api/presence/online`) shows signed-in users who keep `show_online` on, with their status and game type (documented in `docs/architecture/API.md`).
