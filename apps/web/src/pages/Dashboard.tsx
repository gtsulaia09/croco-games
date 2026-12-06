import { useEffect, useState } from "react";
import { Link, Navigate } from "react-router";
import { Bot, ChevronRight, Info, Play, PlayCircle, Trophy, Users } from "lucide-react";
import type { FriendDto, GameLeaderDto, GameType, MatchHistoryDto, PresenceStatus, PublicUser } from "@croco/shared/client";
import { get } from "../lib/api";
import { useSession } from "../store/session";
import { useT } from "../i18n";
import { AdminBadge, Avatar, StatusDot, UserName } from "../components/ui";
import { GameBadgeIcon } from "../components/GameArt";
import { HeroArt } from "../components/lobby/LobbyArt";
import { LobbyGrid } from "../components/lobby/LobbyGrid";

export default function Dashboard() {
  const t = useT();
  const { status, me } = useSession();
  const [leaders, setLeaders] = useState<Record<string, GameLeaderDto>>({});
  const [online, setOnline] = useState<Array<{ user: PublicUser; status: PresenceStatus }>>([]);
  const [friends, setFriends] = useState<FriendDto[]>([]);
  const [recentMatches, setRecentMatches] = useState<MatchHistoryDto[]>([]);
  const ready = status === "ready";

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    void Promise.all([
      get<{ items: GameLeaderDto[] }>("/api/leaders").catch(() => ({ items: [] })),
      get<{ items: Array<{ user: PublicUser; status: PresenceStatus }> }>("/api/presence/online?limit=20").catch(() => ({ items: [] })),
      get<{ items: FriendDto[] }>("/api/friends").catch(() => ({ items: [] })),
      get<{ items: MatchHistoryDto[] }>("/api/me/matches?limit=5").catch(() => ({ items: [] })),
    ]).then(([l, o, f, m]) => {
      if (cancelled) return;
      setLeaders(Object.fromEntries(l.items.map((i) => [i.gameType, i])));
      setOnline(o.items);
      setFriends(f.items.filter((x) => x.status !== "offline"));
      setRecentMatches(m.items);
    });
    return () => {
      cancelled = true;
    };
  }, [ready]);

  if (status === "loading") return null;
  if (status === "signedOut") return <Navigate to="/login" replace />;
  if (status === "needsProfile" || status === "needsVerification") return <Navigate to={status === "needsProfile" ? "/setup" : "/verify"} replace />;

  const joker = t("games.joker.name");

  return (
    <div className="grid grid-cols-1 gap-8 sm:gap-10 fade-in">
      {status === "unconfigured" && (
        <div className="notice-pill text-text-2">
          <span className="flex items-center gap-2.5 min-w-0">
            <Info size={16} className="text-primary shrink-0" aria-hidden="true" />
            <span>{t("demo.notConfigured")}</span>
          </span>
        </div>
      )}

      {ready && me?.activeRoomId && (
        <div className="notice-pill border-l-lime" role="status">
          <span className="flex items-center gap-2.5 font-semibold text-text min-w-0">
            <span className="size-2 rounded-full bg-lime turn-dot" aria-hidden="true" />
            {t("dashboard.activeGame")}
          </span>
          <Link to={`/room/${me.activeRoomId}`} className="btn-gold btn-sm">
            <PlayCircle size={15} aria-hidden="true" /> {t("dashboard.returnToGame")}
          </Link>
        </div>
      )}

      <section className="home-hero" aria-labelledby="home-title">
        <div className="home-hero-copy">
          {ready && me?.profile && (
            <p className="home-hero-greeting">
              <Avatar id={me.profile.avatar} size={26} ring={me.profile.badges.admin ? "gold" : "none"} />
              <span className="truncate">{t("dashboard.hello", { name: me.profile.username })}</span>
              {me.profile.badges.admin && <AdminBadge />}
            </p>
          )}
          <h1 id="home-title" className="home-hero-title type-display">
            {t("lobby.heroTitle")}
          </h1>
          <p className="home-hero-lead">{t("lobby.heroText")}</p>
          <div className="home-hero-actions">
            {ready && me?.activeRoomId ? (
              <Link to={`/room/${me.activeRoomId}`} className="btn-gold btn-lg">
                <PlayCircle size={18} aria-hidden="true" /> {t("dashboard.returnToGame")}
              </Link>
            ) : (
              <Link to={ready ? "/games/joker" : "/practice/joker"} className="btn-primary btn-lg">
                <Play size={15} className="fill-current" aria-hidden="true" /> {t("lobby.playGame", { game: joker })}
              </Link>
            )}
            {ready && (
              <Link to="/practice" className="btn-secondary btn-lg">
                <Bot size={18} /> {t("lobby.practice")}
              </Link>
            )}
          </div>
        </div>

        <div className="home-table" aria-hidden="true">
          <div className="home-table-rail">
            <div className="home-table-felt">
              <HeroArt />
            </div>
          </div>
        </div>
      </section>

      <div className={ready ? "home-split grid grid-cols-1 gap-8 items-start xl:grid-cols-[minmax(0,1fr)_300px] 2xl:grid-cols-[minmax(0,1fr)_330px]" : ""}>
        <LobbyGrid online={ready} leaders={leaders} title={t("lobby.choose")} />

        {ready && (
          <aside className="ledger-sheet min-w-0 xl:sticky xl:top-20">
            <section className="ledger-block">
              <div className="ledger-head">
                <h2 className="ledger-head-title">
                  <Users size={16} className="text-primary" aria-hidden="true" /> {t("dashboard.friendsOnline")}
                </h2>
                <Link to="/friends" className="ledger-link">
                  {t("nav.friends")} <ChevronRight size={14} aria-hidden="true" />
                </Link>
              </div>
              {friends.length ? (
                <ul className="pb-2">
                  {friends.map((f) => (
                    <li key={f.user.id} className="flex items-center gap-3 px-4 py-2.5">
                      <Avatar id={f.user.avatar} size={32} />
                      <div className="min-w-0 flex-1">
                        <UserName user={f.user} className="font-semibold text-sm text-text" />
                        <div className="flex items-center gap-1.5 text-[13px] text-text-2 mt-0.5 min-w-0">
                          <StatusDot status={f.status} />
                          <span className="truncate">
                            {t(`friends.status.${f.status}`)}
                            {f.gameType ? `, ${t(`games.${f.gameType}.name`)}` : ""}
                          </span>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-4 pb-4 text-sm text-text-2">{t("friends.empty")}</p>
              )}
            </section>

            <section className="ledger-block">
              <div className="ledger-head">
                <h2 className="ledger-head-title">
                  <StatusDot status="online" /> {t("dashboard.online")}
                </h2>
                <span className="text-sm font-bold text-text-2 tabular-nums">{online.length}</span>
              </div>
              {online.length ? (
                <ul className="max-h-60 overflow-y-auto pb-2">
                  {online.map((o) => (
                    <li key={o.user.id} className="flex items-center gap-2.5 text-sm py-2 px-4 min-w-0">
                      <Avatar id={o.user.avatar} size={24} />
                      <UserName user={o.user} you={o.user.id === me?.profile?.id} className="text-text" />
                      <span className="ml-auto">
                        <StatusDot status={o.status} />
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-4 pb-4 text-sm text-text-2">{t("dashboard.nobodyOnline")}</p>
              )}
            </section>

            {recentMatches.length > 0 && (
              <section className="ledger-block">
                <div className="ledger-head">
                  <h2 className="ledger-head-title">
                    <Trophy size={16} className="text-gold" aria-hidden="true" /> {t("settings.matches")}
                  </h2>
                  <Link to="/settings" className="ledger-link">
                    {t("nav.settings")} <ChevronRight size={14} aria-hidden="true" />
                  </Link>
                </div>
                <ul className="pb-2">
                  {recentMatches.map((m) => (
                    <li key={m.matchId} className="flex items-center justify-between gap-2 px-4 py-2 text-sm">
                      <div className="flex items-center gap-2 min-w-0">
                        <GameBadgeIcon game={m.gameType as GameType} size={16} />
                        <span className="text-text truncate">{t(`games.${m.gameType}.name`)}</span>
                        <span className="text-text-2 shrink-0">
                          {m.placement}/{m.players}
                        </span>
                      </div>
                      <span
                        className={`font-bold tabular-nums ${
                          m.ratingDelta && m.ratingDelta > 0 ? "text-lime" : m.ratingDelta && m.ratingDelta < 0 ? "text-danger" : "text-muted"
                        }`}
                      >
                        {m.ratingDelta === null ? "—" : m.ratingDelta > 0 ? `+${m.ratingDelta}` : m.ratingDelta}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}
