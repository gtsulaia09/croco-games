/**
 * Data retention (daily Cron) and paging through the audit chain (audit findings CG-23, CG-14).
 */
import { describe, expect, it } from "vitest";
import { env } from "cloudflare:test";
import { appendAudit, verifyAuditChain } from "../src/audit";
import type { Env } from "../src/env";
import { runRetention } from "../src/retention";
import { player } from "./helpers";

const DAY = 86_400_000;

describe("data retention", () => {
  it("drops old IP hashes and events, expired step-up tokens, and keeps recent data", async () => {
    const p = await player("ret_user");
    const now = Date.now();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO security_events (ts, kind, user_id, ip_hash, country, details_json) VALUES (?, 'ret.old', ?, 'oldhash', 'GE', '{}')").bind(now - 100 * DAY, p.userId),
      env.DB.prepare("INSERT INTO security_events (ts, kind, user_id, ip_hash, country, details_json) VALUES (?, 'ret.ancient', ?, 'h', 'GE', '{}')").bind(now - 400 * DAY, p.userId),
      env.DB.prepare("INSERT INTO security_events (ts, kind, user_id, ip_hash, country, details_json) VALUES (?, 'ret.recent', ?, 'newhash', 'GE', '{}')").bind(now - DAY, p.userId),
      env.DB.prepare("INSERT INTO admin_step_up (token_hash, user_id, auth_time, expires_at, created_at) VALUES ('ret-expired', ?, 1, ?, ?)").bind(p.userId, now - 1000, now - DAY),
    ]);
    await runRetention(env as unknown as Env, now);
    const rows = await env.DB.prepare("SELECT kind, ip_hash FROM security_events WHERE kind LIKE 'ret.%' AND user_id = ?").bind(p.userId).all<{ kind: string; ip_hash: string | null }>();
    const byKind = Object.fromEntries(rows.results.map((r) => [r.kind, r.ip_hash]));
    expect(byKind["ret.old"]).toBeNull();
    expect("ret.ancient" in byKind).toBe(false);
    expect(byKind["ret.recent"]).toBe("newhash");
    expect(await env.DB.prepare("SELECT 1 FROM admin_step_up WHERE token_hash = 'ret-expired'").first()).toBeNull();
  });
});

describe("audit chain verification", () => {
  it("pages through the whole log instead of stopping at a fixed number of rows", async () => {
    for (let i = 0; i < 3; i++) await appendAudit(env as unknown as Env, { actorId: "u_RETENTIONTEST000001", action: "test.page", details: { i } });
    let from = 0;
    let checked = 0;
    let pages = 0;
    for (;;) {
      const page = await verifyAuditChain(env as unknown as Env, from, 1);
      expect(page.brokenAt).toBeNull();
      checked += page.checked;
      pages++;
      if (page.nextFrom === null) break;
      from = page.nextFrom;
    }
    const total = await env.DB.prepare("SELECT COUNT(*) AS n FROM admin_audit_logs").first<{ n: number }>();
    expect(checked).toBe(total!.n);
    expect(pages).toBeGreaterThanOrEqual(3);
  });
});
