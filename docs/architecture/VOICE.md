# Room voice chat (Cloudflare Realtime)

## Architecture
- Audio flows browser ⇄ Cloudflare Realtime SFU (optionally via Cloudflare TURN). It never passes through the Worker, Durable Objects, D1 or HTTP.
- Signaling (`voice.*` messages, `packages/shared/src/protocol.ts`) uses the authenticated room WebSocket. `RoomDO` delegates to `apps/worker/src/voice/roomVoice.ts`, which checks membership, the room voice switch, spectators, moderation and the monthly budget, then calls the SFU / TURN APIs (`voice/realtime.ts`).
- Browsers never see the App token, TURN key token or SFU session ids. They ask for "member X's microphone"; the room resolves that to an SFU track of **its own** members only.
- Leaving, kick, voice removal, room close, room/global voice off and budget exhaustion force-close the session's SFU tracks and revoke its TURN credential.
- Web: provider-neutral interface `apps/web/src/voice/types.ts`; Cloudflare implementation `voice/cloudflare.ts` is lazy-loaded on "Join voice". UI: `components/VoicePanel.tsx` (inside the table chat) and a mic button in the room bar.

## Costs and quota
Cloudflare: SFU + TURN share **1,000 GB egress free each month**, then $0.05/GB. Ingress is free.
- Estimate per voice member: (other publishing members) × 48 kbit/s × time × 1.3 safety margin, accrued in the room and written to D1 `voice_usage` (per UTC calendar month) every minute and when sessions end. A 4-person table ≈ 0.34 GB/h, 10 people ≈ 2.5 GB/h.
- Abuse limits: a member alone at the table gets no relay (TURN) credentials; a browser may publish exactly one audio track (any other SDP is refused); blocked pairs never pull each other's audio. The budget counts SFU egress by estimate; TURN relay traffic is only counted when the `REALTIME_ANALYTICS_*` secrets are set — set them in production, otherwise the free-tier guarantee is an estimate.
- Budget: Owner setting (default 900 GB, never above 1,000). At 100% new joins are refused (`voice_quota`), running sessions end at the next minute tick, and the UI shows (ka/en) that voice returns on the 1st of next month (UTC). Text chat and games are unaffected.
- A Cloudflare quota/billing refusal (HTTP 402 / billing errors) blocks voice for the month like an exhausted budget (Owner can clear it in Admin → Voice).
- Optional correction: with `REALTIME_ANALYTICS_*` secrets the Worker queries the GraphQL Analytics API (`callsUsageAdaptiveGroups` / `callsTurnUsageAdaptiveGroups`, `sum.egressBytes`, at most every 10 min) and uses the higher of estimate and measurement. These dataset names are not on the public Realtime docs pages — verify them in the GraphQL explorer; failures are ignored (estimate kept).
- Note: Cloudflare says "each month"; we assume the UTC calendar month. If your billing cycle differs, keep the budget margin.

## Moderation (RBAC, checked server-side)
- Host: room voice on/off, allow spectators, mute/unmute, remove (not on staff).
- `voice.moderate`: room switch + may join as spectator; `voice.mute_players`; `voice.remove_players`; `voice.manage_settings`: room switch, and (unscoped) the global switch. Budget: Owner only. Staff actions are audited. No recording; every participant is listed by name.

## Setup (you do this in the Cloudflare dashboard)
1. Dashboard → Realtime → SFU → **Create application**. Note the App ID and App Secret (token).
2. Realtime → TURN → **Create TURN key**. Note the Key ID and API token.
3. The two ids are plain vars in `apps/worker/wrangler.toml` `[env.production]`: `REALTIME_SFU_APP_ID` and `REALTIME_TURN_KEY_ID` (identifiers, not secrets). Do not also create secrets with these names (vars and secrets must not share a name).
4. Set the two tokens as Worker secrets — in the dashboard (croco-games-api → Settings → Variables and Secrets → type *Secret*) or from `apps/worker`:
   ```
   wrangler secret put REALTIME_SFU_APP_TOKEN --env production
   wrangler secret put REALTIME_TURN_KEY_TOKEN --env production
   ```
   Optional usage correction: `REALTIME_ANALYTICS_ACCOUNT_ID` (32-hex account id) and `REALTIME_ANALYTICS_TOKEN` (API token with *Account Analytics: Read*), both via `wrangler secret put … --env production`.
5. Apply D1 migration `0008_voice_chat.sql` (the deploy pipeline does this).
Without the SFU secrets voice stays hidden (fail closed). The web `Permissions-Policy` now allows `microphone=(self)`.
