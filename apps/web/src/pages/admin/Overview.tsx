/** Overview tab: platform counters and the last seven days. */
import { type ReactNode } from "react";
import { Activity, AlertTriangle, Flag, Users as UsersIcon } from "lucide-react";
import { type PublicUser } from "@croco/shared/client";
import { post } from "../../lib/api";
import { useT } from "../../i18n";
import { ErrorText, Section, Spinner, UserName } from "../../components/ui";
import { useLoad, useStaff, type Guard } from "./shared";
import { GameStats } from "./AdminTools";

function Stat({ label, value, tone = "default", icon }: { label: string; value: ReactNode; tone?: "default" | "primary" | "danger" | "warning"; icon?: ReactNode }) {
  const accent = tone === "primary" ? "text-primary" : tone === "danger" ? "text-danger" : tone === "warning" ? "text-warning" : "text-text";
  return (
    <div className="card p-3.5 min-w-0">
      <div className="flex items-start justify-between gap-2 text-xs text-muted">
        <span className="min-w-0 leading-snug">{label}</span>
        {icon}
      </div>
      <div className={`text-2xl font-black tabular-nums mt-1 ${accent}`}>{value}</div>
    </div>
  );
}

export function Overview({ guard }: { guard: Guard }) {
  const t = useT();
  const { data, error } = useLoad<{
    users: number;
    activeToday: number;
    online: number;
    rooms: Record<string, number>;
    matchesToday: Record<string, number>;
    openReports: number;
    openIntegrityFlags: number;
    suspendedUsers: number;
    mutedUsers: number;
    totalMatches: number;
    daily: Array<{ day: string; signups: number; matches: number }>;
  }>(guard, "/api/admin/overview");
  const staff = useStaff();
  const online = useLoad<{ items: Array<{ user: PublicUser; status: string; roomId: string | null; gameType: string | null }> }>(guard, staff.hasAny("rooms.view_active") ? "/api/admin/online" : "");
  if (error) return <ErrorText error={error} />;
  if (!data) return <Spinner />;
  return (
    <div className="grid grid-cols-1 gap-4">
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-9 gap-2.5">
        <Stat label={t("admin.users")} value={data.users} icon={<UsersIcon size={14} />} />
        <Stat label={t("admin.activeToday")} value={data.activeToday} icon={<Activity size={14} />} />
        <Stat label={t("admin.online")} value={data.online} tone="primary" />
        <Stat label={t("admin.tabs.rooms")} value={(data.rooms["waiting"] ?? 0) + (data.rooms["playing"] ?? 0)} />
        <Stat label={t("admin.openReports")} value={data.openReports} tone={data.openReports > 0 ? "danger" : "default"} icon={<Flag size={14} />} />
        <Stat label={t("admin.openFlags")} value={data.openIntegrityFlags} tone={data.openIntegrityFlags > 0 ? "warning" : "default"} icon={<AlertTriangle size={14} />} />
        <Stat label={t("admin.totalMatches")} value={data.totalMatches} />
        <Stat label={t("admin.suspendedUsers")} value={data.suspendedUsers} tone={data.suspendedUsers > 0 ? "danger" : "default"} />
        <Stat label={t("admin.mutedUsers")} value={data.mutedUsers} tone={data.mutedUsers > 0 ? "warning" : "default"} />
      </div>
      <Section title={t("admin.last7Days")}>
        <DailyBars daily={data.daily} />
      </Section>
      {staff.can("analytics.view") && <GameStats guard={guard} />}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Section title={t("admin.matchesToday")}>
          <ul className="grid grid-cols-1 gap-1.5 text-sm">
            {Object.entries(data.matchesToday).map(([g, n]) => (
              <li key={g} className="flex justify-between rounded-[3px] bg-surface-2 px-3 py-2">
                <span className="text-text-2">{t(`games.${g}.name`)}</span>
                <span className="tabular-nums font-bold text-text">{n}</span>
              </li>
            ))}
            {Object.keys(data.matchesToday).length === 0 && <li className="text-muted text-xs">—</li>}
          </ul>
        </Section>
        {staff.hasAny("rooms.view_active") && (
        <Section title={t("admin.onlineUsers")}>
          <ErrorText error={online.error} />
          {!online.data ? (
            <Spinner />
          ) : online.data.items.length === 0 ? (
            <p className="text-xs text-muted">—</p>
          ) : (
            <ul className="grid grid-cols-1 gap-1.5 text-sm max-h-64 overflow-y-auto">
              {online.data.items.map((o) => (
                <li key={o.user.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-[3px] bg-surface-2 px-3 py-2 min-w-0">
                  <UserName user={o.user} className="font-semibold max-w-full" />
                  <span className="text-xs text-muted min-w-0">
                    {o.status}
                    {o.gameType ? ` · ${t(`games.${o.gameType}.name`)}` : ""}
                  </span>
                  {o.roomId && !o.user.badges.admin && staff.can("rooms.kick_players", o.gameType) && (
                    <button
                      className="btn-ghost btn-sm text-danger ml-auto"
                      onClick={() =>
                        guard(post(`/api/admin/rooms/${o.roomId}/kick`, { userId: o.user.id, reason: "Removed by staff" }))
                          .then(online.reload)
                          .catch(online.setError)
                      }
                    >
                      {t("admin.kick")}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Section>
        )}
      </div>
    </div>
  );
}

/** Seven days of sign-ups and finished matches as simple bars (no chart library). */
function DailyBars({ daily }: { daily: Array<{ day: string; signups: number; matches: number }> }) {
  const t = useT();
  const max = Math.max(1, ...daily.flatMap((d) => [d.signups, d.matches]));
  return (
    <div className="grid grid-cols-1 gap-3">
      <div className="flex items-end gap-1.5 sm:gap-2 h-36" role="img" aria-label={t("admin.last7Days")}>
        {daily.map((d) => (
          <div key={d.day} className="flex-1 min-w-0 flex flex-col items-center gap-1 h-full justify-end">
            <div className="w-full flex items-end justify-center gap-0.5 h-full">
              <div className="w-1/2 rounded-t bg-primary/80" style={{ height: `${(d.signups / max) * 100}%` }} title={`${t("admin.signups")}: ${d.signups}`} />
              <div className="w-1/2 rounded-t bg-gold/80" style={{ height: `${(d.matches / max) * 100}%` }} title={`${t("admin.matches")}: ${d.matches}`} />
            </div>
            <span className="text-[11px] text-muted tabular-nums whitespace-nowrap">{d.day.slice(5)}</span>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <i className="size-2.5 rounded-sm bg-primary/80 inline-block" /> {t("admin.signups")} ({daily.reduce((a, d) => a + d.signups, 0)})
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i className="size-2.5 rounded-sm bg-gold/80 inline-block" /> {t("admin.matches")} ({daily.reduce((a, d) => a + d.matches, 0)})
        </span>
      </div>
    </div>
  );
}
