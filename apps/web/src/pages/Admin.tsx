import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Activity, AlertTriangle, CheckCircle2, Eye, Flag, Lock, LogOut, ShieldAlert, ShieldCheck, Timer, Users as UsersIcon } from "lucide-react";
import { ADMIN_MODES, AVATAR_IDS, GAME_TYPES, type AdminMode, type PlatformSettingsDto as PlatformSettings, type PublicUser } from "@croco/shared/client";
import { api, ApiError, clearStepUp, get, hasStepUp, post, setAdminReadOnly, setStepUp } from "../lib/api";
import { useSession } from "../store/session";
import { encodeQr, qrSvgPath } from "../lib/qr";
import { useT } from "../i18n";
import { AdminBadge, EmptyState, ErrorText, Modal, Section, Spinner, UserName } from "../components/ui";
import { makeStaffView, StaffContext, useLoad, useStaff, type Guard, type StaffView } from "./admin/shared";
import { AnnouncementsTab, ExportButton, GameStats, MatchesTab, PlayerExtras, VoidLiveButton } from "./admin/AdminTools";
import { PlayerNotes, StaffTab } from "./admin/StaffPermissions";
import { VoiceTab } from "./admin/VoiceAdmin";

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
        <div className="card hero-surface p-4 sm:p-5 border-gold/35 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <span className="size-11 rounded-2xl bg-gold/14 border border-gold/40 text-gold flex items-center justify-center shrink-0">
              <ShieldCheck size={22} />
            </span>
            <div>
              <h1 className="text-xl font-black text-white tracking-tight flex flex-wrap items-center gap-x-2 gap-y-1">
                {t("admin.title")} {staff.access.elevated && <AdminBadge />}
                {staff.access.isOwner && <span className="chip bg-gold/15 text-gold border border-gold/40">{t("staff.owner")}</span>}
              </h1>
              <p className="text-xs text-muted mt-0.5">{t("ui.staffConsole")}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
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
          <p role="status" className="text-sm rounded-2xl border border-line bg-surface-2 px-4 py-2.5 text-text-2 flex items-center gap-2">
            <Eye size={15} className="text-muted shrink-0" /> {t("admin.modes.readOnlyBanner")}
          </p>
        )}
        {mode === "elevated" && elevatedUntil && (
          <p role="status" className="text-sm rounded-2xl border border-warning/40 bg-warning/10 px-4 py-2.5 text-warning flex flex-wrap items-center gap-x-2 gap-y-1">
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

/** Asks for a fresh authenticator code before a sensitive action (granting roles, platform settings). */
function ConfirmCode({ onDone }: { onDone(ok: boolean): void }) {
  const t = useT();
  const [code, setCode] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const cancel = useCallback(() => onDone(false), [onDone]);
  return (
    <Modal open onClose={cancel} title={t("admin.confirmTitle")}>
      <form
        className="grid grid-cols-1 gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          post<{ stepUpToken: string; expiresAt: number }>("/api/admin/mfa/verify", { code: code.trim() })
            .then((r) => {
              setStepUp(r.stepUpToken, r.expiresAt);
              onDone(true);
            })
            .catch((err: unknown) => {
              setError(err);
              setCode("");
            })
            .finally(() => setBusy(false));
        }}
      >
        <p className="text-sm text-text-2">{t("admin.confirmBody")}</p>
        <label>
          <span className="label">{t("admin.code")}</span>
          <input
            className="input font-mono text-center text-lg tracking-[0.25em]"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            pattern="\d{6}"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            required
          />
        </label>
        <ErrorText error={error} />
        <button className="btn-primary h-11" disabled={busy}>
          {t("admin.verify")}
        </button>
      </form>
    </Modal>
  );
}

function MfaGate({ enrolled, onUnlocked }: { enrolled: boolean; onUnlocked(): void }) {
  const t = useT();
  const [setup, setSetup] = useState<{ otpauthUri: string; secret: string } | null>(null);
  const [code, setCode] = useState("");
  const [recovery, setRecovery] = useState(false);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!enrolled) post<{ otpauthUri: string; secret: string }>("/api/admin/mfa/enroll/start").then(setSetup).catch(setError);
  }, [enrolled]);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      if (!enrolled) {
        const r = await post<{ recoveryCodes: string[]; stepUpToken: string; expiresAt: number }>("/api/admin/mfa/enroll/confirm", { code });
        setStepUp(r.stepUpToken, r.expiresAt);
        setCodes(r.recoveryCodes);
      } else {
        const r = await post<{ stepUpToken: string; expiresAt: number }>(recovery ? "/api/admin/mfa/recover" : "/api/admin/mfa/verify", { code: code.trim().toLowerCase() });
        setStepUp(r.stepUpToken, r.expiresAt);
        onUnlocked();
      }
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
      setCode("");
    }
  }

  if (codes)
    return (
      <div className="card p-6 max-w-md mx-auto mt-8 grid gap-4 border-gold/45">
        <h1 className="font-black text-lg text-white">{t("admin.recoveryTitle")}</h1>
        <p className="text-sm text-text-2">{t("admin.recoveryBody")}</p>
        <ul className="grid grid-cols-2 gap-2 font-mono text-sm panel-inset p-3.5 text-gold">
          {codes.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
        <button className="btn-primary h-11" onClick={onUnlocked}>
          {t("common.continue")}
        </button>
      </div>
    );

  return (
    <form
      className="card overflow-hidden max-w-md mx-auto mt-8 border-gold/40"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <div className="bg-surface-2 px-6 py-5 border-b border-line flex items-center gap-3">
        <span className="size-10 rounded-xl bg-gold/15 border border-gold/40 text-gold flex items-center justify-center">
          <ShieldCheck size={20} />
        </span>
        <h1 className="font-black text-base text-white">{enrolled ? t("admin.stepUpTitle") : t("admin.mfaSetupTitle")}</h1>
      </div>
      <div className="p-6 grid gap-4">
        {!enrolled && (
          <>
            <p className="text-sm text-text-2 leading-relaxed">{t("admin.mfaSetupBody")}</p>
            {setup ? (
              <div className="grid grid-cols-1 gap-3">
                <ol className="text-sm text-text-2 grid gap-1 list-decimal pl-5">
                  <li>{t("admin.mfaStep1")}</li>
                  <li>{t("admin.mfaStep2")}</li>
                  <li>{t("admin.mfaStep3")}</li>
                </ol>
                <QrImage text={setup.otpauthUri} label={t("admin.qrLabel")} />
                <details className="text-xs">
                  <summary className="cursor-pointer text-muted">{t("admin.cantScan")}</summary>
                  <span className="label mt-2">{t("admin.secret")}</span>
                  <code className="block font-mono text-sm break-all panel-inset p-3 select-all text-gold">{setup.secret.replace(/(.{4})/g, "$1 ").trim()}</code>
                </details>
              </div>
            ) : (
              <Spinner />
            )}
          </>
        )}
        <label>
          <span className="label">{recovery ? t("admin.recoveryCode") : t("admin.code")}</span>
          <input
            className="input font-mono text-center text-lg tracking-[0.25em]"
            inputMode={recovery ? "text" : "numeric"}
            autoComplete="one-time-code"
            maxLength={recovery ? 19 : 6}
            pattern={recovery ? "[a-z2-7]{4}(-[a-z2-7]{4}){3}" : "\\d{6}"}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            required
          />
        </label>
        <ErrorText error={error} />
        <button className="btn-primary h-11" disabled={busy}>
          {t("admin.verify")}
        </button>
        {enrolled && (
          <button type="button" className="btn-ghost btn-sm" onClick={() => setRecovery((r) => !r)}>
            {recovery ? t("admin.code") : t("admin.useRecovery")}
          </button>
        )}
      </div>
    </form>
  );
}

/** The authenticator setup link as a QR code (drawn locally: the secret never leaves the page). */
function QrImage({ text, label }: { text: string; label: string }) {
  const qr = encodeQr(text);
  const box = qr.size + 8;
  return (
    <div className="justify-self-center rounded-2xl bg-white p-3 shadow-lg">
      <svg viewBox={`0 0 ${box} ${box}`} width={224} height={224} role="img" aria-label={label} shapeRendering="crispEdges">
        <rect width={box} height={box} fill="#ffffff" />
        <path d={qrSvgPath(qr)} fill="#000000" />
      </svg>
    </div>
  );
}

function Stat({ label, value, tone = "default", icon }: { label: string; value: ReactNode; tone?: "default" | "primary" | "danger" | "warning"; icon?: ReactNode }) {
  const accent = tone === "primary" ? "text-primary" : tone === "danger" ? "text-danger" : tone === "warning" ? "text-warning" : "text-white";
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

function Overview({ guard }: { guard: Guard }) {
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
              <li key={g} className="flex justify-between rounded-lg bg-surface-2 px-3 py-2">
                <span className="text-text-2">{t(`games.${g}.name`)}</span>
                <span className="tabular-nums font-bold text-white">{n}</span>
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
                <li key={o.user.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-surface-2 px-3 py-2 min-w-0">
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

interface AdminUserRow {
  id: string;
  username: string | null;
  email: string | null;
  status: string;
  created_at: number;
  last_seen_at: number;
  suspended_until: number | null;
  chat_muted_until: number | null;
  roles: string[];
  guest?: boolean;
}

function Users({ guard }: { guard: Guard }) {
  const t = useT();
  const staff = useStaff();
  const showEmail = staff.can("users.view_email");
  const myId = useSession((s) => s.me?.profile?.id);
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const { data, error, reload, setError } = useLoad<{ items: AdminUserRow[] }>(guard, `/api/admin/users${search ? `?q=${encodeURIComponent(search)}` : ""}`);
  const [suspend, setSuspend] = useState<{ id: string; days: number; reason: string; permanent: boolean } | null>(null);
  const [profileId, setProfileId] = useState<string | null>(null);
  // Taken once per visit: render stays pure (the list reloads after every action anyway).
  const [now] = useState(() => Date.now());
  const act = (p: Promise<unknown> | (() => Promise<unknown>)) => guard(p).then(reload).catch(setError);
  const userActions = (u: AdminUserRow) => {
    const target = u.roles.includes("admin");
    return (
      <div className="flex flex-wrap gap-1 md:justify-end">
        <button className="btn-secondary btn-sm" onClick={() => setProfileId(u.id)}>
          {t("admin.profile")}
        </button>
        {!target && u.id !== myId && (
          <>
            {u.status === "suspended" ? (
              staff.can("users.unban") && (
                <button className="btn-secondary btn-sm" onClick={() => act(post(`/api/admin/users/${u.id}/unsuspend`))}>
                  {t("admin.unsuspend")}
                </button>
              )
            ) : (
              (staff.hasAny("users.temporary_ban") || staff.can("users.permanent_ban")) && (
                <button className="btn-danger btn-sm" onClick={() => setSuspend({ id: u.id, days: 1, reason: "", permanent: false })}>
                  {t("admin.suspend")}
                </button>
              )
            )}
            {staff.can("users.revoke_sessions") && (
              <button className="btn-ghost btn-sm" onClick={() => act(post(`/api/admin/users/${u.id}/revoke-sessions`))}>
                {t("admin.revokeSessions")}
              </button>
            )}
            {staff.can("staff.manage_moderators") && !u.guest && (
              <button
                className="btn-ghost btn-sm"
                onClick={() => act(() => post(`/api/admin/users/${u.id}/roles`, { role: "moderator", action: u.roles.includes("moderator") ? "revoke" : "grant" }))}
              >
                {u.roles.includes("moderator") ? t("admin.revokeMod") : t("admin.grantMod")}
              </button>
            )}
          </>
        )}
      </div>
    );
  };
  return (
    <div className="grid grid-cols-1 gap-3">
      <form
        className="flex gap-2 max-w-md"
        onSubmit={(e) => {
          e.preventDefault();
          setSearch(q.trim());
        }}
      >
        <input className="input" value={q} onChange={(e) => setQ(e.target.value)} maxLength={40} aria-label={t("common.search")} placeholder={t("common.search")} />
        <button className="btn-secondary shrink-0">{t("common.search")}</button>
      </form>
      {staff.can("data.export_csv") && (
        <div>
          <ExportButton guard={guard} path="/api/admin/export/users" onError={setError} />
        </div>
      )}
      <ErrorText error={error} />
      <div className="card overflow-x-auto">
        {!data ? (
          <Spinner />
        ) : data.items.length === 0 ? (
          <EmptyState>—</EmptyState>
        ) : (
          <>
          <ul className="md:hidden divide-y divide-line/70">
            {data.items.map((u) => (
              <li key={u.id} className="p-3.5 grid gap-2 text-sm min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                  <button className="text-left font-semibold text-white hover:text-primary underline-offset-2 hover:underline min-w-0 break-all py-1.5 -my-1.5" onClick={() => setProfileId(u.id)}>
                    {u.username ?? <span className="text-muted">({u.id})</span>}
                  </button>
                  {u.roles.includes("admin") && <AdminBadge />}
                  {u.roles.includes("moderator") && <span className="chip bg-accent/15 text-accent border border-accent/35">{t("common.moderator")}</span>}
                  {u.guest && <span className="chip bg-surface-3 text-muted border border-line">{t("admin.guestUser")}</span>}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className={`chip ${u.status === "suspended" ? "bg-danger/15 text-danger" : "bg-primary/15 text-primary"}`}>
                    {u.status}
                    {u.suspended_until ? ` → ${new Date(u.suspended_until).toLocaleDateString()}` : ""}
                  </span>
                  {u.chat_muted_until && u.chat_muted_until > now && <span className="chip bg-warning/15 text-warning">{t("admin.muted")}</span>}
                  <span className="text-muted tabular-nums">{new Date(u.last_seen_at).toLocaleString()}</span>
                </div>
                {showEmail && u.email && <div className="text-xs text-muted break-all">{u.email}</div>}
                {userActions(u)}
              </li>
            ))}
          </ul>
          <table className="hidden md:table w-full text-sm">
            <thead className="text-[11px] uppercase tracking-wider text-muted bg-surface-2 border-b border-line">
              <tr>
                <th className="p-3 text-left">{t("leaderboard.player")}</th>
                {showEmail && <th className="p-3 text-left hidden lg:table-cell">{t("admin.email")}</th>}
                <th className="p-3 text-left">{t("admin.status")}</th>
                <th className="p-3 text-left hidden xl:table-cell">{t("common.lastSeen")}</th>
                <th className="p-3" />
              </tr>
            </thead>
            <tbody>
              {data.items.map((u) => {
                const target = u.roles.includes("admin");
                return (
                  <tr key={u.id} className="table-row hover:bg-surface-hover/50">
                    <td className="p-3 font-semibold text-white">
                      <button className="text-left hover:text-primary underline-offset-2 hover:underline py-1.5 -my-1.5" onClick={() => setProfileId(u.id)}>
                        {u.username ?? <span className="text-muted">({u.id})</span>}
                      </button>{" "}
                      {target && <AdminBadge />}
                      {u.roles.includes("moderator") && <span className="chip bg-accent/15 text-accent border border-accent/35 ml-1">{t("common.moderator")}</span>}
                      {u.guest && <span className="chip bg-surface-3 text-muted border border-line ml-1">{t("admin.guestUser")}</span>}
                    </td>
                    {showEmail && <td className="p-3 hidden lg:table-cell text-xs text-muted break-all max-w-56">{u.email ?? "—"}</td>}
                    <td className="p-3 text-xs">
                      <span className={`chip ${u.status === "suspended" ? "bg-danger/15 text-danger" : "bg-primary/15 text-primary"}`}>
                        {u.status}
                        {u.suspended_until ? ` → ${new Date(u.suspended_until).toLocaleDateString()}` : ""}
                      </span>
                      {u.chat_muted_until && u.chat_muted_until > now && <span className="chip bg-warning/15 text-warning ml-1">{t("admin.muted")}</span>}
                    </td>
                    <td className="p-3 text-xs text-muted hidden xl:table-cell tabular-nums whitespace-nowrap">{new Date(u.last_seen_at).toLocaleString()}</td>
                    <td className="p-3">
                      {userActions(u)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </>
        )}
      </div>
      {profileId && <PlayerModal id={profileId} guard={guard} onClose={() => setProfileId(null)} onChanged={reload} />}
      {suspend && (
        <form
          className="card p-4 border-danger/40 grid sm:grid-cols-[6rem_1fr_auto_auto] gap-2.5 items-end"
          onSubmit={(e) => {
            e.preventDefault();
            void act(post(`/api/admin/users/${suspend.id}/suspend`, { days: suspend.days, reason: suspend.reason, permanent: suspend.permanent })).then(() => setSuspend(null));
          }}
        >
          <label>
            <span className="label">{t("admin.days")}</span>
            <input
              className="input"
              type="number"
              min={1}
              max={staff.access.limits.maxSuspendDays ?? 3650}
              disabled={suspend.permanent}
              value={suspend.days}
              onChange={(e) => setSuspend({ ...suspend, days: Number(e.target.value) })}
            />
          </label>
          {staff.can("users.permanent_ban") && (
            <label className="flex items-center gap-2 text-xs text-text-2 sm:col-span-4 order-last">
              <input type="checkbox" className="accent-[var(--color-danger)]" checked={suspend.permanent} onChange={(e) => setSuspend({ ...suspend, permanent: e.target.checked })} />
              {t("admin.permanentBan")}
            </label>
          )}
          <label>
            <span className="label">{t("admin.reason")}</span>
            <input className="input" minLength={3} maxLength={300} required value={suspend.reason} onChange={(e) => setSuspend({ ...suspend, reason: e.target.value })} />
          </label>
          <button className="btn-danger">{t("admin.suspend")}</button>
          <button type="button" className="btn-ghost" onClick={() => setSuspend(null)}>
            {t("common.cancel")}
          </button>
        </form>
      )}
    </div>
  );
}

function Rooms({ guard }: { guard: Guard }) {
  const t = useT();
  const staff = useStaff();
  const { data, error, reload, setError } = useLoad<{ items: Array<{ id: string; game_type: string; name: string; visibility: string; players: number; max_players: number; phase: string; stage: string | null }> }>(guard, "/api/admin/rooms");
  return (
    <div className="card">
      <ErrorText error={error} />
      {!data ? (
        <Spinner />
      ) : data.items.length === 0 ? (
        <EmptyState>{t("rooms.empty")}</EmptyState>
      ) : (
        <ul className="divide-y divide-line/70 text-sm">
          {data.items.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-3 sm:px-4 hover:bg-surface-hover/50 min-w-0">
              <div className="min-w-0 flex-1 basis-60">
                <div className="font-semibold text-white break-words">{r.name}</div>
                <div className="text-xs text-muted mt-0.5 flex flex-wrap gap-x-2">
                  <span className="text-text-2">{t(`games.${r.game_type}.name`)}</span>
                  <span className="tabular-nums">
                    {r.players}/{r.max_players} · {r.phase} {r.stage ?? ""} · {r.visibility}
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap gap-1 ml-auto">
                {r.phase === "playing" && staff.can("matches.force_terminate", r.game_type) && <VoidLiveButton guard={guard} roomId={r.id} onDone={reload} />}
                {staff.can("rooms.close", r.game_type) && (
                  <button className="btn-danger btn-sm" onClick={() => guard(post(`/api/admin/rooms/${r.id}/close`)).then(reload).catch(setError)}>
                    {t("admin.closeRoom")}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Resolve({ onResolve }: { onResolve(resolution: "dismissed" | "actioned", note: string): void }) {
  const t = useT();
  const [note, setNote] = useState("");
  return (
    <div className="flex flex-wrap gap-1.5 items-center pt-1">
      <input className="input h-8.5 flex-1 min-w-[10rem] sm:flex-none sm:w-64 text-xs" maxLength={500} placeholder={t("admin.note")} value={note} onChange={(e) => setNote(e.target.value)} aria-label={t("admin.note")} />
      <button className="btn-ghost btn-sm" onClick={() => onResolve("dismissed", note)}>
        {t("admin.dismiss")}
      </button>
      <button className="btn-primary btn-sm" onClick={() => onResolve("actioned", note)}>
        {t("admin.action")}
      </button>
    </div>
  );
}

function Reports({ guard }: { guard: Guard }) {
  const t = useT();
  const staff = useStaff();
  const myId = useSession((s) => s.me?.profile?.id);
  const [status, setStatus] = useState<"open" | "closed">("open");
  const [mine, setMine] = useState(false);
  const { data, error, reload, setError } = useLoad<{
    items: Array<{ id: string; reporter: PublicUser | null; target: PublicUser | null; assignee: PublicUser | null; room_id: string | null; game_type: string | null; message_snapshot: string | null; reason: string; details: string | null; status: string; created_at: number }>;
  }>(guard, `/api/admin/reports?status=${status}${mine ? "&assigned=me" : ""}`);
  return (
    <div className="grid grid-cols-1 gap-3">
      <div className="flex gap-1.5">
        {(["open", "closed"] as const).map((s) => (
          <button key={s} className={status === s ? "btn-primary btn-sm" : "btn-secondary btn-sm"} onClick={() => setStatus(s)}>
            {t(`admin.${s}`)}
          </button>
        ))}
        <label className="flex items-center gap-1.5 text-xs text-text-2 ml-2">
          <input type="checkbox" className="accent-[var(--color-primary)]" checked={mine} onChange={(e) => setMine(e.target.checked)} />
          {t("admin.onlyMine")}
        </label>
      </div>
      <ErrorText error={error} />
      {!data ? (
        <Spinner />
      ) : data.items.length === 0 ? (
        <EmptyState>—</EmptyState>
      ) : (
        data.items.map((r) => (
          <div key={r.id} className="card p-4 grid gap-2 text-sm min-w-0">
            <div className="flex flex-wrap gap-2 items-center">
              <span className="chip bg-danger/20 text-danger border border-danger/35">{r.reason}</span>
              <UserName user={r.target ?? undefined} className="font-bold text-white max-w-full" />
              <span className="text-xs text-muted">
                ← {r.reporter?.username ?? "—"} · {new Date(r.created_at).toLocaleString()}
                {r.game_type ? ` · ${t(`games.${r.game_type}.name`)}` : ""}
              </span>
              <span className="text-xs text-muted ml-auto">{r.assignee ? t("admin.assignedTo", { name: r.assignee.username }) : t("admin.unassigned")}</span>
              {r.status === "open" && staff.can("reports.assign", r.game_type) && myId && (
                <button
                  className="btn-ghost btn-sm"
                  onClick={() => guard(post(`/api/admin/reports/${r.id}/assign`, { userId: r.assignee?.id === myId ? null : myId })).then(reload).catch(setError)}
                >
                  {r.assignee?.id === myId ? t("admin.unassigned") : t("admin.assignReport")}
                </button>
              )}
            </div>
            {r.message_snapshot && <blockquote className="border-l-2 border-danger/50 pl-3 text-text-2 whitespace-pre-wrap break-words bg-surface-3/60 py-1.5 rounded-r-lg">{r.message_snapshot}</blockquote>}
            {r.details && <p className="text-xs text-muted whitespace-pre-wrap break-words">{r.details}</p>}
            {r.status === "open" && staff.can("reports.resolve", r.game_type) && (
              <Resolve onResolve={(resolution, note) => guard(post(`/api/admin/reports/${r.id}/resolve`, { resolution, note })).then(reload).catch(setError)} />
            )}
          </div>
        ))
      )}
    </div>
  );
}

function Integrity({ guard }: { guard: Guard }) {
  const { data, error, reload, setError } = useLoad<{ items: Array<{ id: string; match_id: string | null; user: PublicUser | null; kind: string; details: Record<string, unknown>; status: string; created_at: number }> }>(guard, "/api/admin/integrity");
  return (
    <div className="grid grid-cols-1 gap-3">
      <ErrorText error={error} />
      {!data ? (
        <Spinner />
      ) : data.items.length === 0 ? (
        <EmptyState icon={<ShieldAlert size={20} />}>—</EmptyState>
      ) : (
        data.items.map((f) => (
          <div key={f.id} className="card p-4 grid grid-cols-1 gap-2 text-sm min-w-0">
            <div className="flex flex-wrap gap-2 items-center">
              <span className="chip bg-warning/20 text-warning border border-warning/35">{f.kind}</span>
              <UserName user={f.user ?? undefined} className="font-bold text-white" />
              <span className="text-xs text-muted">
                {f.status} · {new Date(f.created_at).toLocaleString()}
              </span>
            </div>
            <pre className="text-xs text-text-2 panel-inset p-3 overflow-x-auto whitespace-pre-wrap break-all">{JSON.stringify(f.details, null, 2)}</pre>
            {f.status === "open" && <Resolve onResolve={(resolution, note) => guard(post(`/api/admin/integrity/${f.id}/resolve`, { resolution, note })).then(reload).catch(setError)} />}
          </div>
        ))
      )}
    </div>
  );
}

/** Pages through the whole audit chain (the server checks it in slices). */
async function verifyWholeChain(guard: Guard): Promise<{ checked: number; brokenAt: number | null }> {
  let checked = 0;
  let from = 0;
  for (let page = 0; page < 1000; page++) {
    const res = await guard(get<{ checked: number; brokenAt: number | null; nextFrom: number | null }>(`/api/admin/audit/verify?from=${from}`));
    checked += res.checked;
    if (res.brokenAt !== null || res.nextFrom === null) return { checked, brokenAt: res.brokenAt };
    from = res.nextFrom;
  }
  return { checked, brokenAt: null };
}

function Audit({ guard }: { guard: Guard }) {
  const t = useT();
  const { data, error } = useLoad<{ items: Array<{ id: number; ts: number; actor_id: string | null; action: string; target_type: string | null; target_id: string | null; details: unknown; hash: string }> }>(guard, "/api/admin/audit");
  const [chain, setChain] = useState<{ checked: number; brokenAt: number | null } | null>(null);
  const [verifyError, setVerifyError] = useState<unknown>(null);
  return (
    <div className="grid grid-cols-1 gap-3">
      <div className="flex gap-2.5 items-center flex-wrap">
        <button className="btn-secondary btn-sm" onClick={() => verifyWholeChain(guard).then(setChain).catch(setVerifyError)}>
          <CheckCircle2 size={14} /> {t("admin.verifyChain")}
        </button>
        {chain &&
          (chain.brokenAt === null ? (
            <span className="chip bg-primary/15 text-primary border border-primary/35">{t("admin.chainOk", { n: chain.checked })}</span>
          ) : (
            <span className="chip bg-danger/20 text-danger border border-danger/40">{t("admin.chainBroken", { id: chain.brokenAt })}</span>
          ))}
        <ErrorText error={verifyError} />
      </div>
      <ErrorText error={error} />
      <div className="card overflow-x-auto">
        {!data ? (
          <Spinner />
        ) : data.items.length === 0 ? (
          <EmptyState>—</EmptyState>
        ) : (
          <>
          <ul className="md:hidden divide-y divide-line/70 text-xs">
            {data.items.map((a) => (
              <li key={a.id} className="p-3 grid gap-1 min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="font-bold text-white">{a.action}</span>
                  <span className="text-muted tabular-nums">#{a.id}</span>
                  <span className="ml-auto text-muted tabular-nums">{new Date(a.ts).toLocaleString()}</span>
                </div>
                <div className="text-muted break-all">
                  {a.actor_id ?? "system"}
                  {a.target_type ? ` → ${a.target_type}:${a.target_id ?? ""}` : ""}
                </div>
                <div className="font-mono text-[11px] text-text-2 break-all line-clamp-3">{JSON.stringify(a.details)}</div>
                <div className="font-mono text-[11px] text-gold">{a.hash.slice(0, 12)}</div>
              </li>
            ))}
          </ul>
          <table className="hidden md:table w-full text-xs">
            <tbody>
              {data.items.map((a) => (
                <tr key={a.id} className="table-row align-top hover:bg-surface-hover/40">
                  <td className="p-2.5 tabular-nums text-muted">#{a.id}</td>
                  <td className="p-2.5 whitespace-nowrap tabular-nums">{new Date(a.ts).toLocaleString()}</td>
                  <td className="p-2.5 font-bold text-white">{a.action}</td>
                  <td className="p-2.5 text-muted">{a.actor_id ?? "system"}</td>
                  <td className="p-2.5 text-muted">{a.target_type ? `${a.target_type}:${a.target_id ?? ""}` : ""}</td>
                  <td className="p-2.5 font-mono text-[11px] text-muted max-w-60 truncate" title={JSON.stringify(a.details)}>
                    {JSON.stringify(a.details)}
                  </td>
                  <td className="p-2.5 font-mono text-[11px] text-gold">{a.hash.slice(0, 12)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </>
        )}
      </div>
    </div>
  );
}

function SecurityEvents({ guard }: { guard: Guard }) {
  const t = useT();
  const [kind, setKind] = useState("");
  const { data, error } = useLoad<{ items: Array<{ id: number; ts: number; kind: string; user_id: string | null; country: string | null; details: unknown }> }>(guard, `/api/admin/security-events${kind ? `?kind=${encodeURIComponent(kind)}` : ""}`);
  return (
    <div className="grid grid-cols-1 gap-3">
      <input className="input sm:max-w-xs" placeholder={t("admin.kindPlaceholder")} value={kind} onChange={(e) => setKind(e.target.value.replace(/[^a-z_.]/g, ""))} maxLength={40} aria-label="kind" />
      <ErrorText error={error} />
      <div className="card overflow-x-auto">
        {!data ? (
          <Spinner />
        ) : data.items.length === 0 ? (
          <EmptyState>—</EmptyState>
        ) : (
          <>
          <ul className="md:hidden divide-y divide-line/70 text-xs">
            {data.items.map((e) => (
              <li key={e.id} className="p-3 grid gap-1 min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="font-bold text-white">{e.kind}</span>
                  {e.country && <span className="text-muted">{e.country}</span>}
                  <span className="ml-auto text-muted tabular-nums">{new Date(e.ts).toLocaleString()}</span>
                </div>
                <div className="text-muted break-all">{e.user_id ?? "—"}</div>
                <div className="font-mono text-[11px] text-text-2 break-all line-clamp-3">{JSON.stringify(e.details)}</div>
              </li>
            ))}
          </ul>
          <table className="hidden md:table w-full text-xs">
            <tbody>
              {data.items.map((e) => (
                <tr key={e.id} className="table-row align-top hover:bg-surface-hover/40">
                  <td className="p-2.5 whitespace-nowrap tabular-nums">{new Date(e.ts).toLocaleString()}</td>
                  <td className="p-2.5 font-bold text-white">{e.kind}</td>
                  <td className="p-2.5 text-muted">{e.user_id ?? "—"}</td>
                  <td className="p-2.5 text-muted">{e.country ?? ""}</td>
                  <td className="p-2.5 font-mono text-[11px] text-muted max-w-80 truncate" title={JSON.stringify(e.details)}>
                    {JSON.stringify(e.details)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </>
        )}
      </div>
    </div>
  );
}

function SettingsTab({ guard }: { guard: Guard }) {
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
      <label className="flex items-center gap-2.5 text-sm rounded-xl bg-surface-2 border border-line px-3.5 py-2.5 cursor-pointer">
        <input type="checkbox" className="accent-[var(--color-primary)]" checked={draft.registrationOpen} disabled={off("registrationOpen")} onChange={(e) => setDraft({ ...draft, registrationOpen: e.target.checked })} />
        {t("admin.registrationOpen")}
      </label>
      <label className="flex items-center gap-2.5 text-sm rounded-xl bg-surface-2 border border-line px-3.5 py-2.5 cursor-pointer">
        <input type="checkbox" className="accent-[var(--color-primary)]" checked={draft.roomCreationOpen} disabled={off("roomCreationOpen")} onChange={(e) => setDraft({ ...draft, roomCreationOpen: e.target.checked })} />
        {t("admin.roomCreationOpen")}
      </label>
      <label className="flex items-center gap-2.5 text-sm rounded-xl bg-surface-2 border border-line px-3.5 py-2.5 cursor-pointer">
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

interface PlayerDetail {
  user: {
    id: string;
    username: string | null;
    avatar: string | null;
    email: string | null;
    sign_in_provider: string;
    guest: boolean;
    status: string;
    suspended_until: number | null;
    suspension_reason: string | null;
    chat_muted_until: number | null;
    chat_mute_reason: string | null;
    created_at: number;
    last_seen_at: number;
    roles: string[];
  };
  roomId: string | null;
  isOwner: boolean;
  ratings: Array<{ game_type: string; rating: number; matches: number; wins: number; draws: number; losses: number }>;
  /** null: no users.view_match_history. */
  matches: Array<{ match_id: string; game_type: string; placement: number; score: number; rating_delta: number | null; forfeited: number; finished_at: number; players: number; status: string }> | null;
  /** null: no report / punishment history permission. */
  reports: { against: number; filed: number; recent: Array<{ id: string; reason: string; status: string; message_snapshot: string | null; created_at: number }> } | null;
  /** null: no users.view_connection_details. */
  sessions: Array<{ provider: string; device: string; country: string | null; created_at: number; last_seen_at: number; revoked_at: number | null }> | null;
  friends: number;
}

/** One player's full picture with the moderation actions staff need. */
function PlayerModal({ id, guard, onClose, onChanged }: { id: string; guard: Guard; onClose(): void; onChanged(): void }) {
  const t = useT();
  const staff = useStaff();
  const [avatar, setAvatar] = useState<string>(AVATAR_IDS[0]!);
  const myId = useSession((s) => s.me?.profile?.id);
  const { data, error, reload, setError } = useLoad<PlayerDetail>(guard, `/api/admin/users/${id}`);
  const [muteHours, setMuteHours] = useState(24);
  const [muteReason, setMuteReason] = useState("");
  const [newName, setNewName] = useState("");
  const [ratingGame, setRatingGame] = useState<string>(GAME_TYPES[0]);
  const [ratingValue, setRatingValue] = useState(1500);
  const [done, setDone] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  const act = (p: Promise<unknown>, message: string) =>
    guard(p)
      .then(() => {
        setDone(message);
        reload();
        onChanged();
      })
      .catch(setError);
  const u = data?.user;
  // Mirrors the server rule (the server decides): never yourself or the Owner; administrators only by the Owner.
  const protectedTarget = Boolean(u && (data.isOwner || u.id === myId || (u.roles.includes("admin") && !staff.access.isOwner) || (u.roles.includes("moderator") && !staff.can("staff.manage_moderators"))));
  const maxMute = staff.access.limits.maxMuteHours;
  const muted = Boolean(u?.chat_muted_until && u.chat_muted_until > now);

  return (
    <Modal open onClose={onClose} title={u?.username ?? t("admin.player")} wide>
      {!data || !u ? (
        error ? <ErrorText error={error} /> : <Spinner />
      ) : (
        <div className="grid grid-cols-1 gap-4 text-sm">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Info label={t("admin.status")} value={`${u.status}${u.suspended_until ? ` → ${new Date(u.suspended_until).toLocaleString()}` : ""}`} />
            <Info label={t("admin.chat")} value={muted ? `${t("admin.mutedUntil")} ${new Date(u.chat_muted_until!).toLocaleString()}` : t("admin.notMuted")} />
            {staff.can("users.view_email") && <Info label={t("admin.email")} value={u.email ?? "—"} />}
            <Info label={t("admin.provider")} value={u.guest ? t("admin.guestUser") : u.sign_in_provider} />
            <Info label={t("admin.joined")} value={new Date(u.created_at).toLocaleDateString()} />
            <Info label={t("common.lastSeen")} value={new Date(u.last_seen_at).toLocaleString()} />
            {data.reports && <Info label={t("admin.reportsAgainst")} value={`${data.reports.against} · ${t("admin.reportsFiled")} ${data.reports.filed}`} />}
            <Info label={t("admin.friendsCount")} value={String(data.friends)} />
            {data.roomId && <Info label={t("admin.atTable")} value={data.roomId} />}
            {u.suspension_reason && <Info label={t("admin.reason")} value={u.suspension_reason} />}
            {u.chat_mute_reason && muted && <Info label={t("admin.muteReason")} value={u.chat_mute_reason} />}
          </div>

          {done && <p className="chip bg-primary/15 text-primary border border-primary/35 justify-self-start">{done}</p>}
          <ErrorText error={error} />

          {!protectedTarget && (
            <section className="grid grid-cols-1 gap-2.5 rounded-2xl border border-line p-3.5">
              <h3 className="label">{t("admin.moderation")}</h3>
              {!staff.hasAny("users.mute") ? null : muted ? (
                <button className="btn-secondary btn-sm justify-self-start" onClick={() => act(post(`/api/admin/users/${u.id}/unmute`), t("admin.unmuted"))}>
                  {t("admin.unmute")}
                </button>
              ) : (
                <form
                  className="grid sm:grid-cols-[7rem_1fr_auto] gap-2 items-end"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void act(post(`/api/admin/users/${u.id}/mute`, { hours: muteHours, reason: muteReason }), t("admin.mutedDone"));
                  }}
                >
                  <label>
                    <span className="label">{t("admin.hours")}</span>
                    <select className="input" value={muteHours} onChange={(e) => setMuteHours(Number(e.target.value))}>
                      {[1, 6, 24, 72, 168, 720, 8760].filter((h) => maxMute === null || h <= maxMute).map((h) => (
                        <option key={h} value={h}>
                          {h < 24 ? `${h} ${t("admin.hoursShort")}` : `${h / 24} ${t("admin.daysShort")}`}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span className="label">{t("admin.reason")}</span>
                    <input className="input" minLength={3} maxLength={300} required value={muteReason} onChange={(e) => setMuteReason(e.target.value)} />
                  </label>
                  <button className="btn-danger">{t("admin.mute")}</button>
                </form>
              )}
              {staff.can("users.change_username") && (
              <form
                className="grid sm:grid-cols-[1fr_auto] gap-2 items-end"
                onSubmit={(e) => {
                  e.preventDefault();
                  void act(post(`/api/admin/users/${u.id}/rename`, { username: newName.trim() }), t("admin.renamed"));
                }}
              >
                <label>
                  <span className="label">{t("admin.rename")}</span>
                  <input className="input" minLength={3} maxLength={20} required placeholder={u.username ?? ""} value={newName} onChange={(e) => setNewName(e.target.value)} />
                </label>
                <button className="btn-secondary">{t("admin.renameSave")}</button>
              </form>
              )}
              {staff.can("users.change_avatar") && (
                <form
                  className="grid sm:grid-cols-[1fr_auto] gap-2 items-end"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void act(post(`/api/admin/users/${u.id}/avatar`, { avatar }), t("admin.saved"));
                  }}
                >
                  <label>
                    <span className="label">{t("admin.avatarReset")}</span>
                    <select className="input" value={avatar} onChange={(e) => setAvatar(e.target.value)}>
                      {AVATAR_IDS.map((a) => (
                        <option key={a} value={a}>
                          {a}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button className="btn-secondary">{t("common.save")}</button>
                </form>
              )}
              <div className="flex flex-wrap gap-2">
                {staff.can("users.revoke_sessions") && (
                  <button className="btn-ghost btn-sm" onClick={() => act(post(`/api/admin/users/${u.id}/revoke-sessions`), t("admin.sessionsRevoked"))}>
                    {t("admin.revokeSessions")}
                  </button>
                )}
                {data.roomId && staff.hasAny("users.force_disconnect") && (
                  <button className="btn-ghost btn-sm" onClick={() => act(post(`/api/admin/users/${u.id}/disconnect`), t("admin.kicked"))}>
                    {t("admin.disconnect")}
                  </button>
                )}
                {data.roomId && staff.hasAny("rooms.kick_players") && (
                  <button className="btn-ghost btn-sm text-danger" onClick={() => act(post(`/api/admin/rooms/${data.roomId}/kick`, { userId: u.id, reason: "Removed by staff" }), t("admin.kicked"))}>
                    {t("admin.kick")}
                  </button>
                )}
              </div>
            </section>
          )}

          {staff.hasAny("users.modify_rating") && u.id !== myId && (
            <form
              className="grid sm:grid-cols-[1fr_7rem_auto] gap-2 items-end rounded-2xl border border-line p-3.5"
              onSubmit={(e) => {
                e.preventDefault();
                void act(post(`/api/admin/users/${u.id}/rating`, { gameType: ratingGame, rating: ratingValue }), t("admin.ratingSaved"));
              }}
            >
              <label>
                <span className="label">{t("admin.setRating")}</span>
                <select className="input" value={ratingGame} onChange={(e) => setRatingGame(e.target.value)}>
                  {GAME_TYPES.filter((g) => staff.can("users.modify_rating", g)).map((g) => (
                    <option key={g} value={g}>
                      {t(`games.${g}.name`)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span className="label">{t("game.rating")}</span>
                <input className="input" type="number" min={0} max={4000} value={ratingValue} onChange={(e) => setRatingValue(Number(e.target.value))} />
              </label>
              <button className="btn-secondary">{t("common.save")}</button>
            </form>
          )}

          <PlayerExtras guard={guard} userId={u.id} />
          {staff.can("users.manage_internal_notes") && <PlayerNotes guard={guard} userId={u.id} />}

          <section>
            <h3 className="label">{t("admin.ratings")}</h3>
            {data.ratings.length === 0 ? (
              <p className="text-xs text-muted">—</p>
            ) : (
              <ul className="grid sm:grid-cols-2 gap-1.5">
                {data.ratings.map((r) => (
                  <li key={r.game_type} className="flex justify-between rounded-lg bg-surface-2 px-3 py-2 text-xs">
                    <span className="text-text-2">{t(`games.${r.game_type}.name`)}</span>
                    <span className="tabular-nums font-bold text-white">
                      {r.rating} · {r.wins}/{r.draws}/{r.losses}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {data.matches && (
          <section>
            <h3 className="label">{t("admin.recentMatches")}</h3>
            {data.matches.length === 0 ? (
              <p className="text-xs text-muted">—</p>
            ) : (
              <ul className="grid grid-cols-1 gap-1 max-h-48 overflow-y-auto">
                {data.matches.map((m) => (
                  <li key={m.match_id} className="flex flex-wrap justify-between gap-x-2 rounded-lg bg-surface-2 px-3 py-1.5 text-xs">
                    <span className="text-text-2">
                      {t(`games.${m.game_type}.name`)} · #{m.placement}/{m.players} · {m.score}
                      {m.forfeited ? ` · ${t("admin.forfeited")}` : ""}
                    </span>
                    <span className="tabular-nums text-muted">
                      {m.rating_delta === null ? "" : m.rating_delta > 0 ? `+${m.rating_delta} · ` : `${m.rating_delta} · `}
                      {new Date(m.finished_at).toLocaleDateString()}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          )}

          {data.reports && data.reports.recent.length > 0 && (
            <section>
              <h3 className="label">{t("admin.reportsAgainst")}</h3>
              <ul className="grid grid-cols-1 gap-1.5">
                {data.reports.recent.map((r) => (
                  <li key={r.id} className="rounded-lg bg-surface-2 px-3 py-2 text-xs">
                    <span className="chip bg-danger/20 text-danger border border-danger/35 mr-2">{r.reason}</span>
                    <span className="text-muted">
                      {r.status} · {new Date(r.created_at).toLocaleDateString()}
                    </span>
                    {r.message_snapshot && <p className="mt-1 text-text-2 break-words">“{r.message_snapshot}”</p>}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {data.sessions && (
          <section>
            <h3 className="label">{t("settings.sessions")}</h3>
            <ul className="grid grid-cols-1 gap-1">
              {data.sessions.map((s, i) => (
                <li key={i} className="text-xs text-muted">
                  {s.device} · {s.provider} · {s.country ?? "—"} · {new Date(s.last_seen_at).toLocaleString()}
                  {s.revoked_at ? ` · ${t("admin.revoked")}` : ""}
                </li>
              ))}
            </ul>
          </section>
          )}
        </div>
      )}
    </Modal>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-surface-2 border border-line/70 px-3 py-2">
      <div className="text-[11px] uppercase tracking-wider text-muted font-bold">{label}</div>
      <div className="text-white break-words">{value}</div>
    </div>
  );
}

/** Switch games on or off for new tables (admins); everyone on staff sees what is running. */
function Games({ guard }: { guard: Guard }) {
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
                <div className="font-bold text-white">{t(`games.${g.id}.name`)}</div>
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
