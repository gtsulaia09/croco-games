/**
 * Game catalog shared by the frontend, the Worker and the engines.
 * Every game type has its own engine, leaderboard and statistics.
 *
 * Short Deck and Omaha Hi-Lo were removed (owner's decision, 2026-11-29): poker is Texas Hold'em
 * and Omaha only. Their old rows stay in the database for match history but are disabled.
 */
export const GAME_TYPES = [
  "joker",
  "japanese_joker",
  "bura3",
  "bura5",
  "holdem",
  "omaha",
  "dominoes",
  "backgammon",
  "phurti",
  "durak",
  "uno",
] as const;

export type GameType = (typeof GAME_TYPES)[number];

export type GameFamily = "joker" | "bura" | "poker" | "dominoes" | "backgammon" | "phurti" | "durak" | "uno";

export interface GameInfo {
  readonly type: GameType;
  readonly family: GameFamily;
  readonly minPlayers: number;
  readonly maxPlayers: number;
  readonly defaultPlayers: number;
  /** Allowed table sizes when not every count between min and max is valid (e.g. 2 or 4). */
  readonly seatCounts?: readonly number[];
  /** i18n key prefix, e.g. `games.joker.name` */
  readonly i18nKey: string;
}

export const GAME_CATALOG: Readonly<Record<GameType, GameInfo>> = {
  /** Four players; with the `pairs` option two teams of two (seats 0+2 against 1+3). */
  joker: { type: "joker", family: "joker", minPlayers: 4, maxPlayers: 4, defaultPlayers: 4, i18nKey: "games.joker" },
  japanese_joker: {
    type: "japanese_joker",
    family: "joker",
    minPlayers: 2,
    maxPlayers: 2,
    defaultPlayers: 2,
    i18nKey: "games.japanese_joker",
  },
  bura3: { type: "bura3", family: "bura", minPlayers: 2, maxPlayers: 2, defaultPlayers: 2, i18nKey: "games.bura3" },
  /** One against one, or two teams of two (seats 0+2 against 1+3). */
  bura5: { type: "bura5", family: "bura", minPlayers: 2, maxPlayers: 4, defaultPlayers: 2, seatCounts: [2, 4], i18nKey: "games.bura5" },
  holdem: { type: "holdem", family: "poker", minPlayers: 2, maxPlayers: 10, defaultPlayers: 6, i18nKey: "games.holdem" },
  omaha: { type: "omaha", family: "poker", minPlayers: 2, maxPlayers: 10, defaultPlayers: 6, i18nKey: "games.omaha" },
  dominoes: { type: "dominoes", family: "dominoes", minPlayers: 2, maxPlayers: 2, defaultPlayers: 2, i18nKey: "games.dominoes" },
  backgammon: {
    type: "backgammon",
    family: "backgammon",
    minPlayers: 2,
    maxPlayers: 2,
    defaultPlayers: 2,
    i18nKey: "games.backgammon",
  },
  /** Two players, or two teams of two (seats 0+2 against 1+3). */
  phurti: { type: "phurti", family: "phurti", minPlayers: 2, maxPlayers: 4, defaultPlayers: 2, seatCounts: [2, 4], i18nKey: "games.phurti" },
  /** დურაკა — Russian Durak: 2–6 players (Classic: 2–5), no teams. */
  durak: { type: "durak", family: "durak", minPlayers: 2, maxPlayers: 6, defaultPlayers: 4, i18nKey: "games.durak" },
  /** ერთი — shedding game on the classic 108-card deck: 2–10 players, or two teams of two (`mode: "teams"`). */
  uno: { type: "uno", family: "uno", minPlayers: 2, maxPlayers: 10, defaultPlayers: 4, i18nKey: "games.uno" },
};

/**
 * Whether a table of this game is played by two teams of two (partners sit opposite: seats 0+2
 * against 1+3). Joker only with its `pairs` option, uno only in its `teams` mode.
 */
export function isTeamTable(type: GameType, players: number, config?: Readonly<Record<string, unknown>>): boolean {
  if (players !== 4) return false;
  if (type === "bura5" || type === "phurti") return true;
  if (type === "uno") return config?.["mode"] === "teams";
  return type === "joker" && config?.["pairs"] === true;
}

export function isGameType(value: unknown): value is GameType {
  return typeof value === "string" && (GAME_TYPES as readonly string[]).includes(value);
}

export const BOT_DIFFICULTIES = ["easy", "medium", "hard"] as const;
export type BotDifficulty = (typeof BOT_DIFFICULTIES)[number];

/** Valid table sizes of a game. */
export function allowedSeatCounts(type: GameType): number[] {
  const info = GAME_CATALOG[type];
  if (info.seatCounts) return [...info.seatCounts];
  return Array.from({ length: info.maxPlayers - info.minPlayers + 1 }, (_, i) => info.minPlayers + i);
}
