import { Trophy } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { useT } from "../i18n";
import { playSound } from "../games/sound/player";
import { Modal } from "./ui";

export interface ResultRow {
  seat: number;
  name: string;
  isBot: boolean;
  /** The viewer's own row (highlighted). */
  you?: boolean;
  placement: number;
  score: number;
  /** Rating change in a rated online match; undefined when not rated. */
  ratingDelta?: number | null;
}

/** How long the table stays in view after the last move before the final scores open. */
export const RESULTS_DELAY_MS = 4000;

/**
 * True once the finished game named by `key` has been on screen for `ms`, so the last hand or
 * trick can be seen before the final scores cover the table. Null means no finished game.
 */
export function useResultsDelay(key: string | number | null, ms = RESULTS_DELAY_MS): boolean {
  const [ready, setReady] = useState<string | number | null>(null);
  useEffect(() => {
    if (key === null) return;
    const id = setTimeout(() => setReady(key), ms);
    return () => clearTimeout(id);
  }, [key, ms]);
  return key !== null && ready === key;
}

/**
 * Official Match Score Ledger, shown when a game concludes (online tables and practice).
 */
export function MatchResultsModal({
  open,
  onClose,
  rows,
  rated,
  note,
  actions,
}: {
  open: boolean;
  onClose(): void;
  rows: ResultRow[];
  rated?: boolean;
  note?: string;
  actions?: ReactNode;
}) {
  const t = useT();
  const sorted = rows.slice().sort((a, b) => a.placement - b.placement || a.seat - b.seat);
  const showRating = rows.some((r) => r.ratingDelta !== undefined);
  // A fanfare for a win, a soft fall otherwise (spectators hear nothing).
  const outcome = rows.find((r) => r.you)?.placement === 1 ? "win" : rows.some((r) => r.you) ? "lose" : null;
  useEffect(() => {
    if (open && outcome) playSound(outcome);
  }, [open, outcome]);
  return (
    <Modal open={open} onClose={onClose} title={t("room.results")}>
      <div className="grid gap-4">
        <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-surface-3 border border-line border-l-2 border-l-gold rounded-[3px]">
          <p className="flex items-center gap-2 font-bold text-text min-w-0">
            <Trophy size={16} className="text-gold shrink-0" />
            <span className="min-w-0 break-words">{sorted[0] ? t("results.winner", { name: sorted[0].name }) : t("game.finished")}</span>
          </p>
          {rated !== undefined && (
            <span className={`chip border shrink-0 ${rated ? "bg-primary/14 text-primary border-primary/35" : "bg-surface-2 text-muted border-line"}`}>
              {rated ? t("room.rated") : t("room.unrated")}
            </span>
          )}
        </div>
        <div className="border border-line rounded-[3px] overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-bg-elevated text-muted text-xs border-b border-line font-semibold">
              <tr>
                <th className="text-left px-3 py-2">{t("game.placement")}</th>
                <th className="text-left px-2 py-2">{t("leaderboard.player")}</th>
                <th className="text-right px-3 py-2">{t("game.score")}</th>
                {showRating && <th className="text-right px-3 py-2">{t("game.rating")}</th>}
              </tr>
            </thead>
            <tbody>
              {sorted.map((r) => (
                <tr key={r.seat} className={`table-row ${r.you ? "bg-primary/8" : ""}`}>
                  <td className={`px-3 py-2.5 font-mono font-extrabold ${r.placement === 1 ? "text-gold" : r.placement === 2 ? "text-silver" : r.placement === 3 ? "text-bronze" : "text-muted"}`}>#{r.placement}</td>
                  <td className="font-semibold text-text px-2 py-2.5 max-w-0 w-full">
                    <span className="flex items-baseline gap-1 min-w-0">
                      <span className="truncate">{r.isBot ? `${t("common.bot")} ${r.name}`.trim() : r.name}</span>
                      {r.you && r.name !== t("common.you") && <span className="text-xs text-primary font-bold shrink-0">· {t("common.you")}</span>}
                    </span>
                  </td>
                  <td className="text-right px-3 py-2.5 font-mono tabular-nums text-text-2 whitespace-nowrap">{r.score}</td>
                  {showRating && (
                    <td className={`text-right px-3 py-2.5 font-mono tabular-nums font-bold whitespace-nowrap ${r.ratingDelta && r.ratingDelta > 0 ? "text-lime" : r.ratingDelta && r.ratingDelta < 0 ? "text-danger" : "text-muted"}`}>
                      {r.ratingDelta === undefined || r.ratingDelta === null ? "—" : r.ratingDelta > 0 ? `+${r.ratingDelta}` : r.ratingDelta}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {note && <p className="text-xs text-muted">{note}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          {actions}
          <button className="btn-secondary" onClick={onClose}>
            {t("common.close")}
          </button>
        </div>
      </div>
    </Modal>
  );
}
