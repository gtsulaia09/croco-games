import type { CSSProperties } from "react";
import type { Color } from "@croco/game-engine/games/uno";
import { useT } from "../i18n";
import { PlayingCard, type CardSize } from "./cards";

// Card ids are parsed here without the engine module, so the lobby art never pulls the rules
// (and zod) into its chunk. Same format as the engine: "R7-2", "GS-1", "W4-3", "WS-1" …
const colorOf = (card: string): Color | null => (card[0] === "W" ? null : (card[0] as Color));
const valueOf = (card: string): string => {
  const kind = card.slice(0, card.indexOf("-"));
  return colorOf(card) ? kind.slice(1) : kind;
};

/**
 * Erti card faces, drawn in the platform's own idiom: the ivory card stock of every table, a flat
 * mineral-toned colour plate inside a hairline frame, the salon's diamond emblem in the middle and
 * large Fraunces indices in the corners (readable in an overlapping fan). Wild cards use the ink
 * plate of the card back with a diamond quartered in the four colours.
 */

/** Plate colours: the platform's vermilion, brass, emerald and a matching cobalt. */
export const UNO_HUES: Record<Color, { plate: string; ink: string }> = {
  R: { plate: "#c2463d", ink: "#8c2a23" },
  Y: { plate: "#d29e3a", ink: "#8a6116" },
  G: { plate: "#2e9466", ink: "#1c6043" },
  B: { plate: "#2f6aa8", ink: "#1d4672" },
};
const WILD_PLATE = "#141418";
const IVORY = "#faf7f0";

/** Index text for the corners and the centre. */
function glyphText(v: string): string {
  if (v === "D") return "+2";
  if (v === "W4") return "+4";
  return v;
}

/** Symbol cards: Skip, Reverse, Swap Hands, Shuffle Hands, Customizable (drawn, never typed). */
function Symbol({ v, color, size }: { v: string; color: string; size: number }) {
  const s = size;
  switch (v) {
    case "S":
      return (
        <g fill="none" stroke={color} strokeWidth={s * 0.14} strokeLinecap="round">
          <circle r={s * 0.42} />
          <path d={`M${-s * 0.29} ${s * 0.29}L${s * 0.29} ${-s * 0.29}`} />
        </g>
      );
    case "R":
      return (
        <g fill={color}>
          <path d={`M${-s * 0.46} ${-s * 0.08}L${-s * 0.1} ${-s * 0.42}L${-s * 0.1} ${-s * 0.22}L${s * 0.36} ${-s * 0.22}L${s * 0.36} ${s * 0.06}L${-s * 0.1} ${s * 0.06}L${-s * 0.1} ${s * 0.26}Z`} />
          <path d={`M${s * 0.46} ${s * 0.08}L${s * 0.1} ${s * 0.42}L${s * 0.1} ${s * 0.22}L${-s * 0.36} ${s * 0.22}L${-s * 0.36} ${-s * 0.06}L${s * 0.1} ${-s * 0.06}L${s * 0.1} ${-s * 0.26}Z`} opacity="0.78" />
        </g>
      );
    case "WS":
      return (
        <g fill="none" stroke={color} strokeWidth={s * 0.11} strokeLinecap="round" strokeLinejoin="round">
          <path d={`M${-s * 0.4} ${-s * 0.16}H${s * 0.36}M${s * 0.18} ${-s * 0.34}L${s * 0.38} ${-s * 0.16}L${s * 0.18} ${s * 0.02}`} />
          <path d={`M${s * 0.4} ${s * 0.2}H${-s * 0.36}M${-s * 0.18} ${s * 0.02}L${-s * 0.38} ${s * 0.2}L${-s * 0.18} ${s * 0.38}`} />
        </g>
      );
    case "WH":
      return (
        <g fill="none" stroke={color} strokeWidth={s * 0.11} strokeLinecap="round" strokeLinejoin="round">
          <path d={`M${-s * 0.42} ${-s * 0.24}C${-s * 0.05} ${-s * 0.24} ${s * 0.05} ${s * 0.24} ${s * 0.4} ${s * 0.24}M${s * 0.24} ${s * 0.08}L${s * 0.42} ${s * 0.24}L${s * 0.24} ${s * 0.4}`} />
          <path d={`M${-s * 0.42} ${s * 0.24}C${-s * 0.05} ${s * 0.24} ${s * 0.05} ${-s * 0.24} ${s * 0.4} ${-s * 0.24}M${s * 0.24} ${-s * 0.4}L${s * 0.42} ${-s * 0.24}L${s * 0.24} ${-s * 0.08}`} />
        </g>
      );
    case "WC":
      return <path fill={color} d={`M0 ${-s * 0.44}L${s * 0.12} ${-s * 0.12}L${s * 0.44} 0L${s * 0.12} ${s * 0.12}L0 ${s * 0.44}L${-s * 0.12} ${s * 0.12}L${-s * 0.44} 0L${-s * 0.12} ${-s * 0.12}Z`} />;
    default:
      return null;
  }
}

const SYMBOLS = new Set(["S", "R", "WS", "WH", "WC"]);

/** The diamond quartered in the four colours (wild cards). */
function QuarteredDiamond({ r }: { r: number }) {
  return (
    <g>
      <path d={`M0 ${-r}L${r * 0.78} 0H0Z`} fill={UNO_HUES.R.plate} />
      <path d={`M${r * 0.78} 0L0 ${r}V0Z`} fill={UNO_HUES.Y.plate} />
      <path d={`M0 ${r}L${-r * 0.78} 0H0Z`} fill={UNO_HUES.G.plate} />
      <path d={`M${-r * 0.78} 0L0 ${-r}V0Z`} fill={UNO_HUES.B.plate} />
      <path d={`M0 ${-r}L${r * 0.78} 0L0 ${r}L${-r * 0.78} 0Z`} fill="none" stroke={IVORY} strokeWidth="1.6" />
    </g>
  );
}

/** Corner index: value (or symbol) in ivory on the plate. */
function Corner({ v, wild }: { v: string; wild: boolean }) {
  if (SYMBOLS.has(v)) {
    return (
      <g transform="translate(19 21)">
        <Symbol v={v} color={IVORY} size={20} />
      </g>
    );
  }
  if (v === "W") {
    return (
      <g transform="translate(19 22) scale(0.55)">
        <QuarteredDiamond r={18} />
      </g>
    );
  }
  const text = glyphText(v);
  return (
    <text x={19} y={31} textAnchor="middle" className="er-index" fill={IVORY} {...(text.length > 1 ? { textLength: 24, lengthAdjust: "spacingAndGlyphs" } : {})} data-wild={wild || undefined}>
      {text}
    </text>
  );
}

export function UnoFace({ card }: { card: string }) {
  const color = colorOf(card);
  const v = valueOf(card);
  const wild = color === null;
  const plate = wild ? WILD_PLATE : UNO_HUES[color].plate;
  const ink = wild ? "#1f1f26" : UNO_HUES[color].ink;
  const centreText = SYMBOLS.has(v) || v === "W" ? null : glyphText(v);
  return (
    <svg viewBox="0 0 100 140" className="pc-face er-face" aria-hidden="true" data-color={color ?? "W"}>
      <rect x="6" y="6" width="88" height="128" rx="7" fill={plate} />
      <rect x="9.5" y="9.5" width="81" height="121" rx="5" fill="none" stroke={IVORY} strokeOpacity="0.38" strokeWidth="1" />
      {/* The salon diamond */}
      <g transform="translate(50 70)">
        <path d="M0 -44L34 0L0 44L-34 0Z" fill={wild ? "none" : IVORY} stroke={IVORY} strokeOpacity={wild ? 0.5 : 1} strokeWidth="1.4" />
        {!wild && <path d="M0 -37L28.5 0L0 37L-28.5 0Z" fill="none" stroke={ink} strokeOpacity="0.28" strokeWidth="0.9" />}
        {wild && (v === "W" || v === "W4" ? <QuarteredDiamond r={v === "W" ? 40 : 30} /> : <path d="M0 -40L31 0L0 40L-31 0Z" fill={IVORY} />)}
        {centreText !== null && (
          <text y={v === "W4" ? 1 : 0} dy="0.35em" textAnchor="middle" className="er-glyph" fill={wild ? IVORY : plate} stroke={wild ? WILD_PLATE : "none"} strokeWidth={wild ? 3 : 0} {...(centreText.length > 1 ? { textLength: 46, lengthAdjust: "spacingAndGlyphs" } : {})}>
            {centreText}
          </text>
        )}
        {SYMBOLS.has(v) && <Symbol v={v} color={wild ? WILD_PLATE : plate} size={40} />}
        {(v === "6" || v === "9") && <rect x="-9" y="22" width="18" height="2.6" rx="1.3" fill={plate} />}
      </g>
      <Corner v={v} wild={wild} />
      <g transform="rotate(180 50 70)">
        <Corner v={v} wild={wild} />
      </g>
    </svg>
  );
}

/** Accessible card names: "Red 7", "Blue Skip", "Wild Draw Four" … */
export function useErtiCardName() {
  const t = useT();
  return (card: string) => {
    const color = colorOf(card);
    const v = valueOf(card);
    const value = /^[0-9]$/.test(v) ? v : t(`gx.uno.cards.${v}`);
    return color ? `${t(`gx.uno.colors.${color}`)} ${value}` : value;
  };
}

/** One Erti card, face up (or the platform back). */
export function UnoCard({ card, size = "pile", back, className, style, highlight }: { card?: string; size?: CardSize; back?: boolean; className?: string; style?: CSSProperties; highlight?: "latest" | "winner" | false }) {
  const name = useErtiCardName();
  if (back || !card) return <PlayingCard back size={size} className={className} style={style} />;
  return <PlayingCard card={card} size={size} className={className} style={style} highlight={highlight} face={<UnoFace card={card} />} label={name(card)} />;
}

/** A small colour tile (the active colour, colour choices). */
export function ColorSwatch({ color, size = 16 }: { color: Color | null; size?: number }) {
  return (
    <span
      className="er-swatch"
      data-color={color ?? "W"}
      style={{ width: size, height: size, background: color ? UNO_HUES[color].plate : `conic-gradient(${UNO_HUES.R.plate} 0 25%, ${UNO_HUES.Y.plate} 0 50%, ${UNO_HUES.G.plate} 0 75%, ${UNO_HUES.B.plate} 0)` }}
      aria-hidden="true"
    />
  );
}
