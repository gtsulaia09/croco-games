import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router";
import { ArrowRight, ChevronDown, Info, KeyRound, PlayCircle, Trophy, Users } from "lucide-react";
import type { FriendDto, GameType, MatchHistoryDto, PresenceStatus, PublicUser } from "@corpo/shared/client";
import { get } from "../lib/api";
import { useSession } from "../store/session";
import { useT } from "../i18n";
import { Avatar, StatusDot, UserName } from "../components/ui";
import { GameBadgeIcon } from "../components/GameArt";
import { LobbyGrid } from "../components/lobby/LobbyGrid";
import { SessionProblem } from "../components/SessionProblem";
import { InviteCodeDialog } from "../components/InviteCodeDialog";

export default function Dashboard() {
  const t = useT();
  const { status, me } = useSession();
  const [online, setOnline] = useState<Array<{ user: PublicUser; status: PresenceStatus }>>([]);
  const [friends, setFriends] = useState<FriendDto[]>([]);
  const [recentMatches, setRecentMatches] = useState<MatchHistoryDto[]>([]);
  const ready = status === "ready";
  const navigate = useNavigate();
  const [codeOpen, setCodeOpen] = useState(false);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    void Promise.all([
      get<{ items: Array<{ user: PublicUser; status: PresenceStatus }> }>("/api/presence/online?limit=20").catch(() => ({ items: [] })),
      get<{ items: FriendDto[] }>("/api/friends").catch(() => ({ items: [] })),
      get<{ items: MatchHistoryDto[] }>("/api/me/matches?limit=3").catch(() => ({ items: [] })),
    ]).then(([o, f, m]) => {
      if (cancelled) return;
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

      {/* The lobby opens on the games. Above them: one line that says where you are, and the
          two shortcuts that skip the grid (back to a running table, or a code from a friend). */}
      <section className="deck-hero" aria-labelledby="lobby-title">
        <h1 id="lobby-title" className="deck-hero-title">
          {t("lobby.heroTitle")}
        </h1>
        <div className="deck-hero-cta">
          {ready && me?.activeRoomId && (
            <Link to={`/room/${me.activeRoomId}`} className="btn-gold">
              <PlayCircle size={16} /> {t("dashboard.returnToGame")}
            </Link>
          )}
          {ready && (
            <button type="button" className="btn-secondary" onClick={() => setCodeOpen(true)}>
              <KeyRound size={15} /> {t("rooms.joinWithCode")}
            </button>
          )}
        </div>
      </section>

      <div className={`grid grid-cols-1 gap-6 items-start ${ready ? "xl:grid-cols-[minmax(0,1fr)_308px] 2xl:grid-cols-[minmax(0,1fr)_336px]" : ""}`}>
        <div className="min-w-0">
          <LobbyGrid online={ready || status === "signedOut"} />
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

            {/* Everyone online is on demand: a count, and the list when asked for. */}
            <details className="ledger-block ledger-more">
              <summary className="ledger-head">
                <span className="ledger-head-title">
                  <StatusDot status="online" /> {t("dashboard.online")}
                </span>
                <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-text-2 tabular-nums">
                  {online.length} <ChevronDown size={14} aria-hidden="true" className="ledger-more-chevron" />
                </span>
              </summary>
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
            </details>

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
      {ready && <InviteCodeDialog open={codeOpen} onClose={() => setCodeOpen(false)} onCode={(code) => navigate(`/invite/${encodeURIComponent(code)}`)} />}
    </div>
  );
}
