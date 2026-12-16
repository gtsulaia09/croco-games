import { describe, expect, it } from "vitest";
import { GAME_TYPES } from "@corpo/shared/client";
import { isVisibleGame, LOBBY_ENTRIES, VISIBLE_GAMES } from "./availability";

describe("public game availability", () => {
  it("shows every game in the catalog except Mafia", () => {
    expect([...VISIBLE_GAMES].sort()).toEqual(GAME_TYPES.filter((g) => g !== "mafia").sort());
    for (const g of GAME_TYPES) expect(isVisibleGame(g)).toBe(g !== "mafia");
  });

  it("offers only Texas Hold'em and Omaha as poker games", () => {
    expect(GAME_TYPES).not.toContain("shortdeck");
    expect(GAME_TYPES).not.toContain("omaha_hilo");
    expect(LOBBY_ENTRIES.find((e) => e.id === "poker")?.games).toEqual(["holdem", "omaha"]);
  });

  it("lobby entries cover exactly the visible games, each once", () => {
    const games = LOBBY_ENTRIES.flatMap((e) => e.games);
    expect(new Set(games).size).toBe(games.length);
    expect([...games].sort()).toEqual([...VISIBLE_GAMES].sort());
  });
});
