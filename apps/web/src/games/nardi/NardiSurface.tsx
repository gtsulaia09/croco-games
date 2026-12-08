import {
  createContext,
  useContext,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";

/**
 * The nardi / backgammon table shared by every variant: a walnut case with brass hinges, two
 * felt fields with ivory and oxblood points, ivory and ebony checkers, the bar, the bear-off
 * tray and the dice. It is drawn from MY side: my points 24 → 13 along the top (left → right),
 * 12 → 1 along the bottom, my home bottom right.
 *
 * It knows nothing about the rules: the boards give it the position, what may be clicked and
 * the controls. Moves are animated by comparing each position with the one before it, so a
 * checker glides from where it was (local moves, bot and remote moves alike). Animation is
 * transform-only and stops under prefers-reduced-motion.
 */

/* Board geometry (SVG user units) */
export const W = 800;
export const H = 520;
const FR = 22; // walnut frame
const BARW = 44;
const MIDF = 10; // frame strip between the field and the tray
const TRAY = 46;
const PW = (W - FR * 2 - MIDF - TRAY - BARW) / 12;
const X0 = FR;
const BAR_X = X0 + 6 * PW;
const RIGHT_X = BAR_X + BARW;
const TRAY_X = RIGHT_X + 6 * PW + MIDF;
const FIELD_H = H - FR * 2;
const HALF = FIELD_H / 2;
const PL = 196; // point length
const R = PW / 2 - 3; // checker radius
const BAR_R = BARW / 2 - 2;
const SLAB_H = 9;
const SLAB_STEP = 11.2;

/** Places besides the points 1–24. */
export const PLACE_BAR = 25;
export const PLACE_OFF = 0;

/** Centre of the dice on each side (my dice in my right-hand half, the opponent's on the left). */
const DICE_X = { me: RIGHT_X + 3 * PW, opp: X0 + 3 * PW } as const;
/** Same, as a share of the board width (for the HTML controls laid over the board). */
export const DOCK_LEFT = `${(DICE_X.me / W) * 100}%`;

export type Side = "me" | "opp";

/**
 * Upright board (phones in portrait): the whole table is turned a quarter clockwise, so my side
 * runs down the left, the opponent's down the right and both homes are at the bottom.
 */
export const VerticalBoard = createContext(false);

export interface NardiSnapshot {
  /** Index rel − 1: checkers on my point `rel`; positive = mine, negative = the opponent's. */
  points: number[];
  bar: [me: number, opp: number];
  off: [me: number, opp: number];
}

export interface NardiDie {
  value: number;
  used: boolean;
}

export interface NardiSurfaceProps {
  snap: NardiSnapshot;
  /** Changes with every new game: the position jump between games is not animated. */
  epoch: string;
  /**
   * How far along its way a place is for a side's checkers (bigger = further). Used to pair
   * the checkers that left one place with the places they arrived at.
   */
  progress: (side: Side, place: number) => number;
  sources: ReadonlySet<number>;
  targets: ReadonlySet<number>;
  selected: number | null;
  hittable?: ReadonlySet<number>;
  blocked?: ReadonlySet<number>;
  /** Points marked as a head (Long Nardi starting points). */
  heads?: readonly number[];
  showBar: boolean;
  onPlace: (place: number) => void;
  dice: NardiDie[];
  diceSide: Side | null;
  /** Remount key of the dice: a new key rolls them in. */
  diceKey: string;
  /** Doubles: how many moves are left (shown as ×n). */
  diceLeft?: number | null;
  cube?: { value: number; at: "centre" | Side; offered: boolean } | null;
  /** HTML controls laid over my half of the board, around my dice. */
  dock?: { left?: ReactNode; centre?: ReactNode; right?: ReactNode };
  /** HTML laid over the middle of the board (e.g. a cube offer). */
  overlay?: ReactNode;
  /** Glow on the winner's tray when a game ends. */
  winner?: Side | null;
  label: string;
  pointLabel: (rel: number, hit: boolean) => string;
  barLabel: (n: number) => string;
  offLabel: string;
}

/* ------------------------------------------------------------------------------------------
 * Positions
 * ---------------------------------------------------------------------------------------- */

const pointX = (rel: number) => {
  const top = rel >= 13;
  const k = top ? rel - 13 : 12 - rel;
  return { x: X0 + k * PW + (k >= 6 ? BARW : 0), top };
};

/** Up to five checkers are drawn on a point; tall stacks close up so they never reach the middle. */
const stackStep = (count: number) => {
  const shown = Math.min(count, 5);
  return shown <= 1
    ? R * 2
    : Math.min(R * 2, (HALF - R * 2 - 10) / (shown - 1));
};
const stackY = (top: boolean, k: number, count: number) =>
  top
    ? FR + R + 1.5 + k * stackStep(count)
    : H - FR - R - 1.5 - k * stackStep(count);
const barY = (side: Side, k: number) =>
  side === "me"
    ? H / 2 + 30 + BAR_R + k * BAR_R * 1.45
    : H / 2 - 30 - BAR_R - k * BAR_R * 1.45;
const slabY = (side: Side, k: number) =>
  side === "opp"
    ? FR + 7 + k * SLAB_STEP + SLAB_H / 2
    : H - FR - 7 - k * SLAB_STEP - SLAB_H / 2;

type XY = { x: number; y: number };

/** Where the k-th checker (0 = bottom of the stack) of a side stands at a place. */
function placeXY(place: number, side: Side, k: number, count: number): XY {
  if (place === PLACE_BAR)
    return { x: BAR_X + BARW / 2, y: barY(side, Math.min(k, 2)) };
  if (place === PLACE_OFF)
    return { x: TRAY_X + TRAY / 2, y: slabY(side, Math.min(k, 14)) };
  const { x, top } = pointX(place);
  const shown = Math.min(count, 5);
  return { x: x + PW / 2, y: stackY(top, Math.min(k, shown - 1), count) };
}

function own(snap: NardiSnapshot, side: Side, place: number): number {
  const s = side === "me" ? 0 : 1;
  if (place === PLACE_BAR) return snap.bar[s];
  if (place === PLACE_OFF) return snap.off[s];
  const n = snap.points[place - 1] ?? 0;
  return side === "me" ? Math.max(0, n) : Math.max(0, -n);
}

const PLACES = [
  PLACE_BAR,
  ...Array.from({ length: 24 }, (_, i) => 24 - i),
  PLACE_OFF,
];

/** A checker that just arrived: where it came from and when it sets off. */
interface Arrival {
  from: XY;
  delay: number;
}

/**
 * Pairs the checkers that left a place with the places checkers arrived at, per side.
 * Returns, per side and place, the arrivals of the top checkers (last arrival = top).
 */
function diffFlights(
  a: NardiSnapshot,
  b: NardiSnapshot,
  progress: NardiSurfaceProps["progress"],
): Map<string, Arrival[]> {
  const out = new Map<string, Arrival[]>();
  const moves: Array<{ side: Side; to: number; from: XY; order: number }> = [];
  for (const side of ["me", "opp"] as const) {
    const left: Array<{ place: number; xy: XY }> = [];
    const came: number[] = [];
    for (const place of PLACES) {
      const before = own(a, side, place);
      const after = own(b, side, place);
      for (let k = after; k < before; k++)
        left.push({ place, xy: placeXY(place, side, k, before) });
      for (let k = before; k < after; k++) came.push(place);
    }
    if (left.length !== came.length || left.length === 0 || left.length > 8)
      continue;
    left.sort((p, q) => progress(side, p.place) - progress(side, q.place));
    came.sort((p, q) => progress(side, p) - progress(side, q));
    came.forEach((to, i) =>
      moves.push({ side, to, from: left[i]!.xy, order: progress(side, to) }),
    );
  }
  // Hit checkers leave last; my moves and the opponent's play out in path order.
  moves.forEach((m, i) => {
    const key = `${m.side}:${m.to}`;
    const list = out.get(key) ?? [];
    list.push({ from: m.from, delay: Math.min(i, 5) * 90 });
    out.set(key, list);
  });
  return out;
}

const snapKey = (s: NardiSnapshot) =>
  `${s.points.join(",")}|${s.bar.join(",")}|${s.off.join(",")}`;

function useFlights(
  snap: NardiSnapshot,
  epoch: string,
  progress: NardiSurfaceProps["progress"],
) {
  const key = `${epoch}#${snapKey(snap)}`;
  const [st, setSt] = useState(() => ({
    key,
    epoch,
    snap,
    flights: new Map<string, Arrival[]>(),
    gen: 0,
  }));
  if (st.key !== key) {
    const flights =
      st.epoch === epoch
        ? diffFlights(st.snap, snap, progress)
        : new Map<string, Arrival[]>();
    const next = { key, epoch, snap, flights, gen: st.gen + 1 };
    setSt(next);
    return next;
  }
  return st;
}

/* ------------------------------------------------------------------------------------------
 * Pieces
 * ---------------------------------------------------------------------------------------- */

function flightStyle(
  arrival: Arrival | undefined,
  to: XY,
): CSSProperties | undefined {
  if (!arrival) return undefined;
  return {
    "--fx": `${(arrival.from.x - to.x).toFixed(1)}px`,
    "--fy": `${(arrival.from.y - to.y).toFixed(1)}px`,
    "--fd": `${arrival.delay}ms`,
  } as CSSProperties;
}

function Checker({
  cx,
  cy,
  side,
  r = R,
  ring,
  arrival,
}: {
  cx: number;
  cy: number;
  side: Side;
  r?: number;
  ring?: "source" | "selected" | "hit";
  arrival?: Arrival;
}) {
  const mine = side === "me";
  return (
    <g
      className={arrival ? "nd-checker nd-fly" : "nd-checker"}
      style={flightStyle(arrival, { x: cx, y: cy })}
    >
      <ellipse
        cx={cx + 1.5}
        cy={cy + 3.2}
        rx={r}
        ry={r * 0.96}
        fill="rgba(0,0,0,0.42)"
      />
      <circle
        cx={cx}
        cy={cy}
        r={r}
        fill={mine ? "url(#nd-ivory)" : "url(#nd-ebony)"}
        stroke={mine ? "#9c8762" : "#000"}
        strokeWidth={1.1}
      />
      <circle
        cx={cx}
        cy={cy}
        r={r * 0.8}
        fill="none"
        stroke={mine ? "rgba(110,86,52,0.38)" : "rgba(255,255,255,0.13)"}
        strokeWidth={1.4}
      />
      <circle
        cx={cx}
        cy={cy}
        r={r * 0.56}
        fill={mine ? "url(#nd-ivory-dish)" : "url(#nd-ebony-dish)"}
        stroke={mine ? "rgba(110,86,52,0.3)" : "rgba(255,255,255,0.08)"}
        strokeWidth={1}
      />
      <ellipse
        cx={cx - r * 0.3}
        cy={cy - r * 0.42}
        rx={r * 0.42}
        ry={r * 0.18}
        fill={mine ? "rgba(255,255,255,0.55)" : "rgba(255,255,255,0.16)"}
        transform={`rotate(-24 ${cx - r * 0.3} ${cy - r * 0.42})`}
      />
      {ring === "source" && (
        <circle
          className="nd-ring-source"
          cx={cx}
          cy={cy}
          r={r + 2}
          fill="none"
          stroke="#5fd6a3"
          strokeWidth={3}
        />
      )}
      {ring === "selected" && (
        <>
          <circle
            cx={cx}
            cy={cy}
            r={r + 5}
            fill="none"
            stroke="rgba(242,181,68,0.35)"
            strokeWidth={6}
          />
          <circle
            cx={cx}
            cy={cy}
            r={r + 1.5}
            fill="none"
            stroke="#f2b544"
            strokeWidth={3.4}
          />
        </>
      )}
      {ring === "hit" && (
        <circle
          cx={cx}
          cy={cy}
          r={r + 2}
          fill="none"
          stroke="#ff6b6b"
          strokeWidth={3}
          strokeDasharray="6 4"
        />
      )}
    </g>
  );
}

const DIE = 46;
const PIP: Record<number, Array<[number, number]>> = {
  1: [[0.5, 0.5]],
  2: [
    [0.27, 0.27],
    [0.73, 0.73],
  ],
  3: [
    [0.27, 0.27],
    [0.5, 0.5],
    [0.73, 0.73],
  ],
  4: [
    [0.27, 0.27],
    [0.73, 0.27],
    [0.27, 0.73],
    [0.73, 0.73],
  ],
  5: [
    [0.27, 0.27],
    [0.73, 0.27],
    [0.5, 0.5],
    [0.27, 0.73],
    [0.73, 0.73],
  ],
  6: [
    [0.27, 0.25],
    [0.73, 0.25],
    [0.27, 0.5],
    [0.73, 0.5],
    [0.27, 0.75],
    [0.73, 0.75],
  ],
};

/** One die: an ivory cube with drilled pips. */
export function Die({
  value,
  x,
  y,
  used,
  index = 0,
  size = DIE,
}: {
  value: number;
  x: number;
  y: number;
  used?: boolean;
  index?: number;
  size?: number;
}) {
  const tilt = index % 2 ? 7 : -5;
  return (
    <g
      transform={`translate(${x} ${y}) rotate(${tilt})`}
      className="nd-die-wrap"
      data-used={used ? "true" : "false"}
    >
      <g className="nd-die" style={{ "--di": index } as CSSProperties}>
        <rect
          x={-size / 2 + 2}
          y={-size / 2 + 4}
          width={size}
          height={size}
          rx={size * 0.2}
          fill="rgba(0,0,0,0.45)"
        />
        <rect
          x={-size / 2}
          y={-size / 2}
          width={size}
          height={size}
          rx={size * 0.2}
          fill="url(#nd-die)"
          stroke="#b6a37f"
          strokeWidth={1}
        />
        <rect
          x={-size / 2 + 2.5}
          y={-size / 2 + 2.5}
          width={size - 5}
          height={size - 5}
          rx={size * 0.16}
          fill="none"
          stroke="rgba(255,255,255,0.75)"
          strokeWidth={1.2}
        />
        {(PIP[value] ?? []).map(([px, py], i) => (
          <g key={i}>
            <circle
              cx={-size / 2 + px * size}
              cy={-size / 2 + py * size + 0.6}
              r={size * 0.085}
              fill="rgba(255,255,255,0.7)"
            />
            <circle
              cx={-size / 2 + px * size}
              cy={-size / 2 + py * size}
              r={size * 0.085}
              fill={value === 1 ? "#a3241c" : "#1c1714"}
            />
          </g>
        ))}
      </g>
    </g>
  );
}

function Cube({
  value,
  x,
  y,
  offered,
  upright,
}: {
  value: number;
  x: number;
  y: number;
  offered: boolean;
  upright: boolean;
}) {
  const s = 36;
  return (
    <g
      transform={`translate(${x} ${y})${upright ? " rotate(-90)" : ""}`}
      className={offered ? "nd-cube nd-cube-offered" : "nd-cube"}
      aria-hidden="true"
    >
      <rect
        x={-s / 2 + 2}
        y={-s / 2 + 3}
        width={s}
        height={s}
        rx={6}
        fill="rgba(0,0,0,0.5)"
      />
      <rect
        x={-s / 2}
        y={-s / 2}
        width={s}
        height={s}
        rx={6}
        fill="url(#nd-die)"
        stroke="#8a6a22"
        strokeWidth={1.6}
      />
      <text
        x={0}
        y={7}
        textAnchor="middle"
        fontSize={value >= 10 ? 15 : 19}
        fontWeight={900}
        fill="#1a1715"
      >
        {value}
      </text>
    </g>
  );
}

/** Gradients and the wood grain of the table (no SVG filters: cheap on phones). */
function Defs() {
  // A few long, slightly wavy grain lines; the pattern repeats along the frame.
  const grain = Array.from({ length: 14 }, (_, i) => {
    const y = 3 + i * 4.3 + ((i * 7) % 3);
    const a = 1.2 + ((i * 5) % 4) * 0.5;
    return {
      d: `M0 ${y} C 80 ${y - a}, 160 ${y + a}, 240 ${y} S 400 ${y - a}, 480 ${y}`,
      o: 0.05 + ((i * 3) % 5) * 0.025,
      w: 0.6 + ((i * 11) % 3) * 0.45,
    };
  });
  return (
    <defs>
      <linearGradient id="nd-wood" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#6b4426" />
        <stop offset="35%" stopColor="#53321b" />
        <stop offset="65%" stopColor="#603a20" />
        <stop offset="100%" stopColor="#3f2513" />
      </linearGradient>
      <pattern
        id="nd-grain"
        patternUnits="userSpaceOnUse"
        width="480"
        height="64"
      >
        {grain.map((g, i) => (
          <path
            key={i}
            d={g.d}
            fill="none"
            stroke={i % 3 ? "#1d0f06" : "#c08a55"}
            strokeOpacity={g.o}
            strokeWidth={g.w}
          />
        ))}
      </pattern>
      <linearGradient id="nd-bevel" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="rgba(255,226,180,0.28)" />
        <stop offset="12%" stopColor="rgba(255,226,180,0)" />
        <stop offset="88%" stopColor="rgba(0,0,0,0)" />
        <stop offset="100%" stopColor="rgba(0,0,0,0.35)" />
      </linearGradient>
      <radialGradient id="nd-felt" cx="50%" cy="42%" r="78%">
        <stop offset="0%" stopColor="#1d5a40" />
        <stop offset="60%" stopColor="#154532" />
        <stop offset="100%" stopColor="#0c2d20" />
      </radialGradient>
      <linearGradient id="nd-field-shade" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="rgba(0,0,0,0.38)" />
        <stop offset="7%" stopColor="rgba(0,0,0,0)" />
        <stop offset="93%" stopColor="rgba(0,0,0,0)" />
        <stop offset="100%" stopColor="rgba(0,0,0,0.3)" />
      </linearGradient>
      <linearGradient id="nd-pt-ivory" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stopColor="#d9c9a4" />
        <stop offset="50%" stopColor="#f1e6cc" />
        <stop offset="100%" stopColor="#cdbb93" />
      </linearGradient>
      <linearGradient id="nd-pt-red" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stopColor="#6e1c16" />
        <stop offset="50%" stopColor="#9a2d22" />
        <stop offset="100%" stopColor="#64180f" />
      </linearGradient>
      <radialGradient id="nd-ivory" cx="38%" cy="30%" r="75%">
        <stop offset="0%" stopColor="#fffdf6" />
        <stop offset="55%" stopColor="#ece0c6" />
        <stop offset="100%" stopColor="#c7b089" />
      </radialGradient>
      <radialGradient id="nd-ivory-dish" cx="60%" cy="70%" r="80%">
        <stop offset="0%" stopColor="#fbf4e2" />
        <stop offset="100%" stopColor="#dccba6" />
      </radialGradient>
      <radialGradient id="nd-ebony" cx="38%" cy="30%" r="75%">
        <stop offset="0%" stopColor="#5a524c" />
        <stop offset="45%" stopColor="#272220" />
        <stop offset="100%" stopColor="#0a0807" />
      </radialGradient>
      <radialGradient id="nd-ebony-dish" cx="60%" cy="70%" r="80%">
        <stop offset="0%" stopColor="#3a3431" />
        <stop offset="100%" stopColor="#141110" />
      </radialGradient>
      <linearGradient id="nd-die" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#fffdf7" />
        <stop offset="60%" stopColor="#f1e8d4" />
        <stop offset="100%" stopColor="#d9caa8" />
      </linearGradient>
      <linearGradient id="nd-brass" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#f7d98b" />
        <stop offset="45%" stopColor="#c8962f" />
        <stop offset="100%" stopColor="#7c5713" />
      </linearGradient>
      <linearGradient id="nd-tray" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stopColor="#140c06" />
        <stop offset="50%" stopColor="#24160b" />
        <stop offset="100%" stopColor="#140c06" />
      </linearGradient>
    </defs>
  );
}

/** The static case: walnut, felt fields, points and hinges. Drawn once per board. */
function Case({ heads }: { heads?: readonly number[] }) {
  return (
    <g aria-hidden="true">
      <rect x={0} y={0} width={W} height={H} rx={20} fill="url(#nd-wood)" />
      <rect x={0} y={0} width={W} height={H} rx={20} fill="url(#nd-grain)" />
      <rect x={0} y={0} width={W} height={H} rx={20} fill="url(#nd-bevel)" />
      <rect
        x={1.5}
        y={1.5}
        width={W - 3}
        height={H - 3}
        rx={18.5}
        fill="none"
        stroke="rgba(255,222,170,0.22)"
        strokeWidth={1.4}
      />

      {[X0, RIGHT_X].map((x) => (
        <g key={x}>
          <rect
            x={x - 2.5}
            y={FR - 2.5}
            width={6 * PW + 5}
            height={FIELD_H + 5}
            rx={5}
            fill="rgba(0,0,0,0.5)"
          />
          <rect
            x={x}
            y={FR}
            width={6 * PW}
            height={FIELD_H}
            rx={3}
            fill="url(#nd-felt)"
          />
          {Array.from({ length: 6 }, (_, k) => {
            const px = x + k * PW;
            const cx = px + PW / 2;
            const topRed = k % 2 === 0;
            return (
              <g key={k}>
                <polygon
                  points={`${px + 2},${FR} ${px + PW - 2},${FR} ${cx},${FR + PL}`}
                  fill={topRed ? "url(#nd-pt-red)" : "url(#nd-pt-ivory)"}
                />
                <polygon
                  points={`${px + 2},${H - FR} ${px + PW - 2},${H - FR} ${cx},${H - FR - PL}`}
                  fill={topRed ? "url(#nd-pt-ivory)" : "url(#nd-pt-red)"}
                />
              </g>
            );
          })}
          <rect
            x={x}
            y={FR}
            width={6 * PW}
            height={FIELD_H}
            rx={3}
            fill="url(#nd-field-shade)"
          />
          <rect
            x={x - 4.5}
            y={FR - 4.5}
            width={6 * PW + 9}
            height={FIELD_H + 9}
            rx={6}
            fill="none"
            stroke="rgba(233,190,104,0.4)"
            strokeWidth={1}
          />
        </g>
      ))}

      {/* Centre bar: the fold of the case, with two brass hinges */}
      <rect
        x={BAR_X + 3}
        y={FR}
        width={BARW - 6}
        height={FIELD_H}
        rx={4}
        fill="rgba(0,0,0,0.22)"
      />
      <line
        x1={BAR_X + BARW / 2}
        y1={FR}
        x2={BAR_X + BARW / 2}
        y2={H - FR}
        stroke="rgba(0,0,0,0.55)"
        strokeWidth={1.6}
      />
      {[FR + 56, H - FR - 56 - 34].map((y) => (
        <g key={y}>
          <rect
            x={BAR_X + BARW / 2 - 8}
            y={y}
            width={16}
            height={34}
            rx={2.5}
            fill="url(#nd-brass)"
            stroke="#5e420e"
            strokeWidth={0.8}
          />
          <line
            x1={BAR_X + BARW / 2}
            y1={y + 2}
            x2={BAR_X + BARW / 2}
            y2={y + 32}
            stroke="#5e420e"
            strokeWidth={0.8}
          />
          <circle cx={BAR_X + BARW / 2 - 4} cy={y + 6} r={1.3} fill="#5e420e" />
          <circle
            cx={BAR_X + BARW / 2 + 4}
            cy={y + 28}
            r={1.3}
            fill="#5e420e"
          />
        </g>
      ))}

      {/* Bear-off tray */}
      <rect
        x={TRAY_X}
        y={FR}
        width={TRAY}
        height={FIELD_H}
        rx={6}
        fill="url(#nd-tray)"
      />
      <rect
        x={TRAY_X}
        y={FR}
        width={TRAY}
        height={FIELD_H}
        rx={6}
        fill="url(#nd-field-shade)"
      />
      <rect
        x={TRAY_X + 4}
        y={H / 2 - 1.5}
        width={TRAY - 8}
        height={3}
        rx={1.5}
        fill="rgba(233,190,104,0.35)"
      />

      {/* Heads (Long Nardi): a small brass stud on the frame */}
      {heads?.map((rel) => {
        const { x, top } = pointX(rel);
        return (
          <circle
            key={rel}
            cx={x + PW / 2}
            cy={top ? FR / 2 : H - FR / 2}
            r={4}
            fill="url(#nd-brass)"
            stroke="#5e420e"
            strokeWidth={0.8}
          />
        );
      })}
    </g>
  );
}

/* ------------------------------------------------------------------------------------------
 * The board
 * ---------------------------------------------------------------------------------------- */

export function NardiSurface(p: NardiSurfaceProps) {
  const { snap, sources, targets, selected } = p;
  const vertical = useContext(VerticalBoard);
  /** Numbers stay upright on the turned board. */
  const upright = (x: number, y: number) =>
    vertical ? `rotate(-90 ${x} ${y})` : undefined;
  const { flights, gen } = useFlights(snap, p.epoch, p.progress);
  const arrivalsAt = (side: Side, place: number) =>
    flights.get(`${side}:${place}`) ?? [];

  /** Arrivals land on the top of a stack: the last `n` checkers of a place. */
  const arrivalFor = (side: Side, place: number, k: number, total: number) => {
    const list = arrivalsAt(side, place);
    const i = k - (total - list.length);
    return i >= 0 ? list[i] : undefined;
  };

  const renderBar = (side: Side) => {
    const n = side === "me" ? snap.bar[0] : snap.bar[1];
    if (n === 0) return null;
    const mine = side === "me";
    const isSource = mine && sources.has(PLACE_BAR);
    const shown = Math.min(n, 3);
    return (
      <g
        key={`bar-${side}`}
        onClick={mine ? () => p.onPlace(PLACE_BAR) : undefined}
        data-source={isSource || undefined}
        role={isSource ? "button" : undefined}
        aria-label={p.barLabel(n)}
      >
        {Array.from({ length: shown }, (_, k) => {
          const xy = placeXY(PLACE_BAR, side, k, n);
          const top = k === shown - 1;
          const ring =
            top && mine
              ? selected === PLACE_BAR
                ? "selected"
                : isSource
                  ? "source"
                  : undefined
              : undefined;
          const arrival = arrivalFor(side, PLACE_BAR, k + (n - shown), n);
          return (
            <Checker
              key={arrival ? `${k}:${gen}` : k}
              cx={xy.x}
              cy={xy.y}
              side={side}
              r={BAR_R}
              ring={ring}
              arrival={arrival}
            />
          );
        })}
        {n > 1 && (
          <text
            x={BAR_X + BARW / 2}
            y={barY(side, shown - 1) + 5}
            transform={upright(BAR_X + BARW / 2, barY(side, shown - 1))}
            textAnchor="middle"
            className="nd-count"
            fill={mine ? "#2a211c" : "#f1e8d6"}
          >
            {n}
          </text>
        )}
      </g>
    );
  };

  const renderTray = (side: Side) => {
    const n = Math.min(side === "me" ? snap.off[0] : snap.off[1], 15);
    const mine = side === "me";
    return (
      <g
        key={`off-${side}`}
        className={p.winner === side ? "nd-tray-win" : undefined}
      >
        {Array.from({ length: n }, (_, k) => {
          const y = slabY(side, k);
          const arrival = arrivalFor(side, PLACE_OFF, k, n);
          return (
            <g
              key={arrival ? `${k}:${gen}` : k}
              className={arrival ? "nd-fly" : undefined}
              style={flightStyle(arrival, { x: TRAY_X + TRAY / 2, y })}
            >
              <rect
                x={TRAY_X + 5}
                y={y - SLAB_H / 2}
                width={TRAY - 10}
                height={SLAB_H}
                rx={3.5}
                fill={mine ? "url(#nd-ivory)" : "url(#nd-ebony)"}
                stroke={mine ? "#9c8762" : "#000"}
                strokeWidth={0.7}
              />
              <rect
                x={TRAY_X + 8}
                y={y - SLAB_H / 2 + 1.5}
                width={TRAY - 16}
                height={1.6}
                rx={0.8}
                fill={mine ? "rgba(255,255,255,0.6)" : "rgba(255,255,255,0.14)"}
              />
            </g>
          );
        })}
      </g>
    );
  };

  const dice = p.diceSide ? (
    <g key={p.diceKey} className="nd-dice">
      {p.dice.map((d, i) => (
        <Die
          key={i}
          index={i}
          value={d.value}
          used={d.used}
          x={DICE_X[p.diceSide!] - 30 + i * 60}
          y={H / 2}
        />
      ))}
      {p.diceLeft != null && p.diceLeft > 0 && (
        <g
          transform={`translate(${DICE_X[p.diceSide] + 78} ${H / 2})${vertical ? " rotate(-90)" : ""}`}
        >
          <rect x={-17} y={-12} width={34} height={24} rx={12} fill="#f2b544" />
          <text
            x={0}
            y={5.5}
            textAnchor="middle"
            fontSize={14}
            fontWeight={900}
            fill="#1b1405"
          >
            ×{p.diceLeft}
          </text>
        </g>
      )}
    </g>
  ) : null;

  const cube = p.cube ? (
    <Cube
      value={p.cube.value}
      x={BAR_X + BARW / 2}
      y={
        p.cube.at === "centre"
          ? H / 2
          : p.cube.at === "me"
            ? H - FR - 26
            : FR + 26
      }
      offered={p.cube.offered}
      upright={vertical}
    />
  ) : null;
  const offTarget = selected !== null && targets.has(PLACE_OFF);

  return (
    <div className="nd-surface" data-vertical={vertical ? "true" : "false"}>
      <svg
        viewBox={vertical ? `0 0 ${H} ${W}` : `0 0 ${W} ${H}`}
        className="nd-svg"
        role="img"
        aria-label={p.label}
      >
        <Defs />
        <g transform={vertical ? `translate(${H} 0) rotate(90)` : undefined}>
          <Case heads={p.heads} />

          {Array.from({ length: 24 }, (_, i) => i + 1).map((rel) => {
            const { x, top } = pointX(rel);
            const y0 = top ? FR : H - FR;
            const y1 = top ? FR + PL : H - FR - PL;
            const isSource = sources.has(rel);
            const isTarget = selected !== null && targets.has(rel);
            const isSelected = selected === rel;
            const n = snap.points[rel - 1] ?? 0;
            const count = Math.abs(n);
            const side: Side = n > 0 ? "me" : "opp";
            const hit = isTarget && Boolean(p.hittable?.has(rel));
            const cx = x + PW / 2;
            const shown = Math.min(count, 5);
            const landY = stackY(top, Math.min(hit ? 0 : count, 4), count + 1);
            const tri = `${x + 2},${y0} ${x + PW - 2},${y0} ${cx},${y1}`;
            return (
              <g
                key={rel}
                onClick={() => p.onPlace(rel)}
                data-point={rel}
                data-source={isSource || undefined}
                data-target={isTarget || undefined}
                role={isSource || isTarget ? "button" : undefined}
                aria-label={p.pointLabel(rel, hit)}
              >
                <rect
                  x={x}
                  y={top ? FR : H / 2}
                  width={PW}
                  height={HALF}
                  fill="transparent"
                />
                {isTarget && (
                  <polygon
                    points={tri}
                    className="nd-target-glow"
                    fill={
                      hit ? "rgba(255,107,107,0.3)" : "rgba(95,214,163,0.3)"
                    }
                    stroke={hit ? "#ff6b6b" : "#5fd6a3"}
                    strokeWidth={2}
                  />
                )}
                {isSelected && (
                  <polygon
                    points={tri}
                    fill="rgba(242,181,68,0.16)"
                    stroke="#f2b544"
                    strokeWidth={2}
                  />
                )}

                {Array.from({ length: shown }, (_, k) => {
                  const topStone = k === shown - 1;
                  const ring = topStone
                    ? isSelected
                      ? "selected"
                      : isSource
                        ? "source"
                        : hit
                          ? "hit"
                          : undefined
                    : undefined;
                  const arrival = arrivalFor(
                    side,
                    rel,
                    k + (count - shown),
                    count,
                  );
                  return (
                    <Checker
                      key={arrival ? `${k}:${gen}` : k}
                      cx={cx}
                      cy={stackY(top, k, count)}
                      side={side}
                      ring={ring}
                      arrival={arrival}
                    />
                  );
                })}
                {count > 5 && (
                  <text
                    x={cx}
                    y={stackY(top, 4, count) + 6}
                    transform={upright(cx, stackY(top, 4, count))}
                    textAnchor="middle"
                    className="nd-count"
                    fill={side === "me" ? "#2a211c" : "#f1e8d6"}
                  >
                    {count}
                  </text>
                )}
                {isTarget && !hit && (
                  <circle
                    cx={cx}
                    cy={landY}
                    r={R - 2}
                    className="nd-land"
                    fill="rgba(95,214,163,0.22)"
                    stroke="#5fd6a3"
                    strokeWidth={2}
                    strokeDasharray="5 4"
                  />
                )}
                {p.blocked?.has(rel) && (
                  <g aria-hidden="true" className="nd-blocked">
                    <circle
                      cx={cx}
                      cy={y1 + (top ? -16 : 16)}
                      r={10}
                      fill="rgba(20,8,8,0.7)"
                    />
                    <path
                      d={`M${cx - 5} ${y1 + (top ? -21 : 11)} l10 10 M${cx + 5} ${y1 + (top ? -21 : 11)} l-10 10`}
                      stroke="#ff6b6b"
                      strokeWidth={2.6}
                      strokeLinecap="round"
                    />
                  </g>
                )}
              </g>
            );
          })}

          {p.showBar && renderBar("opp")}
          {p.showBar && renderBar("me")}
          {renderTray("opp")}
          {renderTray("me")}

          {offTarget && (
            <g
              onClick={() => p.onPlace(PLACE_OFF)}
              data-point={0}
              data-target
              role="button"
              aria-label={p.offLabel}
            >
              <rect
                x={TRAY_X + 1}
                y={H / 2 + 3}
                width={TRAY - 2}
                height={HALF - 4}
                rx={5}
                className="nd-target-glow"
                fill="rgba(95,214,163,0.3)"
                stroke="#5fd6a3"
                strokeWidth={2.4}
              />
              <path
                d={`M${TRAY_X + TRAY / 2} ${H / 2 + HALF / 2 - 12} v22 m-8 -8 l8 8 l8 -8`}
                fill="none"
                stroke="#ffffff"
                strokeWidth={2.6}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </g>
          )}

          {cube}
          {dice}
        </g>
      </svg>

      {(p.dock?.left || p.dock?.centre || p.dock?.right) && (
        <div
          className="nd-dock"
          style={
            vertical ? { left: "50%", top: DOCK_LEFT } : { left: DOCK_LEFT }
          }
        >
          <span className="nd-dock-side">{p.dock.left}</span>
          <span className="nd-dock-centre">{p.dock.centre}</span>
          <span className="nd-dock-side">{p.dock.right}</span>
        </div>
      )}
      {p.overlay && <div className="nd-overlay">{p.overlay}</div>}
    </div>
  );
}
