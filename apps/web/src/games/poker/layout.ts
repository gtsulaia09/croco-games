/**
 * Table geometry for the poker board (pure, no React, unit tested).
 *
 * The felt has one of two fixed shapes: a wide stadium for desktops and landscape tablets, and a
 * tall one for phones and portrait tablets. Because the aspect ratio is fixed, every position can
 * be given in percent of the felt and every size in `cqw` (percent of the felt's width, the felt
 * is a size container), and the layout below is the whole truth about where things go: the
 * component only copies these numbers into styles.
 *
 * Coordinates: `x` and `w` are percent of the felt's width, `y` and `h` percent of its height,
 * and `x`/`y` are the centre of the box.
 *
 * Seats sit on an ellipse, spaced by equal arc length (not equal angle, which bunches seats at
 * the ends of a wide oval). The bottom of the ellipse is kept for the viewer's own seat, and
 * seat k = 1 … n-1 follows clockwise from it, which is the order of play. Bets and the dealer
 * button are placed by trying positions between each seat and the middle of the table and taking
 * the first one that does not touch anything already placed.
 */

export type Shape = "wide" | "tall";

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SeatSpot {
  /** The seat's area: the name plate and the card row above it. */
  seat: Box;
  /** Where this seat's chips for the current street sit. */
  bet: Box;
  /** Where the dealer button sits when this seat has it. */
  dealer: Box;
}

export interface TableLayout {
  shape: Shape;
  /** Felt width / height. */
  aspect: number;
  /** Pot, community cards and the result line. */
  center: Box;
  /** The pot's own spot (chip flights land here). */
  pot: { x: number; y: number };
  /** Index k = position from the bottom seat (k = 0), clockwise. */
  seats: SeatSpot[];
}

interface Spec {
  aspect: number;
  /** Opponent seat area in cqw. */
  plate: { w: number; h: number };
  ellipse: { cx: number; cy: number; rx: number; ry: number };
  /** Half of the arc around the bottom kept for the viewer's seat, in degrees. */
  gap: number;
  center: { w: number; h: number; y: number };
  /** The viewer's seat: wider with four Omaha cards. */
  hero: { w2: number; w4: number; h: number };
  bet: { w: number; h: number };
  dealer: number;
}

/** Sizes in cqw; kept in step with poker.css, which reads the same numbers from inline styles. */
export const SPECS: Record<Shape, Spec> = {
  wide: {
    aspect: 2.15,
    plate: { w: 13.6, h: 7.6 },
    ellipse: { cx: 50, cy: 49, rx: 42.5, ry: 39 },
    gap: 33,
    center: { w: 33, h: 13.6, y: 44.5 },
    hero: { w2: 15, w4: 19, h: 13.2 },
    bet: { w: 8.4, h: 2.7 },
    dealer: 2.5,
  },
  tall: {
    aspect: 0.8,
    plate: { w: 20, h: 12.6 },
    ellipse: { cx: 50, cy: 45.5, rx: 39.5, ry: 39.5 },
    gap: 40,
    center: { w: 55, h: 20, y: 45.5 },
    hero: { w2: 33, w4: 44, h: 26 },
    bet: { w: 12.5, h: 4.6 },
    dealer: 5,
  },
};

/** The ellipse's angle-to-point map in cqw (real, undistorted units). */
function pointAt(spec: Spec, deg: number) {
  const a = (deg * Math.PI) / 180;
  const { cx, cy, rx, ry } = spec.ellipse;
  return { x: cx + Math.cos(a) * rx, y: (cy + Math.sin(a) * ry) / spec.aspect };
}

/**
 * Angles (degrees, 90 = bottom, increasing clockwise on screen) of `count` points spread by equal
 * arc length over the arc that leaves the bottom gap free.
 */
export function arcAngles(spec: Spec, count: number): number[] {
  if (count <= 0) return [];
  const from = 90 + spec.gap;
  const to = 450 - spec.gap;
  const steps = 720;
  const lengths = [0];
  let prev = pointAt(spec, from);
  for (let i = 1; i <= steps; i++) {
    const p = pointAt(spec, from + ((to - from) * i) / steps);
    lengths.push(lengths[i - 1]! + Math.hypot(p.x - prev.x, p.y - prev.y));
    prev = p;
  }
  const total = lengths[steps]!;
  const out: number[] = [];
  for (let j = 0; j < count; j++) {
    const target = (total * (j + 0.5)) / count;
    let i = 1;
    while (i < steps && lengths[i]! < target) i++;
    const f = (target - lengths[i - 1]!) / (lengths[i]! - lengths[i - 1]! || 1);
    out.push(from + ((to - from) * (i - 1 + f)) / steps);
  }
  return out;
}

const MARGIN = 0.5;

/** A box from a centre (in %) and a size in cqw. */
function box(spec: Spec, x: number, y: number, w: number, hCqw: number): Box {
  return { x, y, w, h: hCqw * spec.aspect };
}

/** Keep a box inside the felt. */
function inside(b: Box): Box {
  return {
    ...b,
    x: Math.min(100 - b.w / 2 - MARGIN, Math.max(b.w / 2 + MARGIN, b.x)),
    y: Math.min(100 - b.h / 2 - MARGIN, Math.max(b.h / 2 + MARGIN, b.y)),
  };
}

/** Overlap area of two boxes in cqw², with `pad` cqw of air kept around each (0 when apart). */
export function overlap(a: Box, b: Box, aspect: number, pad = 0.4): number {
  const dx = Math.min(a.x + a.w / 2, b.x + b.w / 2) - Math.max(a.x - a.w / 2, b.x - b.w / 2) + pad;
  const dy = (Math.min(a.y + a.h / 2, b.y + b.h / 2) - Math.max(a.y - a.h / 2, b.y - b.h / 2)) / aspect + pad;
  return dx > 0 && dy > 0 ? dx * dy : 0;
}

const isInside = (b: Box) => b.x - b.w / 2 >= 0 && b.x + b.w / 2 <= 100 && b.y - b.h / 2 >= 0 && b.y + b.h / 2 <= 100;

/**
 * Picks the first candidate that fits; when none does, the one that overlaps least.
 */
function choose(spec: Spec, candidates: Box[], taken: Box[], owner: Box, seats: Box[]): Box {
  const dist = (a: Box, b: Box) => Math.hypot(a.x - b.x, (a.y - b.y) / spec.aspect);
  let best = candidates[0]!;
  let bestCost = Infinity;
  for (const c of candidates) {
    if (!isInside(c)) continue;
    // A bet or button closer to another seat would read as that seat's.
    const stray = seats.some((s) => s !== owner && dist(c, s) < dist(c, owner)) ? 1000 : 0;
    const cost = stray + taken.reduce((s, t) => s + overlap(c, t, spec.aspect), 0);
    if (cost === 0) return c;
    if (cost < bestCost) {
      best = c;
      bestCost = cost;
    }
  }
  return best;
}

/** Positions along the line from `from` towards `to`, with sideways offsets (cqw). */
function along(spec: Spec, from: Box, to: { x: number; y: number }, w: number, h: number, fractions: number[], offsets: number[]): Box[] {
  const fx = from.x;
  const fy = from.y / spec.aspect;
  const tx = to.x;
  const ty = to.y / spec.aspect;
  const len = Math.hypot(tx - fx, ty - fy) || 1;
  const px = -(ty - fy) / len;
  const py = (tx - fx) / len;
  const out: Box[] = [];
  for (const f of fractions) {
    for (const o of offsets) {
      const x = fx + (tx - fx) * f + px * o;
      const y = (fy + (ty - fy) * f + py * o) * spec.aspect;
      out.push(box(spec, x, y, w, h));
    }
  }
  return out;
}

/**
 * Spots for the dealer button around a seat's edge, nearest the middle of the table first, so
 * the button always reads as belonging to that seat.
 */
function around(spec: Spec, seat: Box, middle: { x: number; y: number }, w: number, h = w): Box[] {
  const hw = seat.w / 2 + w / 2 + 0.5;
  const hh = (seat.h / spec.aspect / 2 + h / 2 + 0.5) * spec.aspect;
  const out: Box[] = [];
  for (const f of [-0.75, -0.4, 0, 0.4, 0.75]) {
    out.push(box(spec, seat.x + f * (seat.w / 2), seat.y - hh, w, h), box(spec, seat.x + f * (seat.w / 2), seat.y + hh, w, h));
    out.push(box(spec, seat.x - hw, seat.y + f * (seat.h / 2), w, h), box(spec, seat.x + hw, seat.y + f * (seat.h / 2), w, h));
  }
  const dist = (b: Box) => Math.hypot(b.x - middle.x, (b.y - middle.y) / spec.aspect);
  return out.sort((a, b) => dist(a) - dist(b));
}

export function tableLayout(n: number, shape: Shape, holeCards = 2): TableLayout {
  const spec = SPECS[shape];
  const heroW = holeCards > 2 ? spec.hero.w4 : spec.hero.w2;
  const heroH = spec.hero.h * spec.aspect;
  const hero = inside({ x: 50, y: 100 - heroH / 2 - MARGIN, w: heroW, h: heroH });
  const center = box(spec, 50, spec.center.y, spec.center.w, spec.center.h);
  const middle = { x: 50, y: spec.center.y };

  const seatBoxes: Box[] = [hero];
  for (const deg of arcAngles(spec, n - 1)) {
    const p = pointAt(spec, deg);
    seatBoxes.push(inside(box(spec, p.x, p.y * spec.aspect, spec.plate.w, spec.plate.h)));
  }

  const taken: Box[] = [center, ...seatBoxes];
  const fractions = [0.4, 0.33, 0.47, 0.27, 0.54, 0.2, 0.61];
  const offsets = [0, 4, -4, 8, -8, 12, -12, 16, -16];
  const heroOffsets = [0, 13, -13, 16, -16, 19, -19, 22, -22];

  const bets = seatBoxes.map((s, k) => {
    const b = choose(spec, along(spec, s, middle, spec.bet.w, spec.bet.h, k === 0 ? [0.42, 0.3, 0.2, 0.12] : fractions, k === 0 ? heroOffsets : offsets).concat(around(spec, s, middle, spec.bet.w, spec.bet.h)), taken, s, seatBoxes);
    taken.push(b);
    return b;
  });
  const dealers = seatBoxes.map((s) => {
    const d = choose(spec, around(spec, s, middle, spec.dealer), taken, s, seatBoxes);
    taken.push(d);
    return d;
  });

  return {
    shape,
    aspect: spec.aspect,
    center,
    pot: { x: 50, y: center.y - center.h / 2 + 2.2 * spec.aspect },
    seats: seatBoxes.map((seat, k) => ({ seat, bet: bets[k]!, dealer: dealers[k]! })),
  };
}

/** Every box of a layout, for the overlap tests. */
export function allBoxes(l: TableLayout): Array<{ name: string; box: Box }> {
  const out = [{ name: "center", box: l.center }];
  l.seats.forEach((s, k) => {
    out.push({ name: `seat${k}`, box: s.seat }, { name: `bet${k}`, box: s.bet }, { name: `dealer${k}`, box: s.dealer });
  });
  return out;
}

/** Offset (cqw) that moves something from point `a` to point `b` on the felt. */
export function cqwOffset(l: TableLayout, a: { x: number; y: number }, b: { x: number; y: number }): { dx: number; dy: number } {
  return { dx: b.x - a.x, dy: (b.y - a.y) / l.aspect };
}

export const ellipseOf = (shape: Shape) => SPECS[shape].ellipse;
