import { GAME_TYPES, type GameType } from "@corpo/shared/client";

/**
 * Games offered in the public interface: every game in the catalog except Mafia (owner's
 * decision, 2026-12-16: Mafia is removed from the site; its engine and server code stay).
 */
export const HIDDEN_GAMES: readonly GameType[] = ["mafia"];

export const VISIBLE_GAMES: readonly GameType[] = GAME_TYPES.filter((g) => !HIDDEN_GAMES.includes(g));

export function isVisibleGame(game: GameType): boolean {
  return VISIBLE_GAMES.includes(game);
}

/**
 * Lobby entries. Bura shows its two variants (three-card and five-card) and Poker its two games
 * (Texas Hold'em and Omaha) as modes of one entry.
 */
export interface LobbyEntry {
  id: "joker" | "japanese_joker" | "bura" | "poker" | "dominoes" | "backgammon" | "phurti" | "durak" | "uno";
  games: readonly GameType[];
}

export const LOBBY_ENTRIES: readonly LobbyEntry[] = [
  { id: "joker", games: ["joker"] },
  { id: "japanese_joker", games: ["japanese_joker"] },
  { id: "bura", games: ["bura3", "bura5"] },
  { id: "phurti", games: ["phurti"] },
  { id: "durak", games: ["durak"] },
  { id: "uno", games: ["uno"] },
  { id: "poker", games: ["holdem", "omaha"] },
  { id: "dominoes", games: ["dominoes"] },
  { id: "backgammon", games: ["backgammon"] },
];
