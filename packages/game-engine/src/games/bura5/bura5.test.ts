import { describe, expect, it } from "vitest";
import { shuffle } from "../../core/rng";
import { seededRng, simulate, testCtx } from "../../testing";
import {
  BURA5_DECK,
  beats,
  bura5ConfigSchema,
  bura5Engine,
  canBeatSet,
  cardPoints,
  colorOf,
  malutkaFor,
  rankStrength,
  sumPoints,
  teamOf,
  type Bura5Action,
  type Bura5State,
} from "./index";
import { isBuraHand, isMalutkaHand } from "./rules";

const cfg = (o: Record<string, unknown> = {}) => bura5ConfigSchema.parse(o);
const E = bura5Engine;

function ok(r: ReturnType<typeof E.apply>): Bura5State {
  if (!r.ok) throw new Error(`expected ok, got ${r.error}`);
  return r.state;
}
const act = (s: Bura5State, seat: number, a: Bura5Action, seed = 1) => E.apply(s, seat, a, testCtx(seed));
const err = (s: Bura5State, seat: number, a: Bura5Action) => {
  const r = act(s, seat, a);
  return r.ok ? "ok" : r.error;
};

function conservation(state: Bura5State) {
  if (state.phase === "color" || state.phase === "over") return;
  const all = [...state.hands.flat(), ...state.stock, ...state.captured.flat(), ...(state.trick?.plays.flatMap((p) => p.cards) ?? [])];
  expect(all).toHaveLength(36);
  expect(new Set(all).size).toBe(36);
}

/** A state mid-hand with chosen hands; `leader` to lead. Unlisted cards are irrelevant to the test. */
function withHands(hands: string[][], o: { trump?: string; stock?: string[]; leader?: number; config?: Record<string, unknown>; captured?: string[][] } = {}): Bura5State {
  const s = E.create(cfg(o.config), hands.length, testCtx(3));
  const trump = (o.trump ?? "S") as NonNullable<Bura5State["trump"]>;
  s.phase = "lead";
  s.trump = trump;
  s.trumpCard = `6${trump}`;
  s.hands = hands.map((h) => [...h]);
  s.stock = o.stock ?? [];
  s.captured = o.captured ?? hands.map(() => []);
  s.tricksWon = hands.map((_, i) => (s.captured[i]!.length > 0 ? 1 : 0));
  s.leader = o.leader ?? 0;
  // A leader holding captured cards has just taken the last trick (the var window).
  s.lastTrick = s.captured[s.leader]!.length > 0 ? { plays: [], winner: s.leader } : null;
  s.trick = null;
  s.color = { chooser: 1, guess: "black", card: s.trumpCard, actual: "black", correct: true, starter: s.leader };
  return s;
}

const POINTS_60 = ["AH", "AD", "AC", "TH", "TD", "KH", "QH"]; // 33 + 20 + 4 + 3
const POINTS_61 = ["AH", "AD", "AC", "TH", "TD", "KH", "JH", "JD"]; // 33 + 20 + 4 + 2 + 2
const POINTS_60_B = ["AS", "TS", "TC", "KD", "KC", "KS", "QD", "QC", "QS", "JH", "JD", "JC", "JS"]; // 11 + 20 + 12 + 9 + 8 = 60
/** Every card not in `hands`: a full stock so a trick never ends the hand. */
const rest = (hands: string[][]) => BURA5_DECK.filter((c) => !hands.flat().includes(c));

/** Seeds whose turned trump card is red / black (the colour call reshuffles with ctx.rng). */
function seedWithTrump(color: "red" | "black", players = 2): number {
  for (let seed = 1; seed < 200; seed++) if (colorOf(shuffle(BURA5_DECK, seededRng(seed))[players * 5]!) === color) return seed;
  throw new Error("no seed");
}

describe("deck", () => {
  it("has 36 unique cards: four suits × A T K Q J 9 8 7 6, no jokers", () => {
    expect(BURA5_DECK).toHaveLength(36);
    expect(new Set(BURA5_DECK).size).toBe(36);
    for (const s of ["S", "H", "D", "C"]) expect(BURA5_DECK.filter((c) => c[1] === s).map((c) => c[0]).sort()).toEqual(["6", "7", "8", "9", "A", "J", "K", "Q", "T"]);
    expect(BURA5_DECK.some((c) => c.startsWith("X") || /^[2-5]/.test(c))).toBe(false);
  });

  it("scores A 11, T 10, K 4, Q 3, J 2 and 9–6 zero; 120 points in all", () => {
    expect(["AH", "TH", "KH", "QH", "JH", "9H", "8H", "7H", "6H"].map(cardPoints)).toEqual([11, 10, 4, 3, 2, 0, 0, 0, 0]);
    expect(sumPoints(BURA5_DECK)).toBe(120);
  });

  it("ranks A > T > K > Q > J > 9 > 8 > 7 > 6, independently of points", () => {
    const order = ["AC", "TC", "KC", "QC", "JC", "9C", "8C", "7C", "6C"];
    for (let i = 0; i + 1 < order.length; i++) expect(rankStrength(order[i]!)).toBeGreaterThan(rankStrength(order[i + 1]!));
    // 9 and 6 are worth the same (zero) but 9 is stronger.
    expect(cardPoints("9C")).toBe(cardPoints("6C"));
    expect(beats("9C", "6C", "S")).toBe(true);
  });
});

describe("card comparison", () => {
  it("higher same suit wins, lower loses, trump beats non-trump, trump only by a higher trump", () => {
    expect(beats("AH", "TH", "S")).toBe(true);
    expect(beats("TH", "AH", "S")).toBe(false);
    expect(beats("6S", "AH", "S")).toBe(true);
    expect(beats("7S", "6S", "S")).toBe(true);
    expect(beats("6S", "7S", "S")).toBe(false);
    expect(beats("AH", "6S", "S")).toBe(false);
    expect(beats("AD", "6H", "S")).toBe(false); // a different non-trump suit never beats
    expect(beats("TD", "KD", "S")).toBe(true); // ten above king
  });

  it("beats several cards one-for-one", () => {
    expect(canBeatSet(["AH", "TH"], ["KH", "QH"], "S")).toBe(true);
    expect(canBeatSet(["AH", "7D"], ["KH", "QH"], "S")).toBe(false);
    expect(canBeatSet(["6S", "AH"], ["KH", "QH"], "S")).toBe(true);
    expect(canBeatSet(["AH"], ["KH", "QH"], "S")).toBe(false);
  });
});

describe("table and colour challenge", () => {
  it("seats 2 or 4 players (teams 0+2 v 1+3), never 3", () => {
    expect(E.seatLimits(cfg())).toEqual({ min: 2, max: 4 });
    expect(() => E.create(cfg(), 3, testCtx())).toThrow();
    expect(E.teams!(cfg(), 4)).toEqual([0, 1, 0, 1]);
    expect(E.teams!(cfg(), 2)).toBeNull();
    expect([0, 1, 2, 3].map(teamOf)).toEqual([0, 1, 0, 1]);
  });

  for (const players of [2, 4]) {
    it(`the creator's opponent (seat 1) calls the colour before any card is dealt (${players} players)`, () => {
      const s = E.create(cfg(), players, testCtx(5));
      expect(s.phase).toBe("color");
      expect(E.actors(s)).toEqual([1]);
      expect(s.hands.flat()).toHaveLength(0);
      expect(E.view(s, 1).trumpCard).toBeNull();
      expect(E.legalActions(s, 1)).toEqual([{ type: "color", color: "red" }, { type: "color", color: "black" }]);
      expect(err(s, 0, { type: "color", color: "red" })).toBe("not_your_turn");
      expect(err(s, 1, { type: "lead", cards: ["AH"] })).toBe("not_your_turn");
    });

    for (const guess of ["red", "black"] as const) {
      for (const right of [true, false]) {
        it(`${right ? "correct" : "wrong"} ${guess} call: ${right ? "seat 1" : "the creator"} starts (${players} players)`, () => {
          const seed = seedWithTrump(right ? guess : guess === "red" ? "black" : "red", players);
          const s = ok(E.apply(E.create(cfg(), players, testCtx(5)), 1, { type: "color", color: guess }, testCtx(seed)));
          expect(colorOf(s.trumpCard!)).toBe(right ? guess : guess === "red" ? "black" : "red");
          expect(s.trump).toBe(s.trumpCard![1]);
          expect(s.color).toMatchObject({ chooser: 1, guess, correct: right, starter: right ? 1 : 0 });
          expect(s.leader).toBe(right ? 1 : 0);
          expect(E.actors(s)[0]).toBe(right ? 1 : 0);
          conservation(s);
        });
      }
    }

    it(`a colour-call timeout lets the engine pick, so either seat can start (${players} players)`, () => {
      const starters = new Set<number>();
      for (let seed = 1; seed < 40; seed++) {
        const s0 = E.create(cfg(), players, testCtx(seed));
        const a = E.timeoutAction(s0, 1, testCtx(seed));
        expect(a.type).toBe("color");
        const s = ok(E.apply(s0, 1, a, testCtx(seed + 1000)));
        starters.add(s.leader);
        expect([0, 1]).toContain(s.leader);
      }
      expect(starters).toEqual(new Set([0, 1]));
    });

    it(`deals five each one at a time from the starter; trump at the bottom of the stock (${players} players)`, () => {
      const seed = 11;
      const s = ok(E.apply(E.create(cfg(), players, testCtx(5)), 1, { type: "color", color: "red" }, testCtx(seed)));
      const deck = shuffle(BURA5_DECK, seededRng(seed));
      const starter = s.leader;
      for (let k = 0; k < players; k++) {
        const seat = (starter + k) % players;
        expect(s.hands[seat]).toEqual([0, 1, 2, 3, 4].map((r) => deck[r * players + k]));
      }
      expect(s.trumpCard).toBe(deck[players * 5]);
      expect(s.stock[0]).toBe(s.trumpCard);
      expect(s.stock).toHaveLength(36 - players * 5);
      expect(s.hands.flat()).not.toContain(s.trumpCard);
      conservation(s);
      // Nobody sees another hand or the stock.
      const spec = JSON.stringify(E.view(s, null));
      for (const c of s.hands.flat()) expect(spec).not.toContain(`"${c}"`);
      const mine = E.view(s, 0);
      for (const c of s.hands[1]!) expect(JSON.stringify(mine)).not.toContain(`"${c}"`);
    });
  }

  it("asks for the colour again at the start of every hand", () => {
    const s = withHands([["9H"], ["6D"]], { captured: [POINTS_61, []] });
    s.tricksWon = [1, 0];
    const r = ok(act(s, 0, { type: "var" }));
    expect(r.phase).toBe("color");
    expect(r.handNumber).toBe(s.handNumber + 1);
    expect(E.actors(r)).toEqual([1]);
  });
});

describe("playing 1–5 cards and taking face up", () => {
  const leads = [["6H"], ["6H", "7H"], ["6H", "7H", "8H"], ["6H", "7H", "8H", "9H"], ["6H", "7H", "8H", "9H", "JH"]];
  const answers = [["AH"], ["AH", "TH"], ["AH", "TH", "KH"], ["AH", "TH", "KH", "QH"], ["AH", "TH", "KH", "QH", "6S"]];
  for (let k = 1; k <= 5; k++) {
    it(`${k}-card move: beating takes the trick ("Take"); not beating gives the cards face up to the leader`, () => {
      const hands = [[...leads[4]!], ["AH", "TH", "KH", "QH", "6S"]];
      const s = withHands(hands, { trump: "S", stock: rest(hands).slice(0, 10) });
      let r = ok(act(s, 0, { type: "lead", cards: leads[k - 1]! }));
      expect(r.phase).toBe("respond");
      expect(E.legalActions(r, 1).every((a) => !("cards" in a) || a.type === "malutka" || a.cards.length === k)).toBe(true);
      if (k > 1) expect(err(r, 1, { type: "beat", cards: answers[k - 1]!.slice(0, k - 1) })).toBe("wrong_card_count");
      const taken = ok(act(r, 1, { type: "beat", cards: answers[k - 1]! }));
      expect(taken.captured[1]!.sort()).toEqual([...leads[k - 1]!, ...answers[k - 1]!].sort());
      expect(taken.captured[0]).toEqual([]);
      expect(taken.leader).toBe(1);
      // Duplicate "Take" request: rejected, nothing counted twice.
      expect(act(taken, 1, { type: "beat", cards: answers[k - 1]! }).ok).toBe(false);
      // Not beating: the leader takes exactly these cards, visible to both players.
      r = ok(act(s, 0, { type: "lead", cards: leads[k - 1]! }));
      const given = ok(act(r, 1, { type: "discard", cards: answers[k - 1]! }));
      expect(given.captured[0]!.sort()).toEqual([...leads[k - 1]!, ...answers[k - 1]!].sort());
      expect(E.view(given, 1).seats[0]!.captured.sort()).toEqual([...leads[k - 1]!, ...answers[k - 1]!].sort());
      expect(E.view(given, null).lastTrick!.plays.flatMap((p) => p.faceUp).sort()).toEqual([...leads[k - 1]!, ...answers[k - 1]!].sort());
      expect(E.view(given, 0).handPoints[0]).toBe(sumPoints([...leads[k - 1]!, ...answers[k - 1]!]));
    });
  }

  it("rejects mixed suits, foreign or duplicate cards, wrong counts, false beats and out-of-turn moves", () => {
    const s = withHands([["6H", "7H", "8D", "9C", "JS"], ["AH", "TH", "KD", "QC", "6S"]]);
    expect(err(s, 0, { type: "lead", cards: ["6H", "8D"] })).toBe("invalid_lead");
    expect(err(s, 0, { type: "lead", cards: ["AH"] })).toBe("card_not_in_hand");
    expect(err(s, 0, { type: "lead", cards: ["6H", "6H"] })).toBe("card_not_in_hand");
    expect(err(s, 1, { type: "lead", cards: ["AH"] })).toBe("not_your_turn");
    const r = ok(act(s, 0, { type: "lead", cards: ["6H", "7H"] }));
    expect(err(r, 0, { type: "beat", cards: ["8D", "9C"] })).toBe("not_your_turn");
    expect(err(r, 1, { type: "beat", cards: ["AH"] })).toBe("wrong_card_count");
    expect(err(r, 1, { type: "beat", cards: ["AH", "KD"] })).toBe("does_not_beat");
    expect(err(r, 1, { type: "beat", cards: ["AH", "6H"] })).toBe("card_not_in_hand");
    expect(ok(act(r, 1, { type: "beat", cards: ["AH", "6S"] })).captured[1]).toHaveLength(4);
  });

  it("in 2 v 2 everyone answers with the same count and the last beater takes the trick", () => {
    const s = withHands([["6H", "7D"], ["8H", "8D"], ["9H", "9D"], ["6S", "QD"]]);
    let r = ok(act(s, 0, { type: "lead", cards: ["6H"] }));
    expect(E.actors(r)[0]).toBe(1);
    r = ok(act(r, 1, { type: "beat", cards: ["8H"] }));
    r = ok(act(r, 2, { type: "beat", cards: ["9H"] }));
    r = ok(act(r, 3, { type: "beat", cards: ["6S"] }));
    expect(r.lastTrick!.winner).toBe(3);
    expect(r.captured[3]!.sort()).toEqual(["6H", "6S", "8H", "9H"]);
    expect(r.leader).toBe(3);
  });
});

describe("drawing from the stock", () => {
  it("refills after every trick, trick winner first, one card at a time", () => {
    const s = withHands([["6H", "7D", "8D", "9D", "JD"], ["AH", "6C", "7C", "8C", "9C"]], { stock: ["6S", "KC", "QC", "KD", "QD"] });
    let r = ok(act(s, 0, { type: "lead", cards: ["6H"] }));
    r = ok(act(r, 1, { type: "beat", cards: ["AH"] }));
    expect(r.hands[1]).toContain("QD"); // the winner draws the top card
    expect(r.hands[0]).toContain("KD");
    expect(r.stock).toEqual(["6S", "KC", "QC"]);
    expect(r.hands.map((h) => h.length)).toEqual([5, 5]);
  });

  it("stops drawing once the stock is empty (the trump card is drawn last) and plays the hands out", () => {
    const s = withHands([["6H", "7H", "8D", "9D", "JD"], ["AH", "TH", "6C", "7C", "8C"]], { stock: ["6S", "KC"] });
    let r = ok(act(s, 0, { type: "lead", cards: ["6H", "7H"] }));
    r = ok(act(r, 1, { type: "beat", cards: ["AH", "TH"] }));
    expect(r.stock).toEqual([]);
    expect(r.hands[1]).toContain("KC");
    expect(r.hands[0]).toContain("6S"); // the turned trump card came last
    expect(r.hands.map((h) => h.length)).toEqual([4, 4]);
    // Play out: no more draws.
    while (r.phase === "lead" || r.phase === "respond") {
      const seat = E.actors(r)[0]!;
      const a = E.legalActions(r, seat).find((x) => x.type === "lead" || x.type === "discard")!;
      r = ok(act(r, seat, a));
      expect(r.stock).toEqual([]);
      if (r.handNumber !== s.handNumber) break;
    }
    expect(r.handNumber).toBe(s.handNumber + 1);
  });

  it("keeps every card exactly once through whole matches (2 and 4 players)", () => {
    for (const players of [2, 4]) {
      const { finished } = simulate(E, cfg({ targetPoints: 6 }), players, 7, { onStep: conservation });
      expect(finished).toBe(true);
    }
  });
});

describe("malutka", () => {
  it("is five cards of one suit, in any of the four suits; five trumps are a bura instead", () => {
    for (const s of ["H", "D", "C", "S"]) {
      const hand = ["6", "7", "8", "9", "A"].map((r) => r + s);
      expect(isMalutkaHand(hand, 5, "S")).toBe(s !== "S");
      expect(isBuraHand(hand, 5, "S")).toBe(s === "S");
    }
    expect(isMalutkaHand(["6H", "7H", "8H", "9H", "AD"], 5, "S")).toBe(false);
  });

  const mal = ["8D", "9D", "TD", "KD", "AD"];
  const base = () => [["7D", "8C", "9C", "TC", "JC"], [...mal]];

  it("outOfTurn: may be laid when the opponent is to lead, and must be answered with five cards", () => {
    const s = withHands(base(), { config: { malutkaMode: "outOfTurn" }, stock: rest(base()) });
    expect(E.actors(s)).toEqual([0, 1]);
    expect(malutkaFor(s, 1)).toEqual(mal);
    expect(E.legalActions(s, 1)).toEqual([{ type: "malutka", cards: mal }]);
    const r = ok(act(s, 1, { type: "malutka", cards: mal }));
    expect(r.trick).toMatchObject({ leader: 1, count: 5, pending: [0] });
    expect(E.legalActions(r, 0).filter((a) => a.type === "discard").every((a) => "cards" in a && a.cards.length === 5)).toBe(true);
    const done = ok(act(r, 0, { type: "discard", cards: base()[0]! }));
    expect(done.captured[1]).toHaveLength(10);
  });

  it("byTurn: rejected out of turn, allowed on the player's own turn", () => {
    const s = withHands(base(), { config: { malutkaMode: "byTurn" }, stock: rest(base()) });
    expect(malutkaFor(s, 1)).toBeNull();
    expect(E.legalActions(s, 1)).toEqual([]);
    expect(err(s, 1, { type: "malutka", cards: mal })).toBe("not_your_turn");
    // On its turn (answering a single led card it beats) the malutka goes down.
    const led = ok(act(s, 0, { type: "lead", cards: ["7D"] }));
    expect(malutkaFor(led, 1)).toEqual(mal);
    const r = ok(act(led, 1, { type: "malutka", cards: mal }));
    // The leader tops up to five: the led card plus four more, and must beat all five to take it.
    expect(r.trick).toMatchObject({ count: 5, bestSeat: 1, pending: [0] });
    expect(err(r, 0, { type: "discard", cards: ["8C", "9C", "TC"] })).toBe("wrong_card_count");
    const done = ok(act(r, 0, { type: "discard", cards: ["8C", "9C", "TC", "JC"] }));
    expect(done.captured[1]).toHaveLength(10);
    // And the leader may lead a malutka on its own turn.
    const own = withHands([[...mal], ["7D", "8C", "9C", "TC", "JC"]], { config: { malutkaMode: "byTurn" } });
    expect(malutkaFor(own, 0)).toEqual(mal);
    expect(ok(act(own, 0, { type: "malutka", cards: mal })).trick).toMatchObject({ leader: 0, count: 5 });
  });

  it("over a lead it needs a single opponent card it beats, unless the host allows any lead", () => {
    const hands = [["9D", "TD", "6H", "7H", "8H"], ["6C", "7C", "8C", "9C", "JC"]];
    const plain = ok(act(withHands(hands, { config: { malutkaMode: "byTurn" } }), 0, { type: "lead", cards: ["9D", "TD"] }));
    expect(malutkaFor(plain, 1)).toBeNull();
    const any = ok(act(withHands(hands, { config: { malutkaMode: "byTurn", malutkaAnySuit: true } }), 0, { type: "lead", cards: ["9D", "TD"] }));
    expect(malutkaFor(any, 1)).toEqual(hands[1]);
  });

  it("2 v 2: a later seat may jump in out of turn only in outOfTurn mode", () => {
    const hands = [["7D", "6H", "7H", "8H", "9H"], ["6C", "7C", "8C", "9C", "TC"], ["QH", "KH", "AH", "TH", "JH"], [...mal]];
    for (const mode of ["outOfTurn", "byTurn"] as const) {
      const led = ok(act(withHands(hands, { config: { malutkaMode: mode }, stock: rest(hands) }), 0, { type: "lead", cards: ["7D"] }));
      expect(E.actors(led)[0]).toBe(1);
      if (mode === "byTurn") {
        expect(err(led, 3, { type: "malutka", cards: mal })).toBe("not_your_turn");
        continue;
      }
      const r = ok(act(led, 3, { type: "malutka", cards: mal }));
      expect(r.trick).toMatchObject({ bestSeat: 3, count: 5, pending: [0, 1, 2] });
      // Everyone ends up putting five cards into the trick.
      let st = r;
      for (const seat of [0, 1, 2]) st = ok(act(st, seat, { type: "discard", cards: st.hands[seat]!.slice(0, seat === 0 ? 4 : 5) }));
      expect(st.captured[3]).toHaveLength(20);
    }
  });
});

describe("bura", () => {
  const bura = ["6S", "7S", "8S", "9S", "TS"];
  for (const mode of ["outOfTurn", "byTurn"] as const) {
    it(`is playable out of turn in ${mode} mode and wins the hand regardless of points`, () => {
      const s = withHands([["7H", "8H", "9H", "TH", "JH"], [...bura]], { config: { malutkaMode: mode }, stock: ["QD", "QC"], captured: [POINTS_61, []] });
      expect(E.actors(s)).toContain(1);
      expect(E.legalActions(s, 1)).toContainEqual({ type: "bura" });
      expect(E.view(s, 1).you!.canBura).toBe(true);
      const r = ok(act(s, 1, { type: "bura" }));
      expect(r.lastHand).toMatchObject({ winnerTeam: 1, reason: "bura", value: 1 });
      expect(r.scores).toEqual([0, 1]);
      expect(r.phase).toBe("color");
    });
  }

  it("works mid-trick, after drawing, with zero / 60 / more points, and needs five trumps", () => {
    const s = withHands([["7H", "8H", "9H", "TH", "JH"], ["6S", "7S", "8S", "9S", "AC"]], { stock: ["TS", "QD"], captured: [[], POINTS_60] });
    expect(err(s, 1, { type: "bura" })).toBe("no_bura");
    let r = ok(act(s, 0, { type: "lead", cards: ["7H"] }));
    r = ok(act(r, 1, { type: "discard", cards: ["AC"] }));
    // Seat 1 drew the ten of trumps: now a bura, while seat 0 is to lead.
    expect(r.hands[1]).toContain("TS");
    const done = ok(act(r, 1, { type: "bura" }));
    expect(done.lastHand).toMatchObject({ winnerTeam: 1, reason: "bura" });
    // With no captured points at all.
    const zero = withHands([["7H", "8H", "9H", "TH", "JH"], [...bura]]);
    expect(ok(act(zero, 1, { type: "bura" })).scores).toEqual([0, 1]);
  });

  it("in 2 v 2 any seat may show it and the team scores", () => {
    const s = withHands([["7H", "6D", "7D", "8D", "9D"], ["8H", "TD", "JD", "QD", "KD"], ["9H", "6C", "7C", "8C", "9C"], [...bura]]);
    expect(E.actors(s)).toEqual([0, 1, 2, 3]);
    const r = ok(act(s, 3, { type: "bura" }));
    expect(r.scores).toEqual([0, 1]);
  });
});

describe("scoring and var", () => {
  it("61 or more with var wins the hand; 60 is a false var and the opponent wins", () => {
    for (const [cards, wins] of [
      [POINTS_61, true],
      [[...POINTS_61, "KC"], true],
      [POINTS_60, false],
    ] as const) {
      const s = withHands([["6H"], ["7H"]], { captured: [[...cards], []] });
      expect(E.legalActions(s, 0)).toContainEqual({ type: "var" });
      const r = ok(act(s, 0, { type: "var" }));
      expect(r.lastHand).toMatchObject({ winnerTeam: wins ? 0 : 1, reason: wins ? "var" : "false_var", value: 1 });
      expect(r.scores).toEqual(wins ? [1, 0] : [0, 1]);
      // Processed once: the hand is over.
      expect(act(r, 0, { type: "var" }).ok).toBe(false);
    }
  });

  it("is never automatic at 61 and only for the leader after a trick", () => {
    const s = withHands([["6H", "7H"], ["8D", "9D"]], { captured: [POINTS_61, []] });
    // Reaching 61 does not end the hand by itself.
    let r = ok(act(s, 0, { type: "lead", cards: ["6H"] }));
    r = ok(act(r, 1, { type: "discard", cards: ["8D"] }));
    expect(r.phase).toBe("lead");
    expect(err(r, 1, { type: "var" })).toBe("not_your_turn");
    // Not before the first trick of the hand.
    const fresh = withHands([["6H"], ["7H"]]);
    expect(err(fresh, 0, { type: "var" })).toBe("var_not_allowed");
    // Not while answering.
    const answering = ok(act(withHands([["6H", "7H"], ["8D", "9D"]], { captured: [[], POINTS_61] }), 0, { type: "lead", cards: ["6H"] }));
    expect(err(answering, 1, { type: "var" })).toBe("var_not_allowed");
  });

  it("only the player who has just taken the trick may call var, before leading", () => {
    // Seat 1 takes the trick: from then on it may call var, seat 0 may not.
    const s = withHands([["6H", "7H"], ["8H", "9H"]], { captured: [[], POINTS_61], stock: ["TC", "KC"] });
    const taken = ok(act(ok(act(s, 0, { type: "lead", cards: ["6H"] })), 1, { type: "beat", cards: ["8H"] }));
    expect(taken.leader).toBe(1);
    expect(E.legalActions(taken, 1)).toContainEqual({ type: "var" });
    expect(E.view(taken, 1).you!.canVar).toBe(true);
    expect(E.view(taken, 0).you!.canVar).toBe(false);
    // A seat leading without having taken the last trick (e.g. the hand's first lead) cannot.
    const notTaken = withHands([["6H"], ["7H"]], { captured: [POINTS_61, []] });
    notTaken.lastTrick = { plays: [], winner: 1 };
    expect(E.legalActions(notTaken, 0).some((a) => a.type === "var")).toBe(false);
    expect(err(notTaken, 0, { type: "var" })).toBe("var_not_allowed");
  });

  it("2 v 2: var counts the team's points together", () => {
    const s = withHands([["6H"], ["7H"], ["8H"], ["9H"]], { captured: [["AH", "AD", "AC", "TH"], [], ["TD", "KH", "JH", "JD"], []] });
    const r = ok(act(s, 0, { type: "var" }));
    expect(r.lastHand).toMatchObject({ winnerTeam: 0, reason: "var", points: [61, 0] });
  });

  it("a hand played out without var goes to the side with 61+; 60 : 60 is a draw with no match points", () => {
    const won = withHands([["AS"], ["6H"]], { captured: [POINTS_60, []] });
    let r = ok(act(won, 0, { type: "lead", cards: ["AS"] }));
    r = ok(act(r, 1, { type: "discard", cards: ["6H"] }));
    expect(r.lastHand).toMatchObject({ winnerTeam: 0, reason: "points" });

    const draw = withHands([["6H"], ["7D"]], { captured: [POINTS_60, POINTS_60_B] });
    expect(sumPoints(POINTS_60_B)).toBe(60);
    r = ok(act(draw, 0, { type: "lead", cards: ["6H"] }));
    r = ok(act(r, 1, { type: "discard", cards: ["7D"] }));
    expect(r.lastHand).toMatchObject({ winnerTeam: null, reason: "draw", value: 0, points: [60, 60] });
    expect(r.scores).toEqual([0, 0]);
    expect(r.history.at(-1)).toMatchObject({ reason: "draw", winnerTeam: null });
    expect(r.phase).toBe("color"); // the next hand starts normally
    expect(r.handNumber).toBe(draw.handNumber + 1);
  });
});

describe("Calls (davi … shashi)", () => {
  it("calls are part of a Party Davi game (the default) and never of a Normal game", () => {
    for (const config of [{}, { gameType: "partyDavi" }]) {
      const s = withHands([["6H", "7H"], ["8D", "9D"]], { config });
      expect(E.legalActions(s, 0)).toContainEqual({ type: "offer" });
      expect(ok(act(s, 0, { type: "offer" })).offer).toMatchObject({ by: 0, to: 2, responder: 1 });
    }
    const normal = withHands([["6H", "7H"], ["8D", "9D"]], { config: { gameType: "normal" } });
    expect(E.legalActions(normal, 0).some((a) => a.type === "offer")).toBe(false);
    expect(E.view(normal, 0).you!.canOffer).toBe(false);
    expect(act(normal, 0, { type: "offer" })).toEqual({ ok: false, error: "normal_game" });
  });

  it("a new hand starts without the previous hand's last trick on the table", () => {
    const s = withHands([["6H"], ["7D"]], { config: { targetPoints: 11 } });
    s.stock = [];
    s.captured = [["AH", "TH", "AS", "TS", "AC", "TC"], []];
    const led = ok(act(s, 0, { type: "lead", cards: ["6H"] }));
    const next = ok(act(led, 1, { type: "discard", cards: ["7D"] }));
    expect(next.handNumber).toBeGreaterThan(s.handNumber);
    expect(next.lastTrick ?? null).toBeNull();
    expect(E.view(next, 0).lastTrick).toBeNull();
  });

  it("davi → se → chari → fanji → shashi in sequence, the accepting side offers next", () => {
    let s = withHands([["6H", "7H", "8H", "9H", "JH"], ["6D", "7D", "8D", "9D", "JD"]], { config: { gameType: "partyDavi" } });
    s = ok(act(s, 0, { type: "offer" }));
    expect(s.phase).toBe("offer");
    expect(s.offer).toMatchObject({ by: 0, from: 1, to: 2, responder: 1 });
    expect(E.actors(s)[0]).toBe(1);
    expect(E.view(s, 1).offer).toMatchObject({ to: 2 });
    expect(E.legalActions(s, 1)).toEqual([{ type: "accept" }, { type: "counter" }, { type: "refuse" }]);
    s = ok(act(s, 1, { type: "accept" }));
    expect(s.value).toBe(2);
    expect(err(s, 0, { type: "offer" })).toBe("cannot_offer"); // the same side cannot offer twice in a row
    s = ok(act(s, 0, { type: "lead", cards: ["6H"] }));
    // Now the accepting side (seat 1) offers se on its own turn.
    s = ok(act(s, 1, { type: "offer" }));
    expect(s.offer!.to).toBe(3);
    s = ok(act(s, 0, { type: "accept" }));
    expect(s.value).toBe(3);
    expect(s.phase).toBe("respond");
    // Jump ahead: chari, fanji, shashi follow one step at a time.
    for (const to of [4, 5, 6]) {
      const seat = E.actors(s)[0]!;
      s.lastOfferTeam = 1 - teamOf(seat);
      s = ok(act(s, seat, { type: "offer" }));
      expect(s.offer!.to).toBe(to);
      s = ok(act(s, s.offer!.responder, { type: "accept" }));
      expect(s.value).toBe(to);
    }
    s.lastOfferTeam = null;
    expect(err(s, E.actors(s)[0]!, { type: "offer" })).toBe("max_value");
  });

  it("an accepted value is what the hand scores", () => {
    const s = withHands([["6H"], ["7H"]], { config: { gameType: "partyDavi" }, captured: [POINTS_61, []] });
    s.value = 4;
    expect(ok(act(s, 0, { type: "var" })).scores).toEqual([4, 0]);
  });

  for (const level of [2, 3, 4, 5, 6]) {
    for (const players of [2, 4]) {
      it(`surrendering level ${level} ends only the hand: the caller scores ${level - 1} (${players} players)`, () => {
        const hands = Array.from({ length: players }, (_, i) => [["6H", "7H"], ["8D", "9D"], ["6C", "7C"], ["8S", "9S"]][i]!);
        let s = withHands(hands, { config: { targetPoints: 21 } });
        s.value = level - 1;
        s.scores = [3, 7];
        s = ok(act(s, 0, { type: "offer" }));
        expect(s.offer!.to).toBe(level);
        const responder = s.offer!.responder;
        const r = ok(act(s, responder, { type: "refuse" }));
        expect(r.phase).toBe("color"); // the next hand starts
        expect(r.matchWinner).toBeNull();
        expect(r.scores).toEqual([3 + level - 1, 7]);
        expect(r.lastHand).toMatchObject({ winnerTeam: 0, reason: "surrender", value: level - 1, by: responder });
        expect(r.value).toBe(1);
      });
    }
  }

  for (const players of [2, 4]) {
    it(`counter-call: the call stands and the caller answers the next level (${players} players)`, () => {
      const hands = Array.from({ length: players }, (_, i) => [["6H", "7H"], ["8D", "9D"], ["6C", "7C"], ["8S", "9S"]][i]!);
      let s = withHands(hands, { config: { targetPoints: 21 } });
      s = ok(act(s, 0, { type: "offer" })); // davi
      const responder = s.offer!.responder;
      expect(err(s, 0, { type: "counter" })).toBe("not_your_turn");
      s = ok(act(s, responder, { type: "counter" })); // se
      expect(s.value).toBe(2);
      expect(s.offer).toMatchObject({ by: responder, team: 1, from: 2, to: 3, responder: 0 });
      expect(E.actors(s)[0]).toBe(0);
      // Surrendering the se: the counter-caller's team wins the hand at davi (2).
      const r = ok(act(s, 0, { type: "refuse" }));
      expect(r.scores).toEqual([0, 2]);
      expect(r.lastHand).toMatchObject({ winnerTeam: 1, reason: "surrender", value: 2 });
    });
  }

  it("counter-calls run up to shashi; accepting resumes play and the accepting side calls next", () => {
    let s = withHands([["6H", "7H", "8H", "9H", "JH"], ["6D", "7D", "8D", "9D", "JD"]], { config: { targetPoints: 21 } });
    s = ok(act(s, 0, { type: "lead", cards: ["6H"] }));
    s = ok(act(s, 1, { type: "offer" })); // davi while answering
    for (const [seat, to] of [[0, 3], [1, 4], [0, 5], [1, 6]] as const) {
      s = ok(act(s, seat, { type: "counter" }));
      expect(s.offer).toMatchObject({ by: seat, to, responder: 1 - seat });
    }
    expect(E.legalActions(s, 0)).toEqual([{ type: "accept" }, { type: "refuse" }]);
    expect(err(s, 0, { type: "counter" })).toBe("max_value");
    s = ok(act(s, 0, { type: "accept" }));
    expect(s.value).toBe(6);
    expect(s.phase).toBe("respond");
    expect(E.actors(s)[0]).toBe(1);
    expect(E.view(s, 1).you!.canOffer).toBe(false);
  });

  it("a surrender that reaches the target wins the match", () => {
    let s = withHands([["6H", "7H"], ["8D", "9D"]], { config: { targetPoints: 6 } });
    s.value = 2;
    s.scores = [4, 0];
    s = ok(act(s, 0, { type: "offer" }));
    s = ok(act(s, 1, { type: "refuse" }));
    expect(s.phase).toBe("over");
    expect(s.matchWinner).toBe(0);
    expect(s.scores).toEqual([6, 0]);
  });

  it("a call timeout accepts (a timeout never surrenders)", () => {
    const s = ok(act(withHands([["6H", "7H"], ["8D", "9D"]]), 0, { type: "offer" }));
    expect(E.timeoutAction(s, 1, testCtx())).toEqual({ type: "accept" });
  });
});

describe("Crawford rule", () => {
  /** End the current hand with a win for `team` via var and return the next hand's state. */
  function winHand(s: Bura5State, team: number): Bura5State {
    s.phase = "lead";
    s.leader = team;
    s.trick = null;
    s.offer = null;
    s.trump = "S";
    s.hands = Array.from({ length: s.players }, (_, i) => [`${["6", "7", "8", "9"][i]}H`]);
    s.captured = Array.from({ length: s.players }, (_, i) => (i === team ? [...POINTS_61] : []));
    s.tricksWon = Array.from({ length: s.players }, (_, i) => (i === team ? 1 : 0));
    s.lastTrick = { plays: [], winner: team };
    return ok(act(s, team, { type: "var" }));
  }

  for (const players of [2, 4]) {
    for (const target of [6, 11, 21]) {
      for (const side of [0, 1]) {
        it(`side ${side} one point from ${target}: the next hand is played without davi (${players} players)`, () => {
          let s = E.create(cfg({ gameType: "partyDavi", targetPoints: target }), players, testCtx(2));
          s.scores = side === 0 ? [target - 2, 0] : [0, target - 2];
          s = winHand(s, side);
          expect(s.scores[side]).toBe(target - 1);
          expect(s.crawford).toBe(true);
          expect(E.view(s, 0).crawford).toBe(true);
          s = ok(act(s, 1, { type: "color", color: "red" }));
          const seat = E.actors(s)[0]!;
          expect(E.legalActions(s, seat).some((a) => a.type === "offer")).toBe(false);
          expect(E.view(s, seat).you!.canOffer).toBe(false);
          expect(err(s, seat, { type: "offer" })).toBe("crawford_hand");
          // The Crawford hand is lost by the leader: davi is back for the following hand.
          s = winHand(s, 1 - side);
          expect(s.crawford).toBe(false);
          expect(s.history.at(-1)).toMatchObject({ crawford: true });
          s = ok(act(s, 1, { type: "color", color: "red" }));
          const next = E.actors(s)[0]!;
          expect(err(s, next, { type: "offer" })).toBe("ok");
        });
      }
    }
  }

  it("is not triggered two points away", () => {
    let s = E.create(cfg({ gameType: "partyDavi", targetPoints: 6 }), 2, testCtx(2));
    s.scores = [3, 0];
    s = winHand(s, 0);
    expect(s.scores).toEqual([4, 0]);
    expect(s.crawford).toBe(false);
  });

  it("applies on normal tables too (no offers there anyway)", () => {
    let s = E.create(cfg({ targetPoints: 6 }), 2, testCtx(2));
    s.scores = [4, 0];
    s = winHand(s, 0);
    expect(s.crawford).toBe(true);
  });
});

describe("match", () => {
  it("ends at the target with the right winner", () => {
    const s = withHands([["6H"], ["7H"]], { config: { targetPoints: 6 }, captured: [POINTS_61, []] });
    s.scores = [5, 3];
    const r = ok(act(s, 0, { type: "var" }));
    expect(r.phase).toBe("over");
    expect(r.matchWinner).toBe(0);
    expect(E.outcome(r).placements).toEqual([1, 2]);
  });

  it("plays whole matches with legal bot moves: 1 v 1 and 2 v 2, both malutka modes, both game types", () => {
    let n = 0;
    for (const players of [2, 4]) {
      for (const malutkaMode of ["outOfTurn", "byTurn"]) {
        for (const gameType of ["normal", "partyDavi"]) {
          n++;
          const { state, finished } = simulate(E, cfg({ targetPoints: 6, malutkaMode, gameType, malutkaAnySuit: n % 3 === 0 }), players, n, {
            difficulty: ["hard", "medium", "easy", "hard"],
            onStep: (st) => {
              conservation(st);
              if (st.phase === "lead") expect(new Set(st.hands.map((h) => h.length)).size).toBe(1); // hands stay equal
            },
          });
          expect(finished).toBe(true);
          expect(Math.max(...state.scores)).toBeGreaterThanOrEqual(6);
          const outcome = E.outcome(state);
          if (players === 4) {
            expect(outcome.placements[0]).toBe(outcome.placements[2]);
            expect(outcome.placements[1]).toBe(outcome.placements[3]);
          }
        }
      }
    }
  });

  it("timeouts always produce a legal action", () => {
    let s = E.create(cfg({ gameType: "partyDavi", targetPoints: 6 }), 4, testCtx(4));
    for (let i = 0; i < 400 && s.phase !== "over"; i++) {
      const seat = E.actors(s)[0]!;
      s = ok(E.apply(s, seat, E.timeoutAction(s, seat, testCtx(i)), testCtx(i)));
    }
  });

  it("accepts legacy table options", () => {
    expect(cfg({ raises: true, closedDiscards: true, malutka: true })).toMatchObject({ gameType: "partyDavi", malutkaMode: "outOfTurn" });
  });
});
