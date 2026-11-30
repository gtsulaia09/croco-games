import { Trophy } from "lucide-react";
import type { ReactNode } from "react";
import { useT } from "../i18n";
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

/**
 * Final scores for every player, shown as a popup the moment a game ends (online tables and
 * practice). `rated` is shown only for online matches; `actions` adds buttons under the table.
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
  return (
    <Modal open={open} onClose={onClose} title={t("room.results")}>
      <div className="grid gap-4">
        <div className="flex items-center justify-between gap-3">
          <p className="flex items-center gap-2 font-extrabold text-white min-w-0">
            <Trophy size={18} className="text-gold shrink-0" />
            <span className="min-w-0 break-words">{sorted[0] ? t("results.winner", { name: sorted[0].name }) : t("game.finished")}</span>
          </p>
          {rated !== undefined && (
            <span className={`chip border shrink-0 ${rated ? "bg-primary/14 text-primary border-primary/35" : "bg-surface-3 text-muted border-line"}`}>
              {rated ? t("room.rated") : t("room.unrated")}
            </span>
          )}
        </div>
        <table className="w-full text-sm">
          <thead className="text-muted text-xs border-b border-line">
            <tr>
              <th className="text-left py-2">{t("game.placement")}</th>
              <th className="text-left px-2">{t("leaderboard.player")}</th>
              <th className="text-right">{t("game.score")}</th>
              {showRating && <th className="text-right pl-3">{t("game.rating")}</th>}
            </tr>
          </thead>
          <tbody>
            {sorted.map((r) => (
              <tr key={r.seat} className={`table-row ${r.you ? "bg-primary/8" : ""}`}>
                <td className={`py-2.5 font-extrabold ${r.placement === 1 ? "text-gold" : r.placement === 2 ? "text-silver" : r.placement === 3 ? "text-bronze" : "text-muted"}`}>#{r.placement}</td>
                <td className="font-semibold text-white px-2 max-w-0 w-full">
                  <span className="flex items-baseline gap-1 min-w-0">
                    <span className="truncate">{r.isBot ? `${t("common.bot")} ${r.name}`.trim() : r.name}</span>
                    {r.you && r.name !== t("common.you") && <span className="text-xs text-primary font-bold shrink-0">· {t("common.you")}</span>}
                  </span>
                </td>
                <td className="text-right tabular-nums text-text-2 whitespace-nowrap">{r.score}</td>
                {showRating && (
                  <td className={`text-right tabular-nums font-bold whitespace-nowrap pl-3 ${r.ratingDelta && r.ratingDelta > 0 ? "text-primary" : r.ratingDelta && r.ratingDelta < 0 ? "text-danger" : "text-muted"}`}>
                    {r.ratingDelta === undefined || r.ratingDelta === null ? "—" : r.ratingDelta > 0 ? `+${r.ratingDelta}` : r.ratingDelta}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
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
