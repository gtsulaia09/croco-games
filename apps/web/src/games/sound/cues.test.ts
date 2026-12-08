import { describe, expect, it } from "vitest";
import { backgammonCues, cuesFor, dominoesCues, durakCues, jokerCues, pokerCues, turnSeat, unoCues, TURN_DELAY_MS, type Cue, type CueFn } from "./cues";
import { TRICK_HOLD_MS } from "../ui/useTrickStage";

const names = (cues: Cue[]) => cues.map((c) => c.sound);
/** Views here carry only the fields the cue functions read. */
const as = <V>(v: Record<string, unknown>) => v as unknown as V;

describe("turnSeat", () => {
  it("reads toAct, Uno's turn or Durak's primary", () => {
    expect(turnSeat({ toAct: 2 })).toBe(2);
    expect(turnSeat({ turn: 1 })).toBe(1);
    expect(turnSeat({ primary: 0, toAct: undefined })).toBe(0);
    expect(turnSeat({ toAct: null })).toBe(null);
    expect(turnSeat(null)).toBe(null);
  });
});

describe("cuesFor (your turn)", () => {
  const none: CueFn<{ toAct: number | null }> = () => [];
  it("chimes when the turn passes to this player, after a short delay", () => {
    expect(cuesFor(none, { toAct: 1 }, { toAct: 0 }, 0)).toEqual([{ sound: "turn", delay: TURN_DELAY_MS }]);
  });
  it("stays quiet while it remains this player's turn, for others and for spectators", () => {
    expect(cuesFor(none, { toAct: 0 }, { toAct: 0 }, 0)).toEqual([]);
    expect(cuesFor(none, { toAct: 0 }, { toAct: 1 }, 0)).toEqual([]);
    expect(cuesFor(none, { toAct: 1 }, { toAct: 0 }, null)).toEqual([]);
  });
});

describe("jokerCues", () => {
  const base = { trick: [], lastTrick: null, handCounts: [3, 3, 3, 3], teams: null };
  it("snaps a card played to the live trick", () => {
    const next = { ...base, trick: [{ seat: 1, card: "AS" }], handCounts: [3, 2, 3, 3] };
    expect(names(jokerCues(as(base), as(next), 0))).toEqual(["card"]);
  });
  it("plays the last card and sweeps the finished trick after the hold", () => {
    const prev = { ...base, trick: [1, 2, 3].map((s) => ({ seat: s, card: `${s}S` })) };
    const next = { ...base, lastTrick: { plays: [], winner: 0 } };
    const cues = jokerCues(as(prev), as(next), 0);
    expect(cues).toEqual([{ sound: "card" }, { sound: "trickMine", delay: TRICK_HOLD_MS }]);
    expect(names(jokerCues(as(prev), as(next), 2))).toEqual(["card", "trick"]);
  });
  it("counts a partner's trick as mine in a pairs game", () => {
    const next = { ...base, teams: [0, 1, 0, 1], lastTrick: { plays: [], winner: 2 } };
    expect(names(jokerCues(as({ ...base, teams: [0, 1, 0, 1] }), as(next), 0))).toContain("trickMine");
  });
  it("riffles a new deal and is silent for an identical view", () => {
    const prev = { ...base, handCounts: [0, 0, 0, 0] };
    expect(names(jokerCues(as(prev), as(base), 0))).toEqual(["deal"]);
    expect(jokerCues(as(base), as({ ...base }), 0)).toEqual([]);
  });
});

describe("durakCues", () => {
  const base = { battle: null, lastBattle: null, stockCount: 20 };
  it("snaps attacks and defences, sweeps a finished battle and deals from the stock", () => {
    const attack = { ...base, battle: { pairs: [{ attack: "6H", by: 0, defense: null }] } };
    const defend = { ...base, battle: { pairs: [{ attack: "6H", by: 0, defense: "7H" }] } };
    expect(names(durakCues(as(base), as(attack), 0))).toEqual(["card"]);
    expect(names(durakCues(as(attack), as(defend), 0))).toEqual(["card"]);
    const after = { ...base, lastBattle: { beaten: true }, stockCount: 18 };
    expect(names(durakCues(as(defend), as(after), 0))).toEqual(["trick", "deal"]);
  });
});

describe("pokerCues", () => {
  const players = [{ folded: false }, { folded: false }];
  const base = { handNumber: 1, board: [], pot: 30, players, lastHand: null };
  it("deals a new hand, flips board cards and clinks bets", () => {
    expect(names(pokerCues(as({ ...base, handNumber: 0 }), as(base), 0))).toEqual(["deal"]);
    expect(names(pokerCues(as(base), as({ ...base, board: ["AS", "KD", "2C"] }), 0))).toEqual(["card"]);
    expect(names(pokerCues(as(base), as({ ...base, pot: 60 }), 0))).toEqual(["chip"]);
  });
  it("mucks a fold and pushes the pot to the winner", () => {
    const folded = { ...base, players: [{ folded: false }, { folded: true }] };
    expect(names(pokerCues(as(base), as(folded), 0))).toEqual(["card"]);
    expect(pokerCues(as(base), as({ ...base, lastHand: { handNumber: 1 } }), 0)).toEqual([{ sound: "chip", delay: 350 }]);
  });
});

describe("unoCues", () => {
  const base = { round: 1, top: "R5", discardCount: 3, handCounts: [5, 5] };
  it("plays a card, draws, and deals a new round", () => {
    expect(names(unoCues(as(base), as({ ...base, top: "R7", discardCount: 4, handCounts: [4, 5] }), 0))).toEqual(["card"]);
    expect(names(unoCues(as(base), as({ ...base, handCounts: [6, 5] }), 0))).toEqual(["deal"]);
    expect(names(unoCues(as(base), as({ ...base, round: 2 }), 0))).toEqual(["deal"]);
  });
});

describe("dominoesCues", () => {
  const base = { round: 1, line: [{}], up: [], down: [], boneyardCount: 10, lastScore: null };
  it("clicks a placed tile, draws from the bazaar and marks a score", () => {
    expect(names(dominoesCues(as(base), as({ ...base, line: [{}, {}] }), 0))).toEqual(["tile"]);
    expect(names(dominoesCues(as(base), as({ ...base, boneyardCount: 9 }), 0))).toEqual(["deal"]);
    expect(names(dominoesCues(as(base), as({ ...base, lastScore: { seat: 0, points: 10, sum: 10 } }), 0))).toEqual(["trickMine"]);
    expect(names(dominoesCues(as(base), as({ ...base, lastScore: { seat: 1, points: 10, sum: 10 } }), 0))).toEqual(["chip"]);
  });
});

describe("backgammonCues", () => {
  const points = new Array<number>(24).fill(0);
  const long = { variant: "long", toAct: 0, dice: [], points, off: [0, 0], lastMove: null, openingRoll: null };
  it("rattles the dice when a roll appears", () => {
    expect(names(backgammonCues(as(long), as({ ...long, dice: [3, 5] }), 0))).toEqual(["dice"]);
  });
  it("clacks once per move of a submitted Long Nardi turn", () => {
    const moved = { ...long, toAct: 1, points: [1, ...points.slice(1)], lastMove: { player: 0, dice: [3, 5], moves: [{}, {}] } };
    expect(backgammonCues(as({ ...long, dice: [3, 5] }), as(moved), 0)).toEqual([{ sound: "checker" }, { sound: "checker", delay: 120 }]);
  });
  it("ends a short-board turn that hits with the hit sound", () => {
    const short = { ...long, variant: "backgammon", roll: [6, 1], bar: [0, 0] };
    const hit = { ...short, points: [1, ...points.slice(1)], bar: [0, 1], lastMove: { player: 0, dice: [6, 1], moves: [{}, {}] } };
    expect(names(backgammonCues(as(short), as(hit), 0))).toEqual(["checker", "hit"]);
  });
});
