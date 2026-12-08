import type { CSSProperties } from "react";
import { BadgeCheck, Crown, Stethoscope, VenetianMask, type LucideIcon } from "lucide-react";
import { PlayingCard } from "../../games/cards";
import { UnoBack, UnoFace } from "../../games/unoCards";

/**
 * Lobby illustrations: real SVG playing cards and bespoke salon tabletop art laid on
 * game-specific baize & walnut surfaces. Zero raster images, sharp at every DPI.
 */

/** "none": no felt plate — the cards rest directly on the page (lobby hero). */
type FeltTone = "emerald" | "indigo" | "wine" | "jade" | "walnut" | "none";
type Placed = { card?: string; back?: boolean; x: number; y: number; r: number; z?: number };

function Scene({ cards, cw, felt = "emerald", className = "" }: { cards: Placed[]; cw: number | string; felt?: FeltTone; className?: string }) {
  const size = typeof cw === "number" ? `${cw}px` : cw;
  return (
    <div className={`lobby-art ${className}`} data-felt={felt} aria-hidden="true">
      <div className="lobby-art-felt" />
      {cards.map((c, i) => (
        <span
          key={i}
          className="lobby-art-card"
          style={{ left: `${c.x}%`, top: `${c.y}%`, rotate: `${c.r}deg`, zIndex: c.z ?? i, "--cw": size } as CSSProperties}
        >
          <PlayingCard card={c.card} back={c.back} size="md" style={{ "--cw": size } as CSSProperties} />
        </span>
      ))}
    </div>
  );
}

export function JokerArt({ className, cw = 72 }: { className?: string; cw?: number }) {
  return (
    <Scene
      className={className}
      felt="emerald"
      cw={cw}
      cards={[
        { card: "AS", x: 33, y: 55, r: -18 },
        { card: "KH", x: 44, y: 50, r: -6 },
        { card: "X1", x: 55, y: 47, r: 6, z: 5 },
        { card: "QD", x: 67, y: 53, r: 18 },
      ]}
    />
  );
}

export function JapaneseJokerArt({ className, cw = 60 }: { className?: string; cw?: number }) {
  return (
    <Scene
      className={className}
      felt="indigo"
      cw={cw}
      cards={[
        { back: true, x: 27, y: 52, r: -4 },
        { card: "TS", x: 29.5, y: 46, r: 2 },
        { back: true, x: 50, y: 52, r: 3 },
        { card: "X2", x: 52.5, y: 46, r: -3, z: 4 },
        { back: true, x: 73, y: 52, r: -2 },
        { card: "AH", x: 75.5, y: 46, r: 4 },
      ]}
    />
  );
}

export function BuraArt({ className, cw = 66 }: { className?: string; cw?: number }) {
  return (
    <Scene
      className={className}
      felt="wine"
      cw={cw}
      cards={[
        { card: "KC", x: 30, y: 52, r: 90, z: 0 },
        { back: true, x: 26, y: 50, r: -3 },
        { back: true, x: 27, y: 49, r: -1 },
        { card: "AH", x: 57, y: 53, r: -12 },
        { card: "TH", x: 67, y: 50, r: 0 },
        { card: "KH", x: 77, y: 53, r: 12 },
      ]}
    />
  );
}

/** Lobby hero: a spread dropped straight on the page (no felt), sized by the viewport. */
export function HeroArt({ className }: { className?: string }) {
  return (
    <Scene
      className={className}
      felt="none"
      cw="clamp(68px, 4.6vw + 40px, 118px)"
      cards={[
        { back: true, x: 16, y: 58, r: -22 },
        { card: "AS", x: 32, y: 50, r: -11 },
        { card: "X1", x: 50, y: 45, r: 1, z: 6 },
        { card: "KH", x: 68, y: 50, r: 12 },
        { card: "TD", x: 84, y: 59, r: 23 },
      ]}
    />
  );
}

export function PhurtiArt({ className, cw = 62 }: { className?: string; cw?: number }) {
  return (
    <Scene
      className={className}
      felt="jade"
      cw={cw}
      cards={[
        { card: "7H", x: 26, y: 52, r: -6 },
        { card: "2C", x: 40, y: 48, r: 3 },
        { card: "TD", x: 54, y: 51, r: -2 },
        { card: "JC", x: 72, y: 55, r: 14, z: 5 },
      ]}
    />
  );
}

export function DurakArt({ className, cw = 64 }: { className?: string; cw?: number }) {
  return (
    <Scene
      className={className}
      felt="wine"
      cw={cw}
      cards={[
        { back: true, x: 22, y: 52, r: 90, z: 0 },
        { back: true, x: 24, y: 50, r: -4 },
        { card: "7H", x: 50, y: 51, r: -8 },
        { card: "9H", x: 57, y: 45, r: 6, z: 4 },
        { card: "QS", x: 76, y: 53, r: 12 },
      ]}
    />
  );
}

/** Uno: a fan of real Uno cards (number, symbol, wild) beside the face-down draw pile. */
export function UnoArt({ className = "", cw = 60 }: { className?: string; cw?: number }) {
  const cards = [
    { card: "R7-1", x: 40, y: 55, r: -16 },
    { card: "GS-1", x: 51, y: 50, r: -5 },
    { card: "B7-2", x: 62, y: 49, r: 6 },
    { card: "W4-1", x: 74, y: 54, r: 17, z: 5 },
  ];
  return (
    <div className={`lobby-art ${className}`} data-felt="indigo" aria-hidden="true">
      <div className="lobby-art-felt" />
      <span className="lobby-art-card" style={{ left: "22%", top: "52%", rotate: "-3deg", zIndex: 0, "--cw": `${cw}px` } as CSSProperties}>
        <PlayingCard back size="md" backFace={<UnoBack />} style={{ "--cw": `${cw}px` } as CSSProperties} />
      </span>
      {cards.map((c, i) => (
        <span key={c.card} className="lobby-art-card" style={{ left: `${c.x}%`, top: `${c.y}%`, rotate: `${c.r}deg`, zIndex: c.z ?? i + 1, "--cw": `${cw}px` } as CSSProperties}>
          <PlayingCard card={c.card} size="md" face={<UnoFace card={c.card} />} label="" style={{ "--cw": `${cw}px` } as CSSProperties} />
        </span>
      ))}
    </div>
  );
}

/** A Mafia role card: ivory stock, a role sign printed red (town) or black (Mafia). */
function MafiaRoleFace({ icon: Icon, ink }: { icon: LucideIcon; ink: string }) {
  return (
    <svg viewBox="0 0 100 140" className="pc-face" aria-hidden="true">
      <rect x="6" y="6" width="88" height="128" rx="8" fill="#f3eee3" />
      <rect x="12" y="12" width="76" height="116" rx="5" fill="none" stroke={ink} strokeWidth="1.6" opacity="0.55" />
      <Icon x={24} y={44} width={52} height={52} color={ink} strokeWidth={1.7} />
    </svg>
  );
}

export function MafiaArt({ className = "", cw = 58 }: { className?: string; cw?: number }) {
  const cards: Array<{ icon: LucideIcon; ink: string; x: number; y: number; r: number }> = [
    { icon: BadgeCheck, ink: "#c2463d", x: 30, y: 54, r: -15 },
    { icon: Stethoscope, ink: "#c2463d", x: 43, y: 49, r: -5 },
    { icon: VenetianMask, ink: "#16161a", x: 57, y: 48, r: 6 },
    { icon: Crown, ink: "#16161a", x: 70, y: 54, r: 16 },
  ];
  return (
    <div className={`lobby-art ${className}`} data-felt="wine" aria-hidden="true">
      <div className="lobby-art-felt" />
      {cards.map((c, i) => (
        <span key={i} className="lobby-art-card" style={{ left: `${c.x}%`, top: `${c.y}%`, rotate: `${c.r}deg`, zIndex: i + 1, "--cw": `${cw}px` } as CSSProperties}>
          <PlayingCard card="AS" size="md" face={<MafiaRoleFace icon={c.icon} ink={c.ink} />} label="" style={{ "--cw": `${cw}px` } as CSSProperties} />
        </span>
      ))}
    </div>
  );
}

export function PokerArt({ className, cw = 64 }: { className?: string; cw?: number }) {
  return (
    <Scene
      className={className}
      felt="indigo"
      cw={cw}
      cards={[
        { card: "AS", x: 30, y: 53, r: -14 },
        { card: "AH", x: 41, y: 49, r: -4 },
        { card: "KD", x: 59, y: 49, r: 4 },
        { card: "QC", x: 70, y: 53, r: 14 },
      ]}
    />
  );
}

export function DominoesArt({ className = "" }: { className?: string }) {
  return (
    <div className={`lobby-art ${className}`} data-felt="walnut" aria-hidden="true">
      <div className="lobby-art-felt" />
      <svg viewBox="0 0 280 160" className="w-full h-full relative z-10">
        <g transform="translate(54 58) rotate(-11)" filter="drop-shadow(0 10px 14px rgba(0,0,0,0.48))">
          <rect width="106" height="52" rx="8" fill="#FAF6EC" stroke="#D5CCB8" strokeWidth="1.5" />
          <line x1="53" y1="7" x2="53" y2="45" stroke="#8A7E6B" strokeWidth="1.5" />
          <circle cx="53" cy="26" r="3.4" fill="#E2B763" stroke="#A67E31" strokeWidth="0.9" />
          {[
            [15, 14], [26.5, 14], [38, 14],
            [15, 38], [26.5, 38], [38, 38],
            [68, 14], [90, 14], [79, 26], [68, 38], [90, 38],
          ].map(([cx, cy], i) => (
            <circle key={i} cx={cx} cy={cy} r="3.5" fill="#181512" />
          ))}
        </g>
        <g transform="translate(178 24) rotate(13)" filter="drop-shadow(0 12px 16px rgba(0,0,0,0.52))">
          <rect width="52" height="106" rx="8" fill="#FAF6EC" stroke="#E2B763" strokeWidth="1.5" />
          <line x1="7" y1="53" x2="45" y2="53" stroke="#8A7E6B" strokeWidth="1.5" />
          <circle cx="26" cy="53" r="3.4" fill="#E2B763" stroke="#A67E31" strokeWidth="0.9" />
          {[
            [15, 15], [37, 37],
            [15, 69], [37, 69], [15, 91], [37, 91],
          ].map(([cx, cy], i) => (
            <circle key={i} cx={cx} cy={cy} r="3.5" fill="#181512" />
          ))}
        </g>
      </svg>
    </div>
  );
}

export function BackgammonArt({ className = "" }: { className?: string }) {
  return (
    <div className={`lobby-art ${className}`} data-felt="walnut" aria-hidden="true">
      <div className="lobby-art-felt" />
      <svg viewBox="0 0 280 160" className="w-full h-full relative z-10">
        <g transform="translate(46 22)" filter="drop-shadow(0 12px 18px rgba(0,0,0,0.52))">
          <rect width="188" height="116" rx="10" fill="#2A1A11" stroke="#E2B763" strokeOpacity="0.55" strokeWidth="2" />
          <rect x="8" y="8" width="172" height="100" rx="5" fill="#132920" />
          <rect x="90" y="8" width="8" height="100" fill="#2A1A11" />
          {[0, 1, 2, 3, 4].map((i) => (
            <polygon
              key={`t${i}`}
              points={`${10 + i * 16},8 ${26 + i * 16},8 ${18 + i * 16},52`}
              fill={i % 2 ? "#E5D5B5" : "#9E2A3B"}
            />
          ))}
          {[0, 1, 2, 3, 4].map((i) => (
            <polygon
              key={`b${i}`}
              points={`${100 + i * 16},108 ${116 + i * 16},108 ${108 + i * 16},64`}
              fill={i % 2 ? "#9E2A3B" : "#E5D5B5"}
            />
          ))}
          <circle cx="18" cy="18" r="6.5" fill="#FAF6EC" stroke="#B6AB95" strokeWidth="1.2" />
          <circle cx="18" cy="31" r="6.5" fill="#FAF6EC" stroke="#B6AB95" strokeWidth="1.2" />
          <circle cx="108" cy="98" r="6.5" fill="#181512" stroke="#E2B763" strokeWidth="1.3" />
          <circle cx="108" cy="85" r="6.5" fill="#181512" stroke="#E2B763" strokeWidth="1.3" />
          <g transform="translate(132 22) rotate(-12)">
            <rect width="24" height="24" rx="5" fill="#FAF6EC" stroke="#D5CCB8" strokeWidth="1.2" />
            <circle cx="7" cy="7" r="2" fill="#181512" />
            <circle cx="12" cy="12" r="2" fill="#181512" />
            <circle cx="17" cy="17" r="2" fill="#181512" />
          </g>
          <g transform="translate(148 48) rotate(15)">
            <rect width="22" height="22" rx="4.5" fill="#FAF6EC" stroke="#D5CCB8" strokeWidth="1.2" />
            <circle cx="6.5" cy="6.5" r="1.8" fill="#181512" />
            <circle cx="15.5" cy="6.5" r="1.8" fill="#181512" />
            <circle cx="6.5" cy="15.5" r="1.8" fill="#181512" />
            <circle cx="15.5" cy="15.5" r="1.8" fill="#181512" />
          </g>
        </g>
      </svg>
    </div>
  );
}
