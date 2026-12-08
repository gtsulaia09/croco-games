/**
 * Voice chat budget: the monthly egress estimate in D1, the Owner's settings and the decision
 * whether voice may run. Fails closed: if the usage cannot be read, voice is not allowed.
 */
import { budgetBytes, VOICE, voicePeriod, voicePeriodResetsAt, voiceQuotaExhausted, voiceUsedBytes, type VoiceBlock } from "@corpo/shared";
import { one, run, stmt } from "../db";
import type { Env } from "../env";
import type { VoiceConfig } from "./realtime";

export interface VoiceSettings {
  enabled: boolean;
  monthlyBudgetGb: number;
}

export interface VoiceUsageRow {
  period: string;
  estimatedBytes: number;
  sessionSeconds: number;
  measuredBytes: number | null;
  measuredAt: number | null;
  providerBlockedAt: number | null;
}

let settingsCache: { at: number; value: VoiceSettings } | null = null;

export async function getVoiceSettings(db: D1Database, fresh = false): Promise<VoiceSettings> {
  if (!fresh && settingsCache && Date.now() - settingsCache.at < 30_000) return settingsCache.value;
  const row = await one<{ enabled: number; monthly_budget_gb: number }>(db, "SELECT enabled, monthly_budget_gb FROM voice_settings WHERE id = 1");
  const value: VoiceSettings = row
    ? { enabled: row.enabled === 1, monthlyBudgetGb: Math.min(VOICE.maxBudgetGb, Math.max(VOICE.minBudgetGb, row.monthly_budget_gb)) }
    : { enabled: true, monthlyBudgetGb: VOICE.defaultBudgetGb };
  settingsCache = { at: Date.now(), value };
  return value;
}

export function invalidateVoiceSettings(): void {
  settingsCache = null;
}

export async function getVoiceUsage(db: D1Database, period: string): Promise<VoiceUsageRow> {
  const row = await one<{ estimated_bytes: number; session_seconds: number; measured_bytes: number | null; measured_at: number | null; provider_blocked_at: number | null }>(
    db,
    "SELECT estimated_bytes, session_seconds, measured_bytes, measured_at, provider_blocked_at FROM voice_usage WHERE period = ?",
    period,
  );
  return {
    period,
    estimatedBytes: row?.estimated_bytes ?? 0,
    sessionSeconds: row?.session_seconds ?? 0,
    measuredBytes: row?.measured_bytes ?? null,
    measuredAt: row?.measured_at ?? null,
    providerBlockedAt: row?.provider_blocked_at ?? null,
  };
}

/** Adds estimated egress (and voice time) to the period of `now`. */
export async function addVoiceUsage(db: D1Database, now: number, bytes: number, seconds: number): Promise<void> {
  if (bytes <= 0 && seconds <= 0) return;
  await run(
    db,
    `INSERT INTO voice_usage (period, estimated_bytes, session_seconds, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(period) DO UPDATE SET estimated_bytes = estimated_bytes + excluded.estimated_bytes, session_seconds = session_seconds + excluded.session_seconds, updated_at = excluded.updated_at`,
    voicePeriod(now),
    Math.max(0, Math.ceil(bytes)),
    Math.max(0, Math.round(seconds)),
    now,
  );
}

/** Cloudflare refused for quota / billing reasons: voice stays off for the rest of the period. */
export async function markProviderBlocked(db: D1Database, now: number): Promise<void> {
  await run(
    db,
    `INSERT INTO voice_usage (period, provider_blocked_at, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(period) DO UPDATE SET provider_blocked_at = COALESCE(provider_blocked_at, excluded.provider_blocked_at), updated_at = excluded.updated_at`,
    voicePeriod(now),
    now,
    now,
  );
}

export interface VoiceGate {
  /** null = voice may run. */
  blocked: VoiceBlock | null;
  resetsAt: number;
  usedBytes: number;
  budgetBytes: number;
}

/** May voice run right now (globally)? Reads D1; any failure blocks voice (fail closed). */
export async function voiceGate(env: Pick<Env, "DB">, now = Date.now(), freshSettings = false): Promise<VoiceGate> {
  const resetsAt = voicePeriodResetsAt(now);
  try {
    const [settings, usage] = await Promise.all([getVoiceSettings(env.DB, freshSettings), getVoiceUsage(env.DB, voicePeriod(now))]);
    const used = voiceUsedBytes(usage.estimatedBytes, usage.measuredBytes);
    const budget = budgetBytes(settings.monthlyBudgetGb);
    if (!settings.enabled) return { blocked: "disabled", resetsAt, usedBytes: used, budgetBytes: budget };
    if (usage.providerBlockedAt !== null || voiceQuotaExhausted(used, settings.monthlyBudgetGb)) return { blocked: "quota", resetsAt, usedBytes: used, budgetBytes: budget };
    return { blocked: null, resetsAt, usedBytes: used, budgetBytes: budget };
  } catch (e) {
    console.error(JSON.stringify({ level: "error", msg: "voice_gate_failed", error: String(e).slice(0, 200) }));
    return { blocked: "unavailable", resetsAt, usedBytes: 0, budgetBytes: 0 };
  }
}

// ───────────────────────────── live sessions (admin view) ─────────────────────────────

export function voiceSessionUpsert(db: D1Database, userId: string, roomId: string, now: number): D1PreparedStatement {
  return stmt(
    db,
    "INSERT INTO voice_sessions (user_id, room_id, joined_at, last_seen) VALUES (?, ?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET room_id = excluded.room_id, last_seen = excluded.last_seen",
    userId,
    roomId,
    now,
    now,
  );
}

export function voiceSessionDelete(db: D1Database, userId: string, roomId: string): D1PreparedStatement {
  return stmt(db, "DELETE FROM voice_sessions WHERE user_id = ? AND room_id = ?", userId, roomId);
}

export async function activeVoiceParticipants(db: D1Database, now: number): Promise<number> {
  const row = await one<{ n: number }>(db, "SELECT COUNT(*) AS n FROM voice_sessions WHERE last_seen > ?", now - 3 * VOICE.tickMs);
  return row?.n ?? 0;
}

// ───────────────────────────── measured usage (GraphQL Analytics, optional) ─────────────────────────────

const MEASURE_EVERY_MS = 10 * 60_000;

/**
 * Best-effort correction of the estimate with Cloudflare's own numbers: account-wide Realtime SFU
 * and TURN egress since the start of the period. At most one refresh per 10 minutes across all
 * rooms (claimed with a conditional UPDATE). Any failure keeps the estimate; the measurement can
 * only make the limit stricter (see voiceUsedBytes).
 */
export async function maybeRefreshMeasuredUsage(env: Pick<Env, "DB">, cfg: VoiceConfig, now = Date.now(), fetcher: typeof fetch = (i, init) => fetch(i, init)): Promise<void> {
  if (!cfg.analytics) return;
  const period = voicePeriod(now);
  await run(env.DB, "INSERT INTO voice_usage (period, updated_at) VALUES (?, ?) ON CONFLICT(period) DO NOTHING", period, now);
  const claim = await run(env.DB, "UPDATE voice_usage SET measure_claimed_at = ? WHERE period = ? AND measure_claimed_at < ?", now, period, now - MEASURE_EVERY_MS);
  if (claim.meta.changes !== 1) return;
  const start = new Date(Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), 1)).toISOString();
  const end = new Date(now).toISOString();
  const query = `query VoiceEgress($account: string!, $start: Time!, $end: Time!) {
  viewer { accounts(filter: { accountTag: $account }) {
    sfu: callsUsageAdaptiveGroups(limit: 1, filter: { datetime_geq: $start, datetime_lt: $end }) { sum { egressBytes } }
    turn: callsTurnUsageAdaptiveGroups(limit: 1, filter: { datetime_geq: $start, datetime_lt: $end }) { sum { egressBytes } }
  } }
}`;
  try {
    const res = await fetcher("https://api.cloudflare.com/client/v4/graphql", {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.analytics.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ query, variables: { account: cfg.analytics.accountId, start, end } }),
      signal: AbortSignal.timeout(10_000),
    });
    const body = (await res.json()) as {
      data?: { viewer?: { accounts?: Array<{ sfu?: Array<{ sum?: { egressBytes?: number } }>; turn?: Array<{ sum?: { egressBytes?: number } }> }> } };
      errors?: unknown[];
    };
    const account = body.data?.viewer?.accounts?.[0];
    const sfu = account?.sfu?.[0]?.sum?.egressBytes;
    const turn = account?.turn?.[0]?.sum?.egressBytes;
    if (!res.ok || (body.errors && body.errors.length) || !account || (typeof sfu !== "number" && typeof turn !== "number")) {
      console.warn(JSON.stringify({ level: "warn", msg: "voice_analytics_unusable", status: res.status, errors: JSON.stringify(body.errors ?? null).slice(0, 300) }));
      return;
    }
    const measured = Math.max(0, Math.round((typeof sfu === "number" ? sfu : 0) + (typeof turn === "number" ? turn : 0)));
    await run(env.DB, "UPDATE voice_usage SET measured_bytes = ?, measured_at = ?, updated_at = ? WHERE period = ?", measured, now, now, period);
  } catch (e) {
    console.warn(JSON.stringify({ level: "warn", msg: "voice_analytics_failed", error: String(e).slice(0, 200) }));
  }
}
