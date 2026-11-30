import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent, type ReactNode, type RefObject } from "react";
import type { DurakPair, DurakSummary } from "@croco/game-engine/games/durak";
import { useT } from "../i18n";
import { SuitIcon } from "../components/ui";
import { PlayingCard } from "./cards";
import { isRedSuit, tiltFor } from "./common";
import { flyIn, motionAllowed, seatRect, sweepTo } from "./ui/motion";

// ───────────────────────────── stock and discard ─────────────────────────────

/** The stock: face-down deck with the trump card turned crosswise underneath (drawn last). */
export function DurakStock({ count, trumpCard, trumpInStock, trump }: { count: number; trumpCard: string; trumpInStock: boolean; trump: string }) {
  const t = useT();
  return (
    <div className="dk-stock" title={t("game.stock", { n: count })} aria-label={t("game.stock", { n: count })}>
      <div className="dk-stock-cards">
        {trumpInStock ? (
          <span className="dk-stock-trump" title={t("gx.durak.trumpUnder")}>
            <PlayingCard card={trumpCard} size="pile" />
          </span>
        ) : (
          <span className="dk-stock-suit" data-red={isRedSuit(trump) ? "true" : "false"} title={t("gx.durak.trumpRevealed")}>
            <SuitIcon suit={trump} size={26} />
          </span>
        )}
        {count > 1 && (
          <span className="dk-stock-deck">
            <PlayingCard back size="pile" />
          </span>
        )}
      </div>
      <span className="dk-pile-count">
        <b>{count}</b> {t("table.deck")}
      </span>
    </div>
  );
}

/** Beaten cards: a face-down heap with its size (the cards themselves are public). */
export function DurakDiscard({ count }: { count: number }) {
  const t = useT();
  const shown = Math.min(4, count);
  return (
    <div className="dk-discard" data-dk-discard="" title={t("gx.durak.discardTitle", { n: count })} aria-label={t("gx.durak.discardTitle", { n: count })}>
      <div className="dk-discard-cards">
        {shown === 0 && <span className="pc-slot" data-size="mini" />}
        {Array.from({ length: shown }, (_, i) => (
          <span key={i} className="dk-discard-card" style={{ "--r": `${(i * 37) % 23 - 11}deg` } as CSSProperties}>
            <PlayingCard back size="mini" />
          </span>
        ))}
      </div>
      <span className="dk-pile-count">
        <b>{count}</b> {t("gx.durak.discard")}
      </span>
    </div>
  );
}

// ───────────────────────────── battlefield ─────────────────────────────

/** A card that has just landed on the felt flies in from the hand (own card) or from its seat. */
function FlyCard({ card, from, scope, className, animate }: { card: string; from: number; scope: RefObject<HTMLElement | null>; className: string; animate: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (animate) flyIn(ref.current, card, seatRect(scope.current, from));
    // Only when the card first appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <span ref={ref} className={className} data-field-card={card} style={{ "--tilt": tiltFor(card, 4) } as CSSProperties}>
      <PlayingCard card={card} size="trick" />
    </span>
  );
}

/** One attack card with the card covering it laid across it. */
export function FieldPair({
  pair,
  defender,
  scope,
  target,
  dim,
  animate,
  onPick,
  label,
}: {
  pair: DurakPair;
  defender: number;
  scope: RefObject<HTMLElement | null>;
  /** The selected hand card can cover this one. */
  target: boolean;
  dim: boolean;
  animate: boolean;
  onPick?: () => void;
  label: string;
}) {
  const inner = (
    <>
      <FlyCard card={pair.attack} from={pair.by} scope={scope} className="dk-attack" animate={animate} />
      {pair.defense && <FlyCard card={pair.defense} from={defender} scope={scope} className="dk-defense" animate={animate} />}
    </>
  );
  const common = {
    className: "dk-pair",
    "data-covered": pair.defense ? "true" : "false",
    "data-target": target ? "true" : "false",
    "data-dim": dim ? "true" : "false",
    "data-drop": pair.defense ? undefined : "attack",
    "data-attack": pair.attack,
  };
  if (onPick) {
    return (
      <button type="button" {...common} onClick={onPick} aria-label={label}>
        {inner}
      </button>
    );
  }
  return <div {...common}>{inner}</div>;
}

/** The cards of a finished battle, swept to the taker's seat or the discard pile, then gone. */
export function BattleExit({ cards, to, scope, onDone }: { cards: string[]; to: number | "discard"; scope: RefObject<HTMLElement | null>; onDone(): void }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const els = Array.from(ref.current?.querySelectorAll<HTMLElement>(".dk-exit-card") ?? []);
    const target = to === "discard" ? scope.current?.querySelector("[data-dk-discard]")?.getBoundingClientRect() : seatRect(scope.current, to);
    if (!motionAllowed() || !target) {
      onDone();
      return;
    }
    sweepTo(els, target, 520);
    const id = setTimeout(onDone, 640);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div ref={ref} className="dk-exit" aria-hidden="true">
      {cards.map((c) => (
        <span key={c} className="dk-exit-card">
          <PlayingCard card={c} size="trick" />
        </span>
      ))}
    </div>
  );
}

// ───────────────────────────── drag and drop ─────────────────────────────

export type DropTarget = { kind: "attack"; card: string } | { kind: "field" };

interface Press {
  card: string;
  x: number;
  y: number;
  touch: boolean;
  dragging: boolean;
  width: number;
}

/**
 * Drag a hand card onto an attack card (cover) or onto the battlefield (attack / throw in /
 * transfer). Pointer events, so it works with a mouse and on touch screens; on touch only an
 * upward drag starts it, so the hand still scrolls sideways. A tap still works as a click.
 */
export function useCardDrag(enabled: boolean, canDrag: (card: string) => boolean, onDrop: (card: string, target: DropTarget) => void) {
  const press = useRef<Press | null>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const suppressClick = useRef(false);
  const [ghost, setGhost] = useState<{ card: string; width: number } | null>(null);
  const [pressing, setPressing] = useState(false);
  const live = useRef({ canDrag, onDrop });
  useLayoutEffect(() => {
    live.current = { canDrag, onDrop };
  });

  const dropAt = (x: number, y: number): { el: Element | null; target: DropTarget | null } => {
    const el = typeof document !== "undefined" ? document.elementFromPoint(x, y) : null;
    const slot = el?.closest<HTMLElement>("[data-drop]") ?? null;
    if (!slot) return { el: null, target: null };
    if (slot.dataset.drop === "attack" && slot.dataset.attack) return { el: slot, target: { kind: "attack", card: slot.dataset.attack } };
    return { el: slot, target: { kind: "field" } };
  };

  const end = useCallback(() => {
    press.current = null;
    setGhost(null);
    setPressing(false);
    document.querySelectorAll("[data-drop-over]").forEach((n) => n.removeAttribute("data-drop-over"));
  }, []);

  useEffect(() => {
    if (!pressing) return;
    const move = (e: globalThis.PointerEvent) => {
      const p = press.current;
      if (!p) return;
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      if (!p.dragging) {
        const start = p.touch ? dy < -14 && Math.abs(dy) > Math.abs(dx) : Math.hypot(dx, dy) > 8;
        if (!start) {
          if (p.touch && Math.abs(dx) > 14) press.current = null; // a sideways scroll of the hand
          return;
        }
        p.dragging = true;
        setGhost({ card: p.card, width: p.width });
      }
      e.preventDefault();
      const g = ghostRef.current;
      if (g) g.style.transform = `translate(${e.clientX - p.width / 2}px, ${e.clientY - p.width * 0.7}px) rotate(-4deg)`;
      document.querySelectorAll("[data-drop-over]").forEach((n) => n.removeAttribute("data-drop-over"));
      dropAt(e.clientX, e.clientY).el?.setAttribute("data-drop-over", "true");
    };
    const up = (e: globalThis.PointerEvent) => {
      const p = press.current;
      if (p?.dragging) {
        suppressClick.current = true;
        setTimeout(() => (suppressClick.current = false), 0);
        const { target } = dropAt(e.clientX, e.clientY);
        if (target) live.current.onDrop(p.card, target);
      }
      end();
    };
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", end);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", end);
    };
  }, [pressing, end]);

  const onPointerDown = (e: PointerEvent<HTMLElement>) => {
    if (!enabled || e.button > 0) return;
    const el = (e.target as Element).closest<HTMLElement>("[data-card]");
    const card = el?.dataset.card;
    if (!el || !card || (el as HTMLButtonElement).disabled || !live.current.canDrag(card)) return;
    press.current = { card, x: e.clientX, y: e.clientY, touch: e.pointerType === "touch", dragging: false, width: el.getBoundingClientRect().width };
    setPressing(true); // attach the window listeners
  };
  const onClickCapture = (e: MouseEvent<HTMLElement>) => {
    if (suppressClick.current) {
      e.stopPropagation();
      e.preventDefault();
      suppressClick.current = false;
    }
  };
  const layer: ReactNode = ghost ? (
    <div ref={ghostRef} className="dk-ghost" style={{ width: ghost.width }} aria-hidden="true">
      <PlayingCard card={ghost.card} size="hand" style={{ "--cw": `${ghost.width}px` } as CSSProperties} />
    </div>
  ) : null;
  return { onPointerDown, onClickCapture, layer, dragging: ghost !== null };
}

// ───────────────────────────── results ─────────────────────────────

export function formatDuration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const two = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${two(m)}:${two(sec)}` : `${m}:${two(sec)}`;
}

/** End of the game: finishing order, the durak (or a draw), cards left, battles and duration. */
export function DurakSummaryPanel({ summary, players, name, mySeat }: { summary: DurakSummary; players: number; name(seat: number): string; mySeat: number | null }) {
  const t = useT();
  const rows: Array<{ seat: number; place: number }> = [];
  let place = 1;
  for (const group of summary.finished) {
    for (const seat of group) rows.push({ seat, place: summary.draw ? 1 : place });
    place += group.length;
  }
  if (summary.durak !== null) rows.push({ seat: summary.durak, place });
  for (let s = 0; s < players; s++) if (!rows.some((r) => r.seat === s)) rows.push({ seat: s, place: summary.draw ? 1 : place });
  return (
    <div className="dk-summary">
      <p className="dk-summary-verdict" data-tone={summary.draw ? "draw" : summary.durak === mySeat ? "lost" : "won"}>
        {summary.draw ? t("gx.durak.draw") : summary.durak === mySeat ? t("gx.durak.youDurak") : t("gx.durak.durakIs", { name: name(summary.durak!) })}
      </p>
      <table>
        <thead>
          <tr>
            <th>{t("game.placement")}</th>
            <th>{t("leaderboard.player")}</th>
            <th>{t("gx.durak.cardsLeft")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.seat} data-durak={r.seat === summary.durak ? "true" : "false"} data-you={r.seat === mySeat ? "true" : "false"}>
              <td>#{r.place}</td>
              <td className="truncate">{name(r.seat)}</td>
              <td>{summary.finalCounts[r.seat] ?? 0}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {summary.durakCards.length > 0 && (
        <div className="dk-summary-cards" aria-label={t("gx.durak.durakCards")}>
          <span>{t("gx.durak.durakCards")}</span>
          <div>
            {summary.durakCards.map((c) => (
              <PlayingCard key={c} card={c} size="mini" />
            ))}
          </div>
        </div>
      )}
      <p className="dk-summary-facts">
        <span>{t("gx.durak.battlesPlayed", { n: summary.battles })}</span>
        <span>{t("gx.durak.duration", { time: formatDuration(summary.finishedAt - summary.startedAt) })}</span>
      </p>
    </div>
  );
}
