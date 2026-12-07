/** Platform tabs: game availability and global settings. */
import { useEffect, useState } from "react";
import { type PlatformSettingsDto as PlatformSettings } from "@croco/shared/client";
import { api } from "../../lib/api";
import { useT } from "../../i18n";
import { ErrorText, Spinner } from "../../components/ui";
import { useLoad, useStaff, type Guard } from "./shared";

/** Switch games on or off for new tables (admins); everyone on staff sees what is running. */
export function Games({ guard }: { guard: Guard }) {
  const t = useT();
  const staff = useStaff();
  const { data, error, reload, setError } = useLoad<{ items: Array<{ id: string; family: string; enabled: boolean; activeRooms: number }> }>(guard, "/api/admin/games");
  return (
    <div className="grid grid-cols-1 gap-3">
      <p className="text-xs text-muted">{t("admin.gamesHint")}</p>
      <ErrorText error={error} />
      {!data ? (
        <Spinner />
      ) : (
        <ul className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2">
          {data.items.map((g) => (
            <li key={g.id} className="card p-3.5 flex flex-wrap items-center gap-3 min-w-0">
              <div className="min-w-0 flex-1">
                <div className="font-bold text-text">{t(`games.${g.id}.name`)}</div>
                <div className="text-xs text-muted">{t("admin.activeTables", { n: g.activeRooms })}</div>
              </div>
              <span className={`chip ${g.enabled ? "bg-primary/15 text-primary" : "bg-danger/15 text-danger"}`}>{g.enabled ? t("admin.on") : t("admin.off")}</span>
              {staff.can("games.toggle", g.id) && (
                <button className={g.enabled ? "btn-danger btn-sm" : "btn-primary btn-sm"} onClick={() => guard(api("PUT", `/api/admin/games/${g.id}`, { enabled: !g.enabled })).then(reload).catch(setError)}>
                  {g.enabled ? t("admin.turnOff") : t("admin.turnOn")}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function SettingsTab({ guard }: { guard: Guard }) {
  const t = useT();
  const { data, error, setError } = useLoad<{ settings: PlatformSettings; editable: Array<keyof PlatformSettings> }>(guard, "/api/admin/settings");
  const off = (k: keyof PlatformSettings) => !data?.editable.includes(k);
  const [draft, setDraft] = useState<PlatformSettings | null>(null);
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (data) setDraft(data.settings);
  }, [data]);
  if (!draft) return error ? <ErrorText error={error} /> : <Spinner />;
  return (
    <form
      className="card p-4 sm:p-5 grid gap-3.5 max-w-lg w-full"
      onSubmit={(e) => {
        e.preventDefault();
        setSaved(false);
        void guard(() => api("PUT", "/api/admin/settings", draft))
          .then(() => setSaved(true))
          .catch(setError);
      }}
    >
      <label className="flex items-center gap-2.5 text-sm rounded-[3px] bg-surface-2 border border-line px-3.5 py-2.5 cursor-pointer">
        <input type="checkbox" className="accent-[var(--color-primary)]" checked={draft.registrationOpen} disabled={off("registrationOpen")} onChange={(e) => setDraft({ ...draft, registrationOpen: e.target.checked })} />
        {t("admin.registrationOpen")}
      </label>
      <label className="flex items-center gap-2.5 text-sm rounded-[3px] bg-surface-2 border border-line px-3.5 py-2.5 cursor-pointer">
        <input type="checkbox" className="accent-[var(--color-primary)]" checked={draft.roomCreationOpen} disabled={off("roomCreationOpen")} onChange={(e) => setDraft({ ...draft, roomCreationOpen: e.target.checked })} />
        {t("admin.roomCreationOpen")}
      </label>
      <label className="flex items-center gap-2.5 text-sm rounded-[3px] bg-surface-2 border border-line px-3.5 py-2.5 cursor-pointer">
        <input type="checkbox" className="accent-[var(--color-primary)]" checked={draft.guestAccess} disabled={off("guestAccess")} onChange={(e) => setDraft({ ...draft, guestAccess: e.target.checked })} />
        {t("admin.guestAccess")}
      </label>
      <label>
        <span className="label">{t("admin.maintenance")}</span>
        <input className="input" maxLength={200} disabled={off("maintenanceMessage")} value={draft.maintenanceMessage} onChange={(e) => setDraft({ ...draft, maintenanceMessage: e.target.value })} />
      </label>
      <label>
        <span className="label">{t("admin.announcement")}</span>
        <textarea className="input min-h-20" maxLength={300} disabled={off("announcement")} value={draft.announcement ?? ""} onChange={(e) => setDraft({ ...draft, announcement: e.target.value })} placeholder={t("admin.announcementHint")} />
      </label>
      <label>
        <span className="label">{t("admin.maxRooms")}</span>
        <input className="input w-28" type="number" min={1} max={5} disabled={off("maxRoomsPerUser")} value={draft.maxRoomsPerUser} onChange={(e) => setDraft({ ...draft, maxRoomsPerUser: Number(e.target.value) })} />
      </label>
      <ErrorText error={error} />
      <div className="flex items-center gap-3">
        <button className="btn-primary">{t("common.save")}</button>
        {saved && <span className="chip bg-primary/15 text-primary">{t("admin.saved")}</span>}
      </div>
    </form>
  );
}
