import { useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { useT } from "../../i18n";
import { PlayingCard, type CardSize } from "../cards";
import { stableOrder } from "../cardOrder";
import { motionAllowed, rememberCardRect } from "./motion";

/** Where each card sat in the hand after the last render (layout position, ignoring transforms). */
interface HandLayout {
  deal: string | number | undefined;
  width: number;
  /** Card width, so a card-size change (the stage fit) never reads as cards moving. */
  cw: number;
  x: Map<string, number>;
}

export interface HandEntry {
  card: string;
  /** Legal now (false = shaded and not clickable while a legal-move filter is active). */
  playable?: boolean;
  /** Externally selected (multi-select games such as Bura). */
  selected?: boolean;
}

/** Touch screens without hover: first tap lifts the card, a second tap plays it. */
function coarsePointer(): boolean {
  return typeof window !== "undefined" && Boolean(window.matchMedia?.("(hover: none) and (pointer: coarse)").matches);
}

/**
 * The player's hand as an overlapping fan. Overlap is computed in CSS from the hand's own width
 * (cards never shrink below a readable size; very long hands scroll instead). Cards keep their
 * order, so suits stay grouped.
 *
 *  - mode "play": clicking a playable card plays it (two taps on touch screens: lift, then play);
 *  - mode "select": clicking toggles selection (the parent keeps the selection).
 */
export function PlayerHand({
  cards,
  label,
  dealKey,
  mode = "play",
  onPick,
  size = "hand",
  active = true,
  face,
  labelOf,
  orderKey,
}: {
  cards: HandEntry[];
  label: string;
  dealKey?: string | number;
  mode?: "play" | "select";
  onPick?: (card: string) => void;
  size?: CardSize;
  /** false: the hand is visible but not interactive (not your turn). */
  active?: boolean;
  /** Custom card faces (games outside the French deck) and their accessible names. */
  face?: (card: string) => ReactNode;
  labelOf?: (card: string) => string;
  /**
   * The hand keeps its order while this stays the same (default: `dealKey`). Pass a key that also
   * changes when the sort itself should change (e.g. the trump becomes known).
   */
  orderKey?: string | number;
}) {
  const t = useT();
  const [armed, setArmed] = useState<string | null>(null);
  const handRef = useRef<HTMLDivElement>(null);
  const layout = useRef<HandLayout>({ deal: undefined, width: 0, cw: 0, x: new Map() });
  // The order cards were last shown in (see stableOrder): kept until the deal or the sort changes.
  const sortKey = orderKey ?? dealKey;
  const [order, setOrder] = useState<{ key: unknown; cards: string[] }>(() => ({ key: sortKey, cards: cards.map((c) => c.card) }));
  const shown = stableOrder(order, sortKey, cards);
  const shownIds = shown.map((c) => c.card);
  if (order.key !== sortKey || order.cards.join() !== shownIds.join()) setOrder({ key: sortKey, cards: shownIds });
  const n = shown.length;

  // When a card leaves (or a drawn card arrives), the others glide to their new places instead of
  // jumping there, so the hand never looks redrawn. Only when the cards themselves changed, in the
  // same deal and at the same size: a resize or a re-render must never set the hand in motion.
  useLayoutEffect(() => {
    const el = handRef.current;
    if (!el) return;
    const prev = layout.current;
    const width = el.clientWidth;
    const els = Array.from(el.querySelectorAll<HTMLElement>(":scope > [data-card]"));
    const cw = els[0]?.offsetWidth ?? 0;
    const changed = els.length !== prev.x.size || els.some((c) => !prev.x.has(c.dataset.card!));
    const glide = changed && prev.deal === dealKey && prev.width === width && prev.cw === cw && motionAllowed();
    const x = new Map<string, number>();
    for (const c of els) {
      const card = c.dataset.card!;
      x.set(card, c.offsetLeft);
      const from = prev.x.get(card);
      if (glide && from !== undefined && Math.abs(from - c.offsetLeft) > 1) {
        c.animate([{ transform: `translateX(${from - c.offsetLeft}px)` }, { transform: "translateX(0)" }], {
          duration: 280,
          easing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
        });
      }
    }
    layout.current = { deal: dealKey, width, cw, x };
  });
  const mid = (n - 1) / 2;
  const spread = Math.min(2.4, 18 / Math.max(n, 1));
  const live = active && Boolean(onPick);
  const armedCard = live && armed && shown.some((c) => c.card === armed && c.playable !== false) ? armed : null;

  function click(card: string, e: MouseEvent<HTMLButtonElement>) {
    if (!onPick) return;
    if (mode === "play" && coarsePointer() && armedCard !== card) {
      setArmed(card);
      return;
    }
    if (mode === "play") rememberCardRect(card, e.currentTarget);
    setArmed(null);
    onPick(card);
  }

  return (
    <div className="phand-wrap" data-mode={mode} data-live={live ? "true" : "false"}>
      <div key={dealKey} ref={handRef} className="phand" role="group" aria-label={label} style={{ "--gaps": Math.max(1, n - 1) } as CSSProperties}>
        {shown.map((c, i) => {
          const off = i - mid;
          const vars = {
            "--fan-r": n > 2 ? `${(off * spread).toFixed(2)}deg` : "0deg",
            "--fan-y": n > 2 ? `${(off * off * Math.min(1.3, 11 / ((n * n) / 4 + 1))).toFixed(2)}px` : "0px",
            "--deal-i": i,
            zIndex: i + 1,
          } as CSSProperties;
          const legal = c.playable !== false;
          return (
            <PlayingCard
              key={c.card}
              card={c.card}
              size={size}
              playable={!live || legal}
              selected={Boolean(c.selected) || armedCard === c.card}
              onClick={live && legal ? (e) => click(c.card, e) : undefined}
              asButton
              animate="deal"
              style={vars}
              face={face?.(c.card)}
              label={labelOf?.(c.card)}
            />
          );
        })}
      </div>
      {armedCard && <p className="phand-hint">{t("table.tapAgain")}</p>}
    </div>
  );
}
