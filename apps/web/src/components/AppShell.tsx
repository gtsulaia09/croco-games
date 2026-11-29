import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { AlertTriangle, Bell, Megaphone, X, Dumbbell, Globe, Home, LogOut, Settings, Shield, Trophy, Users } from "lucide-react";
import { useSession } from "../store/session";
import { backendConfigured } from "../lib/config";
import { get } from "../lib/api";
import { useLocale, useT } from "../i18n";
import { Avatar, StatusDot } from "./ui";
import { BrandMark } from "./GameArt";
import { NotificationToasts } from "./notify/NotificationToasts";

function LanguageToggle() {
  const { locale, setLocale } = useLocale();
  return (
    <button
      className="inline-flex items-center gap-1.5 h-9 px-3 rounded-[9px] bg-surface-3 border border-line text-xs font-semibold text-text-2 hover:border-line-strong hover:text-text transition-colors"
      onClick={() => setLocale(locale === "ka" ? "en" : "ka")}
      aria-label="language"
    >
      <Globe size={13} className="text-primary" />
      {locale === "ka" ? "EN" : "ქარ"}
    </button>
  );
}

export function AppShell() {
  const t = useT();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  /** At a game table every pixel goes to the table: the phone tab bar steps aside (the table has its own back button). */
  const atTable = /^\/(practice\/[^/]+|room\/)/.test(pathname);
  const { me, unread, status, signOut } = useSession();
  const [maintenance, setMaintenance] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState<string | null>(null);
  const [hiddenAnnouncement, setHiddenAnnouncement] = useState(() => sessionStorage.getItem("croco:hidden-announcement"));
  const isStaff = Boolean(me?.roles.length);

  useEffect(() => {
    if (!backendConfigured) return;
    let cancelled = false;
    void get<{ maintenanceMessage: string | null; announcement?: string | null }>("/api/config/public")
      .then((r) => {
        if (cancelled) return;
        setMaintenance(r.maintenanceMessage || null);
        setAnnouncement(r.announcement || null);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const links = [
    { to: "/", icon: Home, label: t("nav.dashboard"), end: true },
    { to: "/leaderboards", icon: Trophy, label: t("nav.leaderboards") },
    { to: "/friends", icon: Users, label: t("nav.friends") },
    { to: "/practice", icon: Dumbbell, label: t("nav.practice") },
  ];

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-1.5 px-3.5 h-8 rounded-[7px] text-xs xl:text-[13px] font-semibold whitespace-nowrap border transition-colors ${
      isActive
        ? "bg-surface-2 text-text border-line-strong"
        : "border-transparent text-muted hover:text-text hover:bg-surface/70"
    }`;

  return (
    <div className="min-h-dvh flex flex-col">
      <header className={`sticky top-0 z-30 bg-bg-elevated/95 backdrop-blur-md border-b border-line ${atTable ? "hidden sm:block" : ""}`}>
        <div className="max-w-7xl mx-auto flex items-center gap-3 px-3.5 sm:px-5 h-15">
          <button className="flex items-center gap-2.5 text-left group shrink-0" onClick={() => navigate("/")}>
            <BrandMark size={32} />
            <span className="hidden sm:flex items-baseline gap-1 leading-none whitespace-nowrap" style={{ fontFamily: "var(--font-display)" }}>
              <span className="font-bold text-[18px] tracking-[-0.02em] text-text">Croco</span>
              <span className="font-semibold text-[18px] tracking-[-0.02em] text-primary">Games</span>
            </span>
          </button>

          <nav className="hidden lg:flex items-center gap-1 ml-3 p-1 rounded-[10px] bg-surface-3 border border-line min-w-0" aria-label="main">
            {links.map((l) => (
              <NavLink key={l.to} to={l.to} end={l.end} className={linkClass}>
                <l.icon size={14} className="shrink-0" /> {l.label}
              </NavLink>
            ))}
            {isStaff && (
              <NavLink to="/admin" className={linkClass}>
                <Shield size={14} className="shrink-0" /> {t("nav.admin")}
              </NavLink>
            )}
          </nav>

          <div className="ml-auto flex items-center gap-2">
            <LanguageToggle />
            {status === "ready" && (
              <>
                <NavLink
                  to="/notifications"
                  className="notify-bell relative inline-flex items-center justify-center size-9 rounded-[9px] bg-surface-3 border border-line text-text-2 hover:text-text hover:border-line-strong transition-colors"
                  data-unread={unread > 0}
                  aria-label={unread > 0 ? `${t("nav.notifications")} (${unread})` : t("nav.notifications")}
                >
                  <Bell size={16} />
                  {unread > 0 && <span className="notify-badge">{unread > 99 ? "99+" : unread}</span>}
                </NavLink>
                <NavLink
                  to="/settings"
                  className="inline-flex items-center gap-2 pl-1.5 pr-3 h-9 rounded-[9px] bg-surface-3 border border-line hover:border-line-strong transition-colors"
                  aria-label={t("nav.settings")}
                >
                  <Avatar id={me?.profile?.avatar} size={26} />
                  <span className="hidden sm:flex items-center gap-1.5 text-xs font-semibold text-text max-w-28 truncate">
                    <StatusDot status="online" />
                    <span className="truncate">{me?.profile?.username}</span>
                  </span>
                </NavLink>
                <button
                  className="hidden sm:inline-flex items-center justify-center size-9 rounded-[9px] bg-surface-3 border border-line text-muted hover:text-danger hover:border-danger/40 transition-colors"
                  onClick={() => void signOut()}
                  aria-label={t("nav.logout")}
                  title={t("nav.logout")}
                >
                  <LogOut size={15} />
                </button>
              </>
            )}
            {status === "signedOut" && backendConfigured && (
              <NavLink to="/login" className="btn-primary btn-sm">
                {t("nav.login")}
              </NavLink>
            )}
          </div>
        </div>
      </header>

      {/* Game tables use wider screen real estate than general pages */}
      <main className={`flex-1 w-full mx-auto px-3 sm:px-5 py-3.5 sm:py-5 ${atTable ? "max-w-[1600px] py-2.5 sm:py-3.5 pb-4" : "max-w-7xl pb-22 lg:pb-10"}`}>
        {maintenance && (
          <div role="status" className="card p-3.5 mb-4 border-warning/45 bg-warning/10 text-sm text-text-2 flex items-center gap-2.5">
            <AlertTriangle size={16} className="text-warning shrink-0" />
            <span>{maintenance}</span>
          </div>
        )}
        {announcement && announcement !== hiddenAnnouncement && (
          <div role="status" className="card p-3.5 mb-4 border-primary/40 bg-primary/8 text-sm text-text-2 flex items-center gap-2.5">
            <Megaphone size={16} className="text-primary shrink-0" />
            <span className="flex-1 whitespace-pre-line">{announcement}</span>
            <button
              className="btn-ghost btn-sm size-7 px-0 shrink-0"
              aria-label={t("common.close")}
              onClick={() => {
                sessionStorage.setItem("croco:hidden-announcement", announcement);
                setHiddenAnnouncement(announcement);
              }}
            >
              <X size={14} />
            </button>
          </div>
        )}
        <Outlet />
      </main>

      <nav className={`${atTable ? "hidden" : "lg:hidden"} fixed bottom-0 inset-x-0 z-30 bg-bg-elevated/96 backdrop-blur-md border-t border-line grid grid-cols-5 px-1 pb-[env(safe-area-inset-bottom)]`} aria-label="mobile">
        {[...links, isStaff ? { to: "/admin", icon: Shield, label: t("nav.admin") } : { to: "/settings", icon: Settings, label: t("nav.settings") }].map((l) => (
          <NavLink
            key={l.to}
            to={l.to}
            end={"end" in l ? l.end : false}
            className={({ isActive }) =>
              `relative min-w-0 flex flex-col items-center justify-center h-15 text-[11px] font-semibold gap-1 transition-colors ${
                isActive ? "text-text" : "text-muted hover:text-text-2"
              }`
            }
          >
            {({ isActive }) => (
              <>
                <span className={`inline-flex items-center justify-center w-10 h-7 rounded-[8px] transition-colors ${isActive ? "bg-surface-2 border border-line-strong text-primary" : ""}`}>
                  <l.icon size={17} />
                </span>
                <span className="truncate max-w-full px-1">{l.label}</span>
              </>
            )}
          </NavLink>
        ))}
      </nav>
      {status === "ready" && <NotificationToasts />}
    </div>
  );
}
