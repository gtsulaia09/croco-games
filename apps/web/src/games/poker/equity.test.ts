import { describe, expect, it } from "vitest";
import { evaluate5 } from "@corpo/game-engine/games/poker";
import { eval5, winChance } from "./equity";

const RANKS = "23456789TJQKA";
const SUITS = "SHDC";
const DECK = [...RANKS].flatMap((r) => [...SUITS].map((s) => r + s));
const code = (c: string) => RANKS.indexOf(c[0]!) * 4 + SUITS.indexOf(c[1]!);

describe("winChance", () => {
  it("orders five-card hands exactly as the game's own evaluator does", () => {
    let seed = 7;
    const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    const deal = () => {
      const d = DECK.slice();
      const out: string[] = [];
      while (out.length < 5) out.push(d.splice(Math.floor(rand() * d.length), 1)[0]!);
      return out;
    };
    for (let i = 0; i < 3000; i++) {
      const a = deal();
      const b = deal();
      const engine = Math.sign(evaluate5(a).value - evaluate5(b).value);
      const ours = Math.sign(eval5(...(a.map(code) as [number, number, number, number, number])) - eval5(...(b.map(code) as [number, number, number, number, number])));
      expect(ours).toBe(engine);
    }
  });

  it("pocket aces against one player win about 85% before the flop", () => {
    const p = winChance({ variant: "holdem", hole: ["AS", "AH"], board: [], opponents: 1 }, 4000)!;
    expect(p).toBeGreaterThan(0.81);
    expect(p).toBeLessThan(0.89);
  });

  it("gets lower with more players still in the hand", () => {
    const one = winChance({ variant: "holdem", hole: ["AS", "AH"], board: [], opponents: 1 }, 2000)!;
    const four = winChance({ variant: "holdem", hole: ["AS", "AH"], board: [], opponents: 4 }, 2000)!;
    expect(four).toBeLessThan(one - 0.2);
  });

  it("a made royal flush always wins, and the same spot gives the same number", () => {
    const spot = {
      variant: "holdem" as const,
      hole: ["AS", "KS"],
      board: ["QS", "JS", "TS", "2D", "3C"],
      opponents: 3,
    };
    expect(winChance(spot)).toBe(1);
    const flop = {
      variant: "holdem" as const,
      hole: ["7D", "2C"],
      board: ["KS", "9H", "4D"],
      opponents: 2,
    };
    expect(winChance(flop)).toBe(winChance(flop));
  });

  it("a board everyone shares splits the pot", () => {
    const p = winChance({
      variant: "holdem",
      hole: ["2C", "3D"],
      board: ["AS", "KS", "QS", "JS", "TS"],
      opponents: 1,
    })!;
    expect(p).toBe(0.5);
  });

  it("works for Omaha, and gives nothing without cards or opponents", () => {
    const p = winChance({
      variant: "omaha",
      hole: ["AS", "AH", "KS", "KH"],
      board: ["2D", "7C", "9S"],
      opponents: 2,
    })!;
    expect(p).toBeGreaterThan(0.2);
    expect(p).toBeLessThan(0.9);
    expect(winChance({ variant: "holdem", hole: [], board: [], opponents: 1 })).toBeNull();
    expect(
      winChance({
        variant: "holdem",
        hole: ["AS", "AH"],
        board: [],
        opponents: 0,
      }),
    ).toBeNull();
  });
});
