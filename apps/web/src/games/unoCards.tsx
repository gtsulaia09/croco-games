import { useId, type CSSProperties } from "react";
import type { Color } from "@corpo/game-engine/games/uno";
import { useT } from "../i18n";
import { PlayingCard, type CardSize } from "./cards";
import "./unoCards.css";

// Card ids are parsed here without the engine module, so the lobby art never pulls the rules
// (and zod) into its chunk. Same format as the engine: "R7-2", "GS-1", "W4-3", "WS-1" …
const colorOf = (card: string): Color | null => (card[0] === "W" ? null : (card[0] as Color));
const valueOf = (card: string): string => {
  const kind = card.slice(0, card.indexOf("-"));
  return colorOf(card) ? kind.slice(1) : kind;
};

/**
 * Uno card faces in the familiar shedding-card look: bright flat colour fields inside a white
 * border, a big white tilted badge in the middle carrying a heavy outlined numeral, small white
 * outlined indices in the corners, and black wild cards with a badge split into the four colours.
 */

/** Field colours (bright, flat) and a darker ink for outlines/shadows. */
export const UNO_HUES: Record<Color, { plate: string; ink: string }> = {
  R: { plate: "#e3262e", ink: "#8f1219" },
  Y: { plate: "#f5c518", ink: "#9a7600" },
  G: { plate: "#3aa548", ink: "#1d6b29" },
  B: { plate: "#1f6fd1", ink: "#0f3f80" },
};
const WILD_PLATE = "#121214";
const WHITE = "#ffffff";
const OUTLINE = "#121214";

/** Index text for the corners and the centre. */
function glyphText(v: string): string {
  if (v === "D") return "+2";
  if (v === "W4") return "+4";
  return v;
}

/** Symbol cards: Skip, Reverse, Swap Hands, Shuffle Hands, Customizable (drawn, never typed). */
function Symbol({ v, color, size, outline }: { v: string; color: string; size: number; outline?: string }) {
  const s = size;
  const shape = (() => {
    switch (v) {
      case "S":
        return (
          <g fill="none" strokeLinecap="round">
            <circle r={s * 0.38} />
            <path d={`M${-s * 0.26} ${s * 0.26}L${s * 0.26} ${-s * 0.26}`} />
          </g>
        );
      case "R":
        // Two bent arrows pointing opposite ways, kept apart so each reads on its own
        return (
          <g strokeLinejoin="round" transform="rotate(-20)">
            <path d={`M${-0.42 * s} ${-0.05 * s}L${-0.42 * s} ${-0.31 * s}L${0.1 * s} ${-0.31 * s}L${0.1 * s} ${-0.42 * s}L${0.45 * s} ${-0.225 * s}L${0.1 * s} ${-0.03 * s}L${0.1 * s} ${-0.14 * s}L${-0.25 * s} ${-0.14 * s}L${-0.25 * s} ${-0.05 * s}Z`} />
            <path d={`M${0.42 * s} ${0.05 * s}L${0.42 * s} ${0.31 * s}L${-0.1 * s} ${0.31 * s}L${-0.1 * s} ${0.42 * s}L${-0.45 * s} ${0.225 * s}L${-0.1 * s} ${0.03 * s}L${-0.1 * s} ${0.14 * s}L${0.25 * s} ${0.14 * s}L${0.25 * s} ${0.05 * s}Z`} />
          </g>
        );
      case "WS":
        return (
          <g fill="none" strokeLinecap="round" strokeLinejoin="round">
            <path d={`M${-s * 0.4} ${-s * 0.16}H${s * 0.36}M${s * 0.18} ${-s * 0.34}L${s * 0.38} ${-s * 0.16}L${s * 0.18} ${s * 0.02}`} />
            <path d={`M${s * 0.4} ${s * 0.2}H${-s * 0.36}M${-s * 0.18} ${s * 0.02}L${-s * 0.38} ${s * 0.2}L${-s * 0.18} ${s * 0.38}`} />
          </g>
        );
      case "WH":
        return (
          <g fill="none" strokeLinecap="round" strokeLinejoin="round">
            <path d={`M${-s * 0.42} ${-s * 0.24}C${-s * 0.05} ${-s * 0.24} ${s * 0.05} ${s * 0.24} ${s * 0.4} ${s * 0.24}M${s * 0.24} ${s * 0.08}L${s * 0.42} ${s * 0.24}L${s * 0.24} ${s * 0.4}`} />
            <path d={`M${-s * 0.42} ${s * 0.24}C${-s * 0.05} ${s * 0.24} ${s * 0.05} ${-s * 0.24} ${s * 0.4} ${-s * 0.24}M${s * 0.24} ${-s * 0.4}L${s * 0.42} ${-s * 0.24}L${s * 0.24} ${-s * 0.08}`} />
          </g>
        );
      case "WC":
        return <path strokeLinejoin="round" d={`M0 ${-s * 0.44}L${s * 0.12} ${-s * 0.12}L${s * 0.44} 0L${s * 0.12} ${s * 0.12}L0 ${s * 0.44}L${-s * 0.12} ${s * 0.12}L${-s * 0.44} 0L${-s * 0.12} ${-s * 0.12}Z`} />;
      default:
        return null;
    }
  })();
  const filled = v === "R" || v === "WC";
  const line = s * (v === "S" ? 0.13 : 0.11);
  return (
    <g>
      {outline && (
        <g fill={filled ? outline : "none"} stroke={outline} strokeWidth={filled ? s * 0.1 : line + s * 0.1}>
          {shape}
        </g>
      )}
      <g fill={filled ? color : "none"} stroke={filled ? "none" : color} strokeWidth={line}>
        {shape}
      </g>
    </g>
  );
}

const SYMBOLS = new Set(["S", "R", "WS", "WH", "WC"]);

/** The centre badge: a rounded rhombus tilted like a dealt card. */
const BADGE = "M0 -46C4 -46 6 -44 8.5 -40.5L30.5 -6C33 -2.5 33 2.5 30.5 6L8.5 40.5C6 44 4 46 0 46C-4 46 -6 44 -8.5 40.5L-30.5 6C-33 2.5 -33 -2.5 -30.5 -6L-8.5 -40.5C-6 -44 -4 -46 0 -46Z";

/** The badge split into the four colours (wild cards and the back). */
function QuarteredBadge({ scale = 1, stroke = WHITE }: { scale?: number; stroke?: string }) {
  const id = useId();
  return (
    <g transform={`scale(${scale})`}>
      <defs>
        <clipPath id={id}>
          <path d={BADGE} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id})`}>
        <rect x={-40} y={-50} width={40} height={50} fill={UNO_HUES.R.plate} />
        <rect x={0} y={-50} width={40} height={50} fill={UNO_HUES.B.plate} />
        <rect x={0} y={0} width={40} height={50} fill={UNO_HUES.G.plate} />
        <rect x={-40} y={0} width={40} height={50} fill={UNO_HUES.Y.plate} />
      </g>
      <path d={BADGE} fill="none" stroke={stroke} strokeWidth={3 / scale} />
    </g>
  );
}

/** Corner index: value (or symbol) in white with a dark outline. */
function Corner({ v }: { v: string }) {
  if (SYMBOLS.has(v)) {
    return (
      <g transform="translate(17 19)">
        <Symbol v={v} color={WHITE} size={17} outline={OUTLINE} />
      </g>
    );
  }
  if (v === "W") {
    return (
      <g transform="translate(17 20) rotate(28)">
        <QuarteredBadge scale={0.24} />
      </g>
    );
  }
  const text = glyphText(v);
  return (
    <text x={17} y={26.5} textAnchor="middle" className="er-index" fill={WHITE} stroke={OUTLINE} strokeWidth={2.2} {...(text.length > 1 ? { textLength: 19, lengthAdjust: "spacingAndGlyphs" } : {})}>
      {text}
    </text>
  );
}

export function UnoFace({ card }: { card: string }) {
  const color = colorOf(card);
  const v = valueOf(card);
  const wild = color === null;
  const plate = wild ? WILD_PLATE : UNO_HUES[color].plate;
  const centreText = SYMBOLS.has(v) || v === "W" ? null : glyphText(v);
  return (
    <svg viewBox="0 0 100 140" className="pc-face er-face" aria-hidden="true" data-color={color ?? "W"}>
      <rect x="6" y="6" width="88" height="128" rx="8" fill={plate} />
      <g transform="translate(50 70) rotate(28)">
        {wild && (v === "W" || v === "W4") ? <QuarteredBadge /> : <path d={BADGE} fill={WHITE} />}
      </g>
      <g transform="translate(50 70)">
        {centreText !== null && (
          <text dy="0.36em" textAnchor="middle" className="er-glyph" fill={wild ? WHITE : plate} stroke={OUTLINE} strokeWidth={4} {...(centreText.length > 1 ? { textLength: 50, lengthAdjust: "spacingAndGlyphs" } : {})}>
            {centreText}
          </text>
        )}
        {SYMBOLS.has(v) && <Symbol v={v} color={wild ? WILD_PLATE : plate} size={44} outline={wild ? undefined : OUTLINE} />}
        {(v === "6" || v === "9") && <rect x="-9" y="22" width="18" height="3.2" rx="1.6" fill={plate} stroke={OUTLINE} strokeWidth="1" />}
      </g>
      <Corner v={v} />
      <g transform="rotate(180 50 70)">
        <Corner v={v} />
      </g>
    </svg>
  );
}

/** Uno card back: black field, white border, the four-colour badge and the game name (Uno). */
export function UnoBack() {
  return (
    <svg viewBox="0 0 100 140" className="pc-face er-face" aria-hidden="true">
      <rect x="6" y="6" width="88" height="128" rx="8" fill={WILD_PLATE} />
      <g transform="translate(50 70) rotate(28)">
        <QuarteredBadge scale={0.95} />
      </g>
      <text x="50" y="70" dy="0.36em" textAnchor="middle" className="er-back-name" fill={WHITE} stroke={OUTLINE} strokeWidth={2} transform="rotate(-16 50 70)">
        UNO
      </text>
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
  if (back || !card) return <PlayingCard back size={size} className={className} style={style} backFace={<UnoBack />} />;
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
