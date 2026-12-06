import { describe, expect, it } from "vitest";
import { DECK_52, rankValue, suitOf, type Card } from "../../core/cards";
import { combos } from "../../core/combinatorics";
import { simulate, testCtx } from "../../testing";
import {
  bestHoldemHand,
  bestOmahaHand,
  buildPots,
  buyInRange,
  CATEGORY_ORDER,
  evaluate5,
  holdemEngine,
  omahaEngine,
  pokerConfigSchema,
  POKER_TABLE_STAKES,
  raiseRange,
  splitPot,
  uncalledExcess,
  type HandCategory,
  type PokerAction,
  type PokerState,
} from "./index";

type Engine = typeof holdemEngine;
const cfg = (over: Record<string, unknown> = {}) => pokerConfigSchema.parse(over);
const v = (cards: string) => evaluate5(cards.split(" "));
const cards = (s: string) => s.split(" ");

function table(engine: Engine, n: number, over: Record<string, unknown> = {}, seed = 42): PokerState {
  return engine.create(cfg({ startingChips: 1000, smallBlind: 5, bigBlind: 10, ...over }), n, testCtx(seed));
}

/** Sets each seat's TOTAL stack for the current hand (blinds already posted stay posted). */
function stacks(s: PokerState, amounts: number[]): PokerState {
  amounts.forEach((a, i) => {
    const p = s.players[i]!;
    p.chips = a - p.total;
    if (p.chips < 0) throw new Error("stack below posted blind");
    p.allIn = p.chips === 0;
  });
  return s;
}

/** Gives every seat known hole cards and stacks the deck so the board comes out as `board`. */
function rig(s: PokerState, holes: string[], board: string): PokerState {
  const hs = holes.map(cards);
  const [f1, f2, f3, t, r] = cards(board);
  const used = new Set([...hs.flat(), ...cards(board)]);
  const spare = DECK_52.filter((c) => !used.has(c));
  hs.forEach((h, i) => (s.players[i]!.hole = h));
  // pop() order: burn, flop ×3, burn, turn, burn, river.
  s.deck = [...spare.slice(3), r!, spare[0]!, t!, spare[1]!, f3!, f2!, f1!, spare[2]!];
  return s;
}

function act(engine: Engine, s: PokerState, action: PokerAction, seat = s.toAct!): PokerState {
  const r = engine.apply(s, seat, action, testCtx(1));
  if (!r.ok) throw new Error(`${r.error} (seat ${seat}, ${JSON.stringify(action)})`);
  return r.state;
}

/** Check/call until the current hand ends. */
function checkDown(engine: Engine, s: PokerState): PokerState {
  const hand = s.handNumber;
  while (s.handNumber === hand && s.phase !== "over") {
    const seat = s.toAct!;
    s = act(engine, s, s.currentBet - s.players[seat]!.street > 0 ? { type: "call" } : { type: "check" });
  }
  return s;
}

function totalChips(s: PokerState): number {
  return s.players.reduce((a, p) => a + p.chips + p.total, 0);
}

function wonBy(s: PokerState, seat: number): number {
  return s.lastHand!.awards.filter((a) => a.seat === seat).reduce((t, a) => t + a.amount, 0);
}

/** Independent, naive classification of five cards (cross-check for the evaluator). */
function naiveCategory(five: Card[]): HandCategory {
  const r = five.map(rankValue).sort((a, b) => a - b);
  const counts = [...new Set(r)].map((x) => r.filter((y) => y === x).length).sort((a, b) => b - a);
  const flush = new Set(five.map(suitOf)).size === 1;
  const distinct = new Set(r).size === 5;
  const wheel = distinct && r.join() === "2,3,4,5,14";
  const straight = distinct && (r[4]! - r[0]! === 4 || wheel);
  if (straight && flush) return r[0] === 10 ? "royal_flush" : "straight_flush";
  if (counts[0] === 4) return "four_of_a_kind";
  if (counts[0] === 3 && counts[1] === 2) return "full_house";
  if (flush) return "flush";
  if (straight) return "straight";
  if (counts[0] === 3) return "three_of_a_kind";
  if (counts[0] === 2 && counts[1] === 2) return "two_pair";
  if (counts[0] === 2) return "one_pair";
  return "high_card";
}

function randomCards(n: number, seed: number): Card[] {
  const rng = testCtx(seed).rng;
  const deck = [...DECK_52];
  const out: Card[] = [];
  for (let i = 0; i < n; i++) out.push(deck.splice(rng.int(deck.length), 1)[0]!);
  return out;
}

describe("hand evaluator: rankings", () => {
  it("orders all ten categories, royal flush highest", () => {
    const hands: Array<[string, HandCategory]> = [
      ["2S 5H 7D 9C JS", "high_card"],
      ["2S 2H 7D 9C JS", "one_pair"],
      ["2S 2H 7D 7C JS", "two_pair"],
      ["2S 2H 2D 9C JS", "three_of_a_kind"],
      ["5S 6H 7D 8C 9S", "straight"],
      ["2H 5H 7H 9H JH", "flush"],
      ["2S 2H 2D 9C 9S", "full_house"],
      ["2S 2H 2D 2C 9S", "four_of_a_kind"],
      ["5H 6H 7H 8H 9H", "straight_flush"],
      ["TS JS QS KS AS", "royal_flush"],
    ];
    expect(hands.map(([, c]) => c)).toEqual(CATEGORY_ORDER);
    const values = hands.map(([h, c]) => {
      expect(v(h).category).toBe(c);
      return v(h).value;
    });
    for (let i = 1; i < values.length; i++) expect(values[i]).toBeGreaterThan(values[i - 1]!);
  });

  it("matches an independent classifier on 3000 random five-card hands", () => {
    for (let seed = 1; seed <= 3000; seed++) {
      const five = randomCards(5, seed);
      expect(evaluate5(five).category).toBe(naiveCategory(five));
    }
  });

  it("ace-high and ace-low (A-2-3-4-5) straights; no wrap-around", () => {
    expect(v("TS JH QD KC AS").category).toBe("straight");
    expect(v("AS 2H 3D 4C 5S").category).toBe("straight");
    expect(v("AS 2H 3D 4C 5S").value).toBeLessThan(v("2H 3D 4C 5S 6S").value);
    expect(v("TS JH QD KC AS").value).toBeGreaterThan(v("9S TH JD QC KS").value);
    expect(v("QS KH AD 2C 3S").category).toBe("high_card");
    expect(v("AH 2H 3H 4H 5H").category).toBe("straight_flush");
    expect(v("AH 2H 3H 4H 5H").value).toBeLessThan(v("2C 3C 4C 5C 6C").value);
  });

  it("compares kickers in every category", () => {
    // High card down to the fifth card.
    expect(v("AS KH 9D 7C 3S").value).toBeGreaterThan(v("AH KD 9C 7S 2H").value);
    // Pair: pair first, then kickers.
    expect(v("AS AH KD 9C 2S").value).toBeGreaterThan(v("AS AH QD JC TS").value);
    expect(v("KS KH 3D 4C 2S").value).toBeLessThan(v("AS AH 3D 4C 2H").value);
    // Two pair: high pair, low pair, kicker.
    expect(v("KS KH 5D 5C 2S").value).toBeGreaterThan(v("KS KH 4D 4C AS").value);
    expect(v("KS KH 5D 5C 3S").value).toBeGreaterThan(v("KD KC 5H 5S 2S").value);
    // Trips kickers.
    expect(v("7S 7H 7D AC 2S").value).toBeGreaterThan(v("7S 7H 7D KC QS").value);
    // Flush compares all five cards.
    expect(v("AH JH 9H 7H 3H").value).toBeGreaterThan(v("AS JS 9S 7S 2S").value);
    // Full house: trips before the pair.
    expect(v("KS KH KD 2C 2S").value).toBeGreaterThan(v("QS QH QD AC AS").value);
    // Quads kicker.
    expect(v("9S 9H 9D 9C AS").value).toBeGreaterThan(v("9S 9H 9D 9C KS").value);
  });

  it("equal hands tie exactly regardless of suits", () => {
    expect(v("AS KH 9D 7C 3S").value).toBe(v("AH KD 9C 7S 3H").value);
    expect(v("5S 6H 7D 8C 9S").value).toBe(v("5H 6D 7C 8S 9H").value);
  });

  it("rejects malformed input", () => {
    expect(() => evaluate5(cards("AS KS QS JS"))).toThrow();
    expect(() => evaluate5(cards("AS AS QS JS TS"))).toThrow();
  });
});

describe("Texas Hold'em hand selection", () => {
  it("picks the best five of seven (0, 1 or 2 hole cards)", () => {
    expect(bestHoldemHand(cards("AH KH"), cards("QH JH TH 2C 3D")).category).toBe("royal_flush");
    // The board plays: both hole cards unused.
    const board = bestHoldemHand(cards("2C 3D"), cards("5S 6S 7S 8S 9S"));
    expect(board.category).toBe("straight_flush");
    // One hole card.
    expect(bestHoldemHand(cards("AS 2D"), cards("KS QS JS 4H 9S")).category).toBe("flush");
  });

  it("handles duplicate ranks: three pairs play the best two plus the best kicker", () => {
    const h = bestHoldemHand(cards("AH 2C"), cards("AD KS KD 2D QH"));
    expect(h.category).toBe("two_pair");
    expect(h.value).toBe(v("AH AD KS KD QH").value);
    // Two sets make a full house with the higher set as trips.
    expect(bestHoldemHand(cards("9H 9C"), cards("9D 4S 4D 4H 2C")).value).toBe(v("9H 9C 9D 4S 4D").value);
  });

  it("equals brute force over all 21 combinations", () => {
    for (let seed = 1; seed <= 300; seed++) {
      const c = randomCards(7, seed);
      const best = Math.max(...combos(c, 5).map((f) => evaluate5(f).value));
      expect(bestHoldemHand(c.slice(0, 2), c.slice(2)).value).toBe(best);
    }
  });

  it("requires exactly two hole cards", () => {
    expect(() => bestHoldemHand(cards("AH KH QH"), cards("2C 3D 4S 5H 9C"))).toThrow();
  });
});

describe("Omaha: exactly two hole cards and exactly three board cards", () => {
  it("four hearts in hand + one on board is NOT a flush", () => {
    expect(bestOmahaHand(cards("AH KH QH JH"), cards("2H 7C 8D 9S 3C")).category).not.toBe("flush");
  });
  it("four hearts on board + one in hand is NOT a flush", () => {
    expect(bestOmahaHand(cards("AH KC QD JS"), cards("2H 7H 8H 9H 3C")).category).not.toBe("flush");
  });
  it("two hearts in hand + three on board IS a flush", () => {
    expect(bestOmahaHand(cards("AH KH QD JS"), cards("2H 7H 8H 9C 3C")).category).toBe("flush");
  });
  it("board quads cannot be used as quads", () => {
    expect(bestOmahaHand(cards("2C 3D 5S 7H"), cards("KS KH KD KC 9S")).category).toBe("three_of_a_kind");
  });
  it("a straight on the board does not play", () => {
    expect(bestOmahaHand(cards("2C 2D 7H 8S"), cards("TS JH QD KC AC")).category).toBe("one_pair");
  });
  it("a straight needing only ONE hole card is invalid", () => {
    expect(bestOmahaHand(cards("9C 2D 2H 3S"), cards("TS JH QD KC 4C")).category).toBe("one_pair");
  });
  it("three hole cards cannot make a full house with two board cards", () => {
    // AAA in hand + KK on board would be a full house in Hold'em logic; Omaha: AA + KK? → two pair.
    expect(bestOmahaHand(cards("AS AH AD 2C"), cards("KS KH 7D 8C 3S")).category).toBe("two_pair");
  });
  it("always uses exactly two hole cards and equals brute force over the 60 legal combinations", () => {
    for (let seed = 1; seed <= 300; seed++) {
      const c = randomCards(9, seed);
      const hole = c.slice(0, 4);
      const board = c.slice(4);
      const best = bestOmahaHand(hole, board);
      expect(best.cards.filter((x) => hole.includes(x))).toHaveLength(2);
      expect(best.cards.filter((x) => board.includes(x))).toHaveLength(3);
      let brute = 0;
      for (const h of combos(hole, 2)) for (const b of combos(board, 3)) brute = Math.max(brute, evaluate5([...h, ...b]).value);
      expect(best.value).toBe(brute);
    }
  });
  it("requires exactly four hole cards", () => {
    expect(() => bestOmahaHand(cards("AH KH"), cards("2C 3D 4S 5H 9C"))).toThrow();
  });
});

describe("pots", () => {
  it("builds main and side pots from contributions (folded chips are dead money)", () => {
    expect(buildPots([100, 300, 300, 50], [true, true, true, false])).toEqual([
      { amount: 350, eligible: [0, 1, 2] },
      { amount: 400, eligible: [1, 2] },
    ]);
  });
  it("conserves every chip", () => {
    const totals = [37, 500, 120, 120, 9];
    const pots = buildPots(totals, [true, true, false, true, true]);
    expect(pots.reduce((s, p) => s + p.amount, 0)).toBe(totals.reduce((s, t) => s + t, 0));
  });
  it("finds the uncalled part of a bet", () => {
    expect(uncalledExcess([500, 100, 20])).toEqual({ seat: 0, amount: 400 });
    expect(uncalledExcess([300, 300, 20])).toBeNull();
  });
  it("gives odd chips to the first winners in order", () => {
    expect(splitPot(33, [2, 0])).toEqual([
      [2, 17],
      [0, 16],
    ]);
    expect(splitPot(10, [1, 2, 0])).toEqual([
      [1, 4],
      [2, 3],
      [0, 3],
    ]);
  });
});

describe("table stakes / buy-in configuration", () => {
  it("minimum buy-in is 20 big blinds (one constant)", () => {
    expect(POKER_TABLE_STAKES.minBuyInBigBlinds).toBe(20);
    expect(buyInRange(10).min).toBe(200);
    expect(pokerConfigSchema.safeParse({ bigBlind: 10, smallBlind: 5, startingChips: 200 }).success).toBe(true);
    expect(pokerConfigSchema.safeParse({ bigBlind: 10, smallBlind: 5, startingChips: 199 }).success).toBe(false);
    expect(pokerConfigSchema.safeParse({ bigBlind: 100, smallBlind: 50, startingChips: 1000 }).success).toBe(false);
  });
  it("rejects a small blind larger than the big blind", () => {
    expect(pokerConfigSchema.safeParse({ smallBlind: 20, bigBlind: 10 }).success).toBe(false);
  });
  it("accepts and ignores the removed Short Deck keys of old saved rooms", () => {
    expect(pokerConfigSchema.safeParse({ tripsBeatStraight: true, shortDeckBlinds: "button" }).success).toBe(true);
  });
  it("every player starts with the buy-in and the defaults are valid", () => {
    const s = holdemEngine.create(cfg(), 6, testCtx(1));
    expect(totalChips(s)).toBe(6 * 1000);
  });
});

describe("dealing", () => {
  it("Hold'em deals two private cards each and the board 3 + 1 + 1 with burns", () => {
    let s = table(holdemEngine, 4);
    expect(s.players.every((p) => p.hole.length === 2)).toBe(true);
    const all = [...s.players.flatMap((p) => p.hole), ...s.deck];
    expect(new Set(all).size).toBe(52);
    expect(s.deck).toHaveLength(52 - 8);
    const sizes: Array<[string, number, number]> = [];
    const hand = s.handNumber;
    while (s.handNumber === hand) {
      const before = s.phase;
      s = act(holdemEngine, s, s.currentBet - s.players[s.toAct!]!.street > 0 ? { type: "call" } : { type: "check" });
      if (s.handNumber === hand && s.phase !== before) sizes.push([s.phase, s.board.length, s.deck.length]);
    }
    expect(sizes).toEqual([
      ["flop", 3, 44 - 4],
      ["turn", 4, 44 - 6],
      ["river", 5, 44 - 8],
    ]);
    expect(s.lastHand!.board).toHaveLength(5);
  });

  it("Omaha deals exactly four private cards each", () => {
    const s = table(omahaEngine, 6);
    expect(s.players.every((p) => p.hole.length === 4)).toBe(true);
    expect(new Set(s.players.flatMap((p) => p.hole)).size).toBe(24);
    expect(omahaEngine.view(s, 0).holeCards).toBe(4);
    expect(holdemEngine.view(table(holdemEngine, 2), 0).holeCards).toBe(2);
  });

  it("both games seat 2 to 10 players; Omaha defaults to Pot-Limit, Hold'em to No-Limit", () => {
    expect(holdemEngine.seatLimits(cfg())).toEqual({ min: 2, max: 10 });
    expect(omahaEngine.seatLimits(cfg())).toEqual({ min: 2, max: 10 });
    expect(table(holdemEngine, 10).players).toHaveLength(10);
    expect(table(omahaEngine, 10).players.every((p) => p.hole.length === 4)).toBe(true);
    expect(table(holdemEngine, 2).config.bettingStructure).toBe("no_limit");
    expect(table(omahaEngine, 2).config.bettingStructure).toBe("pot_limit");
  });
});

describe("button, blinds and turn order", () => {
  it("first player seated gets the button; it moves one seat clockwise every hand", () => {
    let s = table(holdemEngine, 4);
    const dealers: number[] = [];
    for (let h = 0; h < 5; h++) {
      dealers.push(s.dealer);
      const v0 = holdemEngine.view(s, null);
      expect([v0.sb, v0.bb]).toEqual([(s.dealer + 1) % 4, (s.dealer + 2) % 4]);
      expect(s.players[(s.dealer + 1) % 4]!.street).toBe(5);
      expect(s.players[(s.dealer + 2) % 4]!.street).toBe(10);
      // Everybody folds to the big blind.
      while (s.handNumber === h + 1) s = act(holdemEngine, s, { type: "fold" });
    }
    expect(dealers).toEqual([0, 1, 2, 3, 0]);
  });

  it("preflop starts left of the big blind and ends on the big blind; postflop starts left of the button", () => {
    let s = table(holdemEngine, 4); // D 0, SB 1, BB 2
    const pre: number[] = [];
    while (s.phase === "preflop") {
      pre.push(s.toAct!);
      s = act(holdemEngine, s, s.toAct === 1 ? { type: "fold" } : s.currentBet - s.players[s.toAct!]!.street > 0 ? { type: "call" } : { type: "check" });
    }
    expect(pre).toEqual([3, 0, 1, 2]);
    // SB folded: the next active player left of the button opens the flop.
    const post: number[] = [];
    while (s.phase === "flop") {
      post.push(s.toAct!);
      s = act(holdemEngine, s, { type: "check" });
    }
    expect(post).toEqual([2, 3, 0]);
  });

  it("gives the big blind the option to check or raise when nobody raised", () => {
    let s = table(holdemEngine, 4);
    for (let i = 0; i < 3; i++) s = act(holdemEngine, s, { type: "call" });
    expect(s.toAct).toBe(2);
    expect(s.phase).toBe("preflop");
    const legal = holdemEngine.legalActions(s, 2).map((a) => a.type);
    expect(legal).toEqual(expect.arrayContaining(["check", "raise"]));
    expect(legal).not.toContain("call");
    s = act(holdemEngine, s, { type: "check" });
    expect(s.phase).toBe("flop");
  });

  it("heads-up: the button posts the small blind and acts first preflop, the big blind acts first after the flop", () => {
    let s = table(holdemEngine, 2);
    expect(s.dealer).toBe(0);
    expect(s.players[0]!.street).toBe(5);
    expect(s.players[1]!.street).toBe(10);
    expect(s.toAct).toBe(0);
    s = act(holdemEngine, s, { type: "call" });
    expect(s.toAct).toBe(1); // BB option
    s = act(holdemEngine, s, { type: "check" });
    expect(s.phase).toBe("flop");
    expect(s.toAct).toBe(1);
    s = act(holdemEngine, s, { type: "check" });
    expect(s.toAct).toBe(0);
    // Next hand: the button moves and its new owner posts the small blind.
    s = act(holdemEngine, s, { type: "check" });
    s = checkDown(holdemEngine, s);
    expect(s.dealer).toBe(1);
    expect(s.players[1]!.street).toBe(5);
    expect(s.toAct).toBe(1);
  });

  it("a player who cannot cover the big blind is all-in; the others still owe the full big blind", () => {
    let s = table(holdemEngine, 3); // D 0 (UTG), SB 1, BB 2
    s.players[0]!.chips = 4;
    s = act(holdemEngine, s, { type: "fold" });
    s = act(holdemEngine, s, { type: "fold" }); // BB wins; hand 2: D 1, SB 2, BB 0
    expect(s.handNumber).toBe(2);
    expect(s.players[0]!.allIn).toBe(true);
    expect(s.players[0]!.street).toBe(4);
    expect(s.toAct).toBe(1);
    expect(holdemEngine.view(s, 1).you!.toCall).toBe(10);
  });

  it("heads-up: a big blind all-in for less than the small blind leaves nothing to decide; the excess is returned", () => {
    let s = table(holdemEngine, 2);
    s.players[0]!.chips = 4; // seat 0 has 4 left after folding its 5 small blind
    s = act(holdemEngine, s, { type: "fold" });
    // Hand 2 (seat 1 button/SB 5, seat 0 BB all-in 4) runs out with no action.
    expect(s.lastHand!.handNumber).toBe(2);
    expect(s.lastHand!.refunded).toEqual([{ seat: 1, amount: 1 }]);
    expect(s.lastHand!.board).toHaveLength(5);
    expect(totalChips(s)).toBe(1000 + 5 + 4);
  });
});

describe("betting validation", () => {
  it("rejects out-of-turn and duplicate actions, checks facing a bet, and calls with nothing to call", () => {
    let s = table(holdemEngine, 3);
    const first = s.toAct!;
    expect(holdemEngine.apply(s, (first + 1) % 3, { type: "fold" }, testCtx())).toEqual({ ok: false, error: "not_your_turn" });
    expect(holdemEngine.apply(s, first, { type: "check" }, testCtx())).toEqual({ ok: false, error: "cannot_check" });
    s = act(holdemEngine, s, { type: "call" });
    expect(holdemEngine.apply(s, first, { type: "call" }, testCtx())).toEqual({ ok: false, error: "not_your_turn" });
    for (let i = 0; i < 2; i++) s = act(holdemEngine, s, s.currentBet - s.players[s.toAct!]!.street > 0 ? { type: "call" } : { type: "check" });
    expect(holdemEngine.apply(s, s.toAct!, { type: "call" }, testCtx())).toEqual({ ok: false, error: "nothing_to_call" });
  });

  it("No-Limit: minimum bet is the big blind, minimum raise repeats the last raise, maximum is the stack", () => {
    let s = table(holdemEngine, 3);
    expect(raiseRange(s, s.toAct!)).toEqual({ min: 20, max: 1000 });
    expect(holdemEngine.apply(s, s.toAct!, { type: "raise", to: 15 }, testCtx())).toEqual({ ok: false, error: "raise_too_small" });
    expect(holdemEngine.apply(s, s.toAct!, { type: "raise", to: 1001 }, testCtx())).toEqual({ ok: false, error: "not_enough_chips" });
    s = act(holdemEngine, s, { type: "raise", to: 35 }); // raise of 25
    expect(raiseRange(s, s.toAct!)!.min).toBe(60);
    // Postflop the minimum opening bet is the big blind.
    while (s.phase === "preflop") s = act(holdemEngine, s, { type: "call" });
    expect(raiseRange(s, s.toAct!)!.min).toBe(10);
    expect(holdemEngine.view(s, s.toAct!).you!.allInTo).toBe(965);
  });

  it("an all-in for less than a full raise does not reopen raising for players who already acted", () => {
    let s = table(holdemEngine, 3); // UTG 0, SB 1, BB 2
    const utg = s.toAct!;
    s = act(holdemEngine, s, { type: "raise", to: 100 });
    const short = s.toAct!;
    s.players[short]!.chips = 130 - s.players[short]!.street;
    s = act(holdemEngine, s, { type: "allin" }); // raise of 30 < 90
    const bb = s.toAct!;
    expect(raiseRange(s, bb)).not.toBeNull(); // has not acted yet
    expect(raiseRange(s, bb)!.min).toBe(220); // min raise is still 90 on top of 130
    s = act(holdemEngine, s, { type: "call" });
    expect(s.toAct).toBe(utg);
    expect(raiseRange(s, utg)).toBeNull();
    expect(holdemEngine.legalActions(s, utg).map((a) => a.type)).toEqual(["fold", "call"]);
    expect(holdemEngine.apply(s, utg, { type: "raise", to: 400 }, testCtx())).toEqual({ ok: false, error: "raise_not_allowed" });
    expect(holdemEngine.apply(s, utg, { type: "allin" }, testCtx())).toEqual({ ok: false, error: "allin_not_allowed" });
  });

  it("a full raise after a player acted reopens raising for him", () => {
    let s = table(holdemEngine, 3);
    const utg = s.toAct!;
    s = act(holdemEngine, s, { type: "raise", to: 30 });
    s = act(holdemEngine, s, { type: "raise", to: 60 });
    s = act(holdemEngine, s, { type: "call" });
    expect(s.toAct).toBe(utg);
    expect(raiseRange(s, utg)).toEqual({ min: 90, max: 1000 });
  });

  it("Pot-Limit: the maximum raise is the pot after calling", () => {
    let s = table(omahaEngine, 3, { smallBlind: 1, bigBlind: 2, startingChips: 1000 });
    expect(raiseRange(s, s.toAct!)!.max).toBe(7); // call 2, pot 3 + 2 → raise 5 → to 7
    expect(omahaEngine.apply(s, s.toAct!, { type: "raise", to: 8 }, testCtx())).toEqual({ ok: false, error: "raise_too_large" });
    // All-in is only legal when the stack is within the limit.
    expect(omahaEngine.apply(s, s.toAct!, { type: "allin" }, testCtx())).toEqual({ ok: false, error: "allin_not_allowed" });
    const shortSeat = s.toAct!;
    s.players[shortSeat]!.chips = 6;
    expect(omahaEngine.view(s, shortSeat).you!.allInTo).toBe(6);
    s = act(omahaEngine, s, { type: "allin" });
    expect(s.players[shortSeat]!.allIn).toBe(true);
  });

  it("Pot-Limit postflop: bet up to the pot, raise up to call + pot after the call", () => {
    let s = table(omahaEngine, 2); // heads-up 5/10
    s = act(omahaEngine, s, { type: "call" });
    s = act(omahaEngine, s, { type: "check" });
    expect(s.phase).toBe("flop");
    expect(raiseRange(s, s.toAct!)).toEqual({ min: 10, max: 20 }); // pot 20
    s = act(omahaEngine, s, { type: "raise", to: 20 });
    expect(raiseRange(s, s.toAct!)).toEqual({ min: 40, max: 80 }); // 20 + (40 + 20)
  });

  it("Fixed-Limit: small bets preflop/flop, big bets turn/river, four bets per street", () => {
    let s = table(holdemEngine, 3, { bettingStructure: "fixed_limit" }); // UTG 0, SB 1, BB 2
    const sizes: number[] = [];
    for (let i = 0; i < 6; i++) {
      const range = raiseRange(s, s.toAct!);
      if (!range) break;
      expect(range.min).toBe(range.max);
      sizes.push(range.min);
      s = act(holdemEngine, s, { type: "raise", to: range.min });
    }
    expect(sizes).toEqual([20, 30, 40]); // BB is the first bet: 10 → 20 → 30 → 40 (cap)
    expect(holdemEngine.apply(s, s.toAct!, { type: "raise", to: 50 }, testCtx())).toEqual({ ok: false, error: "raise_not_allowed" });
    s = act(holdemEngine, s, { type: "call" });
    s = act(holdemEngine, s, { type: "call" });
    expect(s.phase).toBe("flop");
    expect(raiseRange(s, s.toAct!)).toEqual({ min: 10, max: 10 }); // flop: small bet
    for (let i = 0; i < 3; i++) s = act(holdemEngine, s, { type: "check" });
    expect(s.phase).toBe("turn");
    expect(raiseRange(s, s.toAct!)).toEqual({ min: 20, max: 20 }); // turn: big bet
  });

  it("Fixed-Limit: no raise cap once the whole match is down to two players (TDA rule 48)", () => {
    let s = table(holdemEngine, 2, { bettingStructure: "fixed_limit" });
    const sizes: number[] = [];
    for (let i = 0; i < 6; i++) {
      const range = raiseRange(s, s.toAct!);
      if (!range) break;
      sizes.push(range.min);
      s = act(holdemEngine, s, { type: "raise", to: range.min });
    }
    expect(sizes).toEqual([20, 30, 40, 50, 60, 70]);
  });

  it("Fixed-Limit: an all-in of at least half a bet is a full raise; less only lets others complete the bet", () => {
    const base = () => table(holdemEngine, 3, { bettingStructure: "fixed_limit" }); // UTG 0, SB 1, BB 2
    let s = base();
    s.players[0]!.chips = 16;
    s = act(holdemEngine, s, { type: "allin" }); // to 16: raise of 6 ≥ 5
    expect(raiseRange(s, 1)).toEqual({ min: 26, max: 26 });
    s = base();
    s.players[0]!.chips = 13;
    s = act(holdemEngine, s, { type: "allin" }); // to 13: raise of 3 < 5
    expect(raiseRange(s, 1)).toEqual({ min: 20, max: 20 });
  });

  it("returns an uncalled bet", () => {
    let s = table(holdemEngine, 2);
    s = act(holdemEngine, s, { type: "raise", to: 500 });
    s = act(holdemEngine, s, { type: "fold" });
    expect(s.lastHand!.refunded).toEqual([{ seat: 0, amount: 490 }]);
    expect(s.lastHand!.uncontested).toBe(true);
    expect(wonBy(s, 0)).toBe(20);
    expect(totalChips(s)).toBe(2000);
  });

  it("timeout checks when free, otherwise folds", () => {
    const s = table(holdemEngine, 3);
    expect(holdemEngine.timeoutAction(s, s.toAct!, testCtx())).toEqual({ type: "fold" });
  });
});

describe("showdown, split pots and side pots", () => {
  it("everyone folds: the last player wins without showing", () => {
    let s = table(holdemEngine, 4);
    for (let i = 0; i < 3; i++) s = act(holdemEngine, s, { type: "fold" });
    expect(s.lastHand!.revealed).toEqual({});
    // The big blind's unmatched 5 is returned; he wins the small blind's 5 plus his own 5.
    expect(s.lastHand!.refunded).toEqual([{ seat: 2, amount: 5 }]);
    expect(s.lastHand!.awards).toEqual([{ seat: 2, amount: 10, pot: 0 }]);
    expect(s.players[2]!.chips + s.players[2]!.total).toBe(1005);
  });

  it("splits a tie; the odd chip goes to the first winner left of the button", () => {
    let s = rig(table(holdemEngine, 3, { ante: 1 }), ["TH 3C", "9S 9D", "TD 4C"], "AS KS QD JC 2H");
    s = checkDown(holdemEngine, s); // pot: 3 antes + 30 = 33
    expect(wonBy(s, 2)).toBe(17);
    expect(wonBy(s, 0)).toBe(16);
    expect(wonBy(s, 1)).toBe(0);
    expect(s.lastHand!.hands![0]!.category).toBe("straight");
  });

  it("shows hands from the first player left of the button when the river is checked down", () => {
    const s = checkDown(holdemEngine, rig(table(holdemEngine, 3), ["TH 3C", "9S 9D", "TD 4C"], "AS KS QD JC 2H"));
    expect(s.lastHand!.showOrder).toEqual([1, 2, 0]);
  });

  it("the last river aggressor shows first", () => {
    let s = rig(table(holdemEngine, 3), ["TH 3C", "9S 9D", "TD 4C"], "AS KS QD JC 2H");
    while (s.phase !== "river") s = act(holdemEngine, s, s.currentBet - s.players[s.toAct!]!.street > 0 ? { type: "call" } : { type: "check" });
    s = act(holdemEngine, s, { type: "check" }); // 1
    s = act(holdemEngine, s, { type: "raise", to: 50 }); // 2 bets
    s = act(holdemEngine, s, { type: "call" }); // 0
    s = act(holdemEngine, s, { type: "call" }); // 1
    expect(s.lastHand!.showOrder).toEqual([2, 0, 1]);
  });

  it("never reveals the hole cards of a player who folded", () => {
    let s = rig(table(holdemEngine, 3), ["TH 3C", "9S 9D", "TD 4C"], "AS KS QD JC 2H");
    s = act(holdemEngine, s, { type: "fold" }); // seat 0
    s = checkDown(holdemEngine, s);
    expect(Object.keys(s.lastHand!.revealed).map(Number).sort()).toEqual([1, 2]);
    for (const seat of [1, 2, null]) {
      const json = JSON.stringify(holdemEngine.view(s, seat));
      expect(json).not.toContain('"TH"');
      expect(json).not.toContain('"3C"');
    }
  });

  it("awards a main pot and two side pots independently by contribution", () => {
    // D 0, SB 1, BB 2, UTG 3. Shortest stack holds the best hand.
    let s = rig(table(holdemEngine, 4), ["QH QD", "KH KD", "AH AD", "4H 5D"], "2C 7D 9H JS 3C");
    s = stacks(s, [200, 100, 50, 300]);
    for (let i = 0; i < 4; i++) s = act(holdemEngine, s, { type: "allin" });
    const last = s.lastHand!;
    expect(last.refunded).toEqual([{ seat: 3, amount: 100 }]);
    expect(last.pots).toEqual([
      { amount: 200, eligible: [0, 1, 2, 3] },
      { amount: 150, eligible: [0, 1, 3] },
      { amount: 200, eligible: [0, 3] },
    ]);
    expect([0, 1, 2, 3].map((seat) => wonBy(s, seat))).toEqual([200, 150, 200, 0]);
    expect(s.players.map((p) => p.chips + p.total)).toEqual([200, 150, 200, 100]);
    expect(s.players.map((p) => p.busted)).toEqual([false, false, false, false]);
  });

  it("a side pot is split between tied eligible players while the all-in player keeps the main pot", () => {
    // Seat 2 (short) has the nuts; seats 0 and 3 tie for the side pot; seat 1 folds.
    let s = rig(table(holdemEngine, 4), ["KH QD", "2S 3D", "AH AD", "KD QC"], "AS 7D 9H JS 4C");
    s = stacks(s, [500, 500, 50, 500]);
    s = act(holdemEngine, s, { type: "raise", to: 100 }); // 3
    s = act(holdemEngine, s, { type: "call" }); // 0
    s = act(holdemEngine, s, { type: "fold" }); // 1 (SB 5 is dead money)
    s = act(holdemEngine, s, { type: "allin" }); // 2 for 50
    s = checkDown(holdemEngine, s);
    // Main: 50 × 3 + 5 = 155 → seat 2; side: 50 × 2 = 100 → split 50/50.
    expect(wonBy(s, 2)).toBe(155);
    expect(wonBy(s, 0)).toBe(50);
    expect(wonBy(s, 3)).toBe(50);
    expect(totalChips(s)).toBe(500 + 500 + 50 + 500);
  });

  it("an all-in player who loses is out; the winner takes every pot he is eligible for", () => {
    let s = rig(table(holdemEngine, 3), ["AH AD", "2S 7D", "KH KD"], "3C 8D 9H JS 4C"); // UTG 0, SB 1, BB 2
    s = stacks(s, [1000, 1000, 100]);
    s = act(holdemEngine, s, { type: "raise", to: 300 });
    s = act(holdemEngine, s, { type: "fold" });
    s = act(holdemEngine, s, { type: "allin" });
    expect(s.players[2]!.busted).toBe(true);
    expect(s.lastHand!.refunded).toEqual([{ seat: 0, amount: 200 }]);
    expect(wonBy(s, 0)).toBe(205);
  });

  it("Omaha: split pot when both players make the same best 2 + 3 hand", () => {
    const s = checkDown(omahaEngine, rig(table(omahaEngine, 2), ["JH TH 4C 4D", "JD TC 5H 6H"], "AS KS QS 7D 2C"));
    expect(wonBy(s, 0)).toBe(10);
    expect(wonBy(s, 1)).toBe(10);
    expect(s.lastHand!.hands![0]!.category).toBe("straight");
  });

  it("Omaha: four suited hole cards do not make a flush at showdown", () => {
    // Seat 0 has four hearts with one heart on board (no flush); seat 1 has a real pair of aces.
    const s = checkDown(omahaEngine, rig(table(omahaEngine, 2), ["KH QH JH 9H", "AC AD 3S 4S"], "2H 7C 3D TS 5C"));
    expect(bestOmahaHand(cards("KH QH JH 9H"), cards("2H 7C 3D TS 5C")).category).not.toBe("flush");
    expect(wonBy(s, 1)).toBe(20);
    // Seat 1 shows first (left of the button); seat 0 cannot beat it and mucks unseen.
    expect(s.lastHand!.mucked).toEqual([0]);
    expect(s.lastHand!.revealed[0]).toBeUndefined();
  });

  it("Omaha: multiple side pots with all-ins", () => {
    let s = rig(table(omahaEngine, 4, { bettingStructure: "no_limit" }), ["QH QD 2S 3S", "KH KD 2D 3D", "AH AD 4D 5S", "6H 8S 6C 8C"], "2C 7D 9H JS 3C");
    s = stacks(s, [200, 100, 50, 300]);
    for (let i = 0; i < 4; i++) s = act(omahaEngine, s, { type: "allin" });
    // Best hands: seat 2 AA, seat 1 KK (with 2 + 3: K K + 9 J 7 — or 2/3 two pair), etc.
    const total = s.players.reduce((a, p) => a + p.chips + p.total, 0);
    expect(total).toBe(650);
    expect(s.lastHand!.pots!.map((p) => p.eligible)).toEqual([
      [0, 1, 2, 3],
      [0, 1, 3],
      [0, 3],
    ]);
    // Seat 2 can only win the 200 main pot.
    expect(wonBy(s, 2)).toBeLessThanOrEqual(200);
  });
});

describe("private card confidentiality", () => {
  it("never shows opponents' hole cards before showdown, nor the deck", () => {
    for (const engine of [holdemEngine, omahaEngine]) {
      const s = table(engine, 4);
      for (let seat = 0; seat < 4; seat++) {
        const view = engine.view(s, seat);
        for (const p of view.players) expect(p.hole).toEqual(p.seat === seat ? s.players[seat]!.hole : null);
        const json = JSON.stringify(view);
        for (const [i, p] of s.players.entries()) if (i !== seat) for (const c of p.hole) expect(json).not.toContain(`"${c}"`);
        expect(json).not.toContain("deck");
      }
      const spectator = JSON.stringify(engine.view(s, null));
      for (const p of s.players) for (const c of p.hole) expect(spectator).not.toContain(`"${c}"`);
    }
  });

  it("public events never contain hole cards of players who did not reach showdown", () => {
    let s = table(holdemEngine, 3);
    const folded = s.toAct!;
    const hole = [...s.players[folded]!.hole];
    const r = holdemEngine.apply(s, folded, { type: "fold" }, testCtx());
    if (!r.ok) throw new Error(r.error);
    s = r.state;
    const r2 = holdemEngine.apply(s, s.toAct!, { type: "fold" }, testCtx());
    if (!r2.ok) throw new Error(r2.error);
    const json = JSON.stringify([...r.events, ...r2.events]);
    for (const c of hole) expect(json).not.toContain(`"${c}"`);
  });
});

describe("full matches with bots", () => {
  const cases = [
    ["holdem", holdemEngine, "no_limit"],
    ["holdem", holdemEngine, "pot_limit"],
    ["holdem", holdemEngine, "fixed_limit"],
    ["omaha", omahaEngine, "pot_limit"],
    ["omaha", omahaEngine, "no_limit"],
  ] as const;
  it.each(cases.map(([name, engine, structure]) => [`${name} ${structure}`, engine, structure] as const))("%s plays to completion with legal actions and chip conservation", (_, engine, structure) => {
    for (const [seed, players] of [
      [1, 4],
      [2, 2],
      [3, 6],
    ] as const) {
      const config = cfg({ maxHands: 30, startingChips: 300, blindLevelHands: 8, bettingStructure: structure });
      const initial = 300 * players;
      const { state, finished } = simulate(engine, config, players, seed, {
        difficulty: ["easy", "medium", "hard"],
        onStep: (s) => {
          expect(totalChips(s)).toBe(initial);
          for (const p of s.players) expect(p.chips).toBeGreaterThanOrEqual(0);
        },
      });
      expect(finished).toBe(true);
      const outcome = engine.outcome(state);
      expect(outcome.placements).toHaveLength(players);
      expect(Math.min(...outcome.placements)).toBe(1);
      expect(outcome.scores.reduce((a, b) => a + b, 0)).toBe(initial);
    }
  }, 120_000);
});

describe("button, blinds, showdown and placements (TDA / Robert's Rules)", () => {
  it("going heads-up: last hand's big blind takes the button, so nobody posts the big blind twice", () => {
    let s = rig(table(holdemEngine, 3), ["2C 3D", "AH AD", "KH KD"], "9S 8S 4C JD QH");
    expect([s.dealer, s.sbSeat, s.bbSeat]).toEqual([0, 1, 2]);
    s = stacks(s, [50, 1000, 1000]);
    s = act(holdemEngine, s, { type: "allin" }); // seat 0 (UTG)
    s = checkDown(holdemEngine, s);
    expect(s.players[0]!.busted).toBe(true);
    // Seat 2 was the big blind: now it has the button (and the small blind); seat 1 posts the big blind.
    expect([s.dealer, s.sbSeat, s.bbSeat]).toEqual([2, 2, 1]);
  });

  it("dead button: the big blind moves on to the next player, so nobody skips it after a bust", () => {
    let s = rig(table(holdemEngine, 4), ["AH AD", "KH KD", "2C 3D", "QH QD"], "9S 8S 4C JD 7H");
    expect([s.dealer, s.sbSeat, s.bbSeat, s.toAct]).toEqual([0, 1, 2, 3]);
    s = stacks(s, [1000, 1000, 50, 1000]);
    s = act(holdemEngine, s, { type: "call" }); // 3
    s = act(holdemEngine, s, { type: "call" }); // 0
    s = act(holdemEngine, s, { type: "call" }); // 1
    s = act(holdemEngine, s, { type: "allin" }); // 2, the big blind
    s = checkDown(holdemEngine, s);
    expect(s.players[2]!.busted).toBe(true);
    // Hand 2: big blind to seat 3 (the next player), dead small blind on seat 2, button on seat 1.
    expect([s.dealer, s.sbSeat, s.bbSeat]).toEqual([1, 2, 3]);
    expect(holdemEngine.view(s, null).sb).toBeNull();
    expect(s.players.map((p) => p.street)).toEqual([0, 0, 0, 10]);
    s = act(holdemEngine, s, { type: "fold" }); // 0
    s = act(holdemEngine, s, { type: "fold" }); // 1
    // Hand 3: dead button on seat 2, small blind seat 3, big blind seat 0.
    expect([s.dealer, s.sbSeat, s.bbSeat]).toEqual([2, 3, 0]);
  });

  it("players busting in the same hand: the larger starting stack finishes higher", () => {
    let s = rig(table(holdemEngine, 3), ["AH AD", "2C 3D", "4C 5D"], "9S 8S KC JD QH");
    s = stacks(s, [1000, 100, 200]);
    for (let i = 0; i < 3; i++) s = act(holdemEngine, s, { type: "allin" });
    expect(s.phase).toBe("over");
    expect(holdemEngine.outcome(s).placements).toEqual([1, 3, 2]);
  });

  it("an all-in showdown tables every hand; without an all-in a beaten hand is mucked", () => {
    let s = rig(table(holdemEngine, 2), ["AH AD", "KH KD"], "9S 8S 4C JD 2H");
    s = act(holdemEngine, s, { type: "allin" });
    s = act(holdemEngine, s, { type: "call" });
    expect(Object.keys(s.lastHand!.revealed).sort()).toEqual(["0", "1"]);
    expect(s.lastHand!.mucked).toEqual([]);
    // Checked down: seat 1 (left of the button) shows first. A weaker hand shown first stays shown…
    const shownFirst = checkDown(holdemEngine, rig(table(holdemEngine, 2), ["AH AD", "KH KD"], "9S 8S 4C JD 2H"));
    expect(shownFirst.lastHand!.showOrder).toEqual([1, 0]);
    expect(shownFirst.lastHand!.mucked).toEqual([]);
    // … but a hand that cannot beat the one already shown is mucked unseen.
    const quiet = checkDown(holdemEngine, rig(table(holdemEngine, 2), ["KH KD", "AH AD"], "9S 8S 4C JD 2H"));
    expect(Object.keys(quiet.lastHand!.revealed)).toEqual(["1"]);
    expect(quiet.lastHand!.mucked).toEqual([0]);
    const spectator = JSON.stringify(holdemEngine.view(quiet, null).lastHand);
    expect(spectator).not.toContain('"KH"');
    expect(spectator).not.toContain('"KD"');
  });
});
