/**
 * Admin panel: room voice chat — this month's estimated Cloudflare Realtime egress against the
 * budget, the global voice switch (voice.manage_settings) and the monthly budget (Owner only).
 */
import type { Hono } from "hono";
import { z } from "zod";
import { budgetBytes, VOICE, voicePeriod, voicePeriodResetsAt, voiceQuotaExhausted, voiceUsedBytes, type AdminVoiceDto } from "@croco/shared";
import { run } from "../db";
import type { AppEnv, Ctx } from "../http/context";
import { readJson } from "../http/app";
import { ApiError } from "../http/errors";
import { rateLimit } from "../http/ratelimit";
import { activeVoiceParticipants, getVoiceSettings, getVoiceUsage, invalidateVoiceSettings, maybeRefreshMeasuredUsage } from "../voice/quota";
import { voiceConfig } from "../voice/realtime";
import { assertRecentStaffProof, audit, staffAccess, staffGuard } from "./common";

export const adminVoiceUpdateSchema = z
  .strictObject({
    enabled: z.boolean().optional(),
    monthlyBudgetGb: z.number().int().min(VOICE.minBudgetGb).max(VOICE.maxBudgetGb).optional(),
    /** Owner: lift the block Cloudflare's own quota / billing refusal set for this month. */
    clearProviderBlock: z.literal(true).optional(),
  })
  .refine((o) => Object.keys(o).length > 0, "empty_update");

function rights(c: Ctx) {
  const access = staffAccess(c);
  return {
    view: access.isOwner || access.can("voice.manage_settings") || access.can("analytics.view"),
    enabled: access.isOwner || access.can("voice.manage_settings"),
    budget: access.isOwner,
  };
}

async function snapshot(c: Ctx): Promise<AdminVoiceDto> {
  const now = Date.now();
  const cfg = voiceConfig(c.env);
  const period = voicePeriod(now);
  const [settings, usage, active] = await Promise.all([getVoiceSettings(c.env.DB, true), getVoiceUsage(c.env.DB, period), activeVoiceParticipants(c.env.DB, now)]);
  const used = voiceUsedBytes(usage.estimatedBytes, usage.measuredBytes);
  const r = rights(c);
  return {
    configured: cfg !== null,
    turnConfigured: Boolean(cfg?.turn),
    analyticsConfigured: Boolean(cfg?.analytics),
    enabled: settings.enabled,
    monthlyBudgetGb: settings.monthlyBudgetGb,
    period,
    resetsAt: voicePeriodResetsAt(now),
    estimatedBytes: usage.estimatedBytes,
    measuredBytes: usage.measuredBytes,
    measuredAt: usage.measuredAt,
    usedBytes: used,
    budgetBytes: budgetBytes(settings.monthlyBudgetGb),
    freeTierBytes: VOICE.freeTierGb * VOICE.bytesPerGb,
    exhausted: usage.providerBlockedAt !== null || voiceQuotaExhausted(used, settings.monthlyBudgetGb),
    sessionSeconds: usage.sessionSeconds,
    activeParticipants: active,
    canEdit: { enabled: r.enabled, budget: r.budget },
  };
}

export function registerVoiceAdmin(routes: Hono<AppEnv>): void {
  routes.get("/admin/voice", staffGuard, async (c) => {
    await rateLimit(c, "read", "admin", c.get("auth").user.id);
    if (!rights(c).view) throw new ApiError("forbidden");
    const cfg = voiceConfig(c.env);
    if (cfg) c.executionCtx.waitUntil(maybeRefreshMeasuredUsage(c.env, cfg).catch(() => undefined));
    return c.json(await snapshot(c));
  });

  routes.put("/admin/voice", staffGuard, async (c) => {
    const { user } = c.get("auth");
    await rateLimit(c, "write", "admin_write", user.id);
    assertRecentStaffProof(c);
    const input = await readJson(c, adminVoiceUpdateSchema);
    const r = rights(c);
    if (input.enabled !== undefined && !r.enabled) throw new ApiError("forbidden");
    if ((input.monthlyBudgetGb !== undefined || input.clearProviderBlock) && !r.budget) throw new ApiError("forbidden");
    const before = await getVoiceSettings(c.env.DB, true);
    const now = Date.now();
    await run(
      c.env.DB,
      "UPDATE voice_settings SET enabled = COALESCE(?, enabled), monthly_budget_gb = COALESCE(?, monthly_budget_gb), updated_by = ?, updated_at = ? WHERE id = 1",
      input.enabled === undefined ? null : input.enabled ? 1 : 0,
      input.monthlyBudgetGb ?? null,
      user.id,
      now,
    );
    if (input.clearProviderBlock) await run(c.env.DB, "UPDATE voice_usage SET provider_blocked_at = NULL, updated_at = ? WHERE period = ?", now, voicePeriod(now));
    invalidateVoiceSettings();
    await audit(c, "voice.settings_updated", "settings", null, { before, after: input });
    return c.json(await snapshot(c));
  });
}
