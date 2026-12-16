import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { AlertTriangle, Bell, BookOpen, Megaphone, X, Dumbbell, Home, LogIn, LogOut, Moon, Settings, Shield, Sun, Trophy, Users } from "lucide-react";
import { useSession } from "../store/session";
import { backendConfigured } from "../lib/config";
import { get } from "../lib/api";
import { useLocale, useT } from "../i18n";
import { Avatar, StatusDot } from "./ui";
import { BrandMark } from "./GameArt";
import { NotificationToasts } from "./notify/NotificationToasts";
import { effectiveTheme, saveTheme, type Theme } from "../lib/theme";

function LanguageToggle() {
  const { locale, setLocale } = useLocale();
  return (
    <button
      type="button"
      className="lang-toggle"
      onClick={() => setLocale(locale === "ka" ? "en" : "ka")}
      aria-label="language"
    >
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

function ThemeToggle() {
  const t = useT();
  const [theme, setTheme] = useState<Theme>(() => effectiveTheme());
  const next: Theme = theme === "dark" ? "light" : "dark";
  return (
    <button
      type="button"
      className="shell-icon-btn"
      onClick={() => {
        saveTheme(next);
        setTheme(next);
      }}
      aria-label={t(next === "light" ? "nav.themeLight" : "nav.themeDark")}
      title={t(next === "light" ? "nav.themeLight" : "nav.themeDark")}
    >
      {theme === "dark" ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}
    </button>
  );
}

/** Each part of the app is dealt one suit; its ink marks the active tab, the page kicker and the selected rule. */
function sectionOf(pathname: string): "hearts" | "diamonds" | "clubs" | "gold" {
  if (pathname.startsWith("/leaderboards") || pathname.startsWith("/notifications")) return "gold";
  if (pathname.startsWith("/friends") || pathname.startsWith("/invite") || pathname.startsWith("/admin")) return "clubs";
  if (/^\/(practice|settings|setup|verify)/.test(pathname)) return "diamonds";
  if (pathname.startsWith("/rules")) return "gold";
  return "hearts";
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
  const [hiddenAnnouncement, setHiddenAnnouncement] = useState(() => sessionStorage.getItem("corpo:hidden-announcement"));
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
  /** The rules pages sit in the header on wide screens; on phones they are reached from each game in the lobby. */
  const desktopLinks = [...links, { to: "/rules", icon: BookOpen, label: t("nav.rules"), short: t("nav.short.rules") }];
  const mobileLinks = [
    ...links,
    isStaff ? { to: "/admin", icon: Shield, label: t("nav.admin"), short: t("nav.short.admin") } : { to: "/settings", icon: Settings, label: t("nav.settings"), short: t("nav.short.settings") },
  ];

  return (
    <div className="app-surface min-h-dvh flex flex-col" data-surface={atTable ? "table" : "face"} data-section={sectionOf(pathname)}>
      <header className={`sticky top-0 z-30 shell-header ${atTable ? "hidden sm:block [@media(max-height:600px)]:hidden" : ""}`}>
        <div className="max-w-7xl mx-auto flex items-center gap-2 sm:gap-3 px-3.5 sm:px-6 h-[60px]">
          <button
            type="button"
            className="shell-brand-wrap text-left shrink-0 rounded-[3px]"
            onClick={() => navigate("/")}
            aria-label="Corpo Games"
          >
            <BrandMark size={30} />
            <span className="shell-brand">
              <span className="shell-brand-row">
                <span className="shell-brand-name">Corpo</span>
                <span className="shell-brand-games">Games</span>
              </span>
            </span>
          </button>

          <nav className="shell-nav" aria-label="main">
            {desktopLinks.map((l) => (
              <NavLink key={l.to} to={l.to} end={"end" in l ? l.end : false} className={({ isActive }) => `shell-nav-link${isActive ? " is-active" : ""}`}>
                <l.icon size={14} className="shrink-0" />
                <span className="hidden lg:inline">{l.label}</span>
                <span className="lg:hidden">{l.short}</span>
              </NavLink>
            ))}
            {isStaff && (
              <NavLink to="/admin" className={({ isActive }) => `shell-nav-link${isActive ? " is-active" : ""}`}>
                <Shield size={14} className="shrink-0" /> {t("nav.admin")}
              </NavLink>
            )}
          </nav>

          <div className="ml-auto flex items-center gap-2 shrink-0">
            <ThemeToggle />
            <LanguageToggle />
            {status === "ready" && (
              <>
                <NavLink
                  to="/notifications"
                  className="notify-bell shell-icon-btn relative"
                  data-unread={unread > 0}
                  aria-label={unread > 0 ? `${t("nav.notifications")} (${unread})` : t("nav.notifications")}
                >
                  <Bell size={15} />
                  {unread > 0 && <span className="notify-badge">{unread > 99 ? "99+" : unread}</span>}
                </NavLink>
                <NavLink
                  to="/settings"
                  className="shell-icon-btn gap-2 pl-1 pr-1 sm:pr-2.5 md:pr-1 xl:pr-2.5 min-w-0"
                  aria-label={t("nav.settings")}
                >
                  <Avatar id={me?.profile?.avatar} size={22} />
                  <span className="hidden sm:flex md:hidden xl:flex items-center gap-1.5 text-xs font-semibold text-text max-w-32 min-w-0">
                    <StatusDot status="online" />
                    <span className="truncate">{me?.profile?.username}</span>
                  </span>
                </NavLink>
                <button
                  type="button"
                  className="shell-icon-btn hidden sm:inline-flex hover:!text-danger hover:!border-danger"
                  onClick={() => void signOut()}
                  aria-label={t("nav.logout")}
                  title={t("nav.logout")}
                >
                  <LogOut size={14} />
                </button>
              </>
            )}
            {status === "error" && (
              // The saved sign-in could not load the account: offer the login screen, not a dead end.
              <button
                type="button"
                className="btn-primary btn-sm"
                onClick={() => void signOut().then(() => navigate("/login", { replace: true }))}
              >
                <LogIn size={14} aria-hidden="true" className="hidden sm:block" /> {t("nav.login")}
              </button>
            )}
            {(status === "suspended" || status === "needsVerification" || status === "needsProfile") && (
              // Signed in but not playable yet (or at all): the way out to another account stays in the corner.
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={() => void signOut().then(() => navigate("/login", { replace: true }))}
              >
                <LogOut size={14} aria-hidden="true" className="hidden sm:block" /> {t("nav.logout")}
              </button>
            )}
            {status === "signedOut" && backendConfigured && (
              <NavLink to="/login" className="btn-primary btn-sm">
                <LogIn size={14} aria-hidden="true" className="hidden sm:block" /> {t("nav.login")}
              </NavLink>
            )}
          </div>
        </div>
      </header>

      <main
        className={`flex-1 w-full min-w-0 mx-auto px-3.5 sm:px-6 ${
          atTable ? "max-w-[1600px] pt-2 sm:pt-2.5 [@media(max-height:600px)]:pt-1.5 pb-3 [@media(max-height:600px)]:pb-1.5" : "max-w-7xl pt-4 sm:pt-6 pb-[calc(5.25rem+env(safe-area-inset-bottom))] md:pb-12"
        }`}
      >
        {maintenance && (
          <div role="status" className="notice-pill mb-4 border-l-warning text-text-2">
            <span className="flex items-center gap-2.5">
              <AlertTriangle size={15} className="text-warning shrink-0" />
              <span>{maintenance}</span>
            </span>
          </div>
        )}
        {announcement && announcement !== hiddenAnnouncement && (
          <div role="status" className="notice-pill mb-4 text-text-2">
            <span className="flex items-center gap-2.5 flex-1 min-w-0">
              <Megaphone size={15} className="text-primary shrink-0" />
              <span className="flex-1 whitespace-pre-line">{announcement}</span>
            </span>
            <button
              type="button"
              className="btn-ghost btn-sm size-7 px-0 shrink-0"
              aria-label={t("common.close")}
              onClick={() => {
                sessionStorage.setItem("corpo:hidden-announcement", announcement);
                setHiddenAnnouncement(announcement);
              }}
            >
              <X size={14} />
            </button>
          </div>
        )}
        <Outlet />
      </main>

      <nav
        className={`${atTable ? "hidden" : "md:hidden"} fixed bottom-0 inset-x-0 z-30 mobile-dock grid grid-cols-5 px-1 pb-[env(safe-area-inset-bottom)]`}
        aria-label="mobile"
      >
        {mobileLinks.map((l) => (
          <NavLink
            key={l.to}
            to={l.to}
            end={"end" in l ? l.end : false}
            aria-label={l.label}
            className={({ isActive }) => `mobile-tab${isActive ? " is-active" : ""}`}
          >
            {({ isActive }) => (
              <>
                <span className={`mobile-tab-icon${isActive ? " is-active" : ""}`}>
                  <l.icon size={17} />
                </span>
                <span className="truncate max-w-full px-0.5 max-[359px]:hidden" aria-hidden="true">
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
