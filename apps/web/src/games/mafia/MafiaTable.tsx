/**
 * The Mafia table: an oval of felt with the seats placed around its rim, the viewer at the
 * bottom, the rest clockwise in seat order. Seats are spread by arc length (not by angle), so a
 * wide oval never bunches players at its ends. The middle of the felt is a stage for whatever the
 * phase is about (the speaker, the vote, the night).
 *
 * The seat size follows the space each seat gets, so 5 players sit large around a smaller table
 * and 16 still keep readable names. On a narrow phone with a big table the oval would crowd the
 * names, so the seats become a compact grid above the stage instead ("rail" layout).
 *
 * Presentation only: seats are rendered by the caller.
 */
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

export interface SeatPlacement {
  /** Token (avatar) diameter in px. */
  size: number;
  /** Which half of the table the seat is on: labels of the top half sit closer to the felt. */
  top: boolean;
}

interface Props {
  count: number;
  /** Seat shown at the bottom centre (the viewer), or null for seat 0. */
  anchor: number | null;
  night?: boolean;
  label: string;
  renderSeat(seat: number, place: SeatPlacement): ReactNode;
  children?: ReactNode;
  /** Extra layer on the felt (phase curtain, notices), clipped to its oval. */
  overlay?: ReactNode;
}

/** Widest phone the rail layout may be used on, and how many seats an oval holds there. */
const RAIL_WIDTH = 560;

function railFor(width: number, count: number): boolean {
  if (width >= RAIL_WIDTH) return false;
  if (width < 340) return count > 8;
  return count > 12;
}

/** Points spread evenly by arc length around an ellipse, starting at the bottom and going clockwise on screen. */
function ellipsePoints(n: number, rx: number, ry: number): Array<{ x: number; y: number }> {
  const steps = 720;
  const pts: Array<{ x: number; y: number }> = [];
  const lens: number[] = [0];
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    pts.push({ x: -rx * Math.sin(a), y: ry * Math.cos(a) });
    if (i > 0) lens.push(lens[i - 1]! + Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.y - pts[i - 1]!.y));
  }
  const total = lens[steps]!;
  const out: Array<{ x: number; y: number }> = [];
  let j = 0;
  for (let k = 0; k < n; k++) {
    const want = (k / n) * total;
    while (j < steps && lens[j + 1]! < want) j++;
    const span = lens[j + 1]! - lens[j]! || 1;
    const f = (want - lens[j]!) / span;
    out.push({ x: pts[j]!.x + (pts[j + 1]!.x - pts[j]!.x) * f, y: pts[j]!.y + (pts[j + 1]!.y - pts[j]!.y) * f });
  }
  return out;
}

/** Ramanujan's approximation of an ellipse's perimeter. */
function perimeter(rx: number, ry: number): number {
  const h = ((rx - ry) * (rx - ry)) / ((rx + ry) * (rx + ry));
  return Math.PI * (rx + ry) * (1 + (3 * h) / (10 + Math.sqrt(4 - 3 * h)));
}

export function MafiaTable({ count, anchor, night, label, renderSeat, children, overlay }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      setBox((b) => (b && Math.abs(b.w - r.width) < 1 && Math.abs(b.h - r.height) < 1 ? b : { w: r.width, h: r.height }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const order = Array.from({ length: count }, (_, k) => ((anchor ?? 0) + k) % count);
  const rail = box ? railFor(box.w, count) : false;

  if (rail) {
    return (
      <div ref={ref} className="mf-arena" data-layout="rail" data-night={night ? "true" : undefined}>
        <ol className="mf-rail" aria-label={label}>
          {order.map((seat) => (
            <li key={seat} className="mf-rail-seat">
              {renderSeat(seat, { size: 44, top: false })}
            </li>
          ))}
        </ol>
        <div className="mf-felt mf-felt-flat">
          <div className="mf-stage">{children}</div>
          {overlay}
        </div>
      </div>
    );
  }

  // Oval: seats sit on the rim, so the ellipse leaves half a token (and the name) free at the edges.
  let size = 56;
  let pts: Array<{ x: number; y: number }> = [];
  let feltStyle: CSSProperties = {};
  // A box too small to hold an oval (measured while hidden or mid-layout) keeps the default size.
  if (box && box.w > 160 && box.h > 160) {
    const labelH = 40;
    // A small table is drawn smaller (and its seats larger), so five players never sit around an empty banquet.
    const fill = Math.min(1, Math.max(0.74, 0.5 + count * 0.06));
    const cap = count <= 6 ? 84 : 72;
    const guess = Math.min(76, Math.max(44, box.w / 9));
    const rx0 = (box.w / 2 - guess / 2 - 6) * fill;
    const ry0 = (box.h / 2 - (guess + labelH) / 2 - 4) * fill;
    const gap = perimeter(rx0, ry0) / count;
    size = Math.round(Math.min(cap, Math.max(42, gap * 0.52)));
    const rx = (box.w / 2 - size / 2 - 8) * fill;
    const ry = (box.h / 2 - (size + labelH) / 2 - 2) * Math.max(fill, 0.86);
    pts = ellipsePoints(count, rx, ry);
    const inset = size * 0.18;
    feltStyle = { width: (rx - inset) * 2, height: (ry - inset) * 2, left: box.w / 2 - (rx - inset), top: box.h / 2 - (ry - inset) - labelH / 2 + 8 };
  }

  return (
    <div ref={ref} className="mf-arena" data-layout="oval" data-night={night ? "true" : undefined} style={{ "--tok": `${size}px` } as CSSProperties}>
      <div className="mf-felt" style={feltStyle}>
        <div className="mf-stage">{children}</div>
        {overlay}
      </div>
      <ol className="mf-ring" aria-label={label} data-ready={box && pts.length === count ? "true" : undefined}>
        {box &&
          pts.length === count &&
          order.map((seat, k) => {
            const p = pts[k]!;
            return (
              <li
                key={seat}
                className="mf-ring-seat"
                style={{ left: box.w / 2 + p.x, top: box.h / 2 + p.y - 12 } as CSSProperties}
              >
                {renderSeat(seat, { size, top: p.y < -box.h * 0.12 })}
              </li>
            );
          })}
      </ol>
    </div>
  );
}
