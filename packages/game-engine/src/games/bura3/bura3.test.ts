import { describe, expect, it } from "vitest";
import type { EngineContext, PublicEvent } from "../../core/engine";
import { seededRng, simulate, testCtx } from "../../testing";
import { beats, BURA_DECK_20, canBeatSet, cardPoints, isMalutkaHand, sumPoints } from "./core";
import {
  BANK_MS,
  bura3ConfigSchema,
  bura3Engine,
  bura3MalutkaFor,
  colorOfSuit,
  FAST_TURN_MS,
  isRoyalBura,
  MAX_VALUE,
  PARTY_DAVI_LEVELS,
  TURN_MS,
  type Bura3Action,
  type Bura3State,
} from "./index";

const cfg = (o: Record<string, unknown> = {}) => bura3ConfigSchema.parse(o);
const E = bura3Engine;

function ok<T>(r: { ok: true; state: T } | { ok: false; error: string }): T {
  if (!r.ok) throw new Error(r.error);
  return r.state;
}

function applyOk(s: Bura3State, seat: number, action: Bura3Action, ctx: EngineContext = testCtx()) {
  const r = E.apply(s, seat, action, ctx);
  if (!r.ok) throw new Error(r.error);
  return r;
}

/** Decline the post-trick var window (trick winner) so the stock refills. */
function passVar(s: Bura3State, ctx: EngineContext = testCtx()): Bura3State {
  expect(s.phase).toBe("var");
  return ok(E.apply(s, s.leader, { type: "pass" }, ctx));
}

/** Shuffle-free context: Fisher–Yates with j = i keeps the pack in order, and int(2) is 1. */
const identityCtx = (): EngineContext => ({ rng: { int: (n: number) => n - 1 }, now: 0 });

/** A new match: the randomly drawn player calls a colour, then the first hand is dealt. */
function dealt(config: Record<string, unknown> = {}, seed = 4, color: "red" | "black" = "red"): Bura3State {
  const s = E.create(cfg(config), 2, testCtx(seed));
  return ok(E.apply(s, s.chooser!, { type: "color", color }, testCtx(seed)));
}

/** A state mid-hand with chosen hands; seat 0 leads. */
function bura3With(hands: [string[], string[]], trump = "S", stock: string[] = ["AD", "AC", "KD", "KC"], config: Record<string, unknown> = {}): Bura3State {
  const s = E.create(cfg(config), 2, testCtx(4));
  s.phase = "lead";
  s.trick = null;
  s.trump = trump as Bura3State["trump"];
  s.trumpCard = stock[0] ?? `J${trump}`;
  s.hands = [[...hands[0]], [...hands[1]]];
  s.stock = [...stock];
  s.captured = [[], []];
  s.known = [[], []];
  s.hidden = [[], []];
  s.tricksWon = [0, 0];
  s.leader = 0;
  s.chooser = 0;
  s.colorPick = null;
  s.lastHand = null;
  s.lastTrick = null;
  s.scores = [0, 0];
  s.value = 1;
  s.offer = null;
  s.offerRight = null;
  s.matchEnd = null;
  return s;
}

function conservation(state: Bura3State) {
  if (state.phase === "over" || state.phase === "color") return;
  const inTrick = state.trick ? state.trick.plays.flatMap((p) => p.cards) : [];
  const all = [...state.hands.flat(), ...state.stock, ...state.captured.flat(), ...inTrick];
  expect(all).toHaveLength(20);
  expect(new Set(all).size).toBe(20);
  expect(sumPoints(all)).toBe(120);
}

/** No view (players, spectator, bots) may contain a face-down card of the current hand. */
function expectHiddenPrivate(state: Bura3State) {
  const secret = state.hidden.flat();
  if (!secret.length) return;
  const views = [E.view(state, 0), E.view(state, 1), E.view(state, null), E.botView!(state, 0), E.botView!(state, 1)];
  for (const v of views) {
    // lastHand belongs to the previous hand (cards are reused every hand).
    const text = JSON.stringify({ ...v, lastHand: null });
    for (const c of secret) expect(text).not.toContain(`"${c}"`);
  }
}

// ---------------------------------------------------------------------------------------------

describe("3-card Bura: deck and dealing", () => {
  it("uses 20 cards: T J Q K A in hearts, diamonds, spades and clubs, no duplicates", () => {
    expect(BURA_DECK_20).toHaveLength(20);
    expect(new Set(BURA_DECK_20).size).toBe(20);
    for (const suit of ["H", "D", "S", "C"]) for (const rank of ["T", "J", "Q", "K", "A"]) expect(BURA_DECK_20).toContain(`${rank}${suit}`);
    expect(BURA_DECK_20.some((c) => /^[2-9X]/.test(c))).toBe(false); // no low cards, no jokers
  });

  it("scores A 11, T 10, K 4, Q 3, J 2 (120 in the pack)", () => {
    expect(["AH", "TH", "KH", "QH", "JH"].map(cardPoints)).toEqual([11, 10, 4, 3, 2]);
    expect(sumPoints(BURA_DECK_20)).toBe(120);
  });

  it("ranks A > T > K > Q > J in a suit; any trump beats any non-trump (strength is not points)", () => {
    const order = ["AH", "TH", "KH", "QH", "JH"];
    for (let i = 0; i < order.length; i++)
      for (let j = 0; j < order.length; j++) expect(beats(order[i]!, order[j]!, "S")).toBe(i < j);
    expect(beats("JS", "AH", "S")).toBe(true); // a 2-point trump beats an 11-point ace
    expect(beats("AH", "JS", "S")).toBe(false);
    expect(beats("AD", "JH", "S")).toBe(false); // another non-trump suit never beats
  });

  it("deals after the colour call: three cards each, one at a time, alternating", () => {
    const fresh = E.create(cfg(), 2, identityCtx());
    // Nothing is dealt before the call; identityCtx draws seat 1 as the caller.
    expect(fresh.phase).toBe("color");
    expect(fresh.chooser).toBe(1);
    expect(fresh.hands).toEqual([[], []]);
    expect(fresh.trumpCard).toBeNull();
    const d = ok(E.apply(fresh, 1, { type: "color", color: "red" }, identityCtx()));
    expect(d.phase).toBe("lead");
    expect(d.chooser).toBeNull();
    const deck = [...BURA_DECK_20];
    // Popped from the top: the caller's opponent (seat 0) gets the 1st, 3rd and 5th card.
    expect(d.hands[0]).toEqual([deck[19], deck[17], deck[15]]);
    expect(d.hands[1]).toEqual([deck[18], deck[16], deck[14]]);
    expect(d.trumpCard).toBe(deck[13]);
    expect(d.trump).toBe(deck[13]![1]);
    expect(d.stock[0]).toBe(d.trumpCard); // the trump card lies at the bottom of the stock
    expect(d.stock).toHaveLength(14);
  });

  it("deals every card exactly once and turns the trump from the next card, for any shuffle", () => {
    for (let seed = 1; seed <= 40; seed++) {
      const s = dealt({}, seed, "black");
      if (s.phase === "over") continue;
      expect(s.hands.map((h) => h.length)).toEqual([3, 3]);
      expect(s.trump).toBe(s.trumpCard![1]);
      expect(s.stock[0]).toBe(s.trumpCard);
      conservation(s);
      // Nobody sees the other's cards or the stock.
      const v = JSON.stringify(E.view(s, 0));
      for (const c of [...s.hands[1]!, ...s.stock.slice(1)]) expect(v).not.toContain(`"${c}"`);
    }
  });
});

describe("3-card Bura: starting player", () => {
  it("a randomly drawn player calls the colour; a right call gives them the first move", () => {
    const callers = new Set<number>();
    for (let seed = 1; seed <= 20; seed++) {
      const fresh = E.create(cfg(), 2, testCtx(seed));
      const caller = fresh.chooser!;
      callers.add(caller);
      expect(E.actors(fresh)).toEqual([caller]);
      expect(E.legalActions(fresh, caller)).toEqual([{ type: "color", color: "red" }, { type: "color", color: "black" }]);
      expect(E.legalActions(fresh, 1 - caller)).toEqual([]);
      expect(E.apply(fresh, 1 - caller, { type: "color", color: "red" }, testCtx(seed))).toEqual({ ok: false, error: "not_your_turn" });
      const red = ok(E.apply(fresh, caller, { type: "color", color: "red" }, testCtx(seed)));
      const black = ok(E.apply(fresh, caller, { type: "color", color: "black" }, testCtx(seed)));
      // Same deal either way: the call does not influence the cards.
      expect(red.trumpCard).toBe(black.trumpCard);
      const colour = colorOfSuit(red.trump!);
      const right = colour === "red" ? red : black;
      const wrong = colour === "red" ? black : red;
      expect(right.colorPick).toMatchObject({ seat: caller, color: colour, correct: true, starter: caller });
      expect(wrong.colorPick).toMatchObject({ seat: caller, correct: false, starter: 1 - caller });
      if (right.phase !== "over") {
        expect(E.actors(right)[0]).toBe(caller);
        expect(E.legalActions(right, caller).some((a) => a.type === "lead")).toBe(true);
      }
      if (wrong.phase !== "over") expect(E.actors(wrong)[0]).toBe(1 - caller);
    }
    expect(callers).toEqual(new Set([0, 1])); // either player can be drawn
  });

  it("hearts and diamonds are red, spades and clubs black", () => {
    expect(["H", "D", "S", "C"].map((s) => colorOfSuit(s as "H"))).toEqual(["red", "red", "black", "black"]);
  });

  it("the colour is called once, before the first hand only", () => {
    const s = dealt({}, 3);
    for (const seat of [0, 1]) expect(E.legalActions(s, seat).some((a) => a.type === "color")).toBe(false);
    expect(E.apply(s, 0, { type: "color", color: "red" }, testCtx())).toEqual({ ok: false, error: "color_not_available" });
    expect(E.view(s, 0).colorPick).toMatchObject({ seat: E.create(cfg(), 2, testCtx(3)).chooser });
  });

  it("the winner of a hand starts the next one; a drawn hand keeps the same starter", () => {
    const won = (winnerSeat: number) => {
      const s = bura3With([["JD", "JC", "QH"], ["KD", "QC", "KH"]], "S", ["AD", "AC", "KD", "KC"]);
      s.handNumber = 1;
      s.starter = 0;
      s.captured = [["AH", "TH", winnerSeat === 0 ? "TS" : "JS"], []];
      s.known = [[...s.captured[0]!], []];
      s.phase = "var";
      return ok(E.apply(s, 0, { type: "var" }, testCtx(7)));
    };
    const a = won(0); // 31: seat 0 wins the hand
    expect(a.lastHand).toMatchObject({ winner: 0 });
    expect(a.handNumber).toBe(2);
    expect(a.phase === "over" || E.actors(a)[0] === 0).toBe(true);
    expect(a.colorPick).toBeNull();
    const b = won(1); // 23: a false var, seat 1 wins the hand
    expect(b.lastHand).toMatchObject({ winner: 1 });
    expect(b.leader).toBe(1);
    expect(b.starter).toBe(1);

    const d = bura3With([["JH"], ["QH"]], "S", []);
    d.starter = 1;
    d.captured = [["AD", "TD", "AC", "TC", "KD", "KC", "QD", "JD"], ["QC", "JC", "AS", "TS", "KS", "QS", "JS", "AH", "TH", "KH"]];
    const dr = passVar(ok(E.apply(ok(E.apply(d, 0, { type: "lead", cards: ["JH"] }, testCtx())), 1, { type: "discard", cards: ["QH"] }, testCtx())));
    expect(dr.lastHand).toMatchObject({ winner: null });
    expect(dr.starter).toBe(1);
  });

  it("with no call in time the starter is drawn at random (timeout and clock forfeit)", () => {
    const fresh = E.create(cfg(), 2, testCtx(5));
    const saved: Bura3State = { ...fresh, chooser: 1 };
    expect(saved.phase).toBe("color");
    expect(E.actors(saved)).toEqual([1]);
    const f = E.forfeit!(saved, 1, testCtx(5));
    expect(f.ok && f.state.phase !== "color" && f.state.matchEnd === null).toBe(true); // not a loss
    const t = ok(E.apply(saved, 1, E.timeoutAction(saved, 1, testCtx(5)), testCtx(5)));
    expect(t.phase).not.toBe("color");
    expect(t.colorPick).toMatchObject({ seat: 1, color: null, correct: null });
    const c = ok(E.apply(saved, 1, { type: "color", color: "red" }, testCtx(5)));
    expect(c.colorPick).toMatchObject({ seat: 1, color: "red" });
    expect(c.hands.map((h) => h.length)).toEqual([3, 3]);
  });
});

describe("3-card Bura: combinations", () => {
  it("malutka = three cards of one suit; three trumps are a bura, not a malutka", () => {
    expect(isMalutkaHand(["JC", "QC", "AC"], 3, "S")).toBe(true);
    expect(isMalutkaHand(["JC", "QC", "AD"], 3, "S")).toBe(false);
    expect(isMalutkaHand(["JS", "QS", "AS"], 3, "S")).toBe(false);
    const s = bura3With([["JS", "QS", "AS"], ["JC", "QC", "AC"]]);
    expect(E.legalActions(s, 0)).toContainEqual({ type: "bura" });
    expect(E.legalActions(s, 1).some((a) => a.type === "bura")).toBe(false);
  });

  it("royal bura = three aces including the trump ace, only when the option is on", () => {
    expect(isRoyalBura(["AH", "AD", "AC"], "H", true)).toBe(true);
    expect(isRoyalBura(["AH", "AD", "AC"], "H", false)).toBe(false);
    expect(isRoyalBura(["AH", "AD", "AC"], "S", true)).toBe(false); // no trump ace
    expect(isRoyalBura(["AH", "AD", "KH"], "H", true)).toBe(false);
  });

  /** Trump hearts; seat 0 wins a trick and draws AH: AD AC AH. Seat 1 draws JH: KH QH JH (a bura). */
  function royalSetup(royalBura: boolean) {
    let s = bura3With([["KD", "AD", "AC"], ["KH", "QH", "JS"]], "H", ["TH", "JH", "AH"], { royalBura });
    s = ok(E.apply(s, 0, { type: "lead", cards: ["KD"] }, testCtx()));
    s = ok(E.apply(s, 1, { type: "discard", cards: ["JS"] }, testCtx()));
    return passVar(s); // refill happens after the var window
  }

  it("royal bura on: wins the whole match at once, ahead of the opponent's bura", () => {
    const s = royalSetup(true);
    expect(s.hands[0]).toEqual(["AD", "AC", "AH"]);
    expect(s.phase).toBe("over");
    expect(s.matchEnd).toEqual({ winner: 0, reason: "royal_bura" });
    expect(s.lastHand).toMatchObject({ reason: "royal_bura", winner: 0, shown: ["AD", "AC", "AH"] });
    expect(E.outcome(s).placements).toEqual([1, 2]);
  });

  it("royal bura off: three aces are nothing special and the opponent may show the bura", () => {
    const s = royalSetup(false);
    expect(s.phase).toBe("lead");
    expect(s.hands[1]).toEqual(["KH", "QH", "JH"]);
    expect(E.actors(s)).toEqual([0, 1]); // seat 1 may show the bura out of turn
    const b = ok(E.apply(s, 1, { type: "bura" }, testCtx()));
    expect(b.lastHand).toMatchObject({ reason: "bura", winner: 1, shown: ["KH", "QH", "JH"], value: 1 });
    expect(b.scores).toEqual([0, 1]);
    expect(b.matchEnd).toBeNull();
  });

  it("royal bura can also come straight from the deal", () => {
    let found = 0;
    for (let seed = 1; seed <= 4000 && found < 3; seed++) {
      const d = dealt({ royalBura: true }, seed);
      if (d.matchEnd?.reason !== "royal_bura") continue;
      found++;
      const w = d.matchEnd.winner;
      expect(isRoyalBura(d.lastHand!.shown!, d.trump, true)).toBe(true);
      // Same deal without the option: the match goes on.
      const d2 = dealt({ royalBura: false }, seed);
      expect(d2.matchEnd).toBeNull();
      expect(d2.hands[w]).toEqual(d.lastHand!.shown);
    }
    expect(found).toBe(3);
  });
});

describe("3-card Bura: playing cards", () => {
  it("one card against one: a higher card of the suit or a trump takes the trick", () => {
    let s = bura3With([["KH", "JD", "JC"], ["AH", "QD", "TC"]]);
    s = ok(E.apply(s, 0, { type: "lead", cards: ["KH"] }, testCtx()));
    expect(E.legalActions(s, 1)).toContainEqual({ type: "beat", cards: ["AH"] });
    s = ok(E.apply(s, 1, { type: "beat", cards: ["AH"] }, testCtx()));
    expect(s.lastTrick!.winner).toBe(1);
    expect(s.captured[1]).toEqual(["KH", "AH"]);
    expect(s.leader).toBe(1);
    expect(s.phase).toBe("var"); // before refill
    expect(s.hands.map((h) => h.length)).toEqual([2, 2]);
    s = passVar(s);
    expect(s.phase).toBe("lead");
    expect(s.hands.map((h) => h.length)).toEqual([3, 3]); // refilled, winner first
  });

  it("two cards: beaten one-for-one by distinct cards (any order) — not by a larger point sum", () => {
    // Led A♥ J♥ (13 pts). J♠ Q♠ (5 pts, trumps) beat both.
    let s = bura3With([["JH", "AH", "KD"], ["QS", "JS", "AD"]]);
    s = ok(E.apply(s, 0, { type: "lead", cards: ["JH", "AH"] }, testCtx()));
    s = ok(E.apply(s, 1, { type: "beat", cards: ["QS", "JS"] }, testCtx()));
    expect(s.lastTrick!.winner).toBe(1);
    expect(s.phase).toBe("var");
    // T♥ + A♦ (21 pts) cannot: A♦ beats nothing of hearts.
    expect(canBeatSet(["TH", "AD"], ["AH", "JH"], "S")).toBe(false);
    let t = bura3With([["JH", "AH", "KD"], ["TH", "AD", "QC"]]);
    t = ok(E.apply(t, 0, { type: "lead", cards: ["AH", "JH"] }, testCtx()));
    expect(E.apply(t, 1, { type: "beat", cards: ["TH", "AD"] }, testCtx())).toEqual({ ok: false, error: "does_not_beat" });
    t = ok(E.apply(t, 1, { type: "discard", cards: ["TH", "AD"] }, testCtx()));
    expect(t.lastTrick!.winner).toBe(0); // at least one card unbeaten: the leader takes it
    expect(t.captured[0]).toHaveLength(4);
    expect(t.phase).toBe("var");
  });

  it("three cards against three", () => {
    let s = bura3With([["JH", "QH", "KH"], ["AH", "TH", "JS"]]);
    s = ok(E.apply(s, 0, { type: "lead", cards: ["KH", "JH", "QH"] }, testCtx()));
    expect(E.apply(s, 1, { type: "beat", cards: ["AH", "TH"] }, testCtx())).toEqual({ ok: false, error: "wrong_card_count" });
    s = ok(E.apply(s, 1, { type: "beat", cards: ["JS", "AH", "TH"] }, testCtx()));
    expect(s.lastTrick!.winner).toBe(1);
    expect(s.phase).toBe("var");
    expect(sumPoints(s.captured[1]!)).toBe(2 + 3 + 4 + 11 + 10 + 2);
  });

  it("rejects mixed suits, foreign or duplicate cards, out-of-turn play and too many cards", () => {
    const s = bura3With([["AH", "KD", "TH"], ["QC", "JC", "QD"]]);
    expect(E.apply(s, 0, { type: "lead", cards: ["AH", "KD"] }, testCtx())).toEqual({ ok: false, error: "lead_must_be_one_suit" });
    expect(E.apply(s, 0, { type: "lead", cards: ["QS"] }, testCtx())).toEqual({ ok: false, error: "card_not_in_hand" });
    expect(E.apply(s, 0, { type: "lead", cards: ["AH", "AH"] }, testCtx()).ok).toBe(false);
    expect(E.apply(s, 1, { type: "lead", cards: ["QC"] }, testCtx())).toEqual({ ok: false, error: "not_your_turn" });
    expect(E.actionSchema.safeParse({ type: "lead", cards: ["AH", "TH", "KH", "QH"] }).success).toBe(false);
    // Not more cards than the opponent holds.
    const short = bura3With([["AH", "TH", "KH"], ["QC", "JC"]], "S", []);
    expect(E.apply(short, 0, { type: "lead", cards: ["AH", "TH", "KH"] }, testCtx()).ok).toBe(false);
  });

  it("accumulates captured points over tricks without double counting", () => {
    let s = bura3With([["AH", "TD", "KC"], ["JH", "JD", "QC"]], "S", ["TS", "JS", "QS", "KS"]);
    s = ok(E.apply(s, 0, { type: "lead", cards: ["AH"] }, testCtx()));
    s = ok(E.apply(s, 1, { type: "discard", cards: ["JH"] }, testCtx()));
    expect(sumPoints(s.captured[0]!)).toBe(13);
    s = passVar(s);
    s = ok(E.apply(s, 0, { type: "lead", cards: ["TD"] }, testCtx()));
    s = ok(E.apply(s, 1, { type: "discard", cards: ["JD"] }, testCtx()));
    expect(sumPoints(s.captured[0]!)).toBe(25);
    expect(s.captured[0]).toHaveLength(4);
    expect(s.tricksWon).toEqual([2, 0]);
  });
});

describe("3-card Bura: face-down cards", () => {
  it("surrendered cards are hidden from everyone — receiver, thrower, spectators, bots, events", () => {
    let s = bura3With([["AH", "JD", "JC"], ["KH", "QD", "TC"]], "S", ["AD", "AC", "KD", "KC"]);
    s = ok(E.apply(s, 0, { type: "lead", cards: ["AH"] }, testCtx()));
    const r = applyOk(s, 1, { type: "discard", cards: ["TC"] });
    expect(JSON.stringify(r.events)).not.toContain("TC");
    s = r.state;
    expect(s.hidden[0]).toEqual(["TC"]);
    expect(E.view(s, 0).lastTrick).toEqual({ winner: 0, plays: [{ seat: 0, faceUp: ["AH"], count: 1 }, { seat: 1, faceUp: null, count: 1 }] });
    expect(E.view(s, 0).players[0]).toMatchObject({ capturedCount: 2, hiddenCount: 1 });
    expect(E.view(s, 0).you!.hiddenInPile).toBe(1);
    expectHiddenPrivate(s);
    // The memory aid never counts them.
    s.config = cfg({ memoryAid: true });
    expect(E.view(s, 0).you!.knownPoints).toBe(11);
    expect(E.botView!(s, 0).you!.knownPoints).toBe(11);
  });

  it("they are counted at the var and revealed when the hand ends", () => {
    // Seat 0 has 21 open points; the hidden T♣ (10) brings the pile to exactly 31.
    let s = bura3With([["AH", "JD", "JC"], ["KH", "QD", "TC"]], "S", ["AD", "AC", "KD", "KC"]);
    s.captured[0] = ["TH", "KS", "QS", "JS"]; // 19 open points from earlier tricks
    s.known[0] = [...s.captured[0]!];
    s = ok(E.apply(s, 0, { type: "lead", cards: ["JD"] }, testCtx()));
    s = ok(E.apply(s, 1, { type: "discard", cards: ["TC"] }, testCtx()));
    // Pile: TH KS QS JS JD TC = 10+4+3+2+2+10 = 31, of which 21 are known.
    s.config = cfg({ memoryAid: true });
    expect(E.view(s, 0).you!.knownPoints).toBe(21);
    const r = applyOk(s, 0, { type: "var" });
    expect(r.events.find((e) => e.type === "var")).toMatchObject({ seat: 0, points: 31, success: true });
    expect(r.state.lastHand).toMatchObject({ reason: "var", winner: 0, claimedPoints: 31 });
    expect(r.state.lastHand!.hidden![0]).toEqual(["TC"]);
    expect(r.state.lastHand!.revealed[0]).toContain("TC");
  });

  it("a malutka top-up thrown face down stays hidden; the led cards stay visible", () => {
    let s = bura3With([["AH", "JD", "QD"], ["JC", "QC", "KC"]]);
    s = ok(E.apply(s, 0, { type: "lead", cards: ["AH"] }, testCtx()));
    s = ok(E.apply(s, 1, { type: "malutka", cards: ["JC", "QC", "KC"] }, testCtx()));
    s = ok(E.apply(s, 0, { type: "discard", cards: ["JD", "QD"] }, testCtx()));
    expect(s.lastTrick).toMatchObject({ winner: 1 });
    expect(E.view(s, 1).lastTrick!.plays.find((p) => p.seat === 0)).toEqual({ seat: 0, faceUp: ["AH"], count: 3 });
    expect(s.hidden[1]).toEqual(["JD", "QD"]);
    expectHiddenPrivate(s);
  });
});

describe("3-card Bura: var and hand scoring", () => {
  /** Mid post-trick var window with the given pile already captured by seat 0. */
  const varWith = (pile: string[], config: Record<string, unknown> = {}) => {
    const s = bura3With([["JD", "JC", "QH"], ["KD", "QC", "KH"]], "S", ["AD", "AC", "KD", "KC"], config);
    s.captured = [pile, []];
    s.known = [[...pile], []];
    s.phase = "var";
    s.leader = 0;
    return s;
  };

  it("exactly 31 wins the hand", () => {
    const s = ok(E.apply(varWith(["AH", "TH", "TS"]), 0, { type: "var" }, testCtx()));
    expect(s.lastHand).toMatchObject({ reason: "var", winner: 0, claimer: 0, claimedPoints: 31, value: 1 });
    expect(s.scores).toEqual([1, 0]);
  });

  it("more than 31 (32) wins the hand", () => {
    const s = ok(E.apply(varWith(["AH", "TH", "KS", "QS", "JS", "JH"]), 0, { type: "var" }, testCtx()));
    expect(s.lastHand).toMatchObject({ reason: "var", winner: 0, claimedPoints: 32 });
  });

  it("fewer than 31 (30) loses the hand: the opponent scores it", () => {
    const s = ok(E.apply(varWith(["AH", "TH", "KS", "QS", "JS"]), 0, { type: "var" }, testCtx()));
    expect(s.lastHand).toMatchObject({ reason: "false_var", winner: 1, claimer: 0, claimedPoints: 30 });
    expect(s.scores).toEqual([0, 1]);
  });

  it("var is declared in the post-trick window (before refill), not on a later lead/respond turn", () => {
    const s = varWith(["AH", "TH", "TS"]);
    expect(E.legalActions(s, 0)).toEqual(expect.arrayContaining([{ type: "var" }, { type: "pass" }]));
    // Only the player who has just taken the trick may call var; the other player sees no option.
    expect(E.legalActions(s, 1).some((a) => a.type === "var")).toBe(false);
    expect(E.apply(s, 1, { type: "var" }, testCtx())).toEqual({ ok: false, error: "var_not_available" });
    expect(E.view(s, 1).you!.canVar).toBe(false);
    expect(E.view(s, 0).you!.canVar).toBe(true);
    expect(E.actors(s)).toEqual([0]);
    expect(E.legalActions(s, 1).some((a) => a.type === "pass")).toBe(false); // only the trick winner declines
    // During lead/respond there is no var.
    const lead = bura3With([["JD", "JC", "QH"], ["KD", "QC", "KH"]]);
    lead.captured[0] = ["AH", "TH", "TS"];
    expect(E.legalActions(lead, 0).some((a) => a.type === "var")).toBe(false);
    expect(E.apply(lead, 0, { type: "var" }, testCtx())).toEqual({ ok: false, error: "var_not_available" });
    const led = ok(E.apply(lead, 0, { type: "lead", cards: ["JD"] }, testCtx()));
    expect(E.apply(led, 0, { type: "var" }, testCtx())).toEqual({ ok: false, error: "var_not_available" });
    expect(E.apply(led, 1, { type: "var" }, testCtx())).toEqual({ ok: false, error: "var_not_available" });
    // After the trick, before refill, the player who lost it may not call var.
    led.captured[1] = ["AS", "TS", "TD"];
    const after = ok(E.apply(led, 1, { type: "discard", cards: ["KD"] }, testCtx()));
    expect(after.phase).toBe("var");
    expect(after.leader).toBe(0);
    expect(E.apply(after, 1, { type: "var" }, testCtx())).toEqual({ ok: false, error: "var_not_available" });
    expect(ok(E.apply(after, 0, { type: "var" }, testCtx())).lastHand).toMatchObject({ reason: "var", winner: 0 });
  });

  it("reaching 31 is not automatic: play goes on until someone calls", () => {
    let s = bura3With([["AH", "JD", "JC"], ["KH", "QD", "TC"]], "S", ["AD", "AC", "KD", "KC"]);
    s.captured[0] = ["AS", "TS", "KS"]; // 25
    s = ok(E.apply(s, 0, { type: "lead", cards: ["AH"] }, testCtx()));
    s = ok(E.apply(s, 1, { type: "discard", cards: ["KH"] }, testCtx()));
    expect(sumPoints(s.captured[0]!)).toBe(40);
    expect(s.phase).toBe("var");
    expect(s.lastHand).toBeNull();
    s = passVar(s);
    expect(s.phase).toBe("lead");
    expect(s.lastHand).toBeNull();
  });

  it("cards run out without a var: more points win, 60 : 60 is a draw", () => {
    const s = bura3With([["AH"], ["KH"]], "S", []);
    s.captured = [["AD", "TD", "KD", "QD", "JD", "AC", "TC"], ["KC", "QC", "JC", "AS", "TS", "KS", "QS", "JS"]];
    const afterTrick = ok(E.apply(ok(E.apply(s, 0, { type: "lead", cards: ["AH"] }, testCtx())), 1, { type: "discard", cards: ["KH"] }, testCtx()));
    expect(afterTrick.phase).toBe("var");
    const r = passVar(afterTrick);
    expect(r.lastHand).toMatchObject({ reason: "points", winner: 0, points: [66, 39] });
    expect(r.scores).toEqual([1, 0]);

    const d = bura3With([["JH"], ["QH"]], "S", []);
    d.captured = [["AD", "TD", "AC", "TC", "KD", "KC", "QD", "JD"], ["QC", "JC", "AS", "TS", "KS", "QS", "JS", "AH", "TH", "KH"]];
    // 55 + J♥ Q♥ (5) = 60 against 60.
    const drAfter = ok(E.apply(ok(E.apply(d, 0, { type: "lead", cards: ["JH"] }, testCtx())), 1, { type: "discard", cards: ["QH"] }, testCtx()));
    const dr = passVar(drAfter);
    expect(dr.lastHand).toMatchObject({ reason: "draw", winner: null, points: [60, 60] });
    expect(dr.scores).toEqual([0, 0]);
  });

  it("hand points, the 31 threshold and match points are separate", () => {
    const s = ok(E.apply(varWith(["AH", "TH", "TS"], { targetPoints: 3 }), 0, { type: "var" }, testCtx()));
    expect(s.scores).toEqual([1, 0]); // a hand is one match point, not 31
    expect(s.phase).toBe("lead"); // the next hand is dealt at once, started by the hand's winner
    expect(s.leader).toBe(0);
    expect(s.captured).toEqual([[], []]);
  });
});

describe("3-card Bura: bura", () => {
  it("bura in the dealt hand, shown on your turn, wins the hand regardless of points", () => {
    const s = bura3With([["AS", "JS", "QS"], ["KD", "QC", "KH"]]);
    s.captured = [[], ["AH", "TH", "AD", "TD"]];
    const r = ok(E.apply(s, 0, { type: "bura" }, testCtx()));
    expect(r.lastHand).toMatchObject({ reason: "bura", winner: 0, shown: ["AS", "JS", "QS"] });
    expect(r.scores).toEqual([1, 0]);
  });

  it("bura out of turn, also while answering and with malutka 'by turn'", () => {
    for (const malutkaMode of ["byTurn", "outOfTurn"]) {
      const s = bura3With([["AD", "JD", "JC"], ["KS", "QS", "TS"]], "S", ["AH", "AC", "KD", "KC"], { malutkaMode });
      expect(E.actors(s)).toEqual([0, 1]);
      expect(E.legalActions(s, 1)).toEqual([{ type: "bura" }]);
      expect(E.apply(s, 1, { type: "lead", cards: ["KS"] }, testCtx())).toEqual({ ok: false, error: "not_your_turn" });
      expect(ok(E.apply(s, 1, { type: "bura" }, testCtx())).lastHand).toMatchObject({ reason: "bura", winner: 1 });
      const led = ok(E.apply(s, 0, { type: "lead", cards: ["JC"] }, testCtx()));
      expect(E.legalActions(led, 1)).toContainEqual({ type: "bura" });
      expect(bura3MalutkaFor(led, 1)).toBeNull(); // three trumps are a bura, never a malutka
      expect(ok(E.apply(led, 1, { type: "bura" }, testCtx())).scores).toEqual([0, 1]);
    }
  });

  it("bura obtained later from the stock", () => {
    // Seat 0 takes the trick and draws K♥; seat 1 draws T♠: K♠ Q♠ T♠.
    let s = bura3With([["AD", "JD", "JC"], ["KS", "QS", "TH"]], "S", ["AS", "JH", "TS", "KH"]);
    expect(E.legalActions(s, 1)).toEqual([]);
    s = ok(E.apply(s, 0, { type: "lead", cards: ["AD"] }, testCtx()));
    s = ok(E.apply(s, 1, { type: "discard", cards: ["TH"] }, testCtx()));
    expect(s.phase).toBe("var");
    s = passVar(s);
    expect(s.hands[1]).toEqual(["KS", "QS", "TS"]);
    expect(E.actors(s)).toEqual([0, 1]);
    expect(E.view(s, 1).you!.canBura).toBe(true);
    expect(E.view(s, 0).you!.canBura).toBe(false);
    expect(ok(E.apply(s, 1, { type: "bura" }, testCtx())).lastHand).toMatchObject({ reason: "bura", winner: 1 });
  });

  it("can be shown while a Party Davi offer is pending", () => {
    let s = bura3With([["AD", "JD", "JC"], ["KS", "QS", "TS"]], "S", ["AH", "AC", "KD", "KC"], { gameType: "partyDavi" });
    s = ok(E.apply(s, 0, { type: "offer" }, testCtx()));
    expect(E.legalActions(s, 1)).toEqual([{ type: "bura" }, { type: "accept" }, { type: "counter" }, { type: "refuse" }]);
    s = ok(E.apply(s, 1, { type: "accept" }, testCtx()));
    expect(ok(E.apply(s, 1, { type: "bura" }, testCtx())).scores).toEqual([0, 2]);
  });

  it("no bura without three trumps; it scores the hand's current value", () => {
    const s = bura3With([["AS", "JS", "QD"], ["KD", "QC", "KH"]]);
    expect(E.apply(s, 0, { type: "bura" }, testCtx())).toEqual({ ok: false, error: "no_bura" });
    const v = bura3With([["AS", "JS", "QS"], ["KD", "QC", "KH"]], "S", ["AD", "AC", "KD", "KC"], { gameType: "partyDavi" });
    v.value = 4;
    expect(ok(E.apply(v, 0, { type: "bura" }, testCtx())).scores).toEqual([4, 0]);
  });
});

describe("3-card Bura: malutka modes", () => {
  const hands: [string[], string[]] = [["AD", "QS", "KS"], ["JC", "QC", "KC"]];

  it("'out of turn': three of a suit answer a one-card lead; the leader tops up to three", () => {
    let s = bura3With(hands, "S", ["TD", "TH", "JH", "JS"], { malutkaMode: "outOfTurn" });
    s = ok(E.apply(s, 0, { type: "lead", cards: ["AD"] }, testCtx()));
    expect(bura3MalutkaFor(s, 1)).toEqual(["JC", "QC", "KC"]);
    expect(E.legalActions(s, 1)).toContainEqual({ type: "malutka", cards: ["JC", "QC", "KC"] });
    s = ok(E.apply(s, 1, { type: "malutka", cards: ["JC", "QC", "KC"] }, testCtx()));
    expect(s.trick).toMatchObject({ count: 3, bestSeat: 1, pending: [0] });
    // A♦ beats no club, so two trumps are not enough: the malutka stands.
    expect(E.legalActions(s, 0).some((a) => a.type === "beat")).toBe(false);
    s = ok(E.apply(s, 0, { type: "discard", cards: ["QS", "KS"] }, testCtx()));
    expect(s.lastTrick!.winner).toBe(1);
    expect(s.captured[1]).toHaveLength(6);
  });

  it("'out of turn' over a two-card lead", () => {
    let s = bura3With([["AD", "TD", "KS"], ["JC", "QC", "KC"]], "S", ["TH", "AH", "JH", "JS"], { malutkaMode: "outOfTurn" });
    s = ok(E.apply(s, 0, { type: "lead", cards: ["AD", "TD"] }, testCtx()));
    expect(bura3MalutkaFor(s, 1)).toEqual(["JC", "QC", "KC"]);
  });

  it("'out of turn': the leader takes the trick by beating all three", () => {
    let s = bura3With([["AC", "QS", "KS"], ["JC", "QC", "KC"]], "S", ["TD", "TH", "JH", "JS"], { malutkaMode: "outOfTurn" });
    s = ok(E.apply(s, 0, { type: "lead", cards: ["AC"] }, testCtx()));
    s = ok(E.apply(s, 1, { type: "malutka", cards: ["JC", "QC", "KC"] }, testCtx()));
    expect(E.apply(s, 0, { type: "beat", cards: ["QS", "KS", "AC"] }, testCtx()).ok).toBe(false);
    s = ok(E.apply(s, 0, { type: "beat", cards: ["QS", "KS"] }, testCtx()));
    expect(s.lastTrick!.winner).toBe(0);
    expect(s.captured[0]).toHaveLength(6);
  });

  it("'by turn': no malutka out of turn — the holder answers normally", () => {
    let s = bura3With(hands, "S", ["TD", "TH", "JH", "JS"], { malutkaMode: "byTurn" });
    s = ok(E.apply(s, 0, { type: "lead", cards: ["AD"] }, testCtx()));
    expect(bura3MalutkaFor(s, 1)).toBeNull();
    expect(E.legalActions(s, 1).some((a) => a.type === "malutka")).toBe(false);
    expect(E.legalActions(s, 1).every((a) => a.type === "discard" || a.type === "offer")).toBe(true);
    expect(E.apply(s, 1, { type: "malutka", cards: ["JC", "QC", "KC"] }, testCtx())).toEqual({ ok: false, error: "malutka_by_turn" });
    expect(E.view(s, 1).you!.malutka).toBeNull();
  });

  it("on your own turn a malutka is led as three cards in both modes; the answer must beat all three", () => {
    for (const malutkaMode of ["byTurn", "outOfTurn"]) {
      let s = bura3With([["JC", "QC", "KC"], ["AC", "TC", "AS"]], "S", ["TD", "TH", "JH", "JS"], { malutkaMode });
      expect(E.legalActions(s, 0)).toContainEqual({ type: "lead", cards: ["JC", "QC", "KC"] });
      s = ok(E.apply(s, 0, { type: "lead", cards: ["JC", "QC", "KC"] }, testCtx()));
      expect(E.legalActions(s, 1).filter((a) => a.type === "beat")).toEqual([{ type: "beat", cards: ["AC", "TC", "AS"] }]);
    }
  });

  it("both players hold a malutka: the player on turn has priority, in either seat order", () => {
    for (const leader of [0, 1]) {
      const s = bura3With([[], []], "S", ["TD", "TH", "JH", "JS"], { malutkaMode: "outOfTurn" });
      s.hands[leader] = ["JH", "QH", "KH"];
      s.hands[1 - leader] = ["JC", "QC", "KC"];
      s.leader = leader;
      // The leader uses it first: against a three-card lead there is no malutka answer.
      const full = ok(E.apply(s, leader, { type: "lead", cards: ["JH", "QH", "KH"] }, testCtx()));
      expect(bura3MalutkaFor(full, 1 - leader)).toBeNull();
      expect(E.legalActions(full, 1 - leader).every((a) => a.type === "discard" || a.type === "offer")).toBe(true);
      // If the leader leads a single card instead, the other may answer with the malutka.
      const single = ok(E.apply(s, leader, { type: "lead", cards: ["JH"] }, testCtx()));
      expect(bura3MalutkaFor(single, 1 - leader)).toEqual(["JC", "QC", "KC"]);
    }
  });

  it("offers no malutka with a mixed hand", () => {
    let m = bura3With([["AH", "JD", "QD"], ["JC", "QC", "KD"]], "S", ["TD", "TH", "JH", "JS"], { malutkaMode: "outOfTurn" });
    m = ok(E.apply(m, 0, { type: "lead", cards: ["AH"] }, testCtx()));
    expect(bura3MalutkaFor(m, 1)).toBeNull();
  });
});

describe("3-card Bura: calls (davi … shashi)", () => {
  const davi = (o: Record<string, unknown> = {}) => bura3With([["JD", "QD", "KH"], ["JC", "QC", "TH"]], "S", ["AD", "AC", "KD", "KC"], { gameType: "partyDavi", ...o });

  it("names and values: davi 2, se 3, chari 4, fanji 5, shashi 6", () => {
    expect(PARTY_DAVI_LEVELS.map((l) => [l.name, l.value])).toEqual([["davi", 2], ["se", 3], ["chari", 4], ["fanji", 5], ["shashi", 6]]);
    expect(MAX_VALUE).toBe(6);
  });

  it("calls are part of a Party Davi game (the default) and never of a Normal game", () => {
    for (const gameType of [undefined, "partyDavi"]) {
      const s = bura3With([["JD", "QD", "KH"], ["JC", "QC", "TH"]], "S", ["AD", "AC", "KD", "KC"], gameType ? { gameType } : {});
      expect(E.legalActions(s, 0)).toContainEqual({ type: "offer" });
      expect(E.view(s, 0).you!.canOffer).toBe(true);
      expect(ok(E.apply(s, 0, { type: "offer" }, testCtx())).offer).toMatchObject({ by: 0, to: 2, responder: 1 });
    }
    const normal = bura3With([["JD", "QD", "KH"], ["JC", "QC", "TH"]], "S", ["AD", "AC", "KD", "KC"], { gameType: "normal" });
    expect(E.legalActions(normal, 0).some((a) => a.type === "offer")).toBe(false);
    expect(E.view(normal, 0).you!.canOffer).toBe(false);
    expect(E.apply(normal, 0, { type: "offer" }, testCtx())).toEqual({ ok: false, error: "normal_game" });
  });

  it("Crawford rule: no calls in the hand after a player first comes one point short of the target", () => {
    // Seat 0 wins a hand to reach 10 of 11: the next hand is the Crawford hand.
    let s = davi({ targetPoints: 11 });
    s.scores = [9, 0];
    s.captured[0] = ["AH", "TH", "TS"];
    s.phase = "var";
    s = ok(E.apply(s, 0, { type: "var" }, testCtx(3)));
    expect(s.scores).toEqual([10, 0]);
    expect(s.crawford).toBe(true);
    expect(E.view(s, 0).crawford).toBe(true);
    const actor = E.actors(s)[0]!;
    expect(E.legalActions(s, actor).some((a) => a.type === "offer")).toBe(false);
    expect(E.apply(s, actor, { type: "offer" }, testCtx())).toEqual({ ok: false, error: "crawford_hand" });
    // The hand after the Crawford hand allows calls again, even with a player still at 10 (once per match).
    s.captured[actor] = ["AH", "TH", "TS"];
    s.captured[1 - actor] = [];
    s.phase = "var";
    s.leader = actor;
    s = ok(E.apply(s, actor, { type: "var" }, testCtx(4)));
    expect(s.phase === "over" || s.crawford === false).toBe(true);
    if (s.phase !== "over") expect(E.legalActions(s, E.actors(s)[0]!).some((a) => a.type === "offer")).toBe(true);
  });

  it("Crawford rule does not apply to a Normal game or to the first hand of a one-point match", () => {
    let s = bura3With([["JD", "QD", "KH"], ["JC", "QC", "TH"]], "S", ["AD", "AC", "KD", "KC"], { gameType: "normal", targetPoints: 11 });
    s.scores = [9, 0];
    s.captured[0] = ["AH", "TH", "TS"];
    s.phase = "var";
    s = ok(E.apply(s, 0, { type: "var" }, testCtx(3)));
    expect(s.crawford).toBe(false);
    expect(dealt({ targetPoints: 1 }).crawford ?? false).toBe(false);
  });

  it("all five levels in sequence; the accepting side offers next; acceptance does not end the hand", () => {
    let s = davi();
    let offerer = 0;
    for (const level of PARTY_DAVI_LEVELS) {
      s.leader = offerer;
      s.phase = "lead";
      expect(E.legalActions(s, offerer)).toContainEqual({ type: "offer" });
      // The other player may not offer now (not their turn).
      expect(E.apply(s, 1 - offerer, { type: "offer" }, testCtx()).ok).toBe(false);
      s = ok(E.apply(s, offerer, { type: "offer" }, testCtx()));
      expect(s.phase).toBe("offer");
      expect(E.view(s, 1 - offerer).offer).toEqual({ by: offerer, to: level.value, responder: 1 - offerer });
      expect(E.actors(s)).toEqual([1 - offerer]);
      // Accept, counter-call (below shashi) or surrender.
      expect(E.legalActions(s, 1 - offerer)).toEqual(
        level.value < MAX_VALUE ? [{ type: "accept" }, { type: "counter" }, { type: "refuse" }] : [{ type: "accept" }, { type: "refuse" }],
      );
      expect(E.apply(s, offerer, { type: "accept" }, testCtx())).toEqual({ ok: false, error: "not_your_turn" });
      expect(E.apply(s, offerer, { type: "lead", cards: ["JD"] }, testCtx())).toEqual({ ok: false, error: "offer_pending" });
      s = ok(E.apply(s, 1 - offerer, { type: "accept" }, testCtx()));
      expect(s.value).toBe(level.value);
      expect(s.phase).toBe("lead");
      expect(s.matchEnd).toBeNull();
      // The same side cannot offer twice in a row.
      s.leader = offerer;
      expect(E.apply(s, offerer, { type: "offer" }, testCtx())).toEqual({ ok: false, error: "cannot_offer" });
      offerer = 1 - offerer;
    }
    s.leader = offerer;
    expect(E.legalActions(s, offerer).some((a) => a.type === "offer")).toBe(false); // shashi is the top
  });

  it("an offer while answering resumes the answer after acceptance", () => {
    let s = davi();
    s = ok(E.apply(s, 0, { type: "lead", cards: ["JD"] }, testCtx()));
    s = ok(E.apply(s, 1, { type: "offer" }, testCtx()));
    s = ok(E.apply(s, 0, { type: "accept" }, testCtx()));
    expect(s.phase).toBe("respond");
    expect(E.actors(s)).toEqual([1]);
    expect(s.value).toBe(2);
  });

  it("the won hand scores the agreed value", () => {
    let s = davi({ targetPoints: 11 });
    s = ok(E.apply(s, 0, { type: "offer" }, testCtx()));
    s = ok(E.apply(s, 1, { type: "accept" }, testCtx()));
    s.captured[0] = ["AH", "TH", "TS"];
    s.phase = "var";
    s = ok(E.apply(s, 0, { type: "var" }, testCtx()));
    expect(s.lastHand).toMatchObject({ reason: "var", winner: 0, value: 2 });
    expect(s.scores).toEqual([2, 0]);
    expect(s.value).toBe(1); // a new hand starts plain
  });

  it("surrendering a davi ends only the hand: the caller scores 1, the value before the call", () => {
    let s = davi({ targetPoints: 11 });
    s.scores = [0, 9];
    s = ok(E.apply(s, 0, { type: "offer" }, testCtx()));
    const r = applyOk(s, 1, { type: "refuse" });
    expect(r.state.matchEnd).toBeNull();
    expect(r.state.phase).toBe("lead"); // the next hand starts, led by the hand's winner (the caller)
    expect(r.state.leader).toBe(0);
    expect(r.state.lastHand).toMatchObject({ winner: 0, reason: "surrender", value: 1 });
    expect(r.state.scores).toEqual([1, 9]);
    expect(r.state.value).toBe(1);
    expect(r.events.some((e: PublicEvent) => e.type === "match_end")).toBe(false);
  });

  it("counter-call: the countered call stands, the caller answers the next level", () => {
    let s = davi({ targetPoints: 11 });
    s = ok(E.apply(s, 0, { type: "offer" }, testCtx())); // davi
    expect(E.apply(s, 0, { type: "counter" }, testCtx())).toEqual({ ok: false, error: "not_your_turn" });
    s = ok(E.apply(s, 1, { type: "counter" }, testCtx())); // se
    expect(s.phase).toBe("offer");
    expect(s.value).toBe(2);
    expect(E.view(s, 0).offer).toEqual({ by: 1, to: 3, responder: 0 });
    expect(E.actors(s)).toEqual([0]);
    expect(E.legalActions(s, 0)).toEqual([{ type: "accept" }, { type: "counter" }, { type: "refuse" }]);
    // Surrendering the se: player 1 wins the hand at davi (2).
    const r = applyOk(s, 0, { type: "refuse" });
    expect(r.state.lastHand).toMatchObject({ winner: 1, reason: "surrender", value: 2 });
    expect(r.state.scores).toEqual([0, 2]);
  });

  it("counter-calls run up to shashi; accepting resumes play and the accepting side calls next", () => {
    let s = davi({ targetPoints: 11 });
    s = ok(E.apply(s, 0, { type: "lead", cards: ["JD"] }, testCtx()));
    s = ok(E.apply(s, 1, { type: "offer" }, testCtx())); // davi by 1 while answering
    for (const [seat, to] of [[0, 3], [1, 4], [0, 5], [1, 6]] as const) {
      s = ok(E.apply(s, seat, { type: "counter" }, testCtx()));
      expect(s.offer).toMatchObject({ by: seat, to, responder: 1 - seat });
    }
    expect(E.legalActions(s, 0)).toEqual([{ type: "accept" }, { type: "refuse" }]);
    expect(E.apply(s, 0, { type: "counter" }, testCtx())).toEqual({ ok: false, error: "max_value" });
    s = ok(E.apply(s, 0, { type: "accept" }, testCtx()));
    expect(s.value).toBe(6);
    expect(s.phase).toBe("respond");
    expect(E.actors(s)).toEqual([1]);
    expect(E.view(s, 1).you!.canOffer).toBe(false); // shashi is the top
  });

  it("a surrender that reaches the target wins the match", () => {
    let s = davi({ targetPoints: 3 });
    s.scores = [2, 0];
    s = ok(E.apply(s, 0, { type: "offer" }, testCtx()));
    s = ok(E.apply(s, 1, { type: "refuse" }, testCtx()));
    expect(s.matchEnd).toEqual({ winner: 0, reason: "target" });
  });

  it("an offer timeout accepts (a timeout never surrenders)", () => {
    const s = ok(E.apply(davi(), 0, { type: "offer" }, testCtx()));
    expect(E.timeoutAction(s, 1, testCtx())).toEqual({ type: "accept" });
  });
});

describe("3-card Bura: match, clock and settings", () => {
  it("match targets 1/3/5/7/9/11; old 6/21 tables map to 5/11; old deck options are ignored", () => {
    for (const t of [1, 3, 5, 7, 9, 11]) expect(cfg({ targetPoints: t }).targetPoints).toBe(t);
    for (const t of [2, 31, 61]) expect(bura3ConfigSchema.safeParse({ targetPoints: t }).success).toBe(false);
    expect(cfg({ targetPoints: 6 }).targetPoints).toBe(5);
    expect(cfg({ targetPoints: 21 }).targetPoints).toBe(11);
    expect(cfg({ deck: "36", closedDiscards: false, raises: true })).toEqual(cfg({ gameType: "partyDavi" }));
    expect(cfg({ raises: false }).gameType).toBe("normal"); // an old "no raises" table is a Normal game
    expect(cfg()).toEqual({ targetPoints: 11, gameType: "partyDavi", malutkaMode: "outOfTurn", royalBura: false, fast: false, memoryAid: false });
    // The old room colour option is dropped: the colour is called live by a drawn player.
    expect(cfg({ firstColor: "black" })).toEqual(cfg());
    expect(bura3ConfigSchema.safeParse({ wild: 1 }).success).toBe(false);
  });

  it("the match ends when a player reaches the target", () => {
    const s = bura3With([["JD", "JC", "QH"], ["KD", "QC", "KH"]], "S", ["AD", "AC", "KD", "KC"], { targetPoints: 3 });
    s.scores = [2, 1];
    s.captured[0] = ["AH", "TH", "TS"];
    s.phase = "var";
    const r = ok(E.apply(s, 0, { type: "var" }, testCtx()));
    expect(r.phase).toBe("over");
    expect(r.scores).toEqual([3, 1]);
    expect(r.matchEnd).toEqual({ winner: 0, reason: "target" });
    expect(E.isOver(r)).toBe(true);
  });

  it("clock: 30 s per turn (15 s fast) and a 60 s bank", () => {
    expect(E.clock!(cfg())).toEqual({ turnMs: 30_000, bankMs: 60_000 });
    expect(E.clock!(cfg({ fast: true }))).toEqual({ turnMs: 15_000, bankMs: 60_000 });
    expect([TURN_MS, FAST_TURN_MS, BANK_MS]).toEqual([30_000, 15_000, 60_000]);
    expect(E.view(bura3With([["JD"], ["KD"]], "S", [], { fast: true }), 0).clock).toEqual({ turnMs: 15_000, bankMs: 60_000 });
  });

  it("running out of turn time and bank loses the match", () => {
    for (const phase of ["lead", "respond", "offer"] as const) {
      let s = bura3With([["JD", "QD", "KH"], ["JC", "QC", "TH"]], "S", ["AD", "AC", "KD", "KC"], { gameType: "partyDavi" });
      s.scores = [4, 0];
      if (phase !== "lead") s = ok(E.apply(s, 0, phase === "respond" ? { type: "lead", cards: ["JD"] } : { type: "offer" }, testCtx()));
      const seat = E.actors(s)[0]!;
      const f = ok(E.forfeit!(s, seat, testCtx()));
      expect(f.phase).toBe("over");
      expect(f.matchEnd).toEqual({ winner: 1 - seat, reason: "timeout" });
      expect(E.outcome(f).placements[1 - seat]).toBe(1);
      expect(E.forfeit!(f, seat, testCtx()).ok).toBe(false);
    }
  });

  it("the room's plain timeout plays a legal, conservative move", () => {
    const s = bura3With([["AH", "JD", "QD"], ["JC", "QC", "KC"]]);
    expect(E.timeoutAction(s, 0, testCtx())).toEqual({ type: "lead", cards: ["JD"] });
    const led = ok(E.apply(s, 0, { type: "lead", cards: ["AH"] }, testCtx()));
    const t = E.timeoutAction(led, 1, testCtx());
    expect(t.type).toBe("discard");
    expect(E.apply(led, 1, t, testCtx()).ok).toBe(true);
    const b = bura3With([["AS", "JS", "QS"], ["JC", "QC", "KC"]]);
    expect(E.timeoutAction(b, 0, testCtx())).toEqual({ type: "bura" });
  });

  it("continues games saved by the previous engine", () => {
    const legacy = bura3With([["AH", "JD"], ["KH", "QD"]], "S", ["AD", "AC", "KD", "KC"]) as unknown as Record<string, unknown>;
    legacy["phase"] = "var";
    legacy["config"] = { targetPoints: 6, deck: "20", closedDiscards: true, memoryAid: false, raises: true };
    legacy["lastRaiser"] = 0;
    delete legacy["hidden"];
    delete legacy["matchEnd"];
    delete legacy["offerRight"];
    const st = legacy as unknown as Bura3State;
    const v = E.view(st, 0);
    expect(v.phase).toBe("lead");
    expect(v.you!.hand).toHaveLength(3);
    expect(v.targetPoints).toBe(5);
    expect(E.actors(st)).toEqual([0]);
    expect(ok(E.apply(st, 0, { type: "lead", cards: ["AH"] }, testCtx())).phase).toBe("respond");
  });
});

describe("3-card Bura: whole matches", () => {
  const configs: Array<Record<string, unknown>> = [
    { targetPoints: 1 },
    { targetPoints: 3, malutkaMode: "byTurn" },
    { targetPoints: 5, gameType: "partyDavi" },
    { targetPoints: 7, royalBura: true, memoryAid: true },
    { targetPoints: 9, fast: true, malutkaMode: "outOfTurn" },
    { targetPoints: 11, gameType: "partyDavi", royalBura: true },
  ];
  const levels = [["hard", "medium"], ["easy", "hard"], ["medium", "easy"]] as const;

  it("bots play complete matches with legal moves; cards and points are conserved; hidden cards stay hidden", () => {
    configs.forEach((c, i) => {
      const config = cfg(c);
      const { state, finished } = simulate(E, config, 2, i + 1, {
        difficulty: [...levels[i % 3]!],
        onStep: (st) => {
          conservation(st);
          expectHiddenPrivate(st);
        },
      });
      expect(finished).toBe(true);
      expect(state.matchEnd).not.toBeNull();
      if (state.matchEnd!.reason === "target") expect(Math.max(...state.scores)).toBeGreaterThanOrEqual(config.targetPoints);
    });
  });

  it("no public event ever names a face-down card", () => {
    for (let seed = 1; seed <= 6; seed++) {
      const ctx = testCtx(seed);
      let s = E.create(cfg({ gameType: "partyDavi" }), 2, ctx);
      const rng = seededRng(seed + 50);
      for (let step = 0; step < 5000 && !E.isOver(s); step++) {
        const seat = E.actors(s)[0]!;
        const action = E.bot({ view: E.botView!(s, seat), legal: E.legalActions(s, seat), seat, difficulty: "medium", rng });
        const r = applyOk(s, seat, action, ctx);
        for (const e of r.events) {
          if (e.type === "hand_end") continue; // the hand is over: its cards are revealed
          const text = JSON.stringify(e);
          for (const c of r.state.hidden.flat()) expect(text).not.toContain(`"${c}"`);
          if (e.type === "discard") expect(e).not.toHaveProperty("cards");
        }
        s = r.state;
      }
      expect(E.isOver(s)).toBe(true);
    }
  });
});
