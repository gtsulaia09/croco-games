import { useEffect, useState, type CSSProperties } from "react";
import { Layers } from "lucide-react";
import { CATEGORY_ORDER, type PokerView } from "@corpo/game-engine/games/poker";
import { Modal } from "../../components/ui";
import { useT } from "../../i18n";
import { PlayingCard } from "../cards";
import { equityInput, winChance } from "./equity";
import { handDetail, type HandPreview } from "./pokerUi";

/** Estimates already worked out on this page, by spot: going back to a spot costs nothing. */
const cache = new Map<string, number | null>();

interface Estimate {
  key: string;
  value: number | null;
}

/**
 * The viewer's chance to win, worked out a moment after each new street so the table never
 * waits for it. While a new number is on its way the last one stays, marked as old.
 */
export function useWinChance(view: PokerView, mySeat: number | null): { value: number | null; stale: boolean; opponents: number } {
  const input = equityInput(view, mySeat);
  const key = input ? `${view.handNumber}|${input.variant}|${input.hole.join("")}|${input.board.join("")}|${input.opponents}` : null;
  const [est, setEst] = useState<Estimate | null>(null);

  useEffect(() => {
    if (!key || !input) return;
    if (cache.has(key)) {
      setEst({ key, value: cache.get(key) ?? null });
      return;
    }
    const id = setTimeout(() => {
      const value = winChance(input);
      cache.set(key, value);
      if (cache.size > 64) cache.delete(cache.keys().next().value!);
      setEst({ key, value });
    }, 30);
    return () => clearTimeout(id);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!key || !input) return { value: null, stale: false, opponents: 0 };
  if (est?.key === key) return { value: est.value, stale: false, opponents: input.opponents };
  // Same hand, new street: keep the last number until the new one is ready.
  const sameHand = est !== null && est.key.split("|")[0] === String(view.handNumber);
  return {
    value: sameHand ? est.value : null,
    stale: true,
    opponents: input.opponents,
  };
}

/** The chance to win as a large number with a flat bar under it. */
export function WinChance({ view, mySeat }: { view: PokerView; mySeat: number | null }) {
  const t = useT();
  const { value, stale, opponents } = useWinChance(view, mySeat);
  if (opponents === 0) return null;
  const pct = value === null ? null : Math.round(value * 100);
  const level = pct === null ? undefined : pct >= 50 ? "high" : pct >= 25 ? "mid" : "low";
  return (
    <div className="pk-odds" data-level={level} data-stale={stale || undefined} title={t("gx.poker.winChanceNote")}>
      <span className="pk-odds-head">
        <span className="pk-odds-label">{t("gx.poker.winChance")}</span>
        <b className="pk-odds-value" aria-live="polite">
          {pct === null ? "…" : `${pct}%`}
        </b>
      </span>
      <span className="pk-odds-bar" aria-hidden="true">
        <i style={{ "--odds": `${pct ?? 0}%` } as CSSProperties} />
      </span>
      <small className="pk-odds-sub">{t("gx.poker.winChanceOpponents", { n: opponents })}</small>
    </div>
  );
}

/** A button with the viewer's current hand on it; it opens a window that shows the hand in full. */
export function BestHandButton({ preview }: { preview: HandPreview }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const ranking = [...CATEGORY_ORDER].reverse();
  return (
    <>
      <button type="button" className="pk-best-btn" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <Layers size={18} aria-hidden="true" />
        <span className="pk-best-btn-text">
          <small>{t("gx.poker.bestHand")}</small>
          <b>{t(`poker.hands.${preview.category}`)}</b>
        </span>
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={t("gx.poker.bestHand")}>
        <div className="pk-hand-modal">
          <p className="pk-hand-now">
            <small>{t("gx.poker.yourHandNow")}</small>
            <b>{handDetail(preview, t)}</b>
          </p>
          <div className="pk-hand-five" aria-label={preview.cards.join(" ")}>
            <span className="pk-hand-group">
              <span className="pk-hand-cards">
                {preview.hole.map((c) => (
                  <PlayingCard key={c} card={c} size="mini" highlight="used" />
                ))}
              </span>
              <small>{t("gx.poker.fromHand")}</small>
            </span>
            {preview.board.length > 0 && (
              <span className="pk-hand-group">
                <span className="pk-hand-cards">
                  {preview.board.map((c) => (
                    <PlayingCard key={c} card={c} size="mini" />
                  ))}
                </span>
                <small>{t("gx.poker.fromBoard")}</small>
              </span>
            )}
          </div>
          <h3 className="pk-ranking-title">{t("gx.poker.handRanking")}</h3>
          <ol className="pk-ranking">
            {ranking.map((c) => (
              <li key={c} aria-current={c === preview.category ? "true" : undefined}>
                {t(`poker.hands.${c}`)}
              </li>
            ))}
          </ol>
        </div>
      </Modal>
    </>
  );
}
