import { useCallback, useEffect, useMemo, useState } from "react";
import { Eye, Lock, LogOut, ShieldCheck, Timer } from "lucide-react";
import { ADMIN_MODES, type AdminMode } from "@croco/shared/client";
import { ApiError, clearStepUp, get, hasStepUp, post, setAdminReadOnly } from "../lib/api";
import { useSession } from "../store/session";
import { useT } from "../i18n";
import { AdminBadge, ErrorText, Spinner } from "../components/ui";
import { makeStaffView, StaffContext, type StaffView } from "./admin/shared";
import { AnnouncementsTab, MatchesTab } from "./admin/AdminTools";
import { StaffTab } from "./admin/StaffPermissions";
import { VoiceTab } from "./admin/VoiceAdmin";
import { ConfirmCode, MfaGate } from "./admin/MfaGate";
import { Overview } from "./admin/Overview";
import { Users } from "./admin/Users";
import { Integrity, Reports, Rooms } from "./admin/Moderation";
import { Audit, SecurityEvents } from "./admin/Logs";
import { Games, SettingsTab } from "./admin/Platform";

type Tab = "overview" | "users" | "rooms" | "matches" | "games" | "reports" | "integrity" | "announcements" | "staff" | "audit" | "security" | "voice" | "settings";

const ALL_TABS: Tab[] = ["overview", "users", "rooms", "matches", "games", "reports", "integrity", "announcements", "staff", "audit", "security", "voice", "settings"];

/** Working modes only narrow the panel; they never grant anything (the server checks every request). */
const MODE_TABS: Record<AdminMode, Tab[] | null> = {
  read_only: null,
  moderation: ["overview", "users", "reports", "rooms", "announcements", "staff"],
  game_operations: ["overview", "rooms", "matches", "games", "integrity"],
  elevated: null,
};

type AccessResponse = Parameters<typeof makeStaffView>[0];

/** Which tabs the staff member's permissions open (purely cosmetic: hidden is not protected). */
function tabAllowed(tab: Tab, s: StaffView): boolean {
  switch (tab) {
    case "rooms":
      return s.hasAny("rooms.view_active");
    case "matches":
      return s.hasAny("matches.view_game_events");
    case "reports":
      return s.hasAny("reports.view");
    case "integrity":
      return s.can("matches.view_game_events");
    case "announcements":
      return s.can("messages.direct") || s.can("messages.broadcast") || s.can("announcements.manage");
    case "staff":
      return s.access.isOwner || s.can("staff.manage_moderators") || s.can("staff.view_activity") || s.can("staff.view_moderation_history");
    case "audit":
      return s.can("audit.view");
    case "security":
      return s.can("security.view_events");
    case "voice":
      return s.access.isOwner || s.can("voice.manage_settings") || s.can("analytics.view");
    case "settings":
      return s.can("settings.global") || s.can("settings.registration") || s.can("settings.room_creation") || s.can("settings.maintenance") || s.can("announcements.manage");
    default:
      return true;
  }
}

export default function Admin() {
  const t = useT();
  const me = useSession((s) => s.me);
  const [mfa, setMfa] = useState<{ enrolled: boolean } | null>(null);
  const [unlocked, setUnlocked] = useState(hasStepUp());
  const [tab, setTab] = useState<Tab>("overview");
  const [error, setError] = useState<unknown>(null);
  const [accessData, setAccessData] = useState<AccessResponse | null>(null);
  const [mode, setMode] = useState<AdminMode>("moderation");
  const [elevatedUntil, setElevatedUntil] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    get<{ enrolled: boolean }>("/api/admin/mfa/status").then(setMfa).catch(setError);
  }, []);

  // Sensitive actions (roles, platform settings) ask for a fresh authenticator code; the answer
  // resolves this promise, and the action is sent again.
  const [confirming, setConfirming] = useState<{ resolve(ok: boolean): void } | null>(null);
  const reconfirm = useCallback(() => new Promise<boolean>((resolve) => setConfirming({ resolve })), []);

  // The step-up lasts a day (until "Lock panel" or sign-out); a request answering step_up_required locks the panel again.
  const guard = useCallback(
    <T,>(task: Promise<T> | (() => Promise<T>)): Promise<T> => {
      const lockOn = (e: unknown): never => {
        if (e instanceof ApiError && (e.code === "step_up_required" || e.code === "mfa_required")) {
          clearStepUp();
          setUnlocked(false);
        }
        throw e;
      };
      return (typeof task === "function" ? task() : task).catch(async (e: unknown) => {
        if (e instanceof ApiError && e.code === "recent_auth_required" && typeof task === "function" && (await reconfirm())) return task().catch(lockOn);
        return lockOn(e);
      });
    },
    [reconfirm],
  );

  const loadAccess = useCallback(() => {
    guard(get<AccessResponse>("/api/admin/me/access")).then(setAccessData).catch(setError);
  }, [guard]);
  useEffect(() => {
    if (unlocked) loadAccess();
  }, [unlocked, loadAccess]);
  const staff = useMemo(() => (accessData ? makeStaffView(accessData, loadAccess) : null), [accessData, loadAccess]);

  // Read-only mode switches the panel's own writes off; leaving the page always switches it back.
  useEffect(() => {
    setAdminReadOnly(mode === "read_only");
    return () => setAdminReadOnly(false);
  }, [mode]);

  // Elevated mode: fresh authenticator proof for a limited time, then back to moderation.
  useEffect(() => {
    if (elevatedUntil === null) return;
    const id = window.setInterval(() => {
      const n = Date.now();
      setNow(n);
      if (n >= elevatedUntil) {
        setElevatedUntil(null);
        setMode("moderation");
      }
    }, 15_000);
    return () => window.clearInterval(id);
  }, [elevatedUntil]);

  const changeMode = async (next: AdminMode) => {
    if (next === "elevated") {
      if (!(await reconfirm())) return;
      const started = Date.now();
      setElevatedUntil(started + (staff?.config.elevatedModeMinutes ?? 10) * 60_000);
      setNow(started);
    } else setElevatedUntil(null);
    setMode(next);
  };

  const lockPanel = () => {
    void post("/api/admin/mfa/lock")
      .catch(() => undefined)
      .finally(() => {
        clearStepUp();
        setUnlocked(false);
        setAccessData(null);
      });
  };

  if (!me?.roles.some((r) => r === "admin" || r === "moderator")) return <ErrorText error="forbidden" />;
  if (!mfa) return error ? <ErrorText error={error} /> : <Spinner />;
  if (!unlocked)
    return (
      <MfaGate
        enrolled={mfa.enrolled}
        onUnlocked={() => {
          setMfa({ enrolled: true });
          setUnlocked(true);
        }}
      />
    );
  if (!staff) return error ? <ErrorText error={error} /> : <Spinner />;

  const modeTabs = MODE_TABS[mode];
  const tabs = ALL_TABS.filter((x) => tabAllowed(x, staff) && (!modeTabs || modeTabs.includes(x)));
  const current = tabs.includes(tab) ? tab : "overview";
  const elevatedLeft = elevatedUntil ? Math.max(1, Math.ceil((elevatedUntil - now) / 60_000)) : 0;
  return (
    <StaffContext.Provider value={staff}>
      <div className="grid grid-cols-1 gap-4 fade-in">
        <div className="admin-rail">
          <div className="page-hero border-gold/35">
            <span className="page-hero-icon" data-tone="gold">
              <ShieldCheck size={22} />
            </span>
            <div className="page-hero-copy">
              <h1 className="flex flex-wrap items-center gap-x-2 gap-y-1">
                {t("admin.title")} {staff.access.elevated && <AdminBadge />}
                {staff.access.isOwner && <span className="chip bg-gold/15 text-gold border border-gold/40">{t("staff.owner")}</span>}
              </h1>
              <p>{t("ui.staffConsole")}</p>
            </div>
            <div className="page-hero-actions">
              <label className="flex items-center gap-1.5 text-xs text-muted" title={t("admin.modes.note")}>
                <span className="sr-only sm:not-sr-only">{t("admin.modes.label")}</span>
                <select className="input h-8.5 py-0 text-xs w-auto" value={mode} onChange={(e) => void changeMode(e.target.value as AdminMode)} aria-label={t("admin.modes.label")}>
                  {ADMIN_MODES.map((m) => (
                    <option key={m} value={m}>
                      {t(`admin.modes.${m}`)}
                    </option>
                  ))}
                </select>
              </label>
              <span className="chip bg-primary/14 text-primary border border-primary/35">
                <Lock size={11} /> {t("admin.mfaVerified")}
              </span>
              <button className="btn-ghost btn-sm" onClick={lockPanel}>
                <LogOut size={14} /> {t("admin.lockPanel")}
              </button>
            </div>
          </div>
          {mode === "read_only" && (
            <p role="status" className="text-sm rounded-[3px] border border-line bg-surface-2 px-4 py-2.5 text-text-2 flex items-center gap-2">
              <Eye size={15} className="text-muted shrink-0" /> {t("admin.modes.readOnlyBanner")}
            </p>
          )}
          {mode === "elevated" && elevatedUntil && (
            <p role="status" className="text-sm rounded-[3px] border border-warning/40 bg-warning/10 px-4 py-2.5 text-warning flex flex-wrap items-center gap-x-2 gap-y-1">
              <Timer size={15} className="shrink-0" /> <strong>{t("admin.modes.elevatedLeft", { minutes: elevatedLeft })}</strong>
              <span className="text-text-2 text-xs">{t("admin.modes.elevatedHint")}</span>
            </p>
          )}
          {confirming && (
            <ConfirmCode
              onDone={(ok) => {
                confirming.resolve(ok);
                setConfirming(null);
              }}
            />
          )}

          <div className="flex gap-1.5 overflow-x-auto pb-1 -mx-3 px-3 sm:mx-0 sm:px-0 [scrollbar-width:none] scroll-px-3" role="tablist">
            {tabs.map((x) => (
              <button
                key={x}
                role="tab"
                aria-selected={current === x}
                data-tone="gold"
                className={`seg-pill border shrink-0 ${current === x ? "border-transparent" : "bg-surface border-line text-text-2 hover:border-line-strong"}`}
                onClick={(e) => {
                  setTab(x);
                  e.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest" });
                }}
              >
                {t(`admin.tabs.${x}`)}
              </button>
            ))}
          </div>
        </div>

        {current === "overview" && <Overview guard={guard} />}
        {current === "users" && <Users guard={guard} />}
        {current === "rooms" && <Rooms guard={guard} />}
        {current === "matches" && <MatchesTab guard={guard} />}
        {current === "games" && <Games guard={guard} />}
        {current === "reports" && <Reports guard={guard} />}
        {current === "integrity" && <Integrity guard={guard} />}
        {current === "announcements" && <AnnouncementsTab guard={guard} />}
        {current === "staff" && <StaffTab guard={guard} />}
        {current === "audit" && <Audit guard={guard} />}
        {current === "security" && <SecurityEvents guard={guard} />}
        {current === "voice" && <VoiceTab guard={guard} />}
        {current === "settings" && <SettingsTab guard={guard} />}
      </div>
    </StaffContext.Provider>
  );
}
