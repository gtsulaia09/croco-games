import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { AlertTriangle, Bell, Megaphone, X, Dumbbell, Home, LogOut, Settings, Shield, Trophy, Users } from "lucide-react";
import { useSession } from "../store/session";
import { backendConfigured } from "../lib/config";
import { get } from "../lib/api";
import { useLocale, useT } from "../i18n";
import { Avatar, StatusDot } from "./ui";
import { BrandMark } from "./GameArt";
import { NotificationToasts } from "./notify/NotificationToasts";

function LanguageToggle({ className = "" }: { className?: string }) {
  const { locale, setLocale } = useLocale();
  const t = useT();
  return (
    <button
      type="button"
      className={`lang-toggle ${className}`}
      onClick={() => setLocale(locale === "ka" ? "en" : "ka")}
    >
      {/* The visible codes stay part of the accessible name (WCAG 2.5.3). */}
      <span className="sr-only">{t("settings.language")}: </span>
      {locale === "ka" ? (
        <>
          <b>ქარ</b>
          <i aria-hidden="true">/</i>
          <span>EN</span>
        </>
      ) : (
        <>
          <span>ქარ</span>
          <i aria-hidden="true">/</i>
          <b>EN</b>
        </>
      )}
    </button>
  );
}

export function AppShell() {
  const t = useT();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  /** At a game table every pixel goes to the table: the phone tab bar steps aside (the table has its own back button), and on phones and short screens (landscape phones) the header does too. */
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
    { to: "/", icon: Home, label: t("nav.dashboard"), short: t("nav.short.dashboard"), end: true },
    { to: "/leaderboards", icon: Trophy, label: t("nav.leaderboards"), short: t("nav.short.leaderboards") },
    { to: "/friends", icon: Users, label: t("nav.friends"), short: t("nav.short.friends") },
    { to: "/practice", icon: Dumbbell, label: t("nav.practice"), short: t("nav.short.practice") },
  ];
  const mobileLinks = [
    ...links,
    isStaff ? { to: "/admin", icon: Shield, label: t("nav.admin"), short: t("nav.short.admin") } : { to: "/settings", icon: Settings, label: t("nav.settings"), short: t("nav.short.settings") },
  ];

  return (
    <div className="min-h-dvh flex flex-col">
      <header className={`sticky top-0 z-30 shell-header ${atTable ? "hidden sm:block [@media(max-height:600px)]:hidden" : ""}`}>
        <div className="max-w-7xl mx-auto flex items-center gap-2 sm:gap-4 px-3.5 sm:px-6 h-15">
          <button
            type="button"
            className="shell-brand-wrap text-left shrink-0 rounded-control"
            onClick={() => navigate("/")}
            aria-label="Croco Games"
          >
            <BrandMark size={32} />
            <span className="shell-brand">
              <span className="shell-brand-row">
                <span className="shell-brand-name">Croco</span>
                <span className="shell-brand-games">Games</span>
              </span>
            </span>
          </button>

          <nav className="shell-nav" aria-label={t("nav.mainLabel")}>
            {links.map((l) => (
              <NavLink key={l.to} to={l.to} end={l.end} className={({ isActive }) => `shell-nav-link${isActive ? " is-active" : ""}`}>
                <l.icon size={16} className="shrink-0" aria-hidden="true" />
                <span>{l.label}</span>
              </NavLink>
            ))}
            {isStaff && (
              <NavLink to="/admin" className={({ isActive }) => `shell-nav-link${isActive ? " is-active" : ""}`}>
                <Shield size={16} className="shrink-0" aria-hidden="true" />
                {/* Icon-only until 1280 px, so a staff header still fits at 1024 px. */}
                <span className="max-xl:sr-only">{t("nav.admin")}</span>
              </NavLink>
            )}
          </nav>

          <div className="ml-auto flex items-center gap-2 shrink-0">
            {/* Signed in on a phone, the header keeps notifications and the profile; the language stays one tap away in Settings. */}
            <LanguageToggle className={status === "ready" ? "max-sm:hidden" : ""} />
            {status === "ready" && (
              <>
                <NavLink
                  to="/notifications"
                  className="notify-bell shell-icon-btn"
                  data-unread={unread > 0}
                  aria-label={unread > 0 ? `${t("nav.notifications")} (${unread})` : t("nav.notifications")}
                >
                  <Bell size={17} aria-hidden="true" />
                  {unread > 0 && <span className="notify-badge">{unread > 99 ? "99+" : unread}</span>}
                </NavLink>
                <NavLink
                  to="/settings"
                  className={({ isActive }) => `shell-profile${isActive ? " is-active" : ""}`}
                  aria-label={t("nav.settings")}
                >
                  <Avatar id={me?.profile?.avatar} size={26} />
                  <span className="hidden sm:flex lg:hidden xl:flex items-center gap-1.5 max-w-36 min-w-0">
                    <StatusDot status="online" />
                    <span className="truncate">{me?.profile?.username}</span>
                  </span>
                </NavLink>
                <button
                  type="button"
                  className="shell-icon-btn hidden sm:inline-flex hover:!text-danger"
                  onClick={() => void signOut()}
                  aria-label={t("nav.logout")}
                  title={t("nav.logout")}
                >
                  <LogOut size={16} aria-hidden="true" />
                </button>
              </>
            )}
            {status === "signedOut" && backendConfigured && pathname !== "/login" && (
              <NavLink to="/login" className="btn-primary">
                {t("nav.login")}
              </NavLink>
            )}
          </div>
        </div>
      </header>

      <main
        className={`flex-1 w-full min-w-0 mx-auto px-3.5 sm:px-6 ${
          atTable ? "max-w-[1600px] pt-2 sm:pt-2.5 [@media(max-height:600px)]:pt-1.5 pb-3 [@media(max-height:600px)]:pb-1.5" : "max-w-7xl pt-5 sm:pt-8 pb-[calc(6rem+env(safe-area-inset-bottom))] lg:pb-16"
        }`}
      >
        {maintenance && (
          <div role="status" className="notice-pill mb-4 border-l-warning text-text-2">
            <span className="flex items-center gap-2.5">
              <AlertTriangle size={16} className="text-warning shrink-0" aria-hidden="true" />
              <span>{maintenance}</span>
            </span>
          </div>
        )}
        {announcement && announcement !== hiddenAnnouncement && (
          <div role="status" className="notice-pill mb-4 text-text-2">
            <span className="flex items-center gap-2.5 flex-1 min-w-0">
              <Megaphone size={16} className="text-primary shrink-0" aria-hidden="true" />
              <span className="flex-1 whitespace-pre-line">{announcement}</span>
            </span>
            <button
              type="button"
              className="btn-ghost btn-sm size-9 px-0 shrink-0"
              aria-label={t("common.close")}
              onClick={() => {
                sessionStorage.setItem("croco:hidden-announcement", announcement);
                setHiddenAnnouncement(announcement);
              }}
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        )}
        <Outlet />
      </main>

      <nav
        className={`${atTable ? "hidden" : "lg:hidden"} fixed bottom-0 inset-x-0 z-30 mobile-dock grid grid-cols-5 px-1 pb-[env(safe-area-inset-bottom)]`}
        aria-label={t("nav.mobileLabel")}
      >
        {mobileLinks.map((l) => (
          <NavLink
            key={l.to}
            to={l.to}
            end={"end" in l ? l.end : false}
            className={({ isActive }) => `mobile-tab${isActive ? " is-active" : ""}`}
          >
            {({ isActive }) => (
              <>
                <span className={`mobile-tab-icon${isActive ? " is-active" : ""}`}>
                  <l.icon size={19} aria-hidden="true" />
                </span>
                {/* The visible label is the link's name; below 360 px it stays for screen readers only. */}
                <span className="truncate max-w-full px-0.5 max-[359px]:sr-only">
                  {l.short}
                </span>
              </>
            )}
          </NavLink>
        ))}
      </nav>
      {status === "ready" && <NotificationToasts atTable={atTable} />}
    </div>
  );
}
