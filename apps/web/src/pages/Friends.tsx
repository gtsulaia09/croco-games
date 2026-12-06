import { useCallback, useEffect, useState } from "react";
import { Ban, Check, Search, ShieldBan, UserMinus, UserPlus, Users, X } from "lucide-react";
import type { FriendDto, FriendRequestDto, PublicUser } from "@croco/shared/client";
import { api, get, post } from "../lib/api";
import { useT } from "../i18n";
import { Avatar, EmptyState, ErrorText, Section, StatusDot, UserName } from "../components/ui";

export default function Friends() {
  const t = useT();
  const [friends, setFriends] = useState<FriendDto[]>([]);
  const [requests, setRequests] = useState<{ incoming: FriendRequestDto[]; outgoing: FriendRequestDto[] }>({ incoming: [], outgoing: [] });
  const [blocked, setBlocked] = useState<PublicUser[]>([]);
  const [q, setQ] = useState("");
  const [results, setResults] = useState<PublicUser[]>([]);
  const [sent, setSent] = useState<Set<string>>(new Set());
  const [error, setError] = useState<unknown>(null);

  const load = useCallback(async () => {
    try {
      const [f, r, b] = await Promise.all([
        get<{ items: FriendDto[] }>("/api/friends"),
        get<{ incoming: FriendRequestDto[]; outgoing: FriendRequestDto[] }>("/api/friend-requests"),
        get<{ items: PublicUser[] }>("/api/blocks"),
      ]);
      setFriends(f.items);
      setRequests(r);
      setBlocked(b.items);
    } catch (e) {
      setError(e);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const act = (p: Promise<unknown>) =>
    p
      .then(load)
      .catch(setError);

  async function search() {
    if (q.trim().length < 3) return;
    try {
      setResults((await get<{ items: PublicUser[] }>(`/api/users/search?q=${encodeURIComponent(q.trim())}`)).items);
    } catch (e) {
      setError(e);
    }
  }

  const onlineCount = friends.filter((f) => f.status !== "offline").length;

  return (
    <div className="grid grid-cols-1 gap-5 fade-in max-w-4xl mx-auto w-full">
      <header className="doc-head">
        <div className="doc-head-main">
          <h1 className="type-display">{t("friends.title")}</h1>
          <p className="doc-head-sub flex items-center gap-2">
            <StatusDot status={onlineCount ? "online" : "offline"} />
            <span className="tabular-nums">
              {onlineCount} {t("common.online")}
            </span>
          </p>
        </div>
      </header>

      <ErrorText error={error} />

      <Section title={t("friends.search")} icon={<Search size={16} />}>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void search();
          }}
        >
          <input type="search" className="input" value={q} minLength={3} maxLength={20} onChange={(e) => setQ(e.target.value)} placeholder={t("friends.search")} aria-label={t("friends.search")} />
          <button className="btn-primary shrink-0">
            <Search size={16} /> <span className="hidden sm:inline">{t("common.search")}</span>
            <span className="sr-only sm:hidden">{t("common.search")}</span>
          </button>
        </form>
        {results.length > 0 && (
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-px bg-line border border-line rounded-control overflow-hidden mt-3.5">
            {results.map((u) => (
              <li key={u.id} className="flex items-center gap-2.5 bg-surface px-3 py-2.5 text-sm min-w-0">
                <Avatar id={u.avatar} size={32} />
                <UserName user={u} className="font-semibold text-text flex-1" />
                <button
                  className="btn-secondary btn-sm ml-auto shrink-0"
                  disabled={sent.has(u.id)}
                  onClick={() =>
                    post("/api/friend-requests", { toUserId: u.id })
                      .then(() => setSent((s) => new Set(s).add(u.id)))
                      .catch(setError)
                  }
                >
                  <UserPlus size={15} /> {sent.has(u.id) ? t("friends.sent") : t("friends.add")}
                </button>
              </li>
            ))}
          </ul>
        )}
      </Section>

      {(requests.incoming.length > 0 || requests.outgoing.length > 0) && (
        <Section title={t("friends.requests")} icon={<UserPlus size={16} />}>
          <ul className="divide-y divide-line border border-line rounded-control overflow-hidden">
            {requests.incoming.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-2.5 bg-surface border-l-3 border-l-primary px-3.5 py-2.5 text-sm min-w-0">
                <Avatar id={r.from.avatar} size={32} />
                <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1 min-w-0 flex-1 basis-40">
                  <UserName user={r.from} className="font-semibold text-text max-w-full" />
                  <span className="chip bg-primary/14 border border-primary/30 text-primary">{t("friends.incoming")}</span>
                </span>
                <div className="ml-auto flex gap-1.5">
                  <button className="btn-primary btn-sm" onClick={() => act(post(`/api/friend-requests/${r.id}/accept`))}>
                    <Check size={15} /> {t("friends.accept")}
                  </button>
                  <button className="btn-ghost btn-sm size-9 px-0" onClick={() => act(post(`/api/friend-requests/${r.id}/reject`))} aria-label={`${t("notify.decline")}: ${r.from.username}`} title={t("notify.decline")}>
                    <X size={16} />
                  </button>
                </div>
              </li>
            ))}
            {requests.outgoing.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-2.5 bg-surface px-3.5 py-2.5 text-sm min-w-0">
                <Avatar id={r.to.avatar} size={32} />
                <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1 min-w-0 flex-1 basis-40">
                  <UserName user={r.to} className="font-semibold text-text-2 max-w-full" />
                  <span className="chip bg-surface-3 border border-line text-text-2">{t("friends.outgoing")}</span>
                </span>
                <button className="btn-ghost btn-sm ml-auto" onClick={() => act(post(`/api/friend-requests/${r.id}/cancel`))}>
                  {t("friends.cancel")}
                </button>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title={t("friends.title")} icon={<Users size={16} />}>
        {friends.length === 0 ? (
          <EmptyState icon={<Users size={20} />}>{t("friends.empty")}</EmptyState>
        ) : (
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-px bg-line border border-line rounded-control overflow-hidden">
            {friends.map((f) => (
              <li key={f.user.id} className="flex items-center gap-3 bg-surface px-3.5 py-2.5 text-sm min-w-0">
                <Avatar id={f.user.avatar} size={36} />
                <div className="min-w-0 flex-1">
                  <UserName user={f.user} className="font-bold text-text max-w-full" />
                  <div className="flex items-center gap-1.5 text-[13px] text-text-2 mt-0.5 min-w-0">
                    <StatusDot status={f.status} />
                    <span className="truncate">
                      {t(`friends.status.${f.status}`)}
                      {f.gameType ? `, ${t(`games.${f.gameType}.name`)}` : ""}
                    </span>
                  </div>
                </div>
                <div className="flex gap-1 shrink-0">
                  <button className="btn-ghost btn-sm size-10 px-0" title={t("friends.remove")} aria-label={`${t("friends.remove")}: ${f.user.username}`} onClick={() => act(api("DELETE", `/api/friends/${f.user.id}`))}>
                    <UserMinus size={17} />
                  </button>
                  <button className="btn-ghost btn-sm size-10 px-0 hover:!text-danger" title={t("friends.block")} aria-label={`${t("friends.block")}: ${f.user.username}`} onClick={() => act(post("/api/blocks", { userId: f.user.id }))}>
                    <Ban size={17} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>

      {blocked.length > 0 && (
        <Section title={t("friends.blocked")} icon={<ShieldBan size={16} />}>
          <ul className="divide-y divide-line border border-line rounded-control overflow-hidden">
            {blocked.map((u) => (
              <li key={u.id} className="flex items-center gap-2.5 bg-surface px-3 py-2 text-sm min-w-0">
                <Avatar id={u.avatar} size={28} />
                <UserName user={u} className="flex-1" />
                <button className="btn-secondary btn-sm ml-auto shrink-0" onClick={() => act(api("DELETE", `/api/blocks/${u.id}`))}>
                  {t("friends.unblock")}
                </button>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}
