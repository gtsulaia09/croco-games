import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { HandSummary, PokerView } from "@corpo/game-engine/games/poker";
import { fullMotion } from "../ui/pace";
import { finishedHand, inferAction, streetClosed, sweptBets, type SeenAction } from "./motion";
import type { Shape } from "./layout";

/* ---------------------------------------------------------------------------------------------
 * Table animations setting (this device only). "reduced" keeps every update instant; the
 * device's own reduced-motion setting always wins.
 * ------------------------------------------------------------------------------------------- */
export type MotionPref = "full" | "reduced";
const MOTION_KEY = "corpo:poker-motion";

export function storedMotion(): MotionPref {
  try {
    return localStorage.getItem(MOTION_KEY) === "reduced" ? "reduced" : "full";
  } catch {
    return "full";
  }
}

export function saveMotion(pref: MotionPref): void {
  try {
    localStorage.setItem(MOTION_KEY, pref);
  } catch {
    // No storage: the choice lasts for this page only.
  }
}

/* ---------------------------------------------------------------------------------------------
 * Table shape: wide or tall, whichever gives the felt more area in the space the board has.
 * ------------------------------------------------------------------------------------------- */
/**
 * Space the turn bar, the action panel, the drawer and the rail take from the stage height (px).
 * `side`: the panel sits beside the table, so only the turn bar, the drawer and the rail count.
 * Kept in step with the `.pk-rail` widths in poker.css.
 */
export const RESERVE = { wide: 370, tall: 280, side: 140 } as const;
/** Width of the action panel when it sits beside the table, with its gap (px). */
export const SIDE_PANEL = 312;
const ASPECT: Record<Shape, number> = { wide: 1.85, tall: 0.78 };
const MAX_W = 1180;

export interface TableShape {
  shape: Shape;
  /** The panel sits beside the table: short, wide screens, and laptops where that gives a bigger felt. */
  side: boolean;
}

export function pickShape(width: number, height: number): TableShape {
  const fit = (shape: Shape, w: number, reserve: number) => Math.max(0, Math.min(w, MAX_W, (height - reserve) * ASPECT[shape]));
  const area = (shape: Shape, w: number) => w ** 2 / ASPECT[shape];
  if (width >= 640 && height < 600 && width / Math.max(1, height) > 1.5) return { shape: "wide", side: true };
  const wide = fit("wide", width, RESERVE.wide);
  const side = width >= 900 ? fit("wide", width - SIDE_PANEL, RESERVE.side) : 0;
  // A wide screen that is short for its width (most laptops): the felt grows a lot with the panel beside it.
  if (side >= 600 && side > wide * 1.12) return { shape: "wide", side: true };
  const tall = fit("tall", width, RESERVE.tall);
  if (wide < 600) return { shape: "tall", side: false };
  return { shape: area("wide", wide) >= area("tall", tall) ? "wide" : "tall", side: false };
}

export function useTableShape(ref: RefObject<HTMLElement | null>): TableShape {
  const [shape, setShape] = useState<TableShape>({ shape: "wide", side: false });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      const vh = window.visualViewport?.height ?? window.innerHeight;
      // Measured from the top of the page, as the stage height is, so scrolling never changes the shape.
      const next = pickShape(rect.width, vh - Math.max(0, rect.top + window.scrollY) - 16);
      setShape((cur) => (cur.shape === next.shape && cur.side === next.side ? cur : next));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [ref]);
  return shape;
}

/* ---------------------------------------------------------------------------------------------
 * Events between views: last actions, chip flights, the finished hand's result.
 * ------------------------------------------------------------------------------------------- */
export interface Flight {
  id: number;
  kind: "collect" | "award";
  seat: number;
  amount: number;
  delay: number;
}

export interface TableEvents {
  /** The latest action of each seat on this street. */
  actions: Map<number, SeenAction>;
  /** Chips moving to the pot or to a winner. */
  flights: Flight[];
  /** The finished hand, held on the table for a few seconds (or until the next flop). */
  result: HandSummary | null;
  /** Board cards of the result that were never seen live (an all-in run-out). */
  runout: ReadonlySet<string>;
  /** Seats that just went all-in (one short pulse). */
  allInNow: Set<number>;
  /** False on the first view (opening or reconnecting to a table): nothing replays. */
  live: boolean;
}

export const RESULT_HOLD_MS = 4500;
const COLLECT_MS = 420;
const AWARD_MS = 650;
/** Gap between run-out cards (matches the flip delay in poker.css). */
const RUNOUT_STEP_MS = 120;

let flightId = 0;

export function useTableEvents(view: PokerView, motion: boolean): TableEvents {
  const prev = useRef<PokerView | null>(null);
  const [actions, setActions] = useState<Map<number, SeenAction>>(new Map());
  const [flights, setFlights] = useState<Flight[]>([]);
  const [result, setResult] = useState<HandSummary | null>(null);
  const [runout, setRunout] = useState<ReadonlySet<string>>(new Set());
  const [allInNow, setAllInNow] = useState<Set<number>>(new Set());
  const [live, setLive] = useState(false);

  useEffect(() => {
    const before = prev.current;
    prev.current = view;
    if (!before) return;
    if (before === view) return;
    setLive(true);

    const done = finishedHand(before, view);
    const closed = streetClosed(before, view);
    const act = inferAction(before, view);

    // Last-action labels last one street.
    setActions((cur) => {
      if (done || closed || before.handNumber !== view.handNumber) return new Map();
      if (!act) return cur;
      const next = new Map(cur);
      next.set(act.seat, act);
      return next;
    });

    if (act?.kind === "allin") setAllInNow(new Set([act.seat]));
    else if (done) setAllInNow(new Set());

    const fresh = done ? done.board.filter((c) => !before.board.includes(c)) : [];
    if (done) {
      setResult(done.awards.length > 0 ? done : null);
      setRunout(new Set(fresh));
    }

    if (!motion) return;
    const added: Flight[] = [];
    for (const b of sweptBets(before, view)) added.push({ id: ++flightId, kind: "collect", seat: b.seat, amount: b.amount, delay: 0 });
    if (done) {
      const wait = (added.length > 0 ? COLLECT_MS : 0) + fresh.length * RUNOUT_STEP_MS;
      for (const a of done.awards) added.push({ id: ++flightId, kind: "award", seat: a.seat, amount: a.amount, delay: wait + 120 });
    }
    if (added.length === 0) return;
    setFlights((cur) => [...cur, ...added]);
    const ids = new Set(added.map((f) => f.id));
    const life = Math.max(...added.map((f) => f.delay)) + AWARD_MS + 300;
    const timer = setTimeout(() => setFlights((cur) => cur.filter((f) => !ids.has(f.id))), life);
    return () => clearTimeout(timer);
  }, [view, motion]);

  // The result stays for a few seconds, and goes as soon as the next flop is dealt.
  useEffect(() => {
    if (!result) return;
    if (view.board.length >= 3 && view.handNumber !== result.handNumber) {
      setResult(null);
      return;
    }
    const timer = setTimeout(() => setResult(null), RESULT_HOLD_MS);
    return () => clearTimeout(timer);
  }, [result, view.board.length, view.handNumber]);

  useEffect(() => {
    if (allInNow.size === 0) return;
    const timer = setTimeout(() => setAllInNow(new Set()), 1200);
    return () => clearTimeout(timer);
  }, [allInNow]);

  return { actions, flights, result, runout, allInNow, live };
}

/** Motion is on unless the device or the table setting asks for less. */
export function motionAllowed(pref: MotionPref): boolean {
  return pref === "full" && fullMotion();
}

/* ---------------------------------------------------------------------------------------------
 * The acting seat's clock: the share of the turn left, ticking twice a second.
 * ------------------------------------------------------------------------------------------- */
export function useTurnClock(deadline: number | null): { left: number; share: number } | null {
  const [clock, setClock] = useState(() => ({ now: Date.now(), span: { deadline, ms: 1000 } }));
  useEffect(() => {
    if (deadline === null) return;
    const start = Date.now();
    setClock({ now: start, span: { deadline, ms: Math.max(1000, deadline - start) } });
    const id = setInterval(() => setClock((c) => ({ ...c, now: Date.now() })), 500);
    return () => clearInterval(id);
  }, [deadline]);
  if (deadline === null) return null;
  const left = Math.max(0, deadline - clock.now);
  // Until the effect has measured this turn, the turn's length is what is left of it.
  const ms = clock.span.deadline === deadline ? clock.span.ms : Math.max(1000, left);
  return { left, share: Math.min(1, left / ms) };
}
