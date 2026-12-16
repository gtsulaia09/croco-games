import type { ReactElement } from "react";
import type { GameType } from "@corpo/shared/client";

/**
 * Bespoke, ultra-lightweight SVG visual identity for Corpo Games (2026 Studio Edition).
 * Zero external raster assets, razor-sharp at every DPI, instant paint on low-end PCs.
 */

export interface GameVisualTheme {
  accentClass: string;
  badgeClass: string;
  headerBg: string;
  category: "cards" | "poker" | "board" | "party";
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
    badgeClass: "bg-surface-2 text-text-2 border border-line",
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
  mafia: {
    accentClass: "text-text",
    badgeClass: "bg-surface-2 text-text border border-line-strong",
    headerBg: "bg-surface",
    category: "party",
  },
};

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

/** Mini icon emblem for game pills, headers, and room browser badges (zero emojis). */
export function GameBadgeIcon({ game, size = 20 }: { game: GameType; size?: number }): ReactElement {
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
    case "mafia":
      // A domino mask (the Mafia) over a coral "red" pip (the town).
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M2.5 8.6C5.6 6.6 8.8 6.6 12 8.6C15.2 6.6 18.4 6.6 21.5 8.6C21 13.2 18.6 16.2 15.9 16.2C14.2 16.2 13 15.1 12 13.6C11 15.1 9.8 16.2 8.1 16.2C5.4 16.2 3 13.2 2.5 8.6Z" fill="#f2efe6" stroke="#38413d" strokeWidth="0.8" />
          <ellipse cx="7.9" cy="10.9" rx="2" ry="1.5" fill="#0f1211" />
          <ellipse cx="16.1" cy="10.9" rx="2" ry="1.5" fill="#0f1211" />
          <circle cx="12" cy="19.6" r="1.9" fill="#ff7a5f" />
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
