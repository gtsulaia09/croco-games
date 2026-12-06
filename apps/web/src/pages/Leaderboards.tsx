import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { Crown, Trophy } from "lucide-react";
import { isGameType, type GlobalLeaderboardEntry, type LeaderboardEntry } from "@croco/shared/client";
import { get } from "../lib/api";
import { useSession } from "../store/session";
import { useT } from "../i18n";
import { Avatar, EmptyState, ErrorText, Spinner, UserName } from "../components/ui";
import { GameBadgeIcon } from "../components/GameArt";
import { VISIBLE_GAMES } from "../lib/availability";

export default function Leaderboards() {
  const { gameType } = useParams();
  const t = useT();
  const myId = useSession((s) => s.me?.profile?.id);
  const selected = isGameType(gameType) ? gameType : "global";
  const [period, setPeriod] = useState<"all" | "month" | "week">("all");
  const [rows, setRows] = useState<LeaderboardEntry[] | GlobalLeaderboardEntry[] | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    let cancelled = false;
    setRows(null);
    setError(null);
    const path = selected === "global" ? "/api/leaderboards/global" : `/api/leaderboards/${selected}?period=${period}&limit=50`;
    get<{ items: LeaderboardEntry[] | GlobalLeaderboardEntry[] }>(path)
      .then((r) => !cancelled && setRows(r.items))
      .catch((e) => !cancelled && (setError(e), setRows([])));
    return () => {
      cancelled = true;
    };
  }, [selected, period]);

  const gameRows = selected !== "global" ? ((rows ?? []) as LeaderboardEntry[]) : [];
  const top3 = gameRows.slice(0, 3);

  return (
    <div className="grid grid-cols-1 gap-5 fade-in">
      <header className="doc-head">
        <div className="doc-head-main">
          <h1 className="type-display">{t("leaderboard.title")}</h1>
          <p className="doc-head-sub">{selected === "global" ? t("leaderboard.global") : t(`games.${selected}.name`)}</p>
        </div>
        {selected !== "global" && (
          <div className="doc-head-actions">
            <div className="seg-bar max-w-full overflow-x-auto [scrollbar-width:none]" role="group" aria-label={t("leaderboard.periodLabel")}>
              {(["all", "month", "week"] as const).map((p) => (
                <button key={p} type="button" className="seg-pill" aria-pressed={period === p} data-active={period === p ? "true" : undefined} onClick={() => setPeriod(p)}>
                  {t(`leaderboard.periods.${p}`)}
                </button>
              ))}
            </div>
          </div>
        )}
      </header>

      {/* One board per game, plus the overall one */}
      <nav className="rule-tabs" aria-label={t("leaderboard.gamesLabel")}>
        <Link to="/leaderboards" aria-current={selected === "global" ? "page" : undefined} data-active={selected === "global" ? "true" : undefined} className="rule-tab shrink-0">
          <Trophy size={15} aria-hidden="true" /> {t("leaderboard.global")}
        </Link>
        {VISIBLE_GAMES.map((g) => (
          <Link key={g} to={`/leaderboards/${g}`} aria-current={selected === g ? "page" : undefined} data-active={selected === g ? "true" : undefined} className="rule-tab shrink-0">
            <GameBadgeIcon game={g} size={16} /> {t(`games.${g}.name`)}
          </Link>
        ))}
      </nav>

      <ErrorText error={error} />

      {/* The top three, each on its own card */}
      {selected !== "global" && top3.length > 0 && (
        <ol className="podium-ledger" aria-label={t("leaderboard.topThree")}>
          {top3.map((r, idx) => {
            const rankTone = idx === 0 ? "text-gold" : idx === 1 ? "text-silver" : "text-bronze";
            return (
              <li key={r.user.id} className="podium-cell" data-rank={r.rank}>
                <div className="flex items-start justify-between gap-2">
                  <span className={`podium-rank-num ${rankTone}`}>
                    <span aria-hidden="true">{r.rank}</span>
                    <span className="sr-only">{t("leaderboard.place", { n: r.rank })}</span>
                  </span>
                  {idx === 0 ? <Crown size={20} className="text-gold shrink-0" aria-hidden="true" /> : null}
                </div>
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar id={r.user.avatar} size={44} ring={idx === 0 ? "gold" : "none"} />
                  <div className="min-w-0 flex-1">
                    <UserName user={r.user} you={r.user.id === myId} className="font-bold text-text max-w-full" />
                    <div className="text-[13px] text-text-2 mt-0.5 tabular-nums">
                      {t("leaderboard.record", { wins: r.wins, matches: r.matches, rate: r.winRate })}
                    </div>
                  </div>
                </div>
                <div className="flex items-baseline justify-between gap-3 pt-3 border-t border-line">
                  <span className="text-[13px] font-semibold text-text-2">{period === "all" ? t("leaderboard.rating") : t("leaderboard.points")}</span>
                  <span className="podium-score tabular-nums">{r.rating.toLocaleString()}</span>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      {/* Full standings */}
      <div className="ledger-sheet overflow-x-auto">
        {rows === null ? (
          <Spinner />
        ) : rows.length === 0 ? (
          <EmptyState icon={<Trophy size={20} />}>{t("leaderboard.empty")}</EmptyState>
        ) : selected === "global" ? (
          <table className="w-full text-sm">
            <thead className="data-head">
              <tr>
                <th className="p-3 sm:p-3.5 text-left">{t("leaderboard.rank")}</th>
                <th className="p-3 sm:p-3.5 text-left">{t("leaderboard.player")}</th>
                <th className="p-3 sm:p-3.5 text-right">{t("leaderboard.gamesLed")}</th>
                <th className="p-3 sm:p-3.5 text-right hidden min-[420px]:table-cell">{t("leaderboard.percentile")}</th>
                <th className="p-3.5 text-left hidden sm:table-cell">{t("leaderboard.strongest")}</th>
              </tr>
            </thead>
            <tbody>
              {(rows as GlobalLeaderboardEntry[]).map((r) => (
                <tr key={r.user.id} className={`table-row hover:bg-surface-2/65 ${r.user.id === myId ? "bg-primary/10" : ""}`}>
                  <td className={`p-3 sm:p-3.5 w-12 font-bold tabular-nums ${r.rank === 1 ? "text-gold" : r.rank === 2 ? "text-silver" : r.rank === 3 ? "text-bronze" : "text-text-2"}`}>{r.rank}</td>
                  <td className="p-3 sm:p-3.5 max-w-0 w-full">
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Avatar id={r.user.avatar} size={28} ring={r.rank === 1 ? "gold" : "none"} />
                      <UserName user={r.user} you={r.user.id === myId} className="font-semibold text-text" />
                    </span>
                  </td>
                  <td className="p-3 sm:p-3.5 text-right font-bold text-text tabular-nums">{r.gamesLed}</td>
                  <td className="p-3 sm:p-3.5 text-right tabular-nums text-text-2 hidden min-[420px]:table-cell">{r.averagePercentile}</td>
                  <td className="p-3.5 hidden sm:table-cell text-text-2 whitespace-nowrap">{r.strongestGame ? t(`games.${r.strongestGame}.name`) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table className="w-full text-sm">
            <thead className="data-head">
              <tr>
                <th className="p-3 sm:p-3.5 text-left">{t("leaderboard.rank")}</th>
                <th className="p-3 sm:p-3.5 text-left">{t("leaderboard.player")}</th>
                <th className="p-3 sm:p-3.5 text-right">{period === "all" ? t("leaderboard.rating") : t("leaderboard.points")}</th>
                <th className="p-3.5 text-right hidden sm:table-cell">{t("leaderboard.lead")}</th>
                <th className="p-3.5 text-right hidden min-[480px]:table-cell">{t("leaderboard.matches")}</th>
                <th className="p-3.5 text-right hidden md:table-cell">
                  {t("leaderboard.wins")}/{t("leaderboard.losses")}
                </th>
                <th className="p-3.5 text-right hidden md:table-cell">{t("leaderboard.winRate")}</th>
                <th className="p-3.5 text-left hidden lg:table-cell">{t("leaderboard.recent")}</th>
              </tr>
            </thead>
            <tbody>
              {gameRows.map((r) => (
                <tr key={r.user.id} className={`table-row hover:bg-surface-2/65 ${r.user.id === myId ? "bg-primary/10" : ""}`}>
                  <td className={`p-3 sm:p-3.5 w-12 font-bold tabular-nums ${r.rank === 1 ? "text-gold" : r.rank === 2 ? "text-silver" : r.rank === 3 ? "text-bronze" : "text-text-2"}`}>{r.rank}</td>
                  <td className="p-3 sm:p-3.5 max-w-0 w-full">
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Avatar id={r.user.avatar} size={28} ring={r.rank === 1 ? "gold" : "none"} />
                      <UserName user={r.user} you={r.user.id === myId} className="font-semibold text-text" />
                      {!r.established && <span className="chip bg-surface-3 border border-line text-muted shrink-0 hidden md:inline-flex">{t("leaderboard.provisional")}</span>}
                    </span>
                  </td>
                  <td className="p-3 sm:p-3.5 text-right font-extrabold text-text tabular-nums">{r.rating.toLocaleString()}</td>
                  <td className="p-3.5 text-right hidden sm:table-cell text-text-2 font-semibold tabular-nums">{r.leadOverNext !== null ? `+${r.leadOverNext}` : "—"}</td>
                  <td className="p-3.5 text-right tabular-nums text-text-2 hidden min-[480px]:table-cell">{r.matches}</td>
                  <td className="p-3.5 text-right hidden md:table-cell tabular-nums text-text-2">
                    {r.wins}/{r.losses}
                  </td>
                  <td className="p-3.5 text-right hidden md:table-cell tabular-nums font-semibold text-text-2">{r.winRate}%</td>
                  <td className="p-3.5 hidden lg:table-cell">
                    <span className="flex gap-1">
                      {r.recent.map((x, i) => (
                        <span
                          key={i}
                          className={`inline-flex items-center justify-center size-6 rounded-tag text-xs font-extrabold border ${
                            x === "W"
                              ? "bg-lime/14 text-lime border-lime/30"
                              : x === "D"
                                ? "bg-surface-3 text-muted border-line"
                                : "bg-danger/14 text-danger border-danger/30"
                          }`}
                        >
                          {x}
                        </span>
                      ))}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {selected === "global" && <p className="text-[13px] text-text-2 max-w-prose">{t("leaderboard.globalNote")}</p>}
    </div>
  );
}
