import { useState } from "react";
import { Monitor, Volume2, VolumeX } from "lucide-react";
import { useT } from "../../i18n";
import { desktopSupport, enableDesktopAlerts, useNotifyPrefs, type DesktopSupport } from "./prefs";
import { bindAudioUnlock, playChime } from "./sound";

/** Sound on/off and the opt-in for system notifications (never prompted automatically). */
export function NotificationPrefs() {
  const t = useT();
  const { sound, desktop, setSound, setDesktop } = useNotifyPrefs();
  const [support, setSupport] = useState<DesktopSupport>(() => desktopSupport());
  const desktopOn = desktop && support === "granted";
  return (
    <section className="card p-3 sm:p-3.5 grid grid-cols-1 md:grid-cols-2 gap-2.5 text-sm" aria-label={t("notify.prefs")}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-surface-2 border border-line px-3.5 py-2.5 min-w-0">
        <span className="flex items-center gap-3 flex-1 min-w-[10rem]">
          {sound ? <Volume2 size={17} className="text-primary shrink-0" /> : <VolumeX size={17} className="text-muted shrink-0" />}
          <span className="font-semibold text-white">{t("notify.sound")}</span>
        </span>
        <span className="flex items-center gap-1.5 ml-auto">
          {sound && (
            <button
              className="btn-ghost btn-sm"
              onClick={() => {
                bindAudioUnlock();
                playChime("game_invitation");
              }}
            >
              {t("notify.soundTest")}
            </button>
          )}
          <button className={sound ? "btn-secondary btn-sm" : "btn-primary btn-sm"} aria-pressed={sound} onClick={() => setSound(!sound)}>
            {sound ? t("notify.turnOff") : t("notify.turnOn")}
          </button>
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-surface-2 border border-line px-3.5 py-2.5 min-w-0">
        <Monitor size={17} className={desktopOn ? "text-primary shrink-0" : "text-muted shrink-0"} />
        <span className="flex-1 min-w-[10rem]">
          <span className="block font-semibold text-white">{t("notify.desktop")}</span>
          <span className="block text-xs text-muted">
            {support === "unsupported" ? t("notify.desktopUnsupported") : support === "denied" ? t("notify.desktopDenied") : t("notify.desktopHint")}
          </span>
        </span>
        {support !== "unsupported" && support !== "denied" && (
          <button
            className={`${desktopOn ? "btn-secondary btn-sm" : "btn-primary btn-sm"} ml-auto`}
            aria-pressed={desktopOn}
            onClick={() => {
              if (desktopOn) setDesktop(false);
              else void enableDesktopAlerts().then(setSupport);
            }}
          >
            {desktopOn ? t("notify.turnOff") : t("notify.turnOn")}
          </button>
        )}
      </div>
    </section>
  );
}
