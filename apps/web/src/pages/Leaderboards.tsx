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

const ROMAN = ["I", "II", "III"] as const;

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
          <div className="doc-kicker">
            <Trophy size={13} /> <span>{selected === "global" ? t("leaderboard.global") : t(`games.${selected}.name`)}</span>
          </div>
          <h1>{t("leaderboard.title")}</h1>
        </div>
        {selected !== "global" && (
          <div className="doc-head-actions">
            <div className="seg-bar max-w-full overflow-x-auto [scrollbar-width:none]">
              {(["all", "month", "week"] as const).map((p) => (
                <button key={p} className="seg-pill !h-7.5 !px-3" data-active={period === p ? "true" : "false"} onClick={() => setPeriod(p)}>
                  {t(`leaderboard.periods.${p}`)}
                </button>
              ))}
            </div>
          </div>
        )}
      </header>

      {/* Editorial Underline Game Selector Tabs */}
      <div className="rule-tabs" role="tablist">
        <Link
          to="/leaderboards"
          role="tab"
          aria-selected={selected === "global"}
          className="rule-tab shrink-0"
        >
          <Trophy size={13} /> {t("leaderboard.global")}
        </Link>
        {VISIBLE_GAMES.map((g) => (
          <Link
            key={g}
            to={`/leaderboards/${g}`}
            role="tab"
            aria-selected={selected === g}
            className="rule-tab shrink-0"
          >
            <GameBadgeIcon game={g} size={14} /> {t(`games.${g}.name`)}
          </Link>
        ))}
      </div>

      <ErrorText error={error} />

      {/* Top-3 1px Architectural Honor Ledger */}
      {selected !== "global" && top3.length > 0 && (
        <div className="podium-ledger">
          {top3.map((r, idx) => {
            const rankTone = idx === 0 ? "text-gold" : idx === 1 ? "text-silver" : "text-bronze";
            return (
              <div key={r.user.id} className="podium-cell" data-rank={r.rank}>
                <div className="flex items-baseline justify-between gap-2">
                  <span className={`podium-rank-num ${rankTone}`}>
                    {ROMAN[idx]} <span className="font-mono text-xs font-bold text-muted align-middle ml-1">#{r.rank}</span>
                  </span>
                  {idx === 0 ? (
                    <Crown size={15} className="text-gold shrink-0" />
                  ) : r.leadOverNext !== null ? (
                    <span className="font-mono text-xs font-bold text-lime tabular-nums">+{r.leadOverNext}</span>
                  ) : null}
                </div>
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar id={r.user.avatar} size={42} ring={idx === 0 ? "gold" : "none"} />
                  <div className="min-w-0 flex-1">
                    <UserName user={r.user} you={r.user.id === myId} className="font-bold text-text text-sm max-w-full" />
                    <div className="font-mono text-xs text-muted mt-0.5 tabular-nums">
                      {r.wins}/{r.matches} · {r.winRate}%
                    </div>
                  </div>
                </div>
                <div className="flex items-baseline justify-between pt-2.5 border-t border-line">
                  <span className="font-mono text-[10.5px] uppercase tracking-wider text-muted font-bold">
                    {period === "all" ? t("leaderboard.rating") : t("leaderboard.points")}
                  </span>
                  <span className="text-2xl font-black text-text tabular-nums" style={{ fontFamily: "var(--font-display)" }}>
                    {r.rating.toLocaleString()}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Full Standings Ledger */}
      <div className="ledger-sheet overflow-x-auto">
        {rows === null ? (
          <Spinner />
        ) : rows.length === 0 ? (
          <EmptyState icon={<Trophy size={18} />}>{t("leaderboard.empty")}</EmptyState>
        ) : selected === "global" ? (
          <table className="w-full text-sm">
            <thead className="font-mono text-[10.5px] uppercase tracking-wider text-muted bg-bg-elevated border-b border-line">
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
                  <td className={`p-3 sm:p-3.5 w-12 font-mono font-bold tabular-nums ${r.rank === 1 ? "text-gold" : r.rank === 2 ? "text-silver" : r.rank === 3 ? "text-bronze" : "text-muted"}`}>#{r.rank}</td>
                  <td className="p-3 sm:p-3.5 max-w-0 w-full">
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Avatar id={r.user.avatar} size={26} ring={r.rank === 1 ? "gold" : "none"} />
                      <UserName user={r.user} you={r.user.id === myId} className="font-semibold text-text" />
                    </span>
                  </td>
                  <td className="p-3 sm:p-3.5 text-right font-mono font-bold text-gold tabular-nums">{r.gamesLed}</td>
                  <td className="p-3 sm:p-3.5 text-right font-mono tabular-nums text-text-2 hidden min-[420px]:table-cell">{r.averagePercentile}</td>
                  <td className="p-3.5 hidden sm:table-cell text-text-2 whitespace-nowrap">{r.strongestGame ? t(`games.${r.strongestGame}.name`) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table className="w-full text-sm">
            <thead className="font-mono text-[10.5px] uppercase tracking-wider text-muted bg-bg-elevated border-b border-line">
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
                  <td className={`p-3 sm:p-3.5 w-12 font-mono font-bold tabular-nums ${r.rank === 1 ? "text-gold" : r.rank === 2 ? "text-silver" : r.rank === 3 ? "text-bronze" : "text-muted"}`}>#{r.rank}</td>
                  <td className="p-3 sm:p-3.5 max-w-0 w-full">
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Avatar id={r.user.avatar} size={26} ring={r.rank === 1 ? "gold" : "none"} />
                      <UserName user={r.user} you={r.user.id === myId} className="font-semibold text-text" />
                      {!r.established && <span className="chip bg-surface-3 border border-line text-muted shrink-0 hidden md:inline-flex">{t("leaderboard.provisional")}</span>}
                    </span>
                  </td>
                  <td className="p-3 sm:p-3.5 text-right font-mono font-extrabold text-text tabular-nums">{r.rating.toLocaleString()}</td>
                  <td className="p-3.5 text-right hidden sm:table-cell font-mono text-primary font-semibold tabular-nums">{r.leadOverNext !== null ? `+${r.leadOverNext}` : "—"}</td>
                  <td className="p-3.5 text-right font-mono tabular-nums text-text-2 hidden min-[480px]:table-cell">{r.matches}</td>
                  <td className="p-3.5 text-right hidden md:table-cell font-mono tabular-nums text-text-2">
                    {r.wins}/{r.losses}
                  </td>
                  <td className="p-3.5 text-right hidden md:table-cell font-mono tabular-nums font-semibold text-text-2">{r.winRate}%</td>
                  <td className="p-3.5 hidden lg:table-cell">
                    <span className="flex gap-1">
                      {r.recent.map((x, i) => (
                        <span
                          key={i}
                          className={`inline-flex items-center justify-center size-5.5 rounded-[3px] font-mono text-[10.5px] font-extrabold border ${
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
      {selected === "global" && <p className="text-xs text-muted">{t("leaderboard.globalNote")}</p>}
    </div>
  );
}
