import { describe, expect, it } from "vitest";
import { simulate, testCtx } from "../../testing";
import {
  ALL_TILES,
  DOMINOES_CLOCK,
  dominoesConfigSchema,
  dominoesEngine,
  firstOpener,
  handPips,
  isDouble,
  matchDecision,
  openEnds,
  openSum,
  pips,
  PUSTA_POINTS,
  ribaCheck,
  ribaScore,
  roundHandPoints,
  type DominoesAction,
  type DominoesState,
  type End,
  type Tile,
} from "./index";

const cfg = (o: Record<string, unknown> = {}) => dominoesConfigSchema.parse(o);
const ok = (r: ReturnType<typeof dominoesEngine.apply>) => {
  if (!r.ok) throw new Error(r.error);
  return r;
};

/** A hand in progress with chosen tiles. `line` gives the main line as [tile, left, right]. */
function custom(
  hands: Tile[][],
  opts: { boneyard?: Tile[]; line?: Array<[Tile, number, number]>; toAct?: number; config?: Record<string, unknown>; scores?: number[] } = {},
): DominoesState {
  const s = dominoesEngine.create(cfg(opts.config), 2, testCtx(3));
  s.hands = hands;
  s.boneyard = opts.boneyard ?? [];
  s.line = (opts.line ?? []).map(([tile, left, right]) => ({ tile, left, right, by: 1 }));
  s.spinner = null;
  s.up = [];
  s.down = [];
  s.opening = null;
  s.toAct = opts.toAct ?? 0;
  s.consecutivePasses = 0;
  s.scores = opts.scores ?? [0, 0];
  s.handScores = [0, 0];
  return s;
}

function play(s: DominoesState, seat: number, tile: Tile, end: End) {
  return ok(dominoesEngine.apply(s, seat, { type: "play", tile, end }, testCtx(9)));
}
const act = (s: DominoesState, seat: number, action: DominoesAction) => ok(dominoesEngine.apply(s, seat, action, testCtx(9))).state;

describe("domino inventory", () => {
  it("has exactly the 28 unique tiles of a double-six set", () => {
    expect(ALL_TILES).toHaveLength(28);
    expect(new Set(ALL_TILES).size).toBe(28);
    for (let a = 0; a <= 6; a++) for (let b = a; b <= 6; b++) expect(ALL_TILES).toContain(`${a}-${b}`);
    expect(ALL_TILES.filter(isDouble)).toEqual(["0-0", "1-1", "2-2", "3-3", "4-4", "5-5", "6-6"]);
    // Identity is the "low-high" id; values are read from it, never from position.
    for (const t of ALL_TILES) {
      const [a, b] = t.split("-").map(Number);
      expect(a).toBeLessThanOrEqual(b!);
    }
  });

  it("counts pips as the sum of both halves", () => {
    expect(["0-0", "0-6", "2-3", "4-4", "6-6"].map((t) => pips(t as Tile))).toEqual([0, 6, 5, 8, 12]);
    expect(ALL_TILES.reduce((s, t) => s + pips(t), 0)).toBe(168);
    expect(handPips(["1-2", "6-6", "0-0"])).toBe(15);
  });
});

describe("dealing", () => {
  it("deals 7 + 7 with 14 in the bazaar, every tile exactly once", () => {
    for (let seed = 1; seed <= 30; seed++) {
      const s = dominoesEngine.create(cfg(), 2, testCtx(seed));
      expect(s.hands.map((h) => h.length)).toEqual([7, 7]);
      expect(s.boneyard).toHaveLength(14);
      const all = [...s.hands.flat(), ...s.boneyard];
      expect(new Set(all).size).toBe(28);
      expect([...all].sort()).toEqual([...ALL_TILES].sort());
    }
  });

  it("is a two-player game", () => {
    expect(dominoesEngine.seatLimits(cfg())).toEqual({ min: 2, max: 2 });
    expect(() => dominoesEngine.create(cfg(), 3, testCtx(1))).toThrow();
  });

  it("hides the opponent's hand and the bazaar from every view", () => {
    for (let seed = 1; seed <= 10; seed++) {
      const s = dominoesEngine.create(cfg(), 2, testCtx(seed));
      for (const seat of [0, 1, null]) {
        const json = JSON.stringify(dominoesEngine.view(s, seat));
        for (const t of s.boneyard) expect(json).not.toContain(`"${t}"`);
        for (let other = 0; other < 2; other++) if (other !== seat) for (const t of s.hands[other]!) expect(json).not.toContain(`"${t}"`);
      }
      const own = dominoesEngine.view(s, 0).you!.hand;
      expect(own).toEqual(s.hands[0]);
    }
  });
});

describe("starting player", () => {
  it("the highest double opens the first hand and must be played first", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const s = dominoesEngine.create(cfg(), 2, testCtx(seed));
      const doubles = s.hands.flat().filter(isDouble).sort((a, b) => pips(b) - pips(a));
      if (doubles.length) {
        expect(s.opening).toBe(doubles[0]);
        expect(s.hands[s.toAct]).toContain(doubles[0]);
      }
      expect(dominoesEngine.legalActions(s, s.toAct)).toEqual([{ type: "play", tile: s.opening, end: "left" }]);
      expect(dominoesEngine.legalActions(s, 1 - s.toAct)).toEqual([]);
    }
  });

  it("ranks every double above the lower ones (6-6 > 5-5 > … > 0-0)", () => {
    const doubles = ALL_TILES.filter(isDouble);
    for (let hi = 1; hi < doubles.length; hi++) {
      for (let lo = 0; lo < hi; lo++) {
        expect(firstOpener([[doubles[lo]!, "5-6"], [doubles[hi]!, "0-1"]])).toEqual({ seat: 1, tile: doubles[hi] });
        expect(firstOpener([[doubles[hi]!, "0-1"], [doubles[lo]!, "5-6"]])).toEqual({ seat: 0, tile: doubles[hi] });
      }
    }
    // A double outranks any non-double, even 0-0 against 5-6.
    expect(firstOpener([["5-6", "4-6"], ["0-0", "0-1"]])).toEqual({ seat: 1, tile: "0-0" });
  });

  it("with no doubles dealt, the highest-pip tile opens (tie: the higher half)", () => {
    expect(firstOpener([["4-6", "0-1"], ["5-6", "0-2"]])).toEqual({ seat: 1, tile: "5-6" });
    expect(firstOpener([["4-5", "0-1"], ["3-6", "0-2"]])).toEqual({ seat: 1, tile: "3-6" });
  });

  it("the previous hand's winner opens the next hand with any tile", () => {
    const s = custom([["3-6"], ["6-6", "1-1"]], { line: [["0-3", 0, 3]] });
    const { state } = play(s, 0, "3-6", "right");
    expect(state.round).toBe(2);
    expect(state.toAct).toBe(0);
    expect(state.opening).toBeNull();
    expect(dominoesEngine.legalActions(state, 0).filter((o) => o.type === "play")).toHaveLength(7);
  });
});

describe("tile placement", () => {
  const base = () => custom([["2-3", "5-6", "3-4", "5-5", "1-1"], ["0-1", "0-2"]], { line: [["2-5", 2, 5]] });

  it("matches the left end and orients the tile outwards", () => {
    const { state } = play(base(), 0, "2-3", "left");
    expect(state.line[0]).toMatchObject({ tile: "2-3", left: 3, right: 2, by: 0 });
    expect(openEnds(state)).toEqual({ left: 3, right: 5 });
    expect(state.hands[0]).not.toContain("2-3");
    expect(state.toAct).toBe(1);
  });

  it("matches the right end", () => {
    const { state, events } = play(base(), 0, "5-6", "right");
    expect(state.line[state.line.length - 1]).toMatchObject({ tile: "5-6", left: 5, right: 6 });
    expect(openEnds(state)).toEqual({ left: 2, right: 6 });
    expect(events).toContainEqual({ type: "play", seat: 0, tile: "5-6", end: "right" });
  });

  it("rejects a mismatched tile, a tile not owned, a wrong end and moves out of turn", () => {
    const s = base();
    expect(dominoesEngine.apply(s, 0, { type: "play", tile: "3-4", end: "left" }, testCtx())).toEqual({ ok: false, error: "tile_does_not_fit" });
    expect(dominoesEngine.apply(s, 0, { type: "play", tile: "2-3", end: "right" }, testCtx())).toEqual({ ok: false, error: "tile_does_not_fit" });
    expect(dominoesEngine.apply(s, 0, { type: "play", tile: "0-2", end: "left" }, testCtx())).toEqual({ ok: false, error: "tile_not_in_hand" });
    expect(dominoesEngine.apply(s, 0, { type: "play", tile: "2-3", end: "up" }, testCtx())).toEqual({ ok: false, error: "tile_does_not_fit" });
    expect(dominoesEngine.apply(s, 1, { type: "play", tile: "0-2", end: "left" }, testCtx())).toEqual({ ok: false, error: "not_your_turn" });
  });

  it("cannot play the same tile twice", () => {
    let s = base();
    s = play(s, 0, "2-3", "left").state;
    s.toAct = 0;
    expect(dominoesEngine.apply(s, 0, { type: "play", tile: "2-3", end: "left" }, testCtx())).toEqual({ ok: false, error: "tile_not_in_hand" });
  });

  it("the first double is the stavka: its up / down arms open only after both of its sides are covered", () => {
    let s = custom([["5-5", "5-2", "6-6", "1-4"], ["5-1", "5-3", "5-0", "1-6"]]);
    s = play(s, 0, "5-5", "left").state;
    expect(s.spinner).toBe("5-5");
    expect(openEnds(s)).toEqual({ left: 5, right: 5 });
    expect(s.scores[0]).toBe(10); // a lone stavka counts both halves
    const armPlays = (seat: number) => dominoesEngine.legalActions(s, seat).filter((a) => a.type === "play" && (a.end === "up" || a.end === "down"));
    expect(armPlays(1)).toEqual([]);
    expect(dominoesEngine.apply(s, 1, { type: "play", tile: "5-1", end: "up" }, testCtx())).toEqual({ ok: false, error: "tile_does_not_fit" });
    s = play(s, 1, "5-1", "left").state;
    // One side covered: the stavka is still an end and counts both halves (1 + 10).
    expect(openEnds(s)).toEqual({ left: 1, right: 5 });
    expect(openSum(s)).toBe(11);
    s = play(s, 0, "5-2", "right").state;
    // Both sides covered: the stavka no longer counts; its arms are open now (1 + 2).
    expect(openEnds(s)).toEqual({ left: 1, right: 2, up: 5, down: 5 });
    expect(openSum(s)).toBe(3);
    s = play(s, 1, "5-3", "up").state;
    expect(s.up).toEqual([{ tile: "5-3", inner: 5, outer: 3, by: 1 }]);
    expect(openSum(s)).toBe(6); // 1 + 2 + 3; the empty down arm counts nothing
  });

  it("All Fives counting: a double at an end counts both halves, a covered stavka counts nothing", () => {
    const t = (tile: string, left: number, right: number) => ({ tile: tile as Tile, left, right, by: 0 });
    // 3 | 5-5 | 2 with both sides of the stavka covered and empty arms: 3 + 2 = 5 (scores 5).
    expect(openSum({ line: [t("3-5", 3, 5), t("5-5", 5, 5), t("5-2", 5, 2)], spinner: "5-5", up: [], down: [] })).toBe(5);
    // A later double at an end lies crosswise and counts both halves: 2 + 4-4 = 10 (scores 10).
    expect(openSum({ line: [t("1-2", 2, 1), t("1-1", 1, 1), t("1-4", 1, 4), t("4-4", 4, 4)], spinner: "1-1", up: [], down: [] })).toBe(10);
    // A double at the end of an arm counts both halves too: 2 + 4 + 6-6.
    expect(
      openSum({
        line: [t("1-2", 2, 1), t("1-1", 1, 1), t("1-4", 1, 4)],
        spinner: "1-1",
        up: [{ tile: "1-6", inner: 1, outer: 6, by: 0 }, { tile: "6-6", inner: 6, outer: 6, by: 1 }],
        down: [],
      }),
    ).toBe(18);
    // A lone opening tile counts both ends: 6-4 → 10, 5-5 → 10.
    expect(openSum({ line: [t("4-6", 6, 4)], spinner: null, up: [], down: [] })).toBe(10);
    expect(openSum({ line: [t("5-5", 5, 5)], spinner: "5-5", up: [], down: [] })).toBe(10);
  });

  it("later doubles are ordinary tiles; fives on the open ends score at once", () => {
    let s = custom([["3-2", "2-2", "1-1"], ["0-3", "0-0", "4-4", "2-4"]]);
    s = play(s, 0, "3-2", "left").state;
    expect(s.scores[0]).toBe(5);
    expect(s.handScores[0]).toBe(5);
    s = play(s, 1, "0-3", "left").state;
    s = play(s, 0, "2-2", "right").state;
    expect(s.spinner).toBe("2-2");
    s = play(s, 1, "0-0", "left").state;
    expect(s.spinner).toBe("2-2");
    expect(openSum(s)).toBe(4);
  });
});

describe("the bazaar", () => {
  it("draws only when nothing fits, one face-down tile at a time, until a tile fits", () => {
    const s = custom([["6-6", "1-2"], ["0-1"]], { boneyard: ["2-2", "3-3", "4-4", "3-6", "0-6"], line: [["4-5", 4, 5]] });
    expect(dominoesEngine.legalActions(s, 0)).toEqual([{ type: "draw" }]);
    expect(dominoesEngine.apply(s, 0, { type: "pass" }, testCtx())).toEqual({ ok: false, error: "cannot_pass" });
    // The drawn tile goes to the drawer only; the public event does not name it.
    const r1 = ok(dominoesEngine.apply(s, 0, { type: "draw" }, testCtx()));
    expect(r1.events).toEqual([{ type: "draw", seat: 0 }]);
    expect(r1.state.hands[0]).toContain("0-6");
    expect(r1.state.boneyard).toHaveLength(4);
    expect(dominoesEngine.view(r1.state, 1).boneyardCount).toBe(4);
    expect(JSON.stringify(dominoesEngine.view(r1.state, 1))).not.toContain('"0-6"');
    // 0-6 does not fit: draw again.
    expect(dominoesEngine.legalActions(r1.state, 0)).toEqual([{ type: "draw" }]);
    const r2 = ok(dominoesEngine.apply(r1.state, 0, { type: "draw" }, testCtx()));
    expect(dominoesEngine.legalActions(r2.state, 0)).toEqual([{ type: "draw" }]); // 3-6 does not fit either
    const r3 = ok(dominoesEngine.apply(r2.state, 0, { type: "draw" }, testCtx()));
    expect(r3.state.hands[0]).toContain("4-4");
    expect(dominoesEngine.legalActions(r3.state, 0)).toEqual([{ type: "play", tile: "4-4", end: "left" }]);
    // No further draw once a tile fits (duplicate / stale draw).
    expect(dominoesEngine.apply(r3.state, 0, { type: "draw" }, testCtx())).toEqual({ ok: false, error: "cannot_draw" });
    expect(dominoesEngine.view(r3.state, 0).drawable).toBe(0);
  });

  it("never draws the last two tiles; with nothing drawable the player passes", () => {
    const s = custom([["6-6"], ["4-1"]], { boneyard: ["2-2", "3-3"], line: [["4-5", 4, 5]] });
    expect(dominoesEngine.legalActions(s, 0)).toEqual([{ type: "pass" }]);
    expect(dominoesEngine.apply(s, 0, { type: "draw" }, testCtx())).toEqual({ ok: false, error: "cannot_draw" });
    const next = act(s, 0, { type: "pass" });
    expect(next.toAct).toBe(1);
    expect(next.phase).toBe("play");
  });

  it("an empty bazaar allows no draw but play goes on", () => {
    const s = custom([["6-6", "1-4"], ["0-1", "2-3"]], { boneyard: [], line: [["4-5", 4, 5]] });
    expect(dominoesEngine.view(s, 0).boneyardCount).toBe(0);
    expect(dominoesEngine.legalActions(s, 0)).toEqual([{ type: "play", tile: "1-4", end: "left" }]);
    expect(dominoesEngine.apply(s, 0, { type: "draw" }, testCtx())).toEqual({ ok: false, error: "cannot_draw" });
  });

  it("cannot draw out of turn", () => {
    const s = custom([["6-6"], ["0-1"]], { boneyard: ["2-2", "3-3", "0-0"], line: [["4-5", 4, 5]] });
    expect(dominoesEngine.apply(s, 1, { type: "draw" }, testCtx())).toEqual({ ok: false, error: "not_your_turn" });
  });
});

describe("rounding", () => {
  it("rounds hand awards up to the next multiple of five", () => {
    const cases: Array<[number, number]> = [[0, 0], [1, 5], [4, 5], [5, 5], [6, 10], [9, 10], [10, 10], [11, 15], [14, 15], [16, 20], [47, 50], [99, 100], [168, 170]];
    for (const [n, want] of cases) expect(roundHandPoints(n)).toBe(want);
    expect(roundHandPoints(12, { step: 5, mode: "nearest" })).toBe(10);
  });
});

describe("normal hand completion", () => {
  it("the last tile wins the opponent's pips rounded up and starts a fresh deal", () => {
    const s = custom([["3-6"], ["6-6", "1-1"]], { line: [["0-3", 0, 3]] });
    const { state, events } = play(s, 0, "3-6", "right");
    // 0 + 6 after the move: no fives. Opponent holds 12 + 2 = 14 → 15.
    expect(state.lastRound).toMatchObject({ winner: 0, blocked: false, kind: "domino", points: 15, pips: [0, 14], riba: null });
    expect(state.scores).toEqual([15, 0]);
    expect(events.filter((e) => e.type === "round_end")).toHaveLength(1);
    expect(state.round).toBe(2);
    expect(state.hands.map((h) => h.length)).toEqual([7, 7]);
    expect(state.boneyard).toHaveLength(14);
    expect(state.handScores).toEqual([0, 0]);
    // The finished hand cannot be finished again (stale action).
    expect(dominoesEngine.apply(state, 0, { type: "play", tile: "3-6", end: "right" }, testCtx()).ok).toBe(false);
  });

  it("a 4-pip remainder is worth 5, a 6-pip one 10", () => {
    let s = custom([["3-6"], ["1-3"]], { line: [["0-3", 0, 3]] });
    expect(play(s, 0, "3-6", "right").state.lastRound!.points).toBe(5);
    s = custom([["3-6"], ["2-4"]], { line: [["0-3", 0, 3]] });
    expect(play(s, 0, "3-6", "right").state.lastRound!.points).toBe(10);
  });
});

describe("pusta-pusta", () => {
  it("opponent's only tile 0-0: the winner gets 10, and starts the next hand", () => {
    const s = custom([["3-6"], ["0-0"]], { line: [["1-3", 1, 3]] });
    const { state } = play(s, 0, "3-6", "right");
    expect(state.lastRound).toMatchObject({ winner: 0, kind: "pusta", points: PUSTA_POINTS });
    expect(state.scores[0]).toBe(10);
    expect(state.toAct).toBe(0);
  });

  it("0-0 with another tile is scored normally", () => {
    const s = custom([["3-6"], ["0-0", "0-1"]], { line: [["1-3", 1, 3]] });
    const { state } = play(s, 0, "3-6", "right");
    expect(state.lastRound).toMatchObject({ kind: "domino", points: 5 });
  });

  it("another single low tile is not pusta-pusta", () => {
    const s = custom([["3-6"], ["0-1"]], { line: [["2-3", 2, 3]] });
    const { state } = play(s, 0, "3-6", "right");
    expect(state.lastRound).toMatchObject({ kind: "domino", points: 5 });
  });
});

/**
 * Riba fixture: the line is 3-6 (ends 6 | 3); seat 0 plays 1-3 to the right, leaving ends 6 | 1.
 * Nobody else holds a 6 or a 1 unless a test adds it.
 */
function ribaFixture(extra0: Tile[], hand1: Tile[], boneyard: Tile[] = ["3-4", "3-5"], opts: { scores?: number[]; config?: Record<string, unknown> } = {}) {
  return custom([["1-3", ...extra0], hand1], { line: [["3-6", 6, 3]], boneyard, ...opts });
}

describe("riba (blocked hand)", () => {
  it("scenario 1: nobody can move — fewer pips receives the opponent's pips; the blocker starts next", () => {
    const s = ribaFixture(["2-2", "4-5"], ["0-0", "2-4", "5-5"]);
    const { state, events } = play(s, 0, "1-3", "right");
    expect(events).toContainEqual({ type: "blocked", seat: 0 });
    expect(state.lastRound).toMatchObject({ blocked: true, kind: "riba", winner: 0, pips: [13, 16], points: 20 });
    expect(state.lastRound!.riba).toEqual({ scenarios: [1], blocker: 0, receiver: 0, pot: 0 });
    expect(state.scores).toEqual([20, 0]);
    expect(state.round).toBe(2);
    expect(state.toAct).toBe(0);
  });

  it("scenario 1: the blocker starts the next hand even when the other player receives the points", () => {
    const s = ribaFixture(["5-5", "4-5"], ["0-0", "2-4"]);
    const { state } = play(s, 0, "1-3", "right");
    expect(state.lastRound).toMatchObject({ winner: 1, pips: [19, 6], points: 20 });
    expect(state.lastRound!.riba).toMatchObject({ scenarios: [1], blocker: 0, receiver: 1 });
    expect(state.scores).toEqual([0, 20]);
    expect(state.toAct).toBe(0);
  });

  it("is not a normal win and is not detected while a drawable bazaar tile still fits", () => {
    const s = ribaFixture(["2-2"], ["0-0"], ["3-4", "3-5", "0-6"]);
    const { state } = play(s, 0, "1-3", "right");
    expect(state.round).toBe(1);
    expect(state.toAct).toBe(1);
    expect(dominoesEngine.legalActions(state, 1)).toEqual([{ type: "draw" }]);
    // A fitting tile among the protected two is out of reach: blocked.
    const s2 = ribaFixture(["2-2"], ["0-0"], ["0-6", "3-5"]);
    expect(play(s2, 0, "1-3", "right").state.lastRound).toMatchObject({ blocked: true });
  });

  it("scenario 2: equal pips — nobody scores; the next hand's winner gets the combined total exactly once", () => {
    const s = ribaFixture(["2-2", "4-5"], ["2-4", "2-5"]);
    // seat 0: 2-2 + 4-5 = 13; seat 1: 2-4 + 2-5 = 13.
    const r = play(s, 0, "1-3", "right");
    expect(r.state.lastRound).toMatchObject({ blocked: true, winner: null, points: 0, pips: [13, 13] });
    expect(r.state.lastRound!.riba).toEqual({ scenarios: [1, 2], blocker: 0, receiver: null, pot: 30 });
    expect(r.state.scores).toEqual([0, 0]);
    expect(r.state.ribaPot).toBe(30);
    expect(r.state.toAct).toBe(0);
    // Next stage: seat 1 wins it by domino (opponent 4 pips → 5) and also gets the 30.
    const next = custom([["0-4"], ["3-6"]], { line: [["0-3", 0, 3]], toAct: 1 });
    next.ribaPot = r.state.ribaPot;
    next.round = 2;
    const won = play(next, 1, "3-6", "right").state;
    expect(won.lastRound).toMatchObject({ winner: 1, points: 5, potAwarded: 30 });
    expect(won.scores).toEqual([0, 35]);
    expect(won.ribaPot).toBe(0);
    // A later hand does not award it again.
    const later = custom([["0-4"], ["3-6"]], { line: [["0-3", 0, 3]], toAct: 1, scores: [...won.scores] });
    later.ribaPot = won.ribaPot;
    expect(play(later, 1, "3-6", "right").state.scores).toEqual([0, 40]);
  });

  it("scenario 3: only bazaar doubles could continue — closed at once, nobody draws", () => {
    const s = ribaFixture(["2-2", "4-5"], ["0-0", "2-4", "5-5"], ["3-4", "3-5", "6-6", "1-1"]);
    const { state } = play(s, 0, "1-3", "right");
    expect(state.lastRound).toMatchObject({ blocked: true, winner: 0, points: 20 });
    expect(state.lastRound!.riba).toMatchObject({ scenarios: [3], blocker: 0 });
    expect(state.round).toBe(2); // no draw happened: the hand is over
  });

  it("scenario 4: the blocker holds the required double — the opponent does not draw, the blocker plays it", () => {
    const s = ribaFixture(["1-1", "4-5"], ["0-0", "2-4", "5-5"], ["3-4", "3-5", "0-2"]);
    const r = play(s, 0, "1-3", "right");
    expect(r.state.round).toBe(1);
    expect(r.state.riba).toEqual({ blocker: 0, doublesBy: [] });
    expect(r.state.toAct).toBe(0);
    expect(dominoesEngine.legalActions(r.state, 1)).toEqual([]);
    expect(dominoesEngine.legalActions(r.state, 0)).toEqual([{ type: "play", tile: "1-1", end: "right" }]);
    expect(dominoesEngine.apply(r.state, 0, { type: "play", tile: "4-5", end: "right" }, testCtx())).toEqual({ ok: false, error: "riba_double_required" });
    expect(dominoesEngine.apply(r.state, 1, { type: "draw" }, testCtx())).toEqual({ ok: false, error: "not_your_turn" });
    expect(dominoesEngine.view(r.state, 1).ribaDoubles).toBe(true);
    const done = play(r.state, 0, "1-1", "right").state;
    expect(done.lastRound).toMatchObject({ blocked: true, pips: [9, 16], winner: 0, points: 20 });
    expect(done.lastRound!.riba).toEqual({ scenarios: [4], blocker: 0, receiver: 0, pot: 0 });
    expect(done.toAct).toBe(0);
  });

  it("scenario 5: the other player holds the required double and plays it; the blocker stays the same", () => {
    const s = ribaFixture(["2-2", "4-5"], ["0-0", "6-6", "2-4"], ["3-4", "3-5", "0-2"]);
    const r = play(s, 0, "1-3", "right");
    expect(r.state.toAct).toBe(1);
    expect(dominoesEngine.legalActions(r.state, 1)).toEqual([{ type: "play", tile: "6-6", end: "left" }]);
    const done = play(r.state, 1, "6-6", "left").state;
    expect(done.lastRound!.riba).toEqual({ scenarios: [5], blocker: 0, receiver: 1, pot: 0 });
    expect(done.lastRound).toMatchObject({ pips: [13, 6], winner: 1, points: 15 });
    // The blocker (seat 0), not the player of the double, starts the next hand.
    expect(done.toAct).toBe(0);
  });

  it("both hold a required double: both are played (other player first), then it closes", () => {
    const s = ribaFixture(["1-1", "4-5"], ["0-0", "6-6"], ["3-4", "3-5", "0-2"]);
    let st = play(s, 0, "1-3", "right").state;
    expect(st.toAct).toBe(1);
    st = play(st, 1, "6-6", "left").state;
    expect(st.toAct).toBe(0);
    st = play(st, 0, "1-1", "right").state;
    expect(st.lastRound!.riba).toMatchObject({ scenarios: [4, 5], blocker: 0 });
  });

  it("a required double that is the holder's last tile ends the hand normally", () => {
    const s = ribaFixture(["1-1"], ["0-0", "2-4"], ["3-4", "3-5"]);
    let st = play(s, 0, "1-3", "right").state;
    st = play(st, 0, "1-1", "right").state;
    expect(st.lastRound).toMatchObject({ blocked: false, kind: "domino", winner: 0, points: 10 });
  });

  it("ribaCheck distinguishes open play, hand doubles and closed hands", () => {
    const ends = { line: [{ tile: "3-6" as Tile, left: 6, right: 1, by: 0 }], spinner: null, up: [], down: [] };
    expect(ribaCheck({ ...ends, hands: [["1-2"], ["0-0"]], boneyard: [] })).toEqual({ kind: "open" });
    expect(ribaCheck({ ...ends, hands: [["0-2"], ["0-0"]], boneyard: ["3-3", "4-4", "1-5"] })).toEqual({ kind: "open" });
    expect(ribaCheck({ ...ends, hands: [["1-1"], ["6-6"]], boneyard: [] })).toEqual({ kind: "doubles", holders: [0, 1] });
    expect(ribaCheck({ ...ends, hands: [["0-2"], ["0-0"]], boneyard: ["3-3", "4-4", "1-1"] })).toEqual({ kind: "closed", bazaarDoubles: true });
    expect(ribaCheck({ ...ends, hands: [["0-2"], ["0-0"]], boneyard: ["3-3", "4-4"] })).toEqual({ kind: "closed", bazaarDoubles: false });
  });

  it("ribaScore: points, the tie pot and the Party Davi value", () => {
    expect(ribaScore({ pips: [3, 11], blocker: 1, doublesBy: [], bazaarDoubles: false })).toMatchObject({ scenarios: [1], receiver: 0, points: 15, pot: 0 });
    expect(ribaScore({ pips: [11, 3], blocker: 1, doublesBy: [], bazaarDoubles: false, value: 3 })).toMatchObject({ receiver: 1, points: 45 });
    expect(ribaScore({ pips: [7, 7], blocker: 0, doublesBy: [0], bazaarDoubles: true })).toMatchObject({ scenarios: [2, 3, 4], receiver: null, points: 0, pot: 15 });
  });

  it("a blocked hand never ends the match, even past the target; a later normal hand does", () => {
    const s = ribaFixture(["2-2", "4-5"], ["0-0", "2-4", "5-5"], ["3-4", "3-5"], { scores: [170, 0], config: { target: 175 } });
    const blocked = play(s, 0, "1-3", "right").state;
    expect(blocked.scores).toEqual([190, 0]);
    expect(blocked.phase).toBe("play");
    expect(dominoesEngine.isOver(blocked)).toBe(false);
    expect(blocked.round).toBe(2);
    // Next hand: seat 1 wins it by domino, seat 0 still leads past the target → match over.
    const next = custom([["0-4"], ["3-6"]], { line: [["0-3", 0, 3]], toAct: 1, scores: [...blocked.scores], config: { target: 175 } });
    next.round = 2;
    const end = play(next, 1, "3-6", "right").state;
    expect(end.phase).toBe("over");
    expect(end.winner).toBe(0);
    expect(dominoesEngine.outcome(end).placements).toEqual([1, 2]);
  });

  it("a blocked last hand (hand N of N) is followed by another hand", () => {
    const s = ribaFixture(["2-2", "4-5"], ["0-0", "2-4", "5-5"], ["3-4", "3-5"], { config: { hands: 1 } });
    const st = play(s, 0, "1-3", "right").state;
    expect(st.phase).toBe("play");
    expect(st.round).toBe(2);
  });
});

describe("match target and number of hands", () => {
  it("offers exactly the targets 75 / 175 / 255 / 355 and 1–3 hands", () => {
    for (const target of [75, 175, 255, 355]) expect(cfg({ target }).target).toBe(target);
    for (const bad of [50, 100, 500]) expect(dominoesConfigSchema.safeParse({ target: bad }).success).toBe(false);
    for (const hands of [1, 2, 3]) expect(cfg({ hands }).hands).toBe(hands);
    expect(dominoesConfigSchema.safeParse({ hands: 4 }).success).toBe(false);
    expect(dominoesConfigSchema.safeParse({ hands: 0 }).success).toBe(false);
    // Old tables: the removed keys are accepted and ignored.
    expect(cfg({ variant: "block", scoreLimit: 100 })).toMatchObject({ target: 175, hands: 3, gameType: "normal" });
  });

  it("matchDecision: target, hands, ties and blocked hands", () => {
    const d = (scores: number[], round: number, blocked = false, target = 75, hands = 3) => matchDecision({ scores, target, hands, round, blocked });
    expect(d([80, 10], 1)).toEqual({ over: true, winner: 0, reason: "target" });
    expect(d([80, 10], 1, true)).toEqual({ over: false });
    expect(d([30, 10], 2)).toEqual({ over: false });
    expect(d([30, 40], 3)).toEqual({ over: true, winner: 1, reason: "hands" });
    expect(d([30, 30], 3)).toEqual({ over: false }); // tie after N hands: play on
    expect(d([30, 35], 4)).toEqual({ over: true, winner: 1, reason: "hands" });
    expect(d([80, 80], 1)).toEqual({ over: false });
    expect(d([20, 10], 1, false, 75, 1)).toEqual({ over: true, winner: 0, reason: "hands" });
  });

  it("a one-hand match ends after its hand even below the target", () => {
    const s = custom([["3-6"], ["6-6", "1-1"]], { line: [["0-3", 0, 3]], config: { hands: 1, target: 355 } });
    const st = play(s, 0, "3-6", "right").state;
    expect(st).toMatchObject({ phase: "over", winner: 0, endReason: "hands" });
  });

  it("reaching the target ends the match after that hand", () => {
    const s = custom([["3-6"], ["6-6", "1-1"]], { line: [["0-3", 0, 3]], config: { target: 75 }, scores: [65, 0] });
    expect(play(s, 0, "3-6", "right").state).toMatchObject({ phase: "over", winner: 0, endReason: "target", scores: [80, 0] });
  });

  it("reaching the target with fives during an open hand ends the match at once", () => {
    const s = custom([["3-2", "6-6"], ["2-4"]], { config: { target: 75 }, scores: [72, 0] });
    const st = play(s, 0, "3-2", "left").state;
    expect(st).toMatchObject({ phase: "over", winner: 0, endReason: "target", scores: [77, 0] });
  });

  it.each([75, 175, 255, 355])("bots finish a match to %i for every hand count", (target) => {
    for (const hands of [1, 2, 3]) {
      for (const gameType of ["normal", "partyDavi"]) {
        const { state, finished } = simulate(dominoesEngine, cfg({ target, hands, gameType }), 2, target + hands, {
          difficulty: ["hard", "medium"],
          onStep: (st) => {
            if (st.phase === "over") return;
            const placed = st.line.length + st.up.length + st.down.length;
            const all = [...st.hands.flat(), ...st.boneyard, ...st.line.map((p) => p.tile), ...st.up.map((p) => p.tile), ...st.down.map((p) => p.tile)];
            expect(all.length).toBe(28);
            expect(new Set(all).size).toBe(28);
            expect(placed).toBeGreaterThanOrEqual(0);
          },
        });
        expect(finished).toBe(true);
        expect(state.winner).not.toBeNull();
        const o = dominoesEngine.outcome(state);
        expect(o.placements[state.winner!]).toBe(1);
      }
    }
  });
});

describe("Party Davi", () => {
  const davi = (o: Record<string, unknown> = {}) => custom([["2-3", "5-6", "0-0"], ["0-1", "4-4", "1-1"]], { line: [["2-5", 2, 5]], config: { gameType: "partyDavi", ...o } });

  it("a normal game has no offers", () => {
    const s = custom([["2-3"], ["0-1"]], { line: [["2-5", 2, 5]] });
    expect(dominoesEngine.legalActions(s, 0).some((o) => o.type === "offer")).toBe(false);
    expect(dominoesEngine.apply(s, 0, { type: "offer" }, testCtx())).toEqual({ ok: false, error: "davi_not_enabled" });
    expect(dominoesEngine.view(s, 0).you!.canOffer).toBe(false);
  });

  it("escalates davi → se → chari → fanji → shashi; the acceptor holds the next offer", () => {
    let s = davi();
    expect(dominoesEngine.legalActions(s, 0)).toContainEqual({ type: "offer" });
    s = act(s, 0, { type: "offer" });
    expect(s.phase).toBe("offer");
    expect(s.offer).toEqual({ by: 0, to: 2 });
    expect(dominoesEngine.actors(s)).toEqual([1]);
    expect(dominoesEngine.legalActions(s, 1)).toEqual([{ type: "accept" }, { type: "refuse" }]);
    expect(dominoesEngine.legalActions(s, 0)).toEqual([]);
    expect(dominoesEngine.apply(s, 0, { type: "accept" }, testCtx())).toEqual({ ok: false, error: "not_your_turn" });
    expect(dominoesEngine.apply(s, 1, { type: "play", tile: "0-1", end: "left" }, testCtx())).toEqual({ ok: false, error: "offer_pending" });
    s = act(s, 1, { type: "accept" });
    expect(s).toMatchObject({ phase: "play", value: 2, offerRight: 1, toAct: 0 });
    // The offerer cannot offer again; the acceptor may on their own turn.
    expect(dominoesEngine.apply(s, 0, { type: "offer" }, testCtx())).toEqual({ ok: false, error: "cannot_offer" });
    expect(dominoesEngine.apply(s, 1, { type: "accept" }, testCtx())).toEqual({ ok: false, error: "not_your_turn" });
    s = play(s, 0, "2-3", "left").state; // ends 3 | 5
    s.hands[1] = ["1-3", "4-4", "1-1"] as Tile[];
    for (const [by, to] of [[1, 3], [0, 4], [1, 5], [0, 6]] as const) {
      if (s.toAct !== by) s.toAct = by;
      s = act(s, by, { type: "offer" });
      expect(s.offer).toEqual({ by, to });
      s = act(s, 1 - by, { type: "accept" });
      expect(s.value).toBe(to);
      expect(s.offerRight).toBe(1 - by);
    }
    // Shashi is the top: no more offers.
    s.toAct = 1;
    expect(dominoesEngine.legalActions(s, 1).some((o) => o.type === "offer")).toBe(false);
    expect(dominoesEngine.apply(s, 1, { type: "offer" }, testCtx())).toEqual({ ok: false, error: "cannot_offer" });
  });

  it.each([2, 3, 4, 5, 6])("refusing an offer of %i loses the whole match", (level) => {
    let s = davi();
    s.value = level - 1;
    s.offerRight = level === 2 ? null : 0;
    s = act(s, 0, { type: "offer" });
    expect(s.offer!.to).toBe(level);
    const { state, events } = ok(dominoesEngine.apply(s, 1, { type: "refuse" }, testCtx()));
    expect(state).toMatchObject({ phase: "over", winner: 0, endReason: "refusal" });
    expect(state.lastRound).toMatchObject({ kind: "refusal", winner: 0 });
    expect(events).toContainEqual({ type: "davi_refused", seat: 1, value: level });
    expect(dominoesEngine.outcome(state).placements).toEqual([1, 2]);
    expect(dominoesEngine.isOver(state)).toBe(true);
  });

  it("the accepted value multiplies the hand's award and resets for the next hand", () => {
    let s = custom([["3-6"], ["6-6", "1-1"]], { line: [["0-3", 0, 3]], config: { gameType: "partyDavi" } });
    s = act(s, 0, { type: "offer" });
    s = act(s, 1, { type: "accept" });
    expect(s.value).toBe(2);
    s.toAct = 1; // the acceptor offers se on their own turn
    s = act(s, 1, { type: "offer" });
    s = act(s, 0, { type: "accept" });
    s.toAct = 0;
    const st = play(s, 0, "3-6", "right").state;
    expect(st.lastRound).toMatchObject({ kind: "domino", value: 3, points: 45 }); // 14 → 15 × 3
    expect(st.scores[0]).toBe(45);
    expect(st).toMatchObject({ value: 1, offer: null, offerRight: null });
  });
});

describe("clock and timeouts", () => {
  it("30 s per turn plus a 120 s bank per player", () => {
    expect(dominoesEngine.clock!(cfg())).toEqual({ turnMs: 30_000, bankMs: 120_000 });
    expect(DOMINOES_CLOCK.turnMs + DOMINOES_CLOCK.bankMs).toBe(150_000);
    expect(dominoesEngine.forfeit).toBeUndefined();
  });

  it("the timeout action is always legal and conservative", () => {
    // Pending offer: accept (refusing would lose the match).
    let s = custom([["2-3"], ["0-1"]], { line: [["2-5", 2, 5]], config: { gameType: "partyDavi" } });
    s = act(s, 0, { type: "offer" });
    expect(dominoesEngine.timeoutAction(s, 1, testCtx())).toEqual({ type: "accept" });
    // Draw when nothing fits; never an offer.
    const d = custom([["6-6"], ["0-1"]], { boneyard: ["2-2", "3-3", "0-0"], line: [["4-5", 4, 5]], config: { gameType: "partyDavi" } });
    expect(dominoesEngine.timeoutAction(d, 0, testCtx())).toEqual({ type: "draw" });
    const p = custom([["6-6", "1-4"], ["0-1"]], { line: [["4-5", 4, 5]], config: { gameType: "partyDavi" } });
    expect(dominoesEngine.timeoutAction(p, 0, testCtx())).toEqual({ type: "play", tile: "1-4", end: "left" });
    // Over many random states it always yields a legal action.
    for (let seed = 1; seed <= 5; seed++) {
      simulate(dominoesEngine, cfg({ gameType: "partyDavi", target: 75 }), 2, seed, {
        onStep: (st) => {
          if (st.phase === "over") return;
          const seat = dominoesEngine.actors(st)[0]!;
          const a = dominoesEngine.timeoutAction(st, seat, testCtx(seed));
          expect(dominoesEngine.apply(st, seat, a, testCtx(seed)).ok).toBe(true);
        },
      });
    }
  });
});

describe("hidden information over whole matches", () => {
  it("no view or public event ever reveals the bazaar or the other hand", () => {
    for (const seed of [11, 12, 13]) {
      const ctx = testCtx(seed);
      let state = dominoesEngine.create(cfg({ gameType: "partyDavi", target: 75 }), 2, ctx);
      for (let step = 0; step < 3000 && !dominoesEngine.isOver(state); step++) {
        const seat = dominoesEngine.actors(state)[0]!;
        const legalNow = dominoesEngine.legalActions(state, seat);
        const action = dominoesEngine.bot({ view: dominoesEngine.view(state, seat), legal: legalNow, seat, difficulty: "hard", rng: ctx.rng });
        const before = state;
        const r = ok(dominoesEngine.apply(state, seat, action, ctx));
        state = r.state;
        for (const e of r.events) {
          const json = JSON.stringify(e.type === "round_end" ? { ...e, hands: [] } : e);
          for (const t of before.boneyard) expect(json).not.toContain(`"${t}"`);
          if (e.type !== "round_end" && e.type !== "play") for (const t of before.hands.flat()) expect(json).not.toContain(`"${t}"`);
        }
        if (dominoesEngine.isOver(state)) break;
        for (const viewer of [0, 1, null]) {
          const json = JSON.stringify(dominoesEngine.view(state, viewer));
          for (const t of state.boneyard) expect(json).not.toContain(`"${t}"`);
          for (let other = 0; other < 2; other++) if (other !== viewer) for (const t of state.hands[other]!) expect(json).not.toContain(`"${t}"`);
        }
      }
      expect(dominoesEngine.isOver(state)).toBe(true);
    }
  });
});
