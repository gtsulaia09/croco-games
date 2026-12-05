import type { GameType } from "@croco/shared/client";

/**
 * Bespoke, ultra-lightweight SVG visual identity for Croco Games (2026 Studio Edition).
 * Zero external raster assets, razor-sharp at every DPI, instant paint on low-end PCs.
 */

export interface GameVisualTheme {
  accentClass: string;
  badgeClass: string;
  headerBg: string;
  category: "cards" | "poker" | "board";
}

export const GAME_THEMES: Record<GameType, GameVisualTheme> = {
  joker: {
    accentClass: "text-primary",
    badgeClass: "bg-primary/14 text-primary border border-primary/30",
    headerBg: "bg-surface",
    category: "cards",
  },
  japanese_joker: {
    accentClass: "text-accent",
    badgeClass: "bg-accent/14 text-accent border border-accent/30",
    headerBg: "bg-surface",
    category: "cards",
  },
  bura3: {
    accentClass: "text-gold",
    badgeClass: "bg-gold/14 text-gold border border-gold/30",
    headerBg: "bg-surface",
    category: "cards",
  },
  bura5: {
    accentClass: "text-lime",
    badgeClass: "bg-lime/14 text-lime border border-lime/30",
    headerBg: "bg-surface",
    category: "cards",
  },
  holdem: {
    accentClass: "text-primary",
    badgeClass: "bg-primary/14 text-primary border border-primary/30",
    headerBg: "bg-surface",
    category: "poker",
  },
  omaha: {
    accentClass: "text-accent",
    badgeClass: "bg-accent/14 text-accent border border-accent/30",
    headerBg: "bg-surface",
    category: "poker",
  },
  dominoes: {
    accentClass: "text-text",
    badgeClass: "bg-white/10 text-text-2 border border-white/15",
    headerBg: "bg-surface",
    category: "board",
  },
  backgammon: {
    accentClass: "text-gold",
    badgeClass: "bg-gold/14 text-gold border border-gold/30",
    headerBg: "bg-surface",
    category: "board",
  },
  phurti: {
    accentClass: "text-lime",
    badgeClass: "bg-lime/14 text-lime border border-lime/30",
    headerBg: "bg-surface",
    category: "cards",
  },
  durak: {
    accentClass: "text-danger",
    badgeClass: "bg-danger/14 text-danger border border-danger/30",
    headerBg: "bg-surface",
    category: "cards",
  },
  uno: {
    accentClass: "text-accent",
    badgeClass: "bg-accent/14 text-accent border border-accent/30",
    headerBg: "bg-surface",
    category: "cards",
  },
};

/** Erti plate colours (same as the card faces in games/unoCards.tsx). */
const UNO_PLATES = ["#e3262e", "#f5c518", "#3aa548", "#1f6fd1"] as const;

/** Brand mark: a fanned pair of cards (a red heart behind, a green ace of spades in front). */
export function BrandMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 36 36" fill="none" aria-hidden="true" className="shrink-0">
      <rect x="1" y="1" width="34" height="34" rx="8" fill="#0E100F" stroke="#36403A" strokeWidth="1.25" />
      <rect x="3.5" y="3.5" width="29" height="29" rx="6" fill="#132C21" />
      <g transform="rotate(-15 15 29)">
        <rect x="7.5" y="8" width="15" height="21" rx="2.2" fill="#F3EEE3" stroke="#0E100F" strokeWidth="0.9" />
        <path fill="#C8202C" transform="translate(10.6 14) scale(0.36)" d="M12 21.5C12 21.5 3.2 15.3 3.2 9.1C3.2 5.9 5.7 3.5 8.7 3.5C10.5 3.5 11.4 4.5 12 5.7C12.6 4.5 13.5 3.5 15.3 3.5C18.3 3.5 20.8 5.9 20.8 9.1C20.8 15.3 12 21.5 12 21.5Z" />
      </g>
      <g transform="rotate(11 21 29)">
        <rect x="13.5" y="7" width="15" height="21" rx="2.2" fill="#FFFFFF" stroke="#0E100F" strokeWidth="0.9" />
        <path fill="#1F8A57" transform="translate(15.6 12) scale(0.45)" d="M12 2C12 2 3.8 10 3.8 14.4C3.8 17.1 5.9 19 8.5 19C10 19 11.1 18.3 11.9 17.2C11.7 18.8 10.9 20.3 9.4 21.6H14.6C13.1 20.3 12.3 18.8 12.1 17.2C12.9 18.3 14 19 15.5 19C18.1 19 20.2 17.1 20.2 14.4C20.2 10 12 2 12 2Z" />
        <text x="16.6" y="12.4" textAnchor="middle" fontSize="4.2" fontWeight="700" fontFamily="Arial, sans-serif" fill="#16161A">A</text>
      </g>
    </svg>
  );
}

/** Distinct visual illustration banner for each of the 10 games. */
export function GameArtwork({ game, className = "w-full h-24" }: { game: GameType; className?: string }) {
  switch (game) {
    case "joker":
      return (
        <svg viewBox="0 0 240 96" className={className} aria-hidden="true">
          <circle cx="195" cy="48" r="52" fill="rgba(34,229,155,0.14)" />
          <g transform="translate(112 12) rotate(-14)">
            <rect width="42" height="60" rx="6" fill="#ffffff" stroke="#d8dee9" />
            <text x="6" y="15" fontSize="11" fontWeight="800" fill="#0f172a">A</text>
            <text x="21" y="40" textAnchor="middle" fontSize="22" fill="#0f172a">♠</text>
          </g>
          <g transform="translate(148 10) rotate(2)">
            <rect width="44" height="64" rx="6" fill="#fef3c7" stroke="#f4c566" strokeWidth="1.5" />
            <text x="6" y="15" fontSize="9" fontWeight="900" fill="#78350f">JK</text>
            <path d="M22 21L26 31L35 27L31 38H13L9 27L18 31L22 21Z" fill="#78350f" />
            <circle cx="22" cy="18" r="2" fill="#e11d48" />
            <circle cx="9" cy="24" r="1.8" fill="#10b981" />
            <circle cx="35" cy="24" r="1.8" fill="#10b981" />
            <rect x="13" y="41" width="18" height="3.5" rx="1.5" fill="#78350f" />
          </g>
          <g transform="translate(184 19) rotate(16)">
            <rect width="40" height="58" rx="6" fill="#ffffff" stroke="#d8dee9" />
            <text x="6" y="15" fontSize="11" fontWeight="800" fill="#e11d48">K</text>
            <text x="20" y="39" textAnchor="middle" fontSize="21" fill="#e11d48">♥</text>
          </g>
        </svg>
      );

    case "japanese_joker":
      return (
        <svg viewBox="0 0 240 96" className={className} aria-hidden="true">
          <circle cx="176" cy="48" r="46" fill="rgba(92,200,255,0.14)" />
          {[0, 1, 2].map((i) => (
            <g key={i} transform={`translate(${108 + i * 38} 18)`}>
              <rect x="3" y="4" width="32" height="48" rx="5" fill="#0d3546" stroke="#38bdf8" strokeOpacity="0.45" />
              <rect width="32" height="48" rx="5" fill={i === 1 ? "#fef3c7" : "#ffffff"} stroke={i === 1 ? "#f4c566" : "#d8dee9"} />
              {i === 1 ? (
                <path d="M16 14L19 22L26 19L23 28H9L6 19L13 22L16 14Z" fill="#78350f" />
              ) : (
                <text x="16" y="31" textAnchor="middle" fontSize="18" fill={i === 0 ? "#e11d48" : "#0f172a"}>
                  {i === 0 ? "♦" : "♣"}
                </text>
              )}
            </g>
          ))}
        </svg>
      );

    case "bura3":
      return (
        <svg viewBox="0 0 240 96" className={className} aria-hidden="true">
          <circle cx="176" cy="50" r="48" fill="rgba(244,197,102,0.14)" />
          <g transform="translate(115 16) rotate(-14)">
            <rect width="38" height="54" rx="5" fill="#ffffff" stroke="#d8dee9" />
            <text x="6" y="14" fontSize="10" fontWeight="800" fill="#0f172a">A</text>
            <text x="19" y="36" textAnchor="middle" fontSize="19" fill="#0f172a">♠</text>
          </g>
          <g transform="translate(148 11)">
            <rect width="40" height="58" rx="5" fill="#ffffff" stroke="#f4c566" strokeWidth="1.5" />
            <text x="6" y="14" fontSize="10" fontWeight="800" fill="#0f172a">10</text>
            <text x="20" y="38" textAnchor="middle" fontSize="20" fill="#0f172a">♠</text>
          </g>
          <g transform="translate(182 18) rotate(14)">
            <rect width="38" height="54" rx="5" fill="#ffffff" stroke="#d8dee9" />
            <text x="6" y="14" fontSize="10" fontWeight="800" fill="#0f172a">K</text>
            <text x="19" y="36" textAnchor="middle" fontSize="19" fill="#0f172a">♠</text>
          </g>
          <rect x="148" y="64" width="40" height="18" rx="9" fill="#f4c566" />
          <text x="168" y="77" textAnchor="middle" fontSize="11" fontWeight="900" fill="#1e1303">31+</text>
        </svg>
      );

    case "bura5":
      return (
        <svg viewBox="0 0 240 96" className={className} aria-hidden="true">
          <circle cx="168" cy="52" r="50" fill="rgba(34,229,155,0.14)" />
          {[-20, -10, 0, 10, 20].map((rot, idx) => (
            <g key={rot} transform={`translate(${146 + idx * 9} ${18 + Math.abs(idx - 2) * 3}) rotate(${rot} 18 46)`}>
              <rect width="34" height="50" rx="5" fill="#ffffff" stroke="#d8dee9" />
              <text x="5" y="13" fontSize="9" fontWeight="800" fill={idx % 2 ? "#e11d48" : "#0f172a"}>
                {["A", "10", "K", "Q", "J"][idx]}
              </text>
              <text x="17" y="34" textAnchor="middle" fontSize="17" fill={idx % 2 ? "#e11d48" : "#0f172a"}>
                {idx % 2 ? "♥" : "♣"}
              </text>
            </g>
          ))}
        </svg>
      );

    case "holdem":
      return (
        <svg viewBox="0 0 240 96" className={className} aria-hidden="true">
          <ellipse cx="170" cy="54" rx="64" ry="34" fill="#0a664b" stroke="#23324d" strokeWidth="4" />
          <ellipse cx="170" cy="54" rx="52" ry="24" fill="none" stroke="rgba(244,197,102,0.35)" strokeWidth="1" />
          <g transform="translate(132 18) rotate(-10)">
            <rect width="36" height="52" rx="5" fill="#ffffff" stroke="#d8dee9" />
            <text x="5" y="14" fontSize="10" fontWeight="800" fill="#0f172a">A</text>
            <text x="18" y="36" textAnchor="middle" fontSize="19" fill="#0f172a">♠</text>
          </g>
          <g transform="translate(162 16) rotate(8)">
            <rect width="36" height="52" rx="5" fill="#ffffff" stroke="#d8dee9" />
            <text x="5" y="14" fontSize="10" fontWeight="800" fill="#e11d48">A</text>
            <text x="18" y="36" textAnchor="middle" fontSize="19" fill="#e11d48">♥</text>
          </g>
          <circle cx="212" cy="64" r="11" fill="#52b788" stroke="#faf7f0" strokeWidth="2" strokeDasharray="4 3" />
          <circle cx="212" cy="64" r="6" fill="#14261f" />
          <circle cx="200" cy="72" r="10" fill="#dfb86b" stroke="#faf7f0" strokeWidth="2" strokeDasharray="4 3" />
          <circle cx="200" cy="72" r="5" fill="#78581c" />
        </svg>
      );

    case "durak":
      return (
        <svg viewBox="0 0 240 96" className={className} aria-hidden="true">
          <circle cx="172" cy="48" r="46" fill="rgba(255,92,114,0.14)" />
          <g transform="translate(120 22) rotate(-10)">
            <rect width="36" height="52" rx="5" fill="#ffffff" stroke="#d8dee9" />
            <text x="5" y="14" fontSize="10" fontWeight="800" fill="#e11d48">7</text>
            <text x="18" y="36" textAnchor="middle" fontSize="19" fill="#e11d48">♥</text>
          </g>
          <g transform="translate(140 30) rotate(14)">
            <rect width="36" height="52" rx="5" fill="#ffffff" stroke="#d8dee9" />
            <text x="5" y="14" fontSize="10" fontWeight="800" fill="#0f172a">6</text>
            <text x="18" y="36" textAnchor="middle" fontSize="19" fill="#0f172a">♠</text>
          </g>
          <g transform="translate(184 18) rotate(4)">
            <rect width="36" height="52" rx="5" fill="#ffffff" stroke="#d8dee9" />
            <text x="5" y="14" fontSize="10" fontWeight="800" fill="#0f172a">A</text>
            <text x="18" y="36" textAnchor="middle" fontSize="19" fill="#0f172a">♠</text>
          </g>
        </svg>
      );
    case "uno":
      return (
        <svg viewBox="0 0 240 96" className={className} aria-hidden="true">
          <circle cx="172" cy="48" r="46" fill="rgba(109,164,212,0.15)" />
          {UNO_PLATES.map((plate, i) => (
            <g key={plate} transform={`translate(${116 + i * 22} ${18 + Math.abs(i - 1.5) * 4}) rotate(${(i - 1.5) * 9})`}>
              <rect width="36" height="52" rx="4" fill="#ffffff" stroke="#d8dee9" />
              <rect x="2.5" y="2.5" width="31" height="47" rx="3" fill={plate} />
              <path d="M18 9.5L29 26L18 42.5L7 26Z" fill="#ffffff" strokeLinejoin="round" stroke="#ffffff" strokeWidth="3" transform="rotate(28 18 26)" />
              <text x="18" y="30.5" textAnchor="middle" fontSize="13" fontWeight="900" fontStyle="italic" fill={plate} stroke="#121214" strokeWidth="1.2" paintOrder="stroke">{["7", "+2", "1", "9"][i]}</text>
            </g>
          ))}
        </svg>
      );
    case "phurti":
      return (
        <svg viewBox="0 0 240 96" className={className} aria-hidden="true">
          <circle cx="172" cy="48" r="46" fill="rgba(82,183,136,0.16)" />
          <g transform="translate(118 20) rotate(-12)">
            <rect width="36" height="52" rx="5" fill="#ffffff" stroke="#d8dee9" />
            <text x="5" y="14" fontSize="10" fontWeight="800" fill="#0f172a">J</text>
            <text x="18" y="36" textAnchor="middle" fontSize="19" fill="#0f172a">♣</text>
          </g>
          <g transform="translate(150 14) rotate(2)">
            <rect width="36" height="52" rx="5" fill="#ffffff" stroke="#d8dee9" />
            <text x="5" y="14" fontSize="10" fontWeight="800" fill="#e11d48">10</text>
            <text x="18" y="36" textAnchor="middle" fontSize="19" fill="#e11d48">♦</text>
          </g>
          <g transform="translate(182 20) rotate(14)">
            <rect width="36" height="52" rx="5" fill="#ffffff" stroke="#d8dee9" />
            <text x="5" y="14" fontSize="10" fontWeight="800" fill="#0f172a">2</text>
            <text x="18" y="36" textAnchor="middle" fontSize="19" fill="#0f172a">♣</text>
          </g>
          <rect x="128" y="72" width="34" height="20" rx="6" fill="#52b788" />
          <text x="145" y="86" textAnchor="middle" fontSize="11" fontWeight="900" fill="#fff">11</text>
        </svg>
      );
    case "omaha":
      return (
        <svg viewBox="0 0 240 96" className={className} aria-hidden="true">
          <circle cx="168" cy="50" r="48" fill="rgba(92,200,255,0.15)" />
          {[
            { r: "A", s: "♠", c: "#0f172a", rot: -16, x: 112, y: 22 },
            { r: "K", s: "♥", c: "#e11d48", rot: -5, x: 136, y: 14 },
            { r: "Q", s: "♦", c: "#e11d48", rot: 6, x: 160, y: 15 },
            { r: "J", s: "♣", c: "#0f172a", rot: 17, x: 184, y: 23 },
          ].map((k) => (
            <g key={k.r} transform={`translate(${k.x} ${k.y}) rotate(${k.rot})`}>
              <rect width="34" height="50" rx="5" fill="#ffffff" stroke="#d8dee9" />
              <text x="5" y="13" fontSize="9.5" fontWeight="800" fill={k.c}>{k.r}</text>
              <text x="17" y="34" textAnchor="middle" fontSize="17" fill={k.c}>{k.s}</text>
            </g>
          ))}
        </svg>
      );

    case "dominoes":
      return (
        <svg viewBox="0 0 240 96" className={className} aria-hidden="true">
          <circle cx="170" cy="48" r="46" fill="rgba(255,255,255,0.08)" />
          <g transform="translate(110 28) rotate(-8)">
            <rect width="62" height="32" rx="5" fill="#f8f5ec" stroke="#cbd5e1" strokeWidth="1.5" />
            <line x1="31" y1="4" x2="31" y2="28" stroke="#64748b" strokeWidth="1.5" />
            <circle cx="31" cy="16" r="2" fill="#f4c566" />
            {[
              [9, 9], [16, 9], [23, 9], [9, 23], [16, 23], [23, 23],
              [40, 9], [52, 9], [46, 16], [40, 23], [52, 23],
            ].map(([cx, cy], idx) => (
              <circle key={idx} cx={cx} cy={cy} r="2.2" fill="#0f172a" />
            ))}
          </g>
          <g transform="translate(178 14) rotate(12)">
            <rect width="32" height="60" rx="5" fill="#f8f5ec" stroke="#cbd5e1" strokeWidth="1.5" />
            <line x1="4" y1="30" x2="28" y2="30" stroke="#64748b" strokeWidth="1.5" />
            <circle cx="16" cy="30" r="2" fill="#f4c566" />
            {[
              [10, 10], [22, 20],
              [10, 40], [22, 40], [10, 50], [22, 50],
            ].map(([cx, cy], idx) => (
              <circle key={idx} cx={cx} cy={cy} r="2.2" fill="#0f172a" />
            ))}
          </g>
        </svg>
      );

    case "backgammon":
      return (
        <svg viewBox="0 0 240 96" className={className} aria-hidden="true">
          <rect x="104" y="10" width="120" height="76" rx="8" fill="#1e293b" stroke="#475569" strokeWidth="2.5" />
          <rect x="110" y="15" width="108" height="66" rx="4" fill="#084c3a" />
          <rect x="161" y="15" width="6" height="66" fill="#1e293b" />
          {[0, 1, 2, 3].map((i) => (
            <polygon
              key={`t${i}`}
              points={`${112 + i * 12},15 ${124 + i * 12},15 ${118 + i * 12},45`}
              fill={i % 2 ? "#e2d4b7" : "#be123c"}
            />
          ))}
          {[0, 1, 2, 3].map((i) => (
            <polygon
              key={`b${i}`}
              points={`${169 + i * 12},81 ${181 + i * 12},81 ${175 + i * 12},51`}
              fill={i % 2 ? "#be123c" : "#e2d4b7"}
            />
          ))}
          <circle cx="118" cy="22" r="5.2" fill="#f8fafc" stroke="#94a3b8" />
          <circle cx="118" cy="32" r="5.2" fill="#f8fafc" stroke="#94a3b8" />
          <circle cx="175" cy="74" r="5.2" fill="#0f172a" stroke="#f4c566" />
          <circle cx="175" cy="64" r="5.2" fill="#0f172a" stroke="#f4c566" />
          <g transform="translate(186 24) rotate(-10)">
            <rect width="18" height="18" rx="3.5" fill="#ffffff" stroke="#cbd5e1" />
            <circle cx="5" cy="5" r="1.6" fill="#0f172a" />
            <circle cx="9" cy="9" r="1.6" fill="#0f172a" />
            <circle cx="13" cy="13" r="1.6" fill="#0f172a" />
          </g>
        </svg>
      );
  }
}

/** Mini icon emblem for game pills, headers, and room browser badges (zero emojis). */
export function GameBadgeIcon({ game, size = 20 }: { game: GameType; size?: number }) {
  switch (game) {
    case "joker":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M12 4L15 11L21 8L18.5 17H5.5L3 8L9 11L12 4Z" fill="#dfb86b" stroke="#8c6b2d" strokeWidth="1.2" />
          <rect x="6" y="18.5" width="12" height="2.2" rx="1.1" fill="#f5f2eb" />
        </svg>
      );
    case "japanese_joker":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <rect x="4" y="6" width="10" height="14" rx="2" fill="#1c1c22" stroke="#8fb8de" strokeWidth="1.3" />
          <rect x="10" y="4" width="10" height="14" rx="2" fill="#faf7f0" stroke="#dfb86b" strokeWidth="1.3" />
          <circle cx="15" cy="11" r="2.6" fill="#c82838" />
        </svg>
      );
    case "bura3":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M12 3.5C12 3.5 5 10 5 14C5 16.5 7 18 9.2 18C10.4 18 11.3 17.5 12 16.6C12.7 17.5 13.6 18 14.8 18C17 18 19 16.5 19 14C19 10 12 3.5 12 3.5Z" fill="#dfb86b" />
          <path d="M10 20.5H14L12.8 17H11.2L10 20.5Z" fill="#dfb86b" />
        </svg>
      );
    case "bura5":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12" cy="8" r="3.4" fill="#52b788" />
          <circle cx="8" cy="13.2" r="3.4" fill="#52b788" />
          <circle cx="16" cy="13.2" r="3.4" fill="#52b788" />
          <path d="M10 20.5H14L12.8 15.5H11.2L10 20.5Z" fill="#52b788" />
        </svg>
      );
    case "holdem":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="9" fill="#52b788" stroke="#f5f2eb" strokeWidth="2" strokeDasharray="3.5 2.5" />
          <circle cx="12" cy="12" r="4.5" fill="#14261f" />
        </svg>
      );
    case "durak":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <rect x="3" y="5" width="11" height="15" rx="2" fill="#f8fafc" stroke="#94a3b8" strokeWidth="1.2" transform="rotate(-10 8 12)" />
          <rect x="10" y="4" width="11" height="15" rx="2" fill="#f8fafc" stroke="#94a3b8" strokeWidth="1.2" transform="rotate(12 15 11)" />
          <text x="15.5" y="15" textAnchor="middle" fontSize="8" fontWeight="900" fill="#e11d48">♥</text>
        </svg>
      );
    case "uno":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <rect x="5" y="3" width="14" height="18" rx="2.5" fill="#faf7f0" stroke="#94a3b8" strokeWidth="1.2" />
          <path d="M12 6.5L16.2 12L12 17.5L7.8 12Z" fill="#c2463d" />
          <path d="M12 6.5L16.2 12H12Z" fill="#d29e3a" />
          <path d="M16.2 12L12 17.5V12Z" fill="#2e9466" />
          <path d="M7.8 12L12 6.5V12Z" fill="#2f6aa8" />
        </svg>
      );
    case "phurti":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <rect x="4" y="3" width="13" height="18" rx="2.5" fill="#f8fafc" stroke="#94a3b8" strokeWidth="1.2" />
          <text x="10.5" y="15.5" textAnchor="middle" fontSize="10" fontWeight="900" fill="#0f172a">J</text>
          <circle cx="18.5" cy="17.5" r="4" fill="#52b788" />
        </svg>
      );
    case "omaha":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M12 3.5L19.5 12L12 20.5L4.5 12L12 3.5Z" fill="#5cc8ff" />
          <circle cx="12" cy="12" r="3" fill="#08121e" />
        </svg>
      );
    case "dominoes":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <rect x="6" y="3" width="12" height="18" rx="2.5" fill="#f8fafc" stroke="#94a3b8" strokeWidth="1.2" />
          <line x1="7.5" y1="12" x2="16.5" y2="12" stroke="#0f172a" strokeWidth="1.2" />
          <circle cx="12" cy="7.5" r="1.5" fill="#0f172a" />
          <circle cx="9.5" cy="15" r="1.3" fill="#0f172a" />
          <circle cx="14.5" cy="18" r="1.3" fill="#0f172a" />
        </svg>
      );
    case "backgammon":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <rect x="3" y="4" width="18" height="16" rx="2.5" fill="#1e293b" stroke="#f4c566" strokeWidth="1.3" />
          <polygon points="5,5 9,5 7,13" fill="#e2d4b7" />
          <polygon points="9,5 13,5 11,13" fill="#be123c" />
          <polygon points="11,19 15,19 13,11" fill="#e2d4b7" />
          <circle cx="17" cy="16" r="2.2" fill="#f8fafc" />
        </svg>
      );
  }
}
