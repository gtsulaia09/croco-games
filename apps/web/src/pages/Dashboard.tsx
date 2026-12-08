import { useEffect, useState } from "react";
import { Link, Navigate } from "react-router";
import { ArrowRight, Dumbbell, Info, Play, PlayCircle, Trophy, Users } from "lucide-react";
import type { FriendDto, GameLeaderDto, GameType, MatchHistoryDto, PresenceStatus, PublicUser } from "@corpo/shared/client";
import { get } from "../lib/api";
import { useSession } from "../store/session";
import { useT } from "../i18n";
import { AdminBadge, Avatar, StatusDot, UserName } from "../components/ui";
import { GameBadgeIcon } from "../components/GameArt";
import { HeroArt } from "../components/lobby/LobbyArt";
import { LobbyGrid } from "../components/lobby/LobbyGrid";
import { SessionProblem } from "../components/SessionProblem";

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
  // Signed out, the home page is still the games: practice is open to everyone, and an online
  // table's "Play" leads to the login screen (the /games pages require a sign-in).
  if (status === "needsProfile" || status === "needsVerification") return <Navigate to={status === "needsProfile" ? "/setup" : "/verify"} replace />;
  // A saved sign-in that cannot be used must not fall through to the lobby with no way to sign in.
  if (status === "error" || status === "suspended") return <SessionProblem />;

  return (
    <div className="grid grid-cols-1 gap-6 fade-in">
      {status === "unconfigured" && (
        <div className="notice-pill text-text-2">
          <span className="flex items-center gap-2.5 min-w-0">
            <Info size={14} className="text-primary shrink-0" />
            <span>{t("demo.notConfigured")}</span>
          </span>
        </div>
      )}

      {ready && me?.activeRoomId && (
        <div className="notice-pill border-l-lime">
          <span className="flex items-center gap-2.5 font-bold text-text min-w-0">
            <span className="size-2 rounded-full bg-lime turn-dot" />
            {t("dashboard.activeGame")}
          </span>
          <Link to={`/room/${me.activeRoomId}`} className="btn-gold btn-sm">
            <PlayCircle size={14} /> {t("dashboard.returnToGame")}
          </Link>
        </div>
      )}

      {/* Hero: real cards dropped on the page, overhanging the ruled base */}
      <section className="deck-hero" aria-labelledby="lobby-title">
        <div className="deck-hero-copy">
          <p className="deck-hero-kicker">
            <span>{t("lobby.eyebrow")}</span>
            {ready && me?.profile && (
              <span className="deck-hero-who">
                <Avatar id={me.profile.avatar} size={20} ring={me.profile.badges.admin ? "gold" : "none"} />
                <span className="truncate max-w-40">{me.profile.username}</span>
                {me.profile.badges.admin && <AdminBadge />}
              </span>
            )}
          </p>
          <h1 id="lobby-title" className="deck-hero-title">
            {t("lobby.heroTitle")}
          </h1>
          <p className="deck-hero-lead">{t("lobby.heroText")}</p>
          <div className="deck-hero-cta">
            {ready ? (
              me?.activeRoomId ? (
                <Link to={`/room/${me.activeRoomId}`} className="btn-gold btn-lg">
                  <PlayCircle size={17} /> {t("dashboard.returnToGame")}
                </Link>
              ) : (
                <Link to="/games/joker" className="btn-primary btn-lg">
                  <Play size={14} className="fill-current" /> {t("lobby.play")} · {t("games.joker.name")}
                </Link>
              )
            ) : (
              <Link to="/practice/joker" className="btn-primary btn-lg">
                <Play size={14} className="fill-current" /> {t("lobby.play")} · {t("games.joker.name")}
              </Link>
            )}
            {ready && (
              <Link to="/practice" className="btn-secondary btn-lg">
                <Dumbbell size={16} /> {t("lobby.practice")}
              </Link>
            )}
            {ready && (
              <span className="deck-hero-online">
                <StatusDot status="online" /> {t("ui.onlinePlayersCount", { n: online.length })}
              </span>
            )}
          </div>
        </div>
        <div className="suit-rule" aria-hidden="true">
          <span />
          <span />
          <span />
          <span />
        </div>
        <div className="deck-hero-spread" aria-hidden="true">
          <HeroArt />
        </div>
      </section>

      <div className={`grid grid-cols-1 gap-6 items-start mt-6 sm:mt-10 ${ready ? "xl:grid-cols-[minmax(0,1fr)_308px] 2xl:grid-cols-[minmax(0,1fr)_336px]" : ""}`}>
        <div className="min-w-0">
          <LobbyGrid
            online={ready || status === "signedOut"}
            leaders={leaders}
            header={<h2>{t("lobby.choose")}</h2>}
          />
        </div>

        {/* Unified Parlor Activity Ledger (Authenticated) */}
        {ready && (
          <aside className="ledger-sheet min-w-0">
            <section className="ledger-block">
              <div className="ledger-head">
                <span className="ledger-head-title">
                  <Users size={15} className="text-primary" /> {t("dashboard.friendsOnline")}
                </span>
                <Link to="/friends" className="text-xs font-semibold text-primary hover:underline inline-flex items-center gap-1">
                  {t("nav.friends")} <ArrowRight size={11} />
                </Link>
              </div>
              {friends.length ? (
                <ul className="divide-y divide-line">
                  {friends.map((f) => (
                    <li key={f.user.id} className="flex items-center gap-2.5 px-3.5 py-2.5 text-sm">
                      <Avatar id={f.user.avatar} size={28} />
                      <div className="min-w-0 flex-1">
                        <UserName user={f.user} className="font-bold text-xs text-text" />
                        <div className="flex items-center gap-1.5 text-[11px] text-muted mt-0.5">
                          <StatusDot status={f.status} />
                          <span className="truncate">
                            {t(`friends.status.${f.status}`)}
                            {f.gameType ? ` · ${t(`games.${f.gameType}.name`)}` : ""}
                          </span>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-3.5 py-4 text-xs text-muted">{t("friends.empty")}</p>
              )}
            </section>

            <section className="ledger-block">
              <div className="ledger-head">
                <span className="ledger-head-title">
                  <StatusDot status="online" /> {t("dashboard.online")}
                </span>
                <span className="font-mono text-xs font-bold text-text-2 tabular-nums">{online.length}</span>
              </div>
              {online.length ? (
                <ul className="divide-y divide-line max-h-56 overflow-y-auto">
                  {online.map((o) => (
                    <li key={o.user.id} className="flex items-center gap-2 text-xs py-2 px-3.5 hover:bg-surface-2 transition-colors min-w-0">
                      <StatusDot status={o.status} />
                      <Avatar id={o.user.avatar} size={20} />
                      <UserName user={o.user} you={o.user.id === me?.profile?.id} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-3.5 py-4 text-xs text-muted">{t("dashboard.nobodyOnline")}</p>
              )}
            </section>

            {recentMatches.length > 0 && (
              <section className="ledger-block">
                <div className="ledger-head">
                  <span className="ledger-head-title">
                    <Trophy size={15} className="text-gold" /> {t("settings.matches")}
                  </span>
                  <Link to="/settings" className="text-xs font-semibold text-primary hover:underline">
                    {t("nav.settings")}
                  </Link>
                </div>
                <ul className="divide-y divide-line">
                  {recentMatches.map((m) => (
                    <li key={m.matchId} className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <GameBadgeIcon game={m.gameType as GameType} size={14} />
                        <span className="font-semibold text-text-2 truncate">{t(`games.${m.gameType}.name`)}</span>
                        <span className="font-mono text-muted">#{m.placement}/{m.players}</span>
                      </div>
                      <span
                        className={`font-mono font-bold tabular-nums ${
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
