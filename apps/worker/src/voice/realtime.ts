/**
 * Cloudflare Realtime client (SFU HTTPS API + TURN credential API), used only by RoomDO.
 *
 * Browsers never see the App token or the TURN key token: they send SDP over the authenticated
 * room WebSocket, the room checks membership, and this module talks to Cloudflare. SFU session
 * ids also stay on the server, so a browser can only ever reach tracks of its own room.
 *
 * API: https://developers.cloudflare.com/realtime/sfu/https-api/ and
 *      https://developers.cloudflare.com/realtime/turn/generate-credentials/
 */
import type { VoiceIceServer } from "@croco/shared";
import type { Env } from "../env";

export const REALTIME_API = "https://rtc.live.cloudflare.com/v1";
const ID_RE = /^[A-Za-z0-9_-]{8,128}$/;
const TOKEN_RE = /^[\x21-\x7e]{16,512}$/;
const TIMEOUT_MS = 10_000;

export interface VoiceConfig {
  sfu: { appId: string; token: string };
  turn: { keyId: string; token: string } | null;
  analytics: { accountId: string; token: string } | null;
}

/** Voice is available only with a well-formed SFU app id + token (fails closed otherwise). */
export function voiceConfig(env: Env): VoiceConfig | null {
  const appId = env.REALTIME_SFU_APP_ID?.trim();
  const token = env.REALTIME_SFU_APP_TOKEN?.trim();
  if (!appId || !token || !ID_RE.test(appId) || !TOKEN_RE.test(token)) return null;
  const keyId = env.REALTIME_TURN_KEY_ID?.trim();
  const keyToken = env.REALTIME_TURN_KEY_TOKEN?.trim();
  const accountId = env.REALTIME_ANALYTICS_ACCOUNT_ID?.trim();
  const analyticsToken = env.REALTIME_ANALYTICS_TOKEN?.trim();
  return {
    sfu: { appId, token },
    turn: keyId && keyToken && ID_RE.test(keyId) && TOKEN_RE.test(keyToken) ? { keyId, token: keyToken } : null,
    analytics: accountId && analyticsToken && /^[a-f0-9]{32}$/.test(accountId) && TOKEN_RE.test(analyticsToken) ? { accountId, token: analyticsToken } : null,
  };
}

/** "quota": Cloudflare refused for billing / quota / limit reasons — voice is stopped like an exhausted budget. */
export class RealtimeError extends Error {
  constructor(
    readonly kind: "quota" | "failed",
    readonly detail: string,
  ) {
    super(`realtime_${kind}`);
    this.name = "RealtimeError";
  }
}

/** Billing / allowance refusals (rate limiting is NOT one of them: those are ordinary failures). */
const QUOTA_RE = /quota|billing|payment|insufficient funds|spend(?:ing)? limit|usage limit/i;

export interface SessionDescription {
  type: "offer" | "answer";
  sdp: string;
}

interface TracksResponse {
  requiresImmediateRenegotiation?: boolean;
  sessionDescription?: SessionDescription;
  tracks?: Array<{ mid?: string; trackName?: string; sessionId?: string; errorCode?: string; errorDescription?: string }>;
  errorCode?: string;
  errorDescription?: string;
}

export class RealtimeClient {
  constructor(
    private readonly cfg: VoiceConfig,
    private readonly fetcher: typeof fetch = (input, init) => fetch(input, init),
  ) {}

  private async call<T>(method: string, url: string, token: string, body?: unknown): Promise<T> {
    let res: Response;
    try {
      res = await this.fetcher(url, {
        method,
        headers: { Authorization: `Bearer ${token}`, ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (e) {
      throw new RealtimeError("failed", `network: ${String(e).slice(0, 120)}`);
    }
    const text = await res.text().catch(() => "");
    let json: Record<string, unknown> = {};
    try {
      json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      /* non-JSON error page */
    }
    const desc = `${String(json["errorCode"] ?? "")} ${String(json["errorDescription"] ?? "")} ${text.slice(0, 200)}`;
    if (res.status === 402 || (res.status === 403 && QUOTA_RE.test(desc))) throw new RealtimeError("quota", `${res.status} ${desc}`.slice(0, 300));
    if (!res.ok) throw new RealtimeError("failed", `${res.status} ${desc}`.slice(0, 300));
    if (json["errorCode"]) throw new RealtimeError(QUOTA_RE.test(desc) ? "quota" : "failed", desc.slice(0, 300));
    return json as T;
  }

  private sfu(path: string): string {
    return `${REALTIME_API}/apps/${encodeURIComponent(this.cfg.sfu.appId)}${path}`;
  }

  private checkTracks(res: TracksResponse): TracksResponse {
    const bad = res.tracks?.find((t) => t.errorCode);
    if (bad) {
      const desc = `${bad.errorCode} ${bad.errorDescription ?? ""}`;
      throw new RealtimeError(QUOTA_RE.test(desc) ? "quota" : "failed", desc.slice(0, 300));
    }
    return res;
  }

  async newSession(): Promise<string> {
    const res = await this.call<{ sessionId?: string }>("POST", this.sfu("/sessions/new"), this.cfg.sfu.token);
    if (typeof res.sessionId !== "string" || !ID_RE.test(res.sessionId)) throw new RealtimeError("failed", "no session id");
    return res.sessionId;
  }

  /** Publishes the browser's microphone; returns the SFU's answer. */
  async publish(sessionId: string, offer: string, mid: string, trackName: string): Promise<string> {
    const res = this.checkTracks(
      await this.call<TracksResponse>("POST", this.sfu(`/sessions/${encodeURIComponent(sessionId)}/tracks/new`), this.cfg.sfu.token, {
        sessionDescription: { type: "offer", sdp: offer },
        tracks: [{ location: "local", mid, trackName }],
      }),
    );
    if (res.sessionDescription?.type !== "answer") throw new RealtimeError("failed", "no answer");
    return res.sessionDescription.sdp;
  }

  /** Subscribes `sessionId` to remote tracks; returns the SFU offer and the mid of every track. */
  async pull(sessionId: string, tracks: Array<{ sessionId: string; trackName: string }>): Promise<{ offer: string | null; mids: Array<{ trackName: string; sessionId: string; mid: string }> }> {
    const res = this.checkTracks(
      await this.call<TracksResponse>("POST", this.sfu(`/sessions/${encodeURIComponent(sessionId)}/tracks/new`), this.cfg.sfu.token, {
        tracks: tracks.map((t) => ({ location: "remote", sessionId: t.sessionId, trackName: t.trackName })),
      }),
    );
    const mids = (res.tracks ?? [])
      .filter((t): t is { mid: string; trackName: string; sessionId: string } => typeof t.mid === "string" && typeof t.trackName === "string" && typeof t.sessionId === "string")
      .map((t) => ({ trackName: t.trackName, sessionId: t.sessionId, mid: t.mid }));
    const offer = res.requiresImmediateRenegotiation && res.sessionDescription?.type === "offer" ? res.sessionDescription.sdp : null;
    return { offer, mids };
  }

  async renegotiate(sessionId: string, answer: string): Promise<void> {
    await this.call("PUT", this.sfu(`/sessions/${encodeURIComponent(sessionId)}/renegotiate`), this.cfg.sfu.token, { sessionDescription: { type: "answer", sdp: answer } });
  }

  /** Negotiated close (browser offer → SFU answer). */
  async closeTracks(sessionId: string, mids: string[], offer: string): Promise<string | null> {
    const res = await this.call<TracksResponse>("PUT", this.sfu(`/sessions/${encodeURIComponent(sessionId)}/tracks/close`), this.cfg.sfu.token, {
      tracks: mids.map((mid) => ({ mid })),
      sessionDescription: { type: "offer", sdp: offer },
      force: false,
    });
    return res.sessionDescription?.type === "answer" ? res.sessionDescription.sdp : null;
  }

  /** Server-side revocation: closes tracks without the browser's cooperation. */
  async forceClose(sessionId: string, mids: string[]): Promise<void> {
    if (mids.length === 0) return;
    await this.call("PUT", this.sfu(`/sessions/${encodeURIComponent(sessionId)}/tracks/close`), this.cfg.sfu.token, { tracks: mids.map((mid) => ({ mid })), force: true });
  }

  /** ICE servers for one voice session: Cloudflare STUN, plus short-lived TURN credentials when a TURN key is set. */
  async iceServers(ttlSeconds: number): Promise<{ iceServers: VoiceIceServer[]; turnUsername: string | null }> {
    const stun: VoiceIceServer = { urls: ["stun:stun.cloudflare.com:3478"] };
    const turn = this.cfg.turn;
    if (!turn) return { iceServers: [stun], turnUsername: null };
    const res = await this.call<{ iceServers?: unknown }>("POST", `${REALTIME_API}/turn/keys/${encodeURIComponent(turn.keyId)}/credentials/generate-ice-servers`, turn.token, { ttl: ttlSeconds });
    const list = Array.isArray(res.iceServers) ? res.iceServers : [];
    const servers: VoiceIceServer[] = [];
    let username: string | null = null;
    for (const raw of list.slice(0, 8)) {
      if (!raw || typeof raw !== "object") continue;
      const s = raw as Record<string, unknown>;
      const urls = (Array.isArray(s["urls"]) ? s["urls"] : [s["urls"]]).filter((u): u is string => typeof u === "string" && /^(stun|turns?):[\w.:?=&-]{3,200}$/.test(u));
      if (urls.length === 0) continue;
      const server: VoiceIceServer = { urls };
      if (typeof s["username"] === "string" && typeof s["credential"] === "string") {
        server.username = s["username"];
        server.credential = s["credential"];
        username ??= s["username"];
      }
      servers.push(server);
    }
    if (servers.length === 0) servers.push(stun);
    return { iceServers: servers, turnUsername: username };
  }

  async revokeTurn(username: string): Promise<void> {
    const turn = this.cfg.turn;
    if (!turn) return;
    await this.call("POST", `${REALTIME_API}/turn/keys/${encodeURIComponent(turn.keyId)}/credentials/${encodeURIComponent(username)}/revoke`, turn.token);
  }
}
