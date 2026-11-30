/**
 * Independent reference fixtures (docs/games/RULES_AUDIT.md). Every expected value below is written
 * out by hand from a published source or from the rules' arithmetic — never computed by the code
 * under test. Sources are named next to each block.
 */
import { describe, expect, it } from "vitest";
import { handScore, trickWinner } from "../games/joker";
import { bestHoldemHand, bestOmahaHand, buildPots, evaluate5, splitPot, uncalledExcess } from "../games/poker";
import { BURA_DECK_20 } from "../games/_bura/core";
import { BURA5_DECK, sumPoints as bura5Points } from "../games/bura5/rules";
import { roundHandPoints, ribaScore } from "../games/dominoes";
import { scoreDeal } from "../games/phurti";
import { roundPoints } from "../games/japanese_joker";
import { bearOffResult, startPosition, type ShortPosition } from "../games/backgammon";
import { DECK_52, makeDeck, type Card } from "../core/cards";

describe("Joker — pagat.com/exact/joker.html", () => {
  it("scores the worked examples of a 4-card deal (bid 3 won 3 = 200, 3/4 = 40, 4/3 = 30, 4/4 = 400)", () => {
    expect(handScore(3, 3, 4, "none")).toBe(200);
    expect(handScore(3, 4, 4, "none")).toBe(40);
    expect(handScore(4, 3, 4, "none")).toBe(30);
    expect(handScore(4, 4, 4, "none")).toBe(400);
  });
  it("pass and take nothing = 50; bid ≥ 1 and take nothing = 0 without khishti", () => {
    expect(handScore(0, 0, 9, "none")).toBe(50);
    expect(handScore(2, 0, 9, "none")).toBe(0);
    expect(handScore(0, 2, 9, "none")).toBe(20);
  });
  it("khishti variation: −200 in 1–8-card deals, −500 in nine-card deals (pagat 'classic'); house default −100 × cards", () => {
    expect(handScore(1, 0, 5, "classic")).toBe(-200);
    expect(handScore(1, 0, 9, "classic")).toBe(-500);
    expect(handScore(1, 0, 9, "perCard")).toBe(-900);
    expect(handScore(1, 0, 3, "perCard")).toBe(-300);
  });
  it("a high joker led in a plain suit is beaten by a trump from a player void in that suit; a later high joker beats an earlier one", () => {
    const led = { seat: 0, card: "X1", joker: { mode: "high" as const, suit: "H" as const } };
    expect(trickWinner([led, { seat: 1, card: "AH" }, { seat: 2, card: "6S" }, { seat: 3, card: "KH" }], "S", "trumpWins")).toBe(2);
    expect(trickWinner([led, { seat: 1, card: "AH" }, { seat: 2, card: "6S" }, { seat: 3, card: "KH" }], "S", "jokerWins")).toBe(0);
    expect(trickWinner([{ seat: 0, card: "AH" }, { seat: 1, card: "X1", joker: { mode: "high" } }, { seat: 2, card: "X2", joker: { mode: "high" } }, { seat: 3, card: "KH" }], "S", "trumpWins")).toBe(2);
    // A low joker led wins only when nobody follows, trumps or plays a high joker.
    const low = { seat: 0, card: "X1", joker: { mode: "low" as const, suit: "D" as const } };
    expect(trickWinner([low, { seat: 1, card: "AH" }, { seat: 2, card: "7C" }, { seat: 3, card: "KH" }], "S", "trumpWins")).toBe(0);
    expect(trickWinner([low, { seat: 1, card: "6D" }, { seat: 2, card: "7C" }, { seat: 3, card: "KH" }], "S", "trumpWins")).toBe(1);
  });
});

describe("Japanese Joker — owner's spec (11:7 → 4)", () => {
  it("scores the trick difference", () => {
    expect(roundPoints([11, 7])).toEqual([4, 0]);
    expect(roundPoints([9, 9])).toEqual([0, 0]);
    expect(roundPoints([0, 18], 3)).toEqual([0, 54]);
  });
});

describe("Bura — card points (pagat.com/aceten/bura.html: A 11, 10 10, K 4, Q 3, J 2)", () => {
  it("both packs hold exactly 120 points; the five-card pack has 36 cards, the three-card pack 20", () => {
    expect(BURA_DECK_20).toHaveLength(20);
    expect(BURA5_DECK).toHaveLength(36);
    // 4 suits × (11 + 10 + 4 + 3 + 2) = 120
    expect(bura5Points(BURA5_DECK)).toBe(4 * (11 + 10 + 4 + 3 + 2));
    expect(bura5Points(BURA_DECK_20)).toBe(120);
  });
});

describe("Poker hand rankings (standard rankings; TDA rules for pots and odd chips)", () => {
  const cat = (cards: Card[]) => evaluate5(cards).category;
  it("recognises all ten categories, including the wheel and the royal flush", () => {
    expect(cat(["AS", "KS", "QS", "JS", "TS"])).toBe("royal_flush");
    expect(cat(["5H", "4H", "3H", "2H", "AH"])).toBe("straight_flush");
    expect(cat(["9C", "9D", "9H", "9S", "2C"])).toBe("four_of_a_kind");
    expect(cat(["3C", "3D", "3H", "KS", "KC"])).toBe("full_house");
    expect(cat(["2D", "7D", "9D", "JD", "KD"])).toBe("flush");
    expect(cat(["5C", "4D", "3H", "2S", "AC"])).toBe("straight");
    expect(cat(["QC", "QD", "QH", "7S", "2C"])).toBe("three_of_a_kind");
    expect(cat(["JC", "JD", "4H", "4S", "AC"])).toBe("two_pair");
    expect(cat(["TC", "TD", "8H", "4S", "AC"])).toBe("one_pair");
    expect(cat(["KC", "JD", "8H", "4S", "2C"])).toBe("high_card");
    expect(cat(["QS", "KH", "AD", "2C", "3S"])).toBe("high_card"); // no wrap-around straight
  });
  it("the wheel is the lowest straight; kickers decide equal pairs", () => {
    expect(evaluate5(["6C", "5D", "4H", "3S", "2C"]).value).toBeGreaterThan(evaluate5(["5C", "4D", "3H", "2S", "AC"]).value);
    expect(evaluate5(["AC", "AD", "KH", "7S", "2C"]).value).toBeGreaterThan(evaluate5(["AH", "AS", "QH", "JS", "TC"]).value);
    expect(evaluate5(["AC", "AD", "KH", "7S", "2C"]).value).toBe(evaluate5(["AH", "AS", "KD", "7C", "2D"]).value);
  });
  it("Omaha uses exactly two hole cards and three board cards", () => {
    // Four hearts on the board and ONE heart in hand: no flush in Omaha (a flush in Hold'em).
    const board = ["2H", "7H", "9H", "KH", "3C"];
    expect(bestOmahaHand(["AH", "AS", "8C", "8D"], board).category).toBe("one_pair");
    expect(bestHoldemHand(["AH", "8C"], board).category).toBe("flush");
    // Four of a kind on board cannot be used whole: best is three of a kind with two hole cards.
    expect(bestOmahaHand(["AC", "KD", "2S", "3D"], ["9C", "9D", "9H", "9S", "4C"]).category).toBe("three_of_a_kind");
    // A straight needs two hole cards: board 5-6-7 plus hole 8-9.
    expect(bestOmahaHand(["8C", "9D", "KS", "KH"], ["5C", "6D", "7H", "QS", "2C"]).category).toBe("straight");
  });
  it("side pots: all-ins of 100 and 300, a bet of 500 and a folded 200 → main 400, side 500, uncalled 200 back", () => {
    // Seats: 0 all-in 100, 1 folded after 200, 2 all-in 300, 3 bet 500 (nobody matched beyond 300).
    const totals = [100, 200, 300, 500];
    const live = [true, false, true, true];
    expect(uncalledExcess(totals)).toEqual({ seat: 3, amount: 200 });
    const after = [100, 200, 300, 300];
    const pots = buildPots(after, live);
    // main pot: 4 × 100 = 400 (seat 0, 2, 3 eligible); side: 100 (seat 1) + 200 + 200 = 500 (seats 2, 3).
    expect(pots).toEqual([
      { amount: 400, eligible: [0, 2, 3] },
      { amount: 500, eligible: [2, 3] },
    ]);
    expect(pots.reduce((s, p) => s + p.amount, 0) + 200).toBe(100 + 200 + 300 + 500);
  });
  it("an odd chip goes to the first winner left of the button", () => {
    expect(splitPot(101, [4, 1])).toEqual([
      [4, 51],
      [1, 50],
    ]);
    expect(splitPot(10, [2, 5, 7])).toEqual([
      [2, 4],
      [5, 3],
      [7, 3],
    ]);
  });
});

describe("Dominoes — owner's spec rounding and riba", () => {
  it("rounds up to a multiple of five (0, 1→5, 5, 6→10, 11→15)", () => {
    expect([0, 1, 4, 5, 6, 9, 10, 11].map((n) => roundHandPoints(n))).toEqual([0, 5, 5, 5, 10, 10, 10, 15]);
  });
  it("blocked hand: fewer pips receives the opponent's pips rounded up; equal pips go to the pot", () => {
    expect(ribaScore({ pips: [7, 12], blocker: 0, doublesBy: [], bazaarDoubles: false })).toMatchObject({ receiver: 0, points: 15, pot: 0, scenarios: [1] });
    expect(ribaScore({ pips: [9, 9], blocker: 1, doublesBy: [], bazaarDoubles: false })).toMatchObject({ receiver: null, points: 0, pot: 20, scenarios: [1, 2] });
    expect(ribaScore({ pips: [3, 8], blocker: 1, doublesBy: [1], bazaarDoubles: false, value: 2 })).toMatchObject({ receiver: 0, points: 20, scenarios: [4] });
  });
});

describe("Phurti — owner's spec thresholds (most cards ≥ 27, most clubs ≥ 7)", () => {
  const clubs = makeDeck(["2", "3", "4", "5", "6", "7", "8", "9", "T", "J", "Q", "K", "A"], ["C"]);
  const others = DECK_52.filter((c) => !c.endsWith("C"));
  it("27 cards and 7 clubs score; 26 : 26 and 6 clubs score nothing", () => {
    // Side 0: 7 clubs (incl. 2♣) + 20 others = 27 cards; side 1: 6 clubs + 19 others = 25 → total 52 incl. 10♦ on side 1.
    const side0 = [...clubs.slice(0, 7), ...others.filter((c) => c !== "TD").slice(0, 20)];
    const side1 = DECK_52.filter((c) => !side0.includes(c));
    expect(side0).toHaveLength(27);
    const r = scoreDeal([side0, side1]);
    expect(r.total).toEqual([2 + 1 + 0 + 1, 1]); // cards 2, clubs 1, 2♣ 1 | 10♦ 1
    // 26 : 26 with 6 clubs against 7: only the clubs point is decided by count.
    const a = [...clubs.slice(0, 6), ...others.filter((c) => c !== "TD").slice(0, 20)];
    const b = DECK_52.filter((c) => !a.includes(c));
    expect([a.length, b.length]).toEqual([26, 26]);
    expect(scoreDeal([a, b]).points.cards).toEqual([0, 0]);
    expect(scoreDeal([a, b]).points.clubs).toEqual([0, 1]);
  });
});

describe("Backgammon — gammon / backgammon (single 1, gammon 2, backgammon 3)", () => {
  const empty = (): ShortPosition => ({ points: new Array<number>(24).fill(0), bar: [0, 0], off: [15, 0] });
  it("loser bore off one checker: single; none and nothing in the winner's home: gammon; a checker in the winner's home or on the bar: backgammon", () => {
    const single = empty();
    single.off[1] = 1;
    single.points[12] = -14;
    expect(bearOffResult(single, 0)).toBe("single");
    const gammon = empty();
    gammon.points[12] = -15;
    expect(bearOffResult(gammon, 0)).toBe("mars");
    const bg = empty();
    bg.points[12] = -14;
    bg.points[2] = -1; // player 0's 3-point: inside the winner's home board
    expect(bearOffResult(bg, 0)).toBe("koks");
    expect(startPosition().points.reduce((s, n) => s + Math.abs(n), 0)).toBe(30);
  });
});
