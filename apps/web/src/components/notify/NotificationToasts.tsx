import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { X } from "lucide-react";
import type { NotificationDto } from "@corpo/shared/client";
import { ApiError, post } from "../../lib/api";
import { onLiveNotification, useSession } from "../../store/session";
import { useT } from "../../i18n";
import { Avatar } from "../ui";
import { kindMeta, notificationTarget, notificationText, PERSISTED_KINDS } from "./meta";
import { bindAudioUnlock, playChime } from "./sound";
import { desktopSupport, useNotifyPrefs } from "./prefs";
import "./notify.css";

/** Match events about the table you are sitting at are already on screen: no toast for them. */
function redundantHere(n: NotificationDto, pathname: string): boolean {
  if (n.kind !== "room_joined" && n.kind !== "match_started" && n.kind !== "match_completed") return false;
  const roomId = n.data["roomId"];
  return typeof roomId === "string" && pathname === `/room/${roomId}`;
}

/** Marks a stored notification as read (best effort) and lowers the unread badge. */
function markRead(n: NotificationDto): void {
  if (!PERSISTED_KINDS.has(n.kind) || n.read || !/^n_[A-Za-z0-9]{16,32}$/.test(n.id)) return;
  useSession.getState().bumpUnread(-1);
  void post("/api/notifications/read", { ids: [n.id] }).catch(() => undefined);
}

/**
 * Side effects of a live notification: sound (unless muted), a system notification while the tab is
 * hidden (only after the user opted in), and the "(N) …" tab title while anything is unread.
 */
function useNotificationEffects(): void {
  const t = useT();
  const navigate = useNavigate();
  const unread = useSession((s) => s.unread);
  const tRef = useRef(t);
  const navRef = useRef(navigate);
  useEffect(() => {
    tRef.current = t;
    navRef.current = navigate;
  });

  useEffect(() => {
    bindAudioUnlock();
    return onLiveNotification((n) => {
      const prefs = useNotifyPrefs.getState();
      if (prefs.sound && n.kind !== "friend_online") playChime(n.kind);
      if (prefs.desktop && document.hidden && n.kind !== "friend_online" && desktopSupport() === "granted") {
        const { title, body } = notificationText(n, tRef.current);
        try {
          const os = new Notification(title, {
            body,
            tag: n.id,
            icon: `${import.meta.env.BASE_URL}icon.svg`,
            requireInteraction: n.kind === "game_invitation",
          });
          os.onclick = () => {
            window.focus();
            const target = notificationTarget(n);
            if (target) navRef.current(target);
            markRead(n);
            os.close();
          };
        } catch {
          // Some mobile browsers only allow notifications from a service worker: skip.
        }
      }
    });
  }, []);

  useEffect(() => {
    const base = document.title.replace(/^\(\d+\+?\)\s*/, "") || "Corpo Games";
    document.title = unread > 0 ? `(${unread > 99 ? "99+" : unread}) ${base}` : base;
  }, [unread]);
}

/**
 * How many toasts fit on this screen at once: one on a landscape phone, two on a phone, four on
 * larger screens. The rest wait (their timers do not run) and appear as the shown ones go.
 */
const TOAST_LIMITS: Array<[string, number]> = [
  ["(max-height: 520px)", 1],
  ["(max-width: 639px)", 2],
];
function readToastLimit(): number {
  if (typeof window === "undefined" || !window.matchMedia) return 4;
  for (const [query, n] of TOAST_LIMITS) if (window.matchMedia(query).matches) return n;
  return 4;
}
function useToastLimit(): number {
  const [limit, setLimit] = useState(readToastLimit);
  useEffect(() => {
    if (!window.matchMedia) return;
    const lists = TOAST_LIMITS.map(([q]) => window.matchMedia(q));
    const update = () => setLimit(readToastLimit());
    lists.forEach((l) => l.addEventListener("change", update));
    return () => lists.forEach((l) => l.removeEventListener("change", update));
  }, []);
  return limit;
}

export function NotificationToasts({ atTable = false }: { atTable?: boolean }) {
  useNotificationEffects();
  const t = useT();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const live = useSession((s) => s.liveNotifications);
  const dismissLive = useSession((s) => s.dismissLive);
  const limit = useToastLimit();
  const pending = live.filter((n) => !redundantHere(n, pathname));
  // Invitations always first (they wait for an answer), then newest first.
  const ordered = [...pending].sort((a, b) => Number(b.kind === "game_invitation") - Number(a.kind === "game_invitation"));
  const shown = ordered.slice(0, limit);
  const waiting = ordered.length - shown.length;
  return (
    <section className="notify-stack" data-at-table={atTable} aria-label={t("notify.region")} aria-live="polite">
      {shown.map((n) => (
        <Toast key={n.id} n={n} onGone={() => dismissLive(n.id)} />
      ))}
      {waiting > 0 && (
        <button type="button" className="notify-more" onClick={() => navigate("/notifications")} title={t("notify.openAll")}>
          {t("notify.more", { n: waiting })}
        </button>
      )}
    </section>
  );
}

type ActionState = { busy: boolean; done: "accepted" | "declined" | null; error: string | null };

function Toast({ n, onGone }: { n: NotificationDto; onGone(): void }) {
  const t = useT();
  const navigate = useNavigate();
  const meta = kindMeta(n.kind);
  const { title, body } = notificationText(n, t);
  const [leaving, setLeaving] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [hidden, setHidden] = useState(() => document.hidden);
  const [action, setAction] = useState<ActionState>({ busy: false, done: null, error: null });
  const paused = hovered || hidden || action.busy;
  const remaining = useRef(meta.durationMs);

  const leave = useCallback(() => {
    setLeaving(true);
    setTimeout(onGone, 180);
  }, [onGone]);

  useEffect(() => {
    const onVis = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  // JS timer (not the CSS bar) decides the lifetime, so reduced-motion users get the same time.
  useEffect(() => {
    if (paused || leaving) return;
    const started = Date.now();
    const id = setTimeout(leave, remaining.current);
    return () => {
      clearTimeout(id);
      remaining.current = Math.max(800, remaining.current - (Date.now() - started));
    };
  }, [paused, leaving, leave]);

  const open = () => {
    const target = notificationTarget(n);
    markRead(n);
    leave();
    if (target) navigate(target);
  };

  const run = (task: () => Promise<unknown>, done: "accepted" | "declined", after?: (r: unknown) => void) => {
    setAction({ busy: true, done: null, error: null });
    task()
      .then((r) => {
        setAction({ busy: false, done, error: null });
        markRead(n);
        after?.(r);
        setTimeout(leave, 1200);
      })
      .catch((e: unknown) => {
        const key = e instanceof ApiError ? (e.code === "network" ? "errors.network" : `errors.${e.code}`) : "errors.generic";
        const text = t(key);
        setAction({ busy: false, done: null, error: text.startsWith("errors.") ? t("errors.generic") : text });
      });
  };

  const idOf = (key: string, prefix: string) => {
    const v = n.data[key];
    return typeof v === "string" && new RegExp(`^${prefix}_[A-Za-z0-9]{16,32}$`).test(v) ? v : null;
  };
  const invitationId = idOf("invitationId", "inv");
  const requestId = idOf("requestId", "fr");
  const Icon = meta.icon;

  return (
    <div
      className="notify-toast"
      role={n.kind === "game_invitation" ? "alert" : "status"}
      data-tone={meta.tone}
      data-leaving={leaving}
      data-paused={paused}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setHovered(true)}
      onBlur={() => setHovered(false)}
    >
      <span className="notify-icon" aria-hidden>
        <Icon size={n.kind === "game_invitation" ? 24 : 19} strokeWidth={2.2} />
        {n.actor && (
          <span className="notify-avatar">
            <Avatar id={n.actor.avatar} size={20} />
          </span>
        )}
      </span>
      <div className="min-w-0">
        <button type="button" className="notify-main" onClick={open}>
          <div className="notify-title">{title}</div>
          <div className="notify-body">{body}</div>
          {n.kind === "game_invitation" && typeof n.data["gameType"] === "string" && <div className="notify-sub">{t(`games.${n.data["gameType"]}.name`)}</div>}
        </button>
        {action.error && <p className="notify-sub text-danger">{action.error}</p>}
        {action.done ? (
          <p className="notify-sub">{t(`notify.${action.done}`)}</p>
        ) : n.kind === "game_invitation" && invitationId ? (
          <div className="notify-actions">
            <button
              className="btn-primary btn-sm"
              disabled={action.busy}
              onClick={() =>
                run(
                  () => post<{ roomId: string }>(`/api/invitations/${invitationId}/accept`),
                  "accepted",
                  (r) => navigate(`/room/${(r as { roomId: string }).roomId}`),
                )
              }
            >
              {t("notify.join")}
            </button>
            <button className="btn-ghost btn-sm" disabled={action.busy} onClick={() => run(() => post(`/api/invitations/${invitationId}/reject`), "declined")}>
              {t("notify.decline")}
            </button>
          </div>
        ) : n.kind === "friend_request" && requestId ? (
          <div className="notify-actions">
            <button className="btn-primary btn-sm" disabled={action.busy} onClick={() => run(() => post(`/api/friend-requests/${requestId}/accept`), "accepted")}>
              {t("notify.accept")}
            </button>
            <button className="btn-ghost btn-sm" disabled={action.busy} onClick={() => run(() => post(`/api/friend-requests/${requestId}/reject`), "declined")}>
              {t("notify.decline")}
            </button>
          </div>
        ) : null}
      </div>
      <button type="button" className="notify-close" onClick={leave} aria-label={t("notify.dismiss")} title={t("notify.dismiss")}>
        <X size={15} />
      </button>
      {!leaving && <span className="notify-timer" style={{ animationDuration: `${meta.durationMs}ms` }} aria-hidden />}
    </div>
  );
}
