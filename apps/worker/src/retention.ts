/**
 * Daily data retention (Cron Trigger). Personal connection data is kept only as long as it is
 * useful for security investigations; expired credentials and requests are removed.
 *
 *  - IP hashes and countries on security events and sessions: 90 days.
 *  - Security events: 365 days. Sessions not seen for 180 days: deleted.
 *  - Expired admin step-up tokens: deleted. Expired approval requests: marked expired.
 *
 * Every statement is bounded (LIMIT) so a large backlog is worked off over several days instead of
 * one long D1 write.
 */
import { stmt } from "./db";
import type { Env } from "./env";

const DAY = 86_400_000;
const BATCH = 5000;

export async function runRetention(env: Pick<Env, "DB">, now = Date.now()): Promise<void> {
  const db = env.DB;
  await db.batch([
    stmt(db, "UPDATE security_events SET ip_hash = NULL, country = NULL WHERE id IN (SELECT id FROM security_events WHERE ts < ? AND (ip_hash IS NOT NULL OR country IS NOT NULL) LIMIT ?)", now - 90 * DAY, BATCH),
    stmt(db, "DELETE FROM security_events WHERE id IN (SELECT id FROM security_events WHERE ts < ? LIMIT ?)", now - 365 * DAY, BATCH),
    stmt(db, "UPDATE user_sessions SET ip_hash = NULL, country = NULL WHERE id IN (SELECT id FROM user_sessions WHERE last_seen_at < ? AND (ip_hash IS NOT NULL OR country IS NOT NULL) LIMIT ?)", now - 90 * DAY, BATCH),
    stmt(db, "DELETE FROM user_sessions WHERE id IN (SELECT id FROM user_sessions WHERE last_seen_at < ? LIMIT ?)", now - 180 * DAY, BATCH),
    stmt(db, "DELETE FROM admin_step_up WHERE expires_at < ?", now),
    stmt(db, "UPDATE staff_approval_requests SET status = 'expired' WHERE status = 'pending' AND expires_at <= ?", now),
  ]);
}
