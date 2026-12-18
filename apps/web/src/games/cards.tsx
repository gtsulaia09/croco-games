import { useId, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { cardLabel } from "../components/ui";
import "./cards.css";

/**
 * Playing cards drawn as one small SVG per card (no images): the classic Anglo-American deck —
 * white stock, red and black suits, compact double-ended corner indices, real pip layouts for
 * 2–10, framed double-headed court figures in the traditional yellow / red / blue / black palette,
 * engraved-style jokers and a red lattice back with a diamond medallion.
 * Sizes are CSS variables, so one card scales everywhere without changing its 5:7 ratio.
 */

/**
 * Legacy sizes (xs–lg) are fixed steps used by the boards that are not part of the redesign.
 * The redesigned tables use role sizes that follow the board width:
 * mini (badges), pile (table stacks, stock), trick (cards on the felt), hand (your hand).
 */
export type CardSize = "xs" | "sm" | "md" | "lg" | "mini" | "pile" | "trick" | "hand";

/** Suit outlines in a 24×24 box (same shapes as the rest of the UI). */
export const SUIT_PATH: Record<string, string> = {
  S: "M12 2C12 2 3.8 10 3.8 14.4C3.8 17.1 5.9 19 8.5 19C10 19 11.1 18.3 11.9 17.2C11.7 18.8 10.9 20.3 9.4 21.6H14.6C13.1 20.3 12.3 18.8 12.1 17.2C12.9 18.3 14 19 15.5 19C18.1 19 20.2 17.1 20.2 14.4C20.2 10 12 2 12 2Z",
  H: "M12 21.5C12 21.5 3.2 15.3 3.2 9.1C3.2 5.9 5.7 3.5 8.7 3.5C10.5 3.5 11.4 4.5 12 5.7C12.6 4.5 13.5 3.5 15.3 3.5C18.3 3.5 20.8 5.9 20.8 9.1C20.8 15.3 12 21.5 12 21.5Z",
  D: "M12 1.6L20.2 12L12 22.4L3.8 12L12 1.6Z",
  C: "M12 3.1A4.3 4.3 0 0 1 15.9 9.2A4.3 4.3 0 1 1 13.1 16C13.3 18.2 14 20 15.2 21.6H8.8C10 20 10.7 18.2 10.9 16A4.3 4.3 0 1 1 8.1 9.2A4.3 4.3 0 0 1 12 3.1Z",
};

/** Classic two-colour deck: hearts and diamonds red, spades and clubs black. */
const RED = "#c8202c";
const BLACK = "#16161a";
/** Traditional court palette. */
const YELLOW = "#f2c12e";
const BLUE = "#23479c";
const SKIN = "#fde6cf";
const WHITE = "#ffffff";
const LINE = 0.6;
const RANK_TEXT: Record<string, string> = { T: "10" };

function isRedSuit(suit: string): boolean {
  return suit === "H" || suit === "D";
}

/**
 * Suit ink as a CSS variable with the two-colour default as fallback, so <html data-deck="four">
 * can turn diamonds blue and clubs green (cards.css) without re-rendering any card.
 */
function suitInk(suit: string): string {
  return `var(--ink-${suit}, ${isRedSuit(suit) ? RED : BLACK})`;
}

// Pip columns sit a little inside the corner indices, which are drawn large so the rank and the
// suit stay readable on the narrow strip of each card that shows in an overlapping hand.
const L = 35;
const C = 50;
const R = 65;
const TOP = 25;
const BOT = 115;
const MID = 70;
const Q1 = TOP + (BOT - TOP) / 3;
const Q2 = TOP + ((BOT - TOP) * 2) / 3;
/** Real pip positions: [x, y, upside-down]. */
const PIPS: Record<string, Array<[number, number, boolean?]>> = {
  "2": [[C, TOP], [C, BOT, true]],
  "3": [[C, TOP], [C, MID], [C, BOT, true]],
  "4": [[L, TOP], [R, TOP], [L, BOT, true], [R, BOT, true]],
  "5": [[L, TOP], [R, TOP], [C, MID], [L, BOT, true], [R, BOT, true]],
  "6": [[L, TOP], [R, TOP], [L, MID], [R, MID], [L, BOT, true], [R, BOT, true]],
  "7": [[L, TOP], [R, TOP], [C, (TOP + MID) / 2], [L, MID], [R, MID], [L, BOT, true], [R, BOT, true]],
  "8": [[L, TOP], [R, TOP], [C, (TOP + MID) / 2], [L, MID], [R, MID], [C, (MID + BOT) / 2, true], [L, BOT, true], [R, BOT, true]],
  "9": [[L, TOP], [R, TOP], [L, Q1], [R, Q1], [C, MID], [L, Q2, true], [R, Q2, true], [L, BOT, true], [R, BOT, true]],
  T: [[L, TOP], [R, TOP], [C, (TOP + Q1) / 2], [L, Q1], [R, Q1], [L, Q2, true], [R, Q2, true], [C, (Q2 + BOT) / 2, true], [L, BOT, true], [R, BOT, true]],
};

function Pip({ suit, x, y, size, flip, fill, stroke }: { suit: string; x: number; y: number; size: number; flip?: boolean; fill?: string; stroke?: string }) {
  const s = size / 24;
  const t = `translate(${x - size / 2} ${y - size / 2}) scale(${s})`;
  return <path d={SUIT_PATH[suit]} transform={flip ? `rotate(180 ${x} ${y}) ${t}` : t} fill={fill} stroke={stroke} strokeWidth={stroke ? LINE / s : undefined} />;
}

/**
 * Corner index: rank over its suit, both large. In a fanned hand only the left edge of each card
 * shows, so this corner is what the player reads.
 */
function CornerIndex({ rank, suit }: { rank: string; suit: string }) {
  const text = RANK_TEXT[rank] ?? rank;
  const ink = suitInk(suit);
  return (
    <g fill={ink}>
      <text x={13} y={26} textAnchor="middle" className="pc-rank" {...(text.length > 1 ? { textLength: 24, lengthAdjust: "spacingAndGlyphs" } : {})}>
        {text}
      </text>
      <Pip suit={suit} x={13} y={41.5} size={23} fill={ink} />
    </g>
  );
}

/** Robe colours per suit: [left panel, right panel]. */
const ROBES: Record<string, [string, string]> = {
  H: [RED, BLUE],
  D: [BLUE, RED],
  S: [BLUE, BLACK],
  C: [RED, BLACK],
};

/** Head-dress, hair and attribute of a court figure (upper half; mirrored for the lower half). */
function CourtDetails({ rank, accent }: { rank: string; accent: string }) {
  const ol = { stroke: BLACK, strokeWidth: LINE, strokeLinejoin: "round" as const };
  if (rank === "K") {
    return (
      <g>
        {/* Sword raised behind the shoulder */}
        <path d="M29 18L31.6 18L31.6 49L29 49Z" fill={WHITE} {...ol} />
        <path d="M30.3 18V49" stroke={BLACK} strokeWidth={0.35} />
        <rect x={25.6} y={48.4} width={9.4} height={2.4} rx={0.5} fill={YELLOW} {...ol} />
        <rect x={29.2} y={50.8} width={2.2} height={4.5} fill={BLACK} />
        {/* Hair and beard */}
        <path d="M41.6 33Q41 43.5 44.5 48.5L46 42Q45 37 44.6 33Z" fill={YELLOW} {...ol} />
        <path d="M58.4 33Q59 43.5 55.5 48.5L54 42Q55 37 55.4 33Z" fill={YELLOW} {...ol} />
        <path d="M44 41Q44.8 50.5 50 51.8Q55.2 50.5 56 41Q53.6 45.4 50 45.6Q46.4 45.4 44 41Z" fill={YELLOW} {...ol} />
        <path d="M46.2 43.2Q50 41.2 53.8 43.2Q50 42.6 46.2 43.2Z" fill={BLACK} />
        {/* Crown */}
        <path d="M42 31L40.6 21.6L45.2 25.6L50 18.8L54.8 25.6L59.4 21.6L58 31Z" fill={YELLOW} {...ol} />
        <rect x={41.8} y={28.6} width={16.4} height={3.2} fill={accent} {...ol} />
        <circle cx={46} cy={30.2} r={0.8} fill={WHITE} />
        <circle cx={50} cy={30.2} r={0.8} fill={WHITE} />
        <circle cx={54} cy={30.2} r={0.8} fill={WHITE} />
        <circle cx={50} cy={24.4} r={1.3} fill={RED} {...ol} />
      </g>
    );
  }
  if (rank === "Q") {
    return (
      <g>
        {/* Flowing hair */}
        <path d="M42.6 38Q41.4 27.6 50 27.6Q58.6 27.6 57.4 38Q58.8 46.6 56.2 50.6L55 41Q54.4 32.6 50 32.6Q45.6 32.6 45 41L43.8 50.6Q41.2 46.6 42.6 38Z" fill={YELLOW} {...ol} />
        {/* Crown */}
        <path d="M43.2 29.8L42.4 22.6L46.2 25.8L50 21L53.8 25.8L57.6 22.6L56.8 29.8Z" fill={YELLOW} {...ol} />
        <rect x={43} y={28} width={14} height={2.6} fill={accent} {...ol} />
        <circle cx={50} cy={21} r={1.1} fill={RED} {...ol} />
        {/* Flower */}
        <path d="M31.5 55V36" stroke={BLACK} strokeWidth={0.9} />
        <path d="M31.5 46Q27.4 44.4 27.8 41.2Q31 42.6 31.5 46Z" fill={YELLOW} {...ol} />
        <path d="M31.5 49Q35.6 47.4 35.2 44.2Q32 45.6 31.5 49Z" fill={YELLOW} {...ol} />
        <circle cx={31.5} cy={33.6} r={3.4} fill={RED} {...ol} />
        <circle cx={31.5} cy={33.6} r={1.4} fill={YELLOW} {...ol} />
      </g>
    );
  }
  return (
    <g>
      {/* Curled hair */}
      <path d="M42.4 36.5Q41.4 45 44.4 47.6L45.6 40.8Q44.6 38 44.6 34Z" fill={YELLOW} {...ol} />
      <path d="M57.6 36.5Q58.6 45 55.6 47.6L54.4 40.8Q55.4 38 55.4 34Z" fill={YELLOW} {...ol} />
      {/* Cap with band and feather */}
      <path d="M41.4 32Q42 22.6 50 22.6Q58 22.6 58.6 32Z" fill={accent} {...ol} />
      <path d="M41 30.4H59V33H41Z" fill={YELLOW} {...ol} />
      <path d="M56.8 24.8Q65 13.6 70.6 18.6Q63.8 20.6 59 27.4Z" fill={RED} {...ol} />
      {/* Leaf staff */}
      <path d="M31 22V55" stroke={BLACK} strokeWidth={1.1} strokeLinecap="round" />
      <path d="M31 20Q25.6 24.8 31 31.6Q36.4 24.8 31 20Z" fill={YELLOW} {...ol} />
      <path d="M31 21.4V30" stroke={BLACK} strokeWidth={0.4} />
    </g>
  );
}

function CourtHalf({ rank, suit }: { rank: string; suit: string }) {
  const [left, right] = ROBES[suit] ?? ROBES.S!;
  const ol = { stroke: BLACK, strokeWidth: LINE, strokeLinejoin: "round" as const };
  return (
    <g>
      {/* Robe: two coloured panels, a yellow collar and a patterned centre band */}
      <path d="M18.6 70V60Q19.6 52.6 30 50.6L44 48L50 56L50 70Z" fill={left} {...ol} />
      <path d="M81.4 70V60Q80.4 52.6 70 50.6L56 48L50 56L50 70Z" fill={right} {...ol} />
      <path d="M22 70V61Q23 55.4 30.4 53.8" stroke={YELLOW} strokeWidth={1.4} fill="none" />
      <path d="M78 70V61Q77 55.4 69.6 53.8" stroke={YELLOW} strokeWidth={1.4} fill="none" />
      <path d="M26 64.5H31M26 67.5H31M69 64.5H74M69 67.5H74" stroke={WHITE} strokeWidth={1} />
      <rect x={45.2} y={56} width={9.6} height={14} fill={YELLOW} {...ol} />
      <path d="M45.2 60.6H54.8M45.2 65.2H54.8" stroke={BLACK} strokeWidth={LINE} />
      <path d="M50 56.6L52.4 58.3L50 60L47.6 58.3Z" fill={RED} />
      <path d="M47.4 61.4H52.6V64.4H47.4Z" fill={BLUE} />
      <path d="M50 65.8L52.4 67.6L50 69.4L47.6 67.6Z" fill={RED} />
      {/* Collar */}
      <path d="M38.6 49L44 48L50 56L56 48L61.4 49L57.4 53.6L50 60.2L42.6 53.6Z" fill={rank === "K" ? WHITE : YELLOW} {...ol} />
      {rank === "K" && (
        <g fill={BLACK}>
          <circle cx={43.2} cy={51.6} r={0.55} />
          <circle cx={46.6} cy={55} r={0.55} />
          <circle cx={56.8} cy={51.6} r={0.55} />
          <circle cx={53.4} cy={55} r={0.55} />
        </g>
      )}
      {/* Neck and face */}
      <rect x={46.8} y={43.6} width={6.4} height={6.4} fill={SKIN} {...ol} />
      <ellipse cx={50} cy={37.6} rx={7.2} ry={8.2} fill={SKIN} {...ol} />
      <path d="M46.2 35.4Q47.4 34.6 48.6 35.4M51.4 35.4Q52.6 34.6 53.8 35.4" stroke={BLACK} strokeWidth={0.5} fill="none" />
      <circle cx={47.4} cy={36.9} r={0.65} fill={BLACK} />
      <circle cx={52.6} cy={36.9} r={0.65} fill={BLACK} />
      <path d="M50 37.4L49.2 40.6H50.6" stroke={BLACK} strokeWidth={0.45} fill="none" strokeLinejoin="round" />
      <path d="M48.4 42.3Q50 43.3 51.6 42.3" stroke={RED} strokeWidth={0.8} fill="none" strokeLinecap="round" />
      <CourtDetails rank={rank} accent={left} />
      {/* Large suit mark inside the frame corner */}
      <Pip suit={suit} x={25.2} y={23.4} size={10.5} fill={suitInk(suit)} />
    </g>
  );
}

function CourtFace({ rank, suit }: { rank: string; suit: string }) {
  const clip = useId();
  // Drawn on the classic 62.8-wide frame, then scaled about the centre to clear the (large) corner indices.
  return (
    <g transform="translate(50 70) scale(0.8) translate(-50 -70)">
      <defs>
        <clipPath id={clip}>
          <rect x={18.6} y={15.6} width={62.8} height={108.8} />
        </clipPath>
      </defs>
      <rect x={18.6} y={15.6} width={62.8} height={108.8} fill={WHITE} />
      <g clipPath={`url(#${clip})`}>
        <CourtHalf rank={rank} suit={suit} />
        <g transform="rotate(180 50 70)">
          <CourtHalf rank={rank} suit={suit} />
        </g>
      </g>
      <path d="M18.6 70H81.4" stroke={BLACK} strokeWidth={0.8} />
      <rect x={18.6} y={15.6} width={62.8} height={108.8} fill="none" stroke={BLACK} strokeWidth={1.1} />
    </g>
  );
}

/** Engraved-style joker: single ink colour (red for the big joker, black for the small one). */
function JokerFace({ red }: { red: boolean }) {
  const ink = red ? RED : BLACK;
  const ol = { stroke: ink, strokeWidth: 0.8, strokeLinejoin: "round" as const };
  const index = (
    <g fill={ink}>
      {["J", "O", "K", "E", "R"].map((l, i) => (
        <text key={l} x={10.5} y={16 + i * 10.2} textAnchor="middle" className="pc-joker-index">
          {l}
        </text>
      ))}
      <path transform="translate(0.5 9)" d="M10 56.5l1.5 3.1 3.4.5-2.5 2.4.6 3.4-3-1.6-3 1.6.6-3.4-2.5-2.4 3.4-.5Z" />
    </g>
  );
  return (
    <g>
      {index}
      <g transform="rotate(180 50 70)">{index}</g>
      <text x={50} y={25} textAnchor="middle" className="pc-joker-title" fill={ink}>
        JOKER
      </text>
      {/* Jester's hat: three tails with bells, alternate panels hatched */}
      <path d="M31 69Q33 50 21 40Q37.5 42 44 57Q47 39 50 30.5Q53 39 56 57Q62.5 42 79 40Q67 50 69 69Z" fill={WHITE} {...ol} />
      <path d="M31 69Q33 50 21 40Q37.5 42 44 57L44 69Z" fill={ink} />
      <path d="M69 69Q67 50 79 40Q62.5 42 56 57L56 69Z" fill={ink} />
      <path d="M46 50L54 50M45.4 55L54.6 55M47 45L53 45M48 40L52 40" stroke={ink} strokeWidth={0.6} />
      <circle cx={21} cy={40} r={3} fill={WHITE} {...ol} />
      <circle cx={50} cy={30.5} r={3} fill={WHITE} {...ol} />
      <circle cx={79} cy={40} r={3} fill={WHITE} {...ol} />
      <rect x={29} y={66.5} width={42} height={6} rx={1.5} fill={WHITE} {...ol} />
      <path d="M33 66.5V72.5M38 66.5V72.5M43 66.5V72.5M48 66.5V72.5M53 66.5V72.5M58 66.5V72.5M63 66.5V72.5M68 66.5V72.5" stroke={ink} strokeWidth={0.5} />
      {/* Face */}
      <ellipse cx={50} cy={84} rx={11.5} ry={12} fill={WHITE} {...ol} />
      <path d="M44 81.5Q46 79.5 48 81.5M52 81.5Q54 79.5 56 81.5" stroke={ink} strokeWidth={0.9} fill="none" strokeLinecap="round" />
      <path d="M50 83L48.8 87.2H50.8" stroke={ink} strokeWidth={0.6} fill="none" />
      <path d="M44.5 89Q50 94 55.5 89" stroke={ink} strokeWidth={1} fill="none" strokeLinecap="round" />
      <path d="M41 86.5l2 .6M41.4 88.4l2 .2M59 86.5l-2 .6M58.6 88.4l-2 .2" stroke={ink} strokeWidth={0.5} />
      {/* Ruff collar and tunic */}
      <path d="M30 97L35 103L40 97L45 103L50 97L55 103L60 97L65 103L70 97V106H30Z" fill={WHITE} {...ol} />
      <path d="M32 106H68L71 124H29Z" fill={WHITE} {...ol} />
      <path d="M50 106L56 115L50 124L44 115Z" fill={ink} />
      <path d="M32 106L37.5 115L32 124ZM68 106L62.5 115L68 124Z" fill={ink} />
      <path d="M38 110L42 120M62 110L58 120" stroke={ink} strokeWidth={0.5} />
    </g>
  );
}

function CardFace({ card }: { card: string }) {
  if (card === "X1" || card === "X2") {
    return (
      <svg viewBox="0 0 100 140" className="pc-face" aria-hidden="true">
        <JokerFace red={card === "X1"} />
      </svg>
    );
  }
  const rank = card[0]!;
  const suit = card[1]!;
  const color = suitInk(suit);
  const court = rank === "J" || rank === "Q" || rank === "K";
  return (
    <svg viewBox="0 0 100 140" className="pc-face" aria-hidden="true" fill={color} data-suit={suit}>
      {court ? (
        <CourtFace rank={rank} suit={suit} />
      ) : rank === "A" ? (
        <Pip suit={suit} x={50} y={70} size={suit === "S" ? 44 : 34} fill={color} />
      ) : (
        (PIPS[rank] ?? []).map(([x, y, flip], i) => <Pip key={i} suit={suit} x={x} y={y} size={21} flip={flip} fill={color} />)
      )}
      <CornerIndex rank={rank} suit={suit} />
      <g transform="rotate(180 50 70)">
        <CornerIndex rank={rank} suit={suit} />
      </g>
    </svg>
  );
}

/** Card back: white margin, red diamond lattice and a sunburst medallion in a diamond. */
function ClassicBack() {
  const id = useId();
  const ink = RED;
  const rays = Array.from({ length: 16 }, (_, i) => (i * Math.PI) / 8);
  return (
    <svg viewBox="0 0 100 140" className="pc-face" aria-hidden="true">
      <defs>
        <pattern id={`${id}-lattice`} width="6" height="6" patternUnits="userSpaceOnUse">
          <rect width="6" height="6" fill={ink} />
          <path d="M0 3L3 0L6 3L3 6Z" fill="none" stroke={WHITE} strokeWidth="0.7" />
          <circle cx="3" cy="3" r="0.75" fill={WHITE} />
          <circle cx="0" cy="0" r="0.5" fill={WHITE} />
          <circle cx="6" cy="0" r="0.5" fill={WHITE} />
          <circle cx="0" cy="6" r="0.5" fill={WHITE} />
          <circle cx="6" cy="6" r="0.5" fill={WHITE} />
        </pattern>
      </defs>
      <rect x="5" y="5" width="90" height="130" rx="2.5" fill="none" stroke={ink} strokeWidth="1" />
      <rect x="7.5" y="7.5" width="85" height="125" rx="1.5" fill={`url(#${id}-lattice)`} />
      <rect x="10" y="10" width="80" height="120" fill="none" stroke={WHITE} strokeWidth="0.8" />
      <g transform="translate(50 70)">
        <path d="M0-32L24 0L0 32L-24 0Z" fill={ink} stroke={WHITE} strokeWidth="1.6" />
        <path d="M0-27L20 0L0 27L-20 0Z" fill="none" stroke={WHITE} strokeWidth="0.6" />
        {rays.map((a) => (
          <path key={a} d={`M${(Math.cos(a) * 4).toFixed(2)} ${(Math.sin(a) * 4).toFixed(2)}L${(Math.cos(a) * 14).toFixed(2)} ${(Math.sin(a) * 14).toFixed(2)}`} stroke={WHITE} strokeWidth="0.9" strokeLinecap="round" />
        ))}
        <circle r="4" fill={WHITE} />
        <path d="M0-2.4L1.8 0L0 2.4L-1.8 0Z" fill={ink} />
        <path d="M0-23L2 -19L0 -15L-2 -19ZM0 23L2 19L0 15L-2 19ZM-16.5 0L-13 -2L-10 0L-13 2ZM16.5 0L13 -2L10 0L13 2Z" fill={WHITE} />
      </g>
    </svg>
  );
}

export interface PlayingCardProps {
  card?: string;
  onClick?: (e: MouseEvent<HTMLButtonElement>) => void;
  selected?: boolean;
  /** false = a legal-move filter is active and this card cannot be played now. */
  playable?: boolean;
  size?: CardSize;
  back?: boolean;
  title?: string;
  animate?: "deal" | "play" | "flip" | false;
  className?: string;
  style?: CSSProperties;
  /** Extra state hooks for styling (e.g. "winner", "latest"). */
  highlight?: "winner" | "latest" | "used" | false;
  /**
   * Always render a button (disabled while it cannot be clicked). Cards in the hand use this so
   * the element never switches between <span> and <button> when the turn changes: a switch
   * remounts the card and replays its deal animation.
   */
  asButton?: boolean;
  /** Custom face for cards outside the French deck (e.g. Erti): replaces the pip / court face. */
  face?: ReactNode;
  /** Accessible name to use with a custom face (default: the French card name). */
  label?: string;
  /** Custom back for decks with their own back design (e.g. Erti). */
  backFace?: ReactNode;
}

export function PlayingCard({ card, onClick, selected, playable = true, size = "md", back, title, animate, className = "", style, highlight, asButton, face, label, backFace }: PlayingCardProps) {
  const anim = animate ? `pc-anim-${animate}` : "";
  if (back || !card) {
    return (
      <span className={`pcard pc-back ${anim} ${className}`} data-size={size} style={style} role="img" aria-label="hidden card">
        {backFace ?? <ClassicBack />}
      </span>
    );
  }
  const suit = face ? undefined : card.length > 1 && card[0] !== "X" ? card[1] : undefined;
  const name = label ?? cardLabel(card);
  const content = face ?? <CardFace card={card} />;
  const common = {
    className: `pcard ${anim} ${className}`,
    "data-size": size,
    "data-selected": selected ? "true" : "false",
    "data-playable": playable ? "true" : "false",
    "data-highlight": highlight || undefined,
    "data-suit": suit,
    "data-card": card,
    title: title ?? name,
    style,
  };
  if (onClick || asButton) {
    return (
      <button type="button" {...common} onClick={onClick} disabled={!onClick || !playable} aria-pressed={selected} aria-label={name}>
        {content}
      </button>
    );
  }
  return (
    <span {...common} role="img" aria-label={name}>
      {content}
    </span>
  );
}

export function CardSlot({ size = "md", children, label }: { size?: CardSize; children?: ReactNode; label?: string }) {
  return (
    <span className="pc-slot" data-size={size} aria-hidden={children || label ? undefined : true} aria-label={label}>
      {children}
    </span>
  );
}

export interface HandCard {
  card: string;
  playable?: boolean;
  selected?: boolean;
  onClick?: () => void;
  /** Marks the card (e.g. "used" for a hole card in the current best hand). */
  highlight?: "winner" | "latest" | "used" | false;
}

/**
 * Legacy held hand used by the boards outside the redesign (poker): one row, slightly fanned,
 * overlapping only as much as the width requires (pure CSS grid — no measuring).
 */
export function CardHand({
  cards,
  size = "md",
  spread = "tight",
  label,
  dealKey,
}: {
  cards: HandCard[];
  size?: CardSize;
  /** tight: overlapping fan (many cards); loose: cards side by side (Bura, poker). */
  spread?: "tight" | "loose";
  label: string;
  /** Changes when a new hand is dealt, replaying the deal animation. */
  dealKey?: string | number;
}) {
  const n = cards.length;
  const mid = (n - 1) / 2;
  const fan = spread === "tight" && n > 3;
  return (
    <div
      key={dealKey}
      className="hand"
      data-size={size}
      data-spread={spread}
      role="group"
      aria-label={label}
      style={{ gridTemplateColumns: n > 1 ? `repeat(${n - 1}, minmax(var(--hand-min), var(--hand-step))) max-content` : "max-content" }}
    >
      {cards.map((c, i) => {
        const off = i - mid;
        const vars = {
          "--fan-r": fan ? `${(off * Math.min(2, 14 / n)).toFixed(2)}deg` : "0deg",
          "--fan-y": fan ? `${(off * off * Math.min(1.1, 9 / (n * n / 4 + 1))).toFixed(2)}px` : "0px",
          "--deal-i": i,
        } as CSSProperties;
        return (
          <PlayingCard
            key={c.card}
            card={c.card}
            size={size}
            playable={c.playable ?? true}
            selected={c.selected}
            onClick={c.onClick}
            animate="deal"
            highlight={c.highlight}
            style={vars}
          />
        );
      })}
    </div>
  );
}
