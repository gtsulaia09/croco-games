import path from "node:path";
import { webcrypto } from "node:crypto";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { exportJWK, generateKeyPair } from "jose";
import { defineConfig } from "vitest/config";

const GOOGLE_JWKS = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
const REALTIME = "https://rtc.live.cloudflare.com/v1";

/**
 * A stand-in for the Cloudflare Realtime SFU + TURN APIs (no audio, just the HTTPS contract). It
 * records every call so tests can check that sessions are revoked. Test-only endpoints:
 * GET  /__test/calls   → recorded calls
 * POST /__test/reset   → clear calls, leave quota mode
 * POST /__test/quota   → answer every later call with 402 (billing / quota refusal)
 * POST /__test/fail-renegotiate → the next renegotiation fails with 500 (lost / refused answer)
 */
function fakeRealtime() {
  const calls: Array<{ method: string; path: string; body: unknown }> = [];
  let quota = false;
  let failRenegotiate = false;
  let session = 0;
  let mid = 100;
  return async (request: Request): Promise<Response> => {
    const url = new URL(request.url);
    const path = url.pathname.replace(/^\/v1/, "");
    if (path === "/__test/calls") return Response.json(calls);
    if (path === "/__test/reset") {
      calls.length = 0;
      quota = false;
      failRenegotiate = false;
      return Response.json({});
    }
    if (path === "/__test/fail-renegotiate") {
      failRenegotiate = true;
      return Response.json({});
    }
    if (path === "/__test/quota") {
      quota = true;
      return Response.json({});
    }
    const text = await request.text();
    const body = text ? JSON.parse(text) : null;
    calls.push({ method: request.method, path, body });
    if (request.headers.get("Authorization") !== "Bearer test-only-realtime-token-0123456789" && request.headers.get("Authorization") !== "Bearer test-only-turn-token-0123456789") {
      return Response.json({ errorCode: "unauthorized", errorDescription: "bad token" }, { status: 401 });
    }
    if (quota) return Response.json({ errorCode: "billing", errorDescription: "usage limit reached: billing required" }, { status: 402 });
    if (/^\/apps\/[^/]+\/sessions\/new$/.test(path)) return Response.json({ sessionId: `sess${String(++session).padStart(8, "0")}` }, { status: 201 });
    if (/\/tracks\/new$/.test(path)) {
      const tracks = (body?.tracks ?? []) as Array<{ location: string; mid?: string; trackName: string; sessionId?: string }>;
      if (tracks.every((t) => t.location === "local")) {
        return Response.json({ requiresImmediateRenegotiation: false, tracks: tracks.map((t) => ({ trackName: t.trackName, mid: t.mid })), sessionDescription: { type: "answer", sdp: "v=0\r\nfake-answer\r\n" } });
      }
      return Response.json({
        requiresImmediateRenegotiation: true,
        tracks: tracks.map((t) => ({ trackName: t.trackName, sessionId: t.sessionId, mid: String(++mid) })),
        sessionDescription: { type: "offer", sdp: "v=0\r\nfake-offer\r\n" },
      });
    }
    if (/\/renegotiate$/.test(path)) {
      if (failRenegotiate) {
        failRenegotiate = false;
        return Response.json({ errorCode: "internal", errorDescription: "renegotiation failed" }, { status: 500 });
      }
      return Response.json({});
    }
    if (/\/tracks\/close$/.test(path)) return Response.json(body?.force ? {} : { sessionDescription: { type: "answer", sdp: "v=0\r\nfake-close-answer\r\n" } });
    if (/^\/turn\/keys\/[^/]+\/credentials\/generate-ice-servers$/.test(path)) {
      return Response.json(
        { iceServers: [{ urls: ["stun:stun.cloudflare.com:3478"] }, { urls: ["turn:turn.cloudflare.com:3478?transport=udp", "turns:turn.cloudflare.com:443?transport=tcp"], username: `turnuser${calls.length}`, credential: "turn-credential-secret" }] },
        { status: 201 },
      );
    }
    if (/\/revoke$/.test(path)) return new Response(null, { status: 204 });
    return Response.json({ errorCode: "not_found" }, { status: 404 });
  };
}

export default defineConfig(async () => {
  const migrations = await readD1Migrations(path.join(import.meta.dirname, "../../database/migrations"));
  // A test-only signing key. The Worker code is unchanged: it fetches "Google's" JWKS, which the
  // test runtime's outbound service answers with this key's public half.
  const { publicKey, privateKey } = await generateKeyPair("RS256", { extractable: true });
  const publicJwk = { ...(await exportJWK(publicKey)), kid: "test-key-1", alg: "RS256", use: "sig" };
  const privateJwk = { ...(await exportJWK(privateKey)), kid: "test-key-1", alg: "RS256" };
  const mfaKey = Buffer.from(webcrypto.getRandomValues(new Uint8Array(32))).toString("base64url");
  const realtime = fakeRealtime();
  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: "./wrangler.toml" },
        miniflare: {
          bindings: {
            ENVIRONMENT: "test",
            FIREBASE_PROJECT_ID: "corpo-test",
            ALLOWED_ORIGINS: "https://app.corpo.test",
            TEST_MIGRATIONS: migrations,
            TEST_PRIVATE_JWK: JSON.stringify(privateJwk),
            MFA_ENCRYPTION_KEY: mfaKey,
            RECOVERY_CODE_PEPPER: "test-only-recovery-pepper-0123456789abcdef",
            IP_HASH_KEY: "test-only-ip-hash-key-0123456789abcdefghij",
            ADMIN_FIREBASE_UID: "owner-firebase-uid",
            ADMIN_BOOTSTRAP_EMAIL: "owner@corpo.test",
            // Voice chat against the fake Realtime API above (test-only values, not secrets).
            REALTIME_SFU_APP_ID: "test-realtime-app",
            REALTIME_SFU_APP_TOKEN: "test-only-realtime-token-0123456789",
            REALTIME_TURN_KEY_ID: "test-turn-key",
            REALTIME_TURN_KEY_TOKEN: "test-only-turn-token-0123456789",
          },
          outboundService: async (request: Request) => {
            if (request.url === GOOGLE_JWKS) return Response.json({ keys: [publicJwk] }, { headers: { "Cache-Control": "max-age=3600" } });
            if (request.url.startsWith(REALTIME)) return realtime(request);
            return new Response("outbound blocked in tests", { status: 503 });
          },
        },
      }),
    ],
    test: {
      setupFiles: ["./test/setup.ts"],
      include: ["test/**/*.test.ts"],
      exclude: ["test/unit/**", "**/node_modules/**"],
      testTimeout: 30_000,
    },
  };
});
