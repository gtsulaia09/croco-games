import { useLayoutEffect, useRef, type ReactNode } from "react";

/** Space kept free under the stage (the page's bottom padding). */
const BOTTOM_GAP = 16;
/** The smallest card scale the fit may use (card tokens also keep their own readable minimum). */
const MIN_FIT = 0.72;
/** Rough share of a board's height that scales with the card size (the rest is bars and text). */
const CARD_SHARE = 0.7;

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
      el.style.setProperty("--stage-h", `max(280px, calc(100dvh - ${top + BOTTOM_GAP + reserve}px${safe}))`);
    };

    const setFit = (value: number) => {
      fit = value;
      el.style.setProperty("--fit", value.toFixed(3));
    };

    const settle = () => {
      if (busy) return;
      busy = true;
      try {
        const vp = `${window.innerWidth}x${window.innerHeight}`;
        if (vp !== viewport) {
          viewport = vp;
          setFit(1);
        }
        place();
        const room = Math.max(280, window.innerHeight - top - BOTTOM_GAP - reserve);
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
    // The board grows (a bid panel, an action bar) or something above the stage moves it.
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    ro?.observe(el);
    ro?.observe(document.body);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", schedule);
      ro?.disconnect();
    };
  }, []);

  return (
    <div ref={ref} className={`gstage ${className}`}>
      {children}
    </div>
  );
}
