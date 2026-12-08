import { useLayoutEffect, useRef, type MouseEvent, type ReactNode } from "react";
import { playSound } from "../sound/player";

/** Space kept free under the stage (the page's bottom padding). */
const BOTTOM_GAP = 16;
/** The smallest card scale the fit may use (card tokens also keep their own readable minimum). */
const MIN_FIT = 0.72;
/** Rough share of a board's height that scales with the card size (the rest is bars and text). */
const CARD_SHARE = 0.7;

/**
 * Visible viewport height in CSS pixels. Prefers `visualViewport` (mobile browser chrome) and
 * falls back to `innerHeight`. Used for fit math so it stays aligned with the `--stage-h` dvh
 * budget instead of fighting URL-bar show/hide.
 */
function viewportHeight(): number {
  const vv = typeof window !== "undefined" ? window.visualViewport?.height : undefined;
  if (typeof vv === "number" && vv > 0) return vv;
  return window.innerHeight;
}

/**
 * A soft tap for the board's control buttons (bids, pass, take, roll…). Cards, tiles and checkers
 * are not "btn" buttons: they get their own sound when the move reaches the table.
 */
function tapSound(e: MouseEvent<HTMLDivElement>) {
  const target = e.target instanceof Element ? e.target.closest("button") : null;
  if (target && !target.disabled && (/\bbtn|nd-btn/.test(target.className) || target.dataset["sound"] === "tap")) playSound("tap");
}

/**
 * The area a game board is drawn in.
 *
 * 1. It measures where it starts on the page and publishes the height left in the viewport as
 *    `--stage-h` (a `dvh` expression, so mobile browser bars are respected). Boards size their
 *    table and cards from it, so the hand and the current action fit without page scrolling —
 *    whatever sits above the board (app header, table bar, banners, clocks) is accounted for.
 * 2. A safety net for layouts that are still taller than that: `--fit` (0.72–1) scales the card
 *    size tokens down until the board fits. It only ever shrinks while the viewport keeps its
 *    size (a taller moment such as an open bid panel never makes the cards jump back and forth);
 *    a resize starts again from 1.
 */
export function GameStage({ children, className = "" }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let top = -1;
    let reserve = -1;
    let fit = 1;
    let viewport = "";
    let busy = false;

    /**
     * Extra space kept free under the board for the floating chat button (`--fab-reserve`, set
     * per screen size in CSS; 0 where the button sits beside the board instead).
     */
    const readReserve = () => Math.max(0, Number.parseFloat(getComputedStyle(el).getPropertyValue("--fab-reserve")) || 0);

    const place = () => {
      const next = Math.max(0, Math.round(el.getBoundingClientRect().top + window.scrollY));
      const nextReserve = readReserve();
      if (next === top && nextReserve === reserve) return;
      top = next;
      reserve = nextReserve;
      const safe = reserve > 0 ? " - env(safe-area-inset-bottom, 0px)" : "";
      // Prefer the smaller of dvh and visual viewport so fit never assumes more room than paint.
      el.style.setProperty("--stage-h", `max(280px, calc(min(100dvh, 100svh) - ${top + BOTTOM_GAP + reserve}px${safe}))`);
    };

    const setFit = (value: number) => {
      fit = value;
      el.style.setProperty("--fit", value.toFixed(3));
    };

    const settle = () => {
      if (busy) return;
      busy = true;
      try {
        const vh = viewportHeight();
        const vp = `${window.innerWidth}x${Math.round(vh)}`;
        if (vp !== viewport) {
          viewport = vp;
          setFit(1);
        }
        place();
        const room = Math.max(280, vh - top - BOTTOM_GAP - reserve);
        // A few rounds: each shrink is estimated from the card share of the board's height.
        for (let i = 0; i < 4 && fit > MIN_FIT; i++) {
          const height = el.offsetHeight;
          const over = height - room;
          if (over <= 0 || height === 0) break;
          setFit(Math.max(MIN_FIT, fit * (1 - over / (height * CARD_SHARE))));
        }
      } finally {
        busy = false;
      }
    };

    settle();
    // Later checks run in the next frame (never inside the observer callback itself).
    let frame = 0;
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(settle);
    };
    window.addEventListener("resize", schedule);
    window.addEventListener("orientationchange", schedule);
    window.visualViewport?.addEventListener("resize", schedule);
    window.visualViewport?.addEventListener("scroll", schedule);
    // The board grows (a bid panel, an action bar) or something above the stage moves it.
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    ro?.observe(el);
    ro?.observe(document.body);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("orientationchange", schedule);
      window.visualViewport?.removeEventListener("resize", schedule);
      window.visualViewport?.removeEventListener("scroll", schedule);
      ro?.disconnect();
    };
  }, []);

  return (
    <div ref={ref} className={`gstage ${className}`} onClick={tapSound}>
      {children}
    </div>
  );
}
