import { useEffect, useState } from "react";
import type { AdminVoiceDto } from "@croco/shared/client";
import { VOICE } from "@croco/shared/client";
import { api } from "../../lib/api";
import { useT, useLocale } from "../../i18n";
import { ErrorText, Spinner } from "../../components/ui";
import { useLoad, type Guard } from "./shared";

const gb = (bytes: number) => (bytes / VOICE.bytesPerGb).toLocaleString(undefined, { maximumFractionDigits: bytes < 10 * VOICE.bytesPerGb ? 2 : 1 });

/** Room voice chat: this month's estimated Cloudflare Realtime egress against the budget, global switch, budget. */
export function VoiceTab({ guard }: { guard: Guard }) {
  const t = useT();
  const locale = useLocale((s) => s.locale);
  const { data, error, setError, reload } = useLoad<AdminVoiceDto>(guard, "/api/admin/voice");
  const [budget, setBudget] = useState<number>(VOICE.defaultBudgetGb);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (data) setBudget(data.monthlyBudgetGb);
  }, [data]);
  if (!data) return error ? <ErrorText error={error} /> : <Spinner />;

  const pct = data.budgetBytes > 0 ? Math.min(100, (data.usedBytes / data.budgetBytes) * 100) : 100;
  const tone = data.exhausted || pct >= 100 ? "bg-danger" : pct >= 80 ? "bg-warning" : "bg-primary";
  const reset = new Date(data.resetsAt).toLocaleDateString(locale === "ka" ? "ka-GE" : "en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const update = (body: Record<string, unknown>) => {
    setBusy(true);
    void guard(() => api("PUT", "/api/admin/voice", body))
      .then(reload)
      .catch(setError)
      .finally(() => setBusy(false));
  };

  return (
    <div className="grid gap-4 max-w-2xl w-full">
      {!data.configured && <p className="card p-4 text-sm text-warning border-warning/40 bg-warning/10">{t("admin.voice.notConfigured")}</p>}
      <section className="card p-4 sm:p-5 grid gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-extrabold text-text">{t("admin.voice.usageTitle", { period: data.period })}</h2>
          <span className="text-xs text-muted">{t("admin.voice.resets", { date: reset })}</span>
        </div>
        <div className="h-3 rounded-full bg-surface-3 overflow-hidden" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} aria-label={t("admin.voice.usageTitle", { period: data.period })}>
          <div className={`h-full ${tone}`} style={{ width: `${pct}%` }} />
        </div>
        <p className="text-sm text-text-2 tabular-nums">{t("admin.voice.usedOf", { used: gb(data.usedBytes), budget: gb(data.budgetBytes), pct: Math.round(pct) })}</p>
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
          <dt className="text-muted">{t("admin.voice.estimated")}</dt>
          <dd className="tabular-nums">{gb(data.estimatedBytes)} GB</dd>
          <dt className="text-muted">{t("admin.voice.measured")}</dt>
          <dd className="tabular-nums">{data.measuredBytes === null ? t("admin.voice.notMeasured") : `${gb(data.measuredBytes)} GB`}</dd>
          <dt className="text-muted">{t("admin.voice.freeTier")}</dt>
          <dd className="tabular-nums">{gb(data.freeTierBytes)} GB</dd>
          <dt className="text-muted">{t("admin.voice.voiceHours")}</dt>
          <dd className="tabular-nums">{(data.sessionSeconds / 3600).toLocaleString(undefined, { maximumFractionDigits: 1 })}</dd>
          <dt className="text-muted">{t("admin.voice.activeNow")}</dt>
          <dd className="tabular-nums">{data.activeParticipants}</dd>
          <dt className="text-muted">{t("admin.voice.turn")}</dt>
          <dd>{data.turnConfigured ? t("admin.voice.yes") : t("admin.voice.no")}</dd>
        </dl>
        {data.exhausted && <p className="text-sm font-semibold text-danger">{t("admin.voice.exhausted", { date: reset })}</p>}
        <p className="text-[11px] text-muted leading-snug">{t("admin.voice.estimateNote")}</p>
      </section>

      <section className="card p-4 sm:p-5 grid gap-3">
        <label className="flex items-center gap-2.5 text-sm rounded-[3px] bg-surface-2 border border-line px-3.5 py-2.5 cursor-pointer">
          <input type="checkbox" className="accent-[var(--color-primary)]" checked={data.enabled} disabled={!data.canEdit.enabled || busy} onChange={(e) => update({ enabled: e.target.checked })} />
          {t("admin.voice.enabled")}
        </label>
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            update({ monthlyBudgetGb: budget });
          }}
        >
          <label>
            <span className="label">{t("admin.voice.budget")}</span>
            <input className="input w-32" type="number" min={VOICE.minBudgetGb} max={VOICE.maxBudgetGb} disabled={!data.canEdit.budget || busy} value={budget} onChange={(e) => setBudget(Number(e.target.value))} />
          </label>
          {data.canEdit.budget && (
            <button className="btn-primary" disabled={busy || budget === data.monthlyBudgetGb}>
              {t("common.save")}
            </button>
          )}
        </form>
        <p className="text-[11px] text-muted leading-snug">{t("admin.voice.budgetHint", { max: VOICE.maxBudgetGb })}</p>
        {data.exhausted && data.canEdit.budget && (
          <button type="button" className="btn-secondary btn-sm justify-self-start" disabled={busy} onClick={() => update({ clearProviderBlock: true })}>
            {t("admin.voice.clearBlock")}
          </button>
        )}
        <ErrorText error={error} />
      </section>
    </div>
  );
}
