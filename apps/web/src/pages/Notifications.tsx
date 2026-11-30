import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { Bell, CheckCheck, MailOpen } from "lucide-react";
import type { GameType, InvitationDto, NotificationDto } from "@croco/shared/client";
import { get, post } from "../lib/api";
import { onLiveNotification, useSession } from "../store/session";
import { useLocale, useT } from "../i18n";
import { EmptyState, ErrorText, Section } from "../components/ui";
import { GameBadgeIcon } from "../components/GameArt";
import { kindMeta, notificationTarget, notificationText } from "../components/notify/meta";
import { NotificationPrefs } from "../components/notify/NotificationPrefs";

export default function Notifications() {
  const t = useT();
  const navigate = useNavigate();
  const bump = useSession((s) => s.bumpUnread);
  const locale = useLocale((s) => s.locale);
  const when = new Intl.DateTimeFormat(locale === "ka" ? "ka-GE" : "en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const [items, setItems] = useState<NotificationDto[]>([]);
  const [invites, setInvites] = useState<InvitationDto[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);

  const load = useCallback(async (next?: string) => {
    try {
      const r = await get<{ items: NotificationDto[]; nextCursor: string | null }>(`/api/notifications?limit=20${next ? `&cursor=${encodeURIComponent(next)}` : ""}`);
      setItems((cur) => (next ? [...cur, ...r.items] : r.items));
      setCursor(r.nextCursor);
      if (!next) setInvites((await get<{ items: InvitationDto[] }>("/api/invitations")).items.filter((i) => i.status === "pending"));
    } catch (e) {
      setError(e);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  // New stored notifications (an invitation, an announcement…) appear in the list right away.
  useEffect(() => 
    onLiveNotification((n) => {
      if (n.kind !== "friend_online") void load();
    }),
    [load],
  );

  async function markAll() {
    await post("/api/notifications/read", { all: true }).catch(setError);
    bump(-1000);
    setItems((cur) => cur.map((n) => ({ ...n, read: true })));
  }

  return (
    <div className="grid grid-cols-1 gap-4 fade-in max-w-3xl mx-auto w-full">
      <section className="card hero-surface p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3.5 min-w-0">
          <span className="size-11 rounded-2xl bg-primary/14 border border-primary/35 text-primary flex items-center justify-center shrink-0">
            <Bell size={21} />
          </span>
          <h1 className="text-xl font-black text-white tracking-tight">{t("notifications.title")}</h1>
        </div>
        <button className="btn-secondary btn-sm ml-auto" onClick={() => void markAll()} disabled={!items.some((n) => !n.read)}>
          <CheckCheck size={14} /> {t("notifications.markAll")}
        </button>
      </section>

      <NotificationPrefs />

      <ErrorText error={error} />

      {invites.length > 0 && (
        <Section title={t("room.invite")} icon={<MailOpen size={15} />}>
          <ul className="grid grid-cols-1 gap-2.5">
            {invites.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-x-3 gap-y-2.5 rounded-xl bg-primary/10 border border-primary/35 px-3.5 py-3 text-sm">
                <GameBadgeIcon game={i.room.gameType as GameType} size={22} />
                <div className="min-w-0 flex-1 basis-48">
                  <div className="font-semibold text-white break-words">{t("notifications.kinds.game_invitation", { name: i.from.username, room: i.room.name })}</div>
                  <span className="text-xs text-muted">{t(`games.${i.room.gameType}.name`)}</span>
                </div>
                <div className="flex gap-1.5 ml-auto">
                  <button
                    className="btn-primary btn-sm"
                    onClick={() =>
                      post<{ roomId: string }>(`/api/invitations/${i.id}/accept`)
                        .then((r) => navigate(`/room/${r.roomId}`))
                        .catch(setError)
                    }
                  >
                    {t("notifications.accept")}
                  </button>
                  <button className="btn-ghost btn-sm" onClick={() => post(`/api/invitations/${i.id}/reject`).then(() => load()).catch(setError)}>
                    {t("notifications.decline")}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <div className="card divide-y divide-line overflow-hidden">
        {items.length === 0 ? (
          <EmptyState icon={<Bell size={20} />}>{t("notifications.empty")}</EmptyState>
        ) : (
          items.map((n) => {
            const meta = kindMeta(n.kind);
            const Icon = meta.icon;
            const text = notificationText(n, t);
            const target = notificationTarget(n);
            return (
              <button
                key={n.id}
                type="button"
                className={`w-full text-left p-3.5 text-sm grid grid-cols-[auto_minmax(0,1fr)] sm:grid-cols-[auto_minmax(0,1fr)_auto] gap-x-3 gap-y-1 items-start transition-colors hover:bg-surface-hover/50 focus-visible:-outline-offset-2 ${n.read ? "text-text-2" : "bg-primary/6 text-white"}`}
                onClick={() => {
                  if (!n.read) {
                    bump(-1);
                    setItems((cur) => cur.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
                    void post("/api/notifications/read", { ids: [n.id] }).catch(() => undefined);
                  }
                  if (target && target !== "/notifications") navigate(target);
                }}
              >
                <span className={`relative row-span-2 sm:row-span-1 size-8 rounded-xl flex items-center justify-center shrink-0 border ${n.kind === "announcement" ? "bg-warning/12 border-warning/40 text-warning" : n.kind === "game_invitation" ? "bg-primary/15 border-primary/45 text-primary" : "bg-surface-2 border-line text-text-2"}`}>
                  <Icon size={15} />
                  {!n.read && <span className="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-danger" />}
                </span>
                <span className="min-w-0 leading-snug break-words">
                  {n.kind === "announcement" ? (
                    <>
                      <span className="block font-bold">{text.title}</span>
                      <span className={`block whitespace-pre-line break-words mt-0.5 ${n.read ? "text-muted" : "text-text-2"}`}>{text.body}</span>
                    </>
                  ) : (
                    text.body
                  )}
                </span>
                <time dateTime={new Date(n.createdAt).toISOString()} className="text-[11px] text-muted whitespace-nowrap tabular-nums sm:pt-0.5">
                  {when.format(n.createdAt)}
                </time>
              </button>
            );
          })
        )}
      </div>

      {cursor && (
        <button className="btn-secondary mx-auto" onClick={() => void load(cursor)}>
          {t("common.more")}
        </button>
      )}
    </div>
  );
}
