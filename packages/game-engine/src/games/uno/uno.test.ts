import { describe, expect, it } from "vitest";
import type { PublicEvent } from "../../core/engine";
import { simulate, testCtx } from "../../testing";
import {
  actionError,
  canPlayOn,
  CLASSIC_DECK,
  colorOf,
  dealRound,
  deckFor,
  unoActionSchema,
  unoConfigSchema,
  unoEngine,
  handPoints,
  legalFor,
  tableFromView,
  tableOf,
  valueOf,
  type Color,
  type UnoAction,
  type UnoConfig,
  type UnoState,
} from "./index";

const E = unoEngine;
const cfg = (o: Partial<UnoConfig> = {}) => unoConfigSchema.parse(o);

/**
 * A hand-built position. Cards not in a hand, the deck or on top of the discard pile lie under
 * the top card (when `deck` is given) or form the deck, so every card is always accounted for.
 */
function rig(o: {
  hands: string[][];
  top: string;
  color?: Color;
  turn?: number;
  direction?: 1 | -1;
  deck?: string[];
  dealer?: number;
  totals?: number[];
  config?: Partial<UnoConfig>;
}): UnoState {
  const config = cfg(o.config);
  const s = E.create(config, o.hands.length, testCtx(1));
  const used = new Set([...o.hands.flat(), o.top, ...(o.deck ?? [])]);
  const rest = deckFor(config).filter((c) => !used.has(c));
  s.hands = o.hands.map((h) => [...h]);
  if (o.deck) {
    s.deck = [...o.deck];
    s.discard = [...rest, o.top];
  } else {
    s.deck = rest;
    s.discard = [o.top];
  }
  s.color = o.color ?? colorOf(o.top);
  s.turn = o.turn ?? 0;
  s.direction = o.direction ?? 1;
  s.dealer = o.dealer ?? o.hands.length - 1;
  s.phase = "play";
  s.drawn = null;
  s.pending = null;
  s.openingSwap = false;
  s.exposed = null;
  s.unoCalled = o.hands.map(() => false);
  s.challenge = null;
  s.history = [];
  if (o.totals) s.totals = [...o.totals];
  return s;
}

function conserve(s: UnoState): void {
  const all = [...s.deck, ...s.discard, ...s.hands.flat()];
  expect(new Set(all).size, "duplicated card").toBe(all.length);
  expect([...all].sort()).toEqual([...deckFor(s.config)].sort());
}

function act(s: UnoState, seat: number, action: UnoAction, seed = 7): { state: UnoState; events: PublicEvent[] } {
  const r = E.apply(s, seat, unoActionSchema.parse(action), testCtx(seed));
  if (!r.ok) throw new Error(`refused ${JSON.stringify(action)}: ${r.error}`);
  conserve(r.state);
  return { state: r.state, events: r.events };
}

function refused(s: UnoState, seat: number, action: UnoAction): string {
  const r = E.apply(s, seat, action, testCtx(7));
  expect(r.ok, JSON.stringify(action)).toBe(false);
  return r.ok ? "" : r.error;
}

describe("Erti deck", () => {
  it("is the classic 108-card deck", () => {
    expect(CLASSIC_DECK).toHaveLength(108);
    expect(new Set(CLASSIC_DECK).size).toBe(108);
    const count = (f: (c: string) => boolean) => CLASSIC_DECK.filter(f).length;
    expect(count((c) => /^[0-9]$/.test(valueOf(c)))).toBe(76);
    expect(count((c) => valueOf(c) === "S")).toBe(8);
    expect(count((c) => valueOf(c) === "R")).toBe(8);
    expect(count((c) => valueOf(c) === "D")).toBe(8);
    expect(count((c) => valueOf(c) === "W")).toBe(4);
    expect(count((c) => valueOf(c) === "W4")).toBe(4);
    for (const col of ["R", "Y", "G", "B"]) {
      expect(count((c) => colorOf(c) === col && valueOf(c) === "0")).toBe(1);
      for (let n = 1; n <= 9; n++) expect(count((c) => colorOf(c) === col && valueOf(c) === String(n))).toBe(2);
      expect(count((c) => colorOf(c) === col)).toBe(25);
    }
  });

  it("keeps the newer wild cards out unless the table chooses them", () => {
    expect(deckFor(cfg())).toHaveLength(108);
    expect(deckFor(cfg({ specialWild: "swap", customWild: "draw3" }))).toHaveLength(112);
    expect(deckFor(cfg({ specialWild: "shuffle", customWild: "skip", customCount: 1 }))).toHaveLength(110);
    expect(deckFor(cfg({ specialWild: "swap" })).filter((c) => valueOf(c) === "WS")).toHaveLength(1);
    expect(deckFor(cfg({ customWild: "none", customCount: 3 }))).toHaveLength(108);
  });

  it("scores cards by the standard table", () => {
    expect(handPoints(["R5-1", "BS-1", "W-1", "Y7-1", "GD-1"])).toBe(102);
    expect(handPoints(["R0-1", "B9-2", "GR-1", "W4-3"])).toBe(79);
    expect(handPoints(["WS-1", "WC-1", "WH-1"])).toBe(120);
  });

  it("matches by colour, number or symbol; wild cards always", () => {
    expect(canPlayOn("R5-1", "R8-1", "R")).toBe(true);
    expect(canPlayOn("B8-1", "R8-1", "R")).toBe(true);
    expect(canPlayOn("BS-1", "RS-2", "R")).toBe(true);
    expect(canPlayOn("B7-1", "R8-1", "R")).toBe(false);
    expect(canPlayOn("W-1", "R8-1", "R")).toBe(true);
    expect(canPlayOn("W4-1", "G2-1", "G")).toBe(true);
    // On a wild only the named colour counts.
    expect(canPlayOn("G4-1", "W-1", "G")).toBe(true);
    expect(canPlayOn("R4-1", "W-1", "G")).toBe(false);
  });
});

describe("Erti setup", () => {
  it("deals seven cards to each of 2–10 players and never opens with a Wild Draw Four", () => {
    for (let players = 2; players <= 10; players++) {
      for (const seed of [1, 2, 3, 4]) {
        const s = E.create(cfg(), players, testCtx(seed));
        conserve(s);
        const opening = s.discard[0]!;
        expect(valueOf(opening)).not.toBe("W4");
        const drawn = valueOf(opening) === "D" ? 2 : 0;
        expect(s.hands.flat()).toHaveLength(players * 7 + drawn);
      }
    }
  });

  it("refuses an impossible table size", () => {
    expect(() => E.create(cfg(), 1, testCtx())).toThrow();
    expect(() => E.create(cfg(), 11, testCtx())).toThrow();
    expect(() => E.create(cfg({ mode: "teams" }), 3, testCtx())).toThrow();
    expect(E.seatLimits(cfg({ mode: "teams" }))).toEqual({ min: 4, max: 4 });
    expect(E.seatLimits(cfg())).toEqual({ min: 2, max: 10 });
  });

  /** Deals a 4-player round from a deck whose top (last) card after dealing is `opening`. */
  function opening(card: string, players = 4, extra: string[] = []) {
    const s = E.create(cfg(), players, testCtx(1));
    s.dealer = 0;
    const others = CLASSIC_DECK.filter((c) => c !== card && !extra.includes(c));
    const deck = [...others.slice(0, 108 - 1 - extra.length - players * 7), card, ...extra, ...others.slice(108 - 1 - extra.length - players * 7)];
    const events: PublicEvent[] = [];
    dealRound(s, deck, testCtx(3), events);
    conserve(s);
    return s;
  }

  it("number card: the player left of the dealer starts", () => {
    const s = opening("R5-1");
    expect(s.discard.at(-1)).toBe("R5-1");
    expect(s.turn).toBe(1);
    expect(s.color).toBe("R");
    expect(s.phase).toBe("play");
  });

  it("Skip: the first player is skipped", () => {
    expect(opening("GS-1").turn).toBe(2);
  });

  it("Reverse: the dealer plays first and play runs the other way", () => {
    const s = opening("BR-1");
    expect(s.turn).toBe(0);
    expect(s.direction).toBe(-1);
    const two = opening("BR-1", 2);
    expect(two.turn).toBe(0);
  });

  it("Draw Two: the first player draws two and loses the turn", () => {
    const s = opening("YD-1");
    expect(s.hands[1]).toHaveLength(9);
    expect(s.turn).toBe(2);
  });

  it("Wild: the first player names the colour, then plays", () => {
    let s = opening("W-2");
    expect(s.phase).toBe("color");
    expect(s.turn).toBe(1);
    expect(s.color).toBeNull();
    expect(refused(s, 1, { type: "draw" })).toBe("wrong_phase");
    s = act(s, 1, { type: "color", color: "G" }).state;
    expect(s.color).toBe("G");
    expect(s.phase).toBe("play");
    expect(s.turn).toBe(1);
  });

  it("Wild Draw Four: shuffled back into the deck and another card is turned", () => {
    const s = opening("W4-1");
    expect(valueOf(s.discard.at(-1)!)).not.toBe("W4");
    expect(s.discard).toHaveLength(1);
  });
});

describe("Erti card effects", () => {
  it("number card passes the turn on in the current direction", () => {
    const s = rig({ hands: [["R3-1", "B9-1"], ["G1-1"], ["Y1-1"]], top: "R8-1" });
    const r = act(s, 0, { type: "play", card: "R3-1" });
    expect(r.state.turn).toBe(1);
    const back = act(rig({ hands: [["R3-1", "B9-1"], ["G1-1"], ["Y1-1"]], top: "R8-1", direction: -1 }), 0, { type: "play", card: "R3-1" });
    expect(back.state.turn).toBe(2);
  });

  it("Skip: the next player loses the turn, the direction stays", () => {
    const s = rig({ hands: [["RS-1", "B9-1"], ["G1-1"], ["Y1-1"], ["Y2-1"]], top: "R8-1" });
    const r = act(s, 0, { type: "play", card: "RS-1" }).state;
    expect(r.turn).toBe(2);
    expect(r.direction).toBe(1);
    // Skip on Skip of another colour.
    expect(actionError(tableOf(rig({ hands: [["BS-1"], ["G1-1"]], top: "RS-1" }), 0), 0, { type: "play", card: "BS-1" })).toBeNull();
  });

  it("Reverse: changes direction; the next player in the new direction moves", () => {
    const s = rig({ hands: [["R3-1"], ["GR-1", "G5-1"], ["Y1-1"], ["Y2-1"]], top: "G8-1", turn: 1 });
    const r = act(s, 1, { type: "play", card: "GR-1" }).state;
    expect(r.direction).toBe(-1);
    expect(r.turn).toBe(0);
    const again = act(rig({ hands: [["R3-1"], ["GR-1", "G5-1"], ["Y1-1"], ["Y2-1"]], top: "G8-1", turn: 1, direction: -1 }), 1, { type: "play", card: "GR-1" }).state;
    expect(again.direction).toBe(1);
    expect(again.turn).toBe(2);
  });

  it("Draw Two: the next player draws two and loses the turn; no stacking", () => {
    const s = rig({ hands: [["RD-1", "B9-1"], ["YD-2", "G1-1"], ["Y1-1"]], top: "R8-1" });
    const r = act(s, 0, { type: "play", card: "RD-1" }).state;
    expect(r.hands[1]).toHaveLength(4);
    expect(r.turn).toBe(2);
    // Seat 1 cannot answer with its own Draw Two: it is not their turn.
    expect(refused(r, 1, { type: "play", card: "YD-2" })).toBe("not_your_turn");
  });

  it("Wild: names any colour, the next player must follow it", () => {
    const s = rig({ hands: [["W-1", "B9-1"], ["R1-1", "G1-1"], ["Y1-1"]], top: "R8-1" });
    expect(refused(s, 0, { type: "play", card: "W-1" })).toBe("color_required");
    const r = act(s, 0, { type: "play", card: "W-1", color: "G" }).state;
    expect(r.color).toBe("G");
    expect(r.turn).toBe(1);
    expect(refused(r, 1, { type: "play", card: "R1-1" })).toBe("card_does_not_match");
    act(r, 1, { type: "play", card: "G1-1" });
  });

  it("a Wild may be played while holding a matching card; a coloured card may not name a colour", () => {
    const s = rig({ hands: [["W-1", "R2-1"], ["G1-1"]], top: "R8-1" });
    act(s, 0, { type: "play", card: "W-1", color: "B" });
    expect(refused(s, 0, { type: "play", card: "R2-1", color: "B" })).toBe("invalid_action");
  });

  it("plays exactly one card per action", () => {
    expect(unoActionSchema.safeParse({ type: "play", cards: ["R1-1", "R1-2"] }).success).toBe(false);
    expect(unoActionSchema.safeParse({ type: "play", card: "R1-1", extra: 1 }).success).toBe(false);
  });

  describe("two players", () => {
    const two = (card: string, extra: string[] = ["B9-1"]) => rig({ hands: [[card, ...extra], ["G1-1", "G2-1"]], top: "R8-1" });
    it("Skip: you play again", () => expect(act(two("RS-1"), 0, { type: "play", card: "RS-1" }).state.turn).toBe(0));
    it("Reverse works like Skip", () => {
      const r = act(two("RR-1"), 0, { type: "play", card: "RR-1" }).state;
      expect(r.turn).toBe(0);
      expect(r.direction).toBe(1);
    });
    it("Draw Two: opponent draws two, you play again", () => {
      const r = act(two("RD-1"), 0, { type: "play", card: "RD-1" }).state;
      expect(r.turn).toBe(0);
      expect(r.hands[1]).toHaveLength(4);
    });
    it("Wild: the opponent plays next", () => expect(act(two("W-1"), 0, { type: "play", card: "W-1", color: "B" }).state.turn).toBe(1));
    it("Wild Draw Four accepted: opponent draws four, you play again", () => {
      let r = act(two("W4-1"), 0, { type: "play", card: "W4-1", color: "B" }).state;
      r = act(r, 1, { type: "accept" }).state;
      expect(r.hands[1]).toHaveLength(6);
      expect(r.turn).toBe(0);
    });
  });
});

describe("Erti drawing", () => {
  it("a playable drawn card may be played at once — and nothing else", () => {
    const s = rig({ hands: [["B9-1", "R1-1"], ["G1-1"], ["Y1-1"]], top: "R8-1", deck: ["G3-1", "R4-1"] });
    // Drawing is allowed even with a playable card in hand.
    const r = act(s, 0, { type: "draw" }).state;
    expect(r.hands[0]).toContain("R4-1");
    expect(r.phase).toBe("drawn");
    expect(r.turn).toBe(0);
    expect(refused(r, 0, { type: "play", card: "R1-1" })).toBe("must_play_drawn_card");
    expect(refused(r, 0, { type: "draw" })).toBe("wrong_phase");
    const played = act(r, 0, { type: "play", card: "R4-1" }).state;
    expect(played.turn).toBe(1);
    const kept = act(r, 0, { type: "keep" }).state;
    expect(kept.turn).toBe(1);
    expect(kept.hands[0]).toContain("R4-1");
  });

  it("an unplayable drawn card is kept and the turn passes", () => {
    const s = rig({ hands: [["B9-1"], ["G1-1"], ["Y1-1"]], top: "R8-1", deck: ["G3-1"] });
    const r = act(s, 0, { type: "draw" }).state;
    expect(r.phase).toBe("play");
    expect(r.turn).toBe(1);
    expect(r.hands[0]).toEqual(["B9-1", "G3-1"]);
  });

  it("draw with keep ends the turn even when the card could be played", () => {
    const s = rig({ hands: [["B9-1"], ["G1-1"]], top: "R8-1", deck: ["R3-1"] });
    expect(act(s, 0, { type: "draw", keep: true }).state.turn).toBe(1);
  });

  it("an empty draw pile is rebuilt from the discards; the top card stays", () => {
    const s = rig({ hands: [["B9-1"], ["G1-1"]], top: "R8-1", deck: [] });
    expect(s.deck).toHaveLength(0);
    const under = s.discard.length - 1;
    const { state: r, events } = act(s, 0, { type: "draw" });
    expect(events.some((e) => e.type === "reshuffle")).toBe(true);
    expect(r.discard).toEqual(["R8-1"]);
    expect(r.deck).toHaveLength(under - 1);
    expect(r.hands[0]).toHaveLength(2);
  });

  it("with no card left anywhere the player draws nothing and the turn passes", () => {
    const s = rig({ hands: [["B9-1"], CLASSIC_DECK.filter((c) => c !== "B9-1" && c !== "R8-1")], top: "R8-1", deck: [] });
    const r = act(s, 0, { type: "draw" }).state;
    expect(r.hands[0]).toEqual(["B9-1"]);
    expect(r.turn).toBe(1);
  });
});

describe("Erti Wild Draw Four", () => {
  const base = (hand0: string[]) => rig({ hands: [hand0, ["G1-1", "G2-1"], ["Y1-1", "Y2-1"]], top: "R8-1" });

  it("accepted: the victim draws four and loses the turn", () => {
    let s = act(base(["W4-1", "B8-1", "Y3-1"]), 0, { type: "play", card: "W4-1", color: "B" }).state;
    expect(s.phase).toBe("respond");
    expect(s.turn).toBe(1);
    expect(refused(s, 1, { type: "draw" })).toBe("wrong_phase");
    s = act(s, 1, { type: "accept" }).state;
    expect(s.hands[1]).toHaveLength(6);
    expect(s.turn).toBe(2);
    expect(s.color).toBe("B");
  });

  it("legal (number match only, no red card): a challenge fails and the challenger draws six", () => {
    let s = act(base(["W4-1", "B8-1", "Y3-1", "GS-1"]), 0, { type: "play", card: "W4-1", color: "Y" }).state;
    s = act(s, 1, { type: "challenge" }).state;
    expect(s.hands[1]).toHaveLength(8);
    expect(s.hands[0]).toHaveLength(3);
    expect(s.turn).toBe(2);
    expect(s.color).toBe("Y");
    expect(s.challenge).toMatchObject({ challenger: 1, challenged: 0, success: false, drew: 6 });
  });

  it("illegal (held red): a challenge succeeds, the player draws four and the challenger plays", () => {
    let s = act(base(["W4-1", "R2-1", "Y3-1"]), 0, { type: "play", card: "W4-1", color: "Y" }).state;
    expect(s.pending?.illegal).toBe(true);
    s = act(s, 1, { type: "challenge" }).state;
    expect(s.hands[0]).toHaveLength(6);
    expect(s.hands[1]).toHaveLength(2);
    expect(s.turn).toBe(1);
    expect(s.color).toBe("Y");
  });

  it("the challenged hand is shown to the challenger only; legality stays secret before", () => {
    let s = act(base(["W4-1", "R2-1", "Y3-1"]), 0, { type: "play", card: "W4-1", color: "Y" }).state;
    expect(JSON.stringify(E.view(s, 1))).not.toContain("illegal");
    s = act(s, 1, { type: "challenge" }).state;
    expect(E.view(s, 1).challenge?.hand).toEqual(["R2-1", "Y3-1"]);
    expect(E.view(s, 0).challenge?.hand).toEqual(["R2-1", "Y3-1"]);
    expect(E.view(s, 2).challenge?.hand).toBeNull();
    expect(E.view(s, null).challenge?.hand).toBeNull();
  });

  it("is a legal choice for the drawn card too", () => {
    const s = rig({ hands: [["R1-1"], ["G1-1"]], top: "R8-1", deck: ["W4-2"] });
    let r = act(s, 0, { type: "draw" }).state;
    expect(r.phase).toBe("drawn");
    r = act(r, 0, { type: "play", card: "W4-2", color: "G" }).state;
    expect(r.pending).toMatchObject({ by: 0, victim: 1, illegal: true });
  });
});

describe("Erti last-card call", () => {
  const s0 = () => rig({ hands: [["R1-1", "R2-1"], ["G1-1", "G2-1"], ["Y1-1", "Y2-1"]], top: "R8-1" });

  it("announced with the card: safe", () => {
    const r = act(s0(), 0, { type: "play", card: "R1-1", uno: true }).state;
    expect(r.unoCalled[0]).toBe(true);
    expect(r.exposed).toBeNull();
    expect(E.actors(r)).toEqual([1]);
  });

  it("forgotten: any other player may catch it before the next turn — two cards", () => {
    const r = act(s0(), 0, { type: "play", card: "R1-1" }).state;
    expect(r.exposed).toBe(0);
    expect(E.actors(r)).toEqual([1, 2, 0]);
    expect(refused(r, 0, { type: "catch", seat: 0 })).toBe("cannot_catch_yourself");
    expect(refused(r, 2, { type: "catch", seat: 1 })).toBe("nothing_to_catch");
    const c = act(r, 2, { type: "catch", seat: 0 }).state;
    expect(c.hands[0]).toHaveLength(3);
    expect(c.exposed).toBeNull();
    expect(c.turn).toBe(1);
    expect(refused(c, 1, { type: "catch", seat: 0 })).toBe("nothing_to_catch");
  });

  it("the player may still announce before anybody catches", () => {
    const r = act(s0(), 0, { type: "play", card: "R1-1" }).state;
    const u = act(r, 0, { type: "uno" }).state;
    expect(u.unoCalled[0]).toBe(true);
    expect(u.exposed).toBeNull();
    expect(refused(u, 1, { type: "catch", seat: 0 })).toBe("nothing_to_catch");
  });

  it("too late once the next player has taken their turn — no penalty", () => {
    const r = act(s0(), 0, { type: "play", card: "R1-1" }).state;
    const moved = act(r, 1, { type: "draw", keep: true }).state;
    expect(moved.exposed).toBeNull();
    expect(refused(moved, 2, { type: "catch", seat: 0 })).toBe("nothing_to_catch");
    expect(moved.hands[0]).toHaveLength(1);
  });

  it("must be repeated after the hand grows and shrinks again", () => {
    // Announced earlier, then draws (no match) and holds two cards again: the call no longer counts.
    let r = rig({ hands: [["B5-1"], ["G1-1"], ["Y1-1"]], top: "R8-1", deck: ["B3-1"] });
    r.unoCalled[0] = true;
    r = act(r, 0, { type: "draw" }).state;
    expect(r.unoCalled[0]).toBe(false);
  });

  it("the legal actions of everyone include the catch while the window is open", () => {
    const r = act(s0(), 0, { type: "play", card: "R1-1" }).state;
    expect(E.legalActions(r, 2)).toEqual([{ type: "catch", seat: 0 }]);
    expect(E.legalActions(r, 0)).toEqual([{ type: "uno" }]);
    expect(E.legalActions(r, 1)[0]).toEqual({ type: "catch", seat: 0 });
  });
});

describe("Erti rounds and scoring", () => {
  it("the round winner scores every card left in the other hands (102)", () => {
    const s = rig({ hands: [["R3-1"], ["R5-1", "BS-1", "W-1"], ["Y7-1", "GD-1"]], top: "R8-1", config: { target: 500 } });
    const { state: r, events } = act(s, 0, { type: "play", card: "R3-1" });
    expect(r.lastRound).toMatchObject({ round: 1, winner: 0, gained: [102, 0, 0] });
    expect(r.totals).toEqual([102, 0, 0]);
    expect(r.round).toBe(2);
    expect(r.over).toBe(false);
    expect(events.some((e) => e.type === "round_end")).toBe(true);
    // A new round was dealt by the next dealer.
    expect(r.hands.every((h) => h.length >= 7)).toBe(true);
  });

  it("a final Draw Two still makes the next player draw, and those cards count", () => {
    const s = rig({ hands: [["RD-1"], ["G1-1"], ["Y1-1"]], top: "R8-1", deck: ["B9-1", "B8-1"] });
    const r = act(s, 0, { type: "play", card: "RD-1" }).state;
    expect(r.lastRound?.hands[1]).toEqual(["G1-1", "B8-1", "B9-1"]);
    expect(r.lastRound?.gained[0]).toBe(1 + 8 + 9 + 1);
  });

  it("a final Wild Draw Four waits for the answer; a successful challenge keeps the round going", () => {
    const s = rig({ hands: [["W4-1"], ["G1-1"], ["Y1-1"]], top: "R8-1" });
    const r = act(s, 0, { type: "play", card: "W4-1", color: "G" }).state;
    expect(r.phase).toBe("respond");
    expect(r.round).toBe(1);
    // Legal (no red card held): the challenge fails, the challenger draws six, the round ends.
    const failed = act(r, 1, { type: "challenge" }).state;
    expect(failed.lastRound?.hands[1]).toHaveLength(7);
    expect(failed.round).toBe(2);
    // Accepted: four cards count.
    const accepted = act(r, 1, { type: "accept" }).state;
    expect(accepted.lastRound?.hands[1]).toHaveLength(5);

    // An illegal last card is caught: the player draws four and play goes on.
    // (Rigged: pretend a red card was held when it was played — only a challenge reveals that.)
    let p = act(rig({ hands: [["W4-1"], ["G1-1"], ["Y1-1"]], top: "R8-1" }), 0, { type: "play", card: "W4-1", color: "G" }).state;
    p.pending!.illegal = true;
    p = act(p, 1, { type: "challenge" }).state;
    expect(p.round).toBe(1);
    expect(p.hands[0]).toHaveLength(4);
    expect(p.turn).toBe(1);
  });

  it("first to the target wins; placements follow the totals", () => {
    const s = rig({ hands: [["R3-1"], ["W-1", "W-2"], ["Y7-1"]], top: "R8-1", config: { target: 100 }, totals: [10, 40, 60] });
    const r = act(s, 0, { type: "play", card: "R3-1" }).state;
    expect(r.over).toBe(true);
    expect(r.totals).toEqual([117, 40, 60]);
    expect(E.outcome(r).placements).toEqual([1, 3, 2]);
    expect(E.actors(r)).toEqual([]);
    expect(refused(r, 1, { type: "draw" })).toBe("game_over");
    expect(E.view(r, 0).summary).toMatchObject({ winner: 0 });
  });

  it("the dealer moves to the left each round", () => {
    const s = rig({ hands: [["R3-1"], ["G1-1"], ["Y1-1"]], top: "R8-1", dealer: 2 });
    expect(act(s, 0, { type: "play", card: "R3-1" }).state.dealer).toBe(0);
  });
});

describe("Erti teams", () => {
  it("partners sit opposite and win together with both opposing hands", () => {
    const s = rig({ hands: [["R3-1"], ["W-1"], ["Y7-1", "Y8-1"], ["B5-1"]], top: "R8-1", config: { mode: "teams", target: 500 } });
    expect(s.teams).toEqual([0, 1, 0, 1]);
    const r = act(s, 0, { type: "play", card: "R3-1" }).state;
    // Team A (0 + 2) scores the hands of seats 1 and 3 only.
    expect(r.lastRound?.gained).toEqual([55, 0, 55, 0]);
    expect(r.totals).toEqual([55, 0, 55, 0]);
    expect(E.teams!(cfg({ mode: "teams" }), 4)).toEqual([0, 1, 0, 1]);
    expect(E.teams!(cfg(), 4)).toBeNull();
  });

  it("a team reaching the target wins; partners share the place", () => {
    const s = rig({ hands: [["W-1", "W-2"], ["R3-1"], ["Y7-1"], ["B5-1"]], top: "R8-1", turn: 1, config: { mode: "teams", target: 100 }, totals: [20, 90, 20, 90] });
    const r = act(s, 1, { type: "play", card: "R3-1" }).state;
    expect(r.over).toBe(true);
    expect(E.outcome(r).placements).toEqual([3, 1, 3, 1]);
    expect(E.view(r, 0).summary?.winningTeam).toBe(1);
  });
});

describe("Erti elimination", () => {
  it("everyone adds their own hand; reaching the target knocks a player out", () => {
    const s = rig({ hands: [["R3-1"], ["W-1", "W-2"], ["Y7-1"]], top: "R8-1", config: { mode: "elimination", target: 100 }, totals: [0, 5, 50] });
    const r = act(s, 0, { type: "play", card: "R3-1" }).state;
    expect(r.totals).toEqual([0, 105, 57]);
    expect(r.eliminated).toEqual([false, true, false]);
    expect(r.over).toBe(false);
    expect(r.hands[1]).toEqual([]);
    // Eliminated seats never act and never receive cards.
    expect(E.actors(r)).not.toContain(1);
    expect(r.dealer).not.toBe(1);
  });

  it("the final two play by the two-player rules; reaching the target loses", () => {
    const s = rig({ hands: [["RR-1", "B2-1"], ["W-1"], ["Y7-1"]], top: "R8-1", config: { mode: "elimination", target: 100 }, totals: [0, 120, 50] });
    s.eliminated = [false, true, false];
    s.eliminatedIn = [null, 1, null];
    s.hands[1] = [];
    s.deck.push("W-1");
    const r = act(s, 0, { type: "play", card: "RR-1" }).state;
    // Reverse is a Skip with two players left: seat 0 plays again.
    expect(r.turn).toBe(0);
  });

  it("the last player left wins; earlier knock-outs place lower", () => {
    const s = rig({ hands: [["R3-1"], ["W-1"], ["W-2", "W-3"]], top: "R8-1", config: { mode: "elimination", target: 100 }, totals: [0, 10, 60] });
    s.eliminated = [false, false, false];
    let r = act(s, 0, { type: "play", card: "R3-1" }).state;
    // Seat 2 (60 + 100) is out; seat 1 (10 + 50 = 60) stays.
    expect(r.eliminated).toEqual([false, false, true]);
    expect(r.over).toBe(false);
    r = rig({ hands: [["R3-1"], ["W-1", "W-4"], []], top: "R8-1", config: { mode: "elimination", target: 100 }, totals: [0, 60, 160] });
    r.eliminated = [false, false, true];
    r.eliminatedIn = [null, null, 0];
    r = act(r, 0, { type: "play", card: "R3-1" }).state;
    expect(r.over).toBe(true);
    expect(r.winner).toBe(0);
    expect(E.outcome(r).placements).toEqual([1, 2, 3]);
  });
});

describe("Erti optional newer wild cards", () => {
  it("Swap Hands exchanges the whole hand with a chosen player", () => {
    const s = rig({ hands: [["WS-1", "B9-1", "B8-1"], ["G1-1"], ["Y1-1", "Y2-1"]], top: "R8-1", config: { specialWild: "swap" } });
    expect(refused(s, 0, { type: "play", card: "WS-1", color: "B" })).toBe("invalid_target");
    expect(refused(s, 0, { type: "play", card: "WS-1", color: "B", target: 0 })).toBe("invalid_target");
    const r = act(s, 0, { type: "play", card: "WS-1", color: "B", target: 1 }).state;
    expect(r.hands[0]).toEqual(["G1-1"]);
    expect(r.hands[1]).toEqual(["B9-1", "B8-1"]);
    expect(r.color).toBe("B");
    expect(r.turn).toBe(1);
    // One-card hands after an exchange are never "caught".
    expect(r.exposed).toBeNull();
    expect(r.unoCalled[0]).toBe(true);
  });

  it("Swap Hands as the last card is a plain wild and ends the round", () => {
    const s = rig({ hands: [["WS-1"], ["G1-1"], ["Y1-1"]], top: "R8-1", config: { specialWild: "swap" } });
    const r = act(s, 0, { type: "play", card: "WS-1", color: "B" }).state;
    expect(r.lastRound?.winner).toBe(0);
  });

  it("Shuffle Hands collects every hand and deals it again from the player's left", () => {
    const s = rig({ hands: [["WH-1", "B9-1"], ["G1-1", "G2-1", "G3-1"], ["Y1-1"]], top: "R8-1", config: { specialWild: "shuffle" } });
    const r = act(s, 0, { type: "play", card: "WH-1", color: "Y" }).state;
    // 5 cards dealt one by one starting left of seat 0: seats 1, 2, 0, 1, 2.
    expect(r.hands.map((h) => h.length)).toEqual([1, 2, 2]);
    expect(r.color).toBe("Y");
    expect(r.turn).toBe(1);
  });

  it("customizable cards follow the agreed rule", () => {
    const draw3 = act(rig({ hands: [["WC-1", "B1-1"], ["G1-1"], ["Y1-1"]], top: "R8-1", config: { customWild: "draw3" } }), 0, { type: "play", card: "WC-1", color: "B" }).state;
    expect(draw3.hands[1]).toHaveLength(4);
    expect(draw3.turn).toBe(2);
    const all2 = act(rig({ hands: [["WC-1", "B1-1"], ["G1-1"], ["Y1-1"]], top: "R8-1", config: { customWild: "allDraw2" } }), 0, { type: "play", card: "WC-1", color: "B" }).state;
    expect(all2.hands.map((h) => h.length)).toEqual([1, 3, 3]);
    expect(all2.turn).toBe(1);
    const skip = act(rig({ hands: [["WC-1", "B1-1"], ["G1-1"], ["Y1-1"]], top: "R8-1", config: { customWild: "skip" } }), 0, { type: "play", card: "WC-1", color: "B" }).state;
    expect(skip.turn).toBe(2);
  });

  it("the newer cards are refused at a classic table", () => {
    expect(refused(rig({ hands: [["B1-1"], ["G1-1"]], top: "R8-1" }), 0, { type: "play", card: "WS-1", color: "B", target: 1 })).toBe("card_not_in_hand");
  });

  it("opening Swap Hands: the first player names a colour and a player to swap with", () => {
    const s = E.create(cfg({ specialWild: "swap" }), 3, testCtx(1));
    s.dealer = 0;
    const others = deckFor(s.config).filter((c) => c !== "WS-1");
    dealRound(s, [...others.slice(0, 108 - 21), "WS-1", ...others.slice(108 - 21)], testCtx(2), []);
    expect(s.phase).toBe("color");
    expect(s.openingSwap).toBe(true);
    expect(refused(s, 1, { type: "color", color: "R" })).toBe("invalid_target");
    const before = [...s.hands[2]!];
    const r = act(s, 1, { type: "color", color: "R", target: 2 }).state;
    expect(r.hands[1]).toEqual(before);
    expect(r.turn).toBe(1);
    expect(r.phase).toBe("play");
  });
});

describe("Erti authority", () => {
  const s = rig({ hands: [["R1-1", "B9-1"], ["R2-1"], ["Y1-1"]], top: "R8-1" });
  it("refuses moves out of turn, cards not held and cards that do not match", () => {
    expect(refused(s, 1, { type: "play", card: "R2-1" })).toBe("not_your_turn");
    expect(refused(s, 0, { type: "play", card: "R2-1" })).toBe("card_not_in_hand");
    expect(refused(s, 0, { type: "play", card: "B9-1" })).toBe("card_does_not_match");
    expect(refused(s, 0, { type: "keep" })).toBe("wrong_phase");
    expect(refused(s, 0, { type: "challenge" })).toBe("wrong_phase");
    expect(refused(s, 5, { type: "draw" })).toBe("not_your_turn");
    expect(refused(s, -1, { type: "draw" })).toBe("not_your_turn");
  });

  it("never mutates the state it was given", () => {
    const before = JSON.stringify(s);
    E.apply(s, 0, { type: "play", card: "R1-1" }, testCtx());
    expect(JSON.stringify(s)).toBe(before);
  });

  it("views hide other hands and the deck; the board's rulebook matches the server's", () => {
    const v = E.view(s, 1);
    expect(v.you?.hand).toEqual(["R2-1"]);
    expect(JSON.stringify(v)).not.toContain("B9-1");
    expect(JSON.stringify(E.view(s, null))).not.toContain("R2-1");
    expect(v.handCounts).toEqual([2, 1, 1]);
    const t = tableFromView(E.view(s, 0))!;
    expect(legalFor(t, 0)).toEqual(E.legalActions(s, 0));
    expect(tableFromView(E.view(s, null))).toBeNull();
  });

  it("the timeout action is always legal", () => {
    let st = s;
    for (const phaseCase of ["play", "drawn", "respond", "color"] as const) {
      if (phaseCase === "drawn") st = act(rig({ hands: [["B9-1"], ["G1-1"]], top: "R8-1", deck: ["R3-1"] }), 0, { type: "draw" }).state;
      if (phaseCase === "respond") st = act(rig({ hands: [["W4-1", "B1-1"], ["G1-1"]], top: "R8-1" }), 0, { type: "play", card: "W4-1", color: "B" }).state;
      if (phaseCase === "color") {
        st = rig({ hands: [["B9-1"], ["G1-1"]], top: "W-1" });
        st.phase = "color";
        st.color = null;
      }
      const seat = E.actors(st)[0]!;
      const a = E.timeoutAction(st, seat, testCtx());
      expect(E.apply(st, seat, a, testCtx()).ok, `${phaseCase}: ${JSON.stringify(a)}`).toBe(true);
    }
  });
});

describe("Erti full games with bots", () => {
  const setups: Array<[string, Partial<UnoConfig>, number[]]> = [
    ["classic", { target: 200 }, [2, 3, 4, 7, 10]],
    ["teams", { mode: "teams", target: 200 }, [4]],
    ["elimination", { mode: "elimination", target: 100 }, [2, 3, 5]],
    ["newer wilds", { target: 200, specialWild: "swap", customWild: "allDraw2" }, [3, 6]],
    ["shuffle hands", { target: 100, specialWild: "shuffle", customWild: "draw3", customCount: 2 }, [4]],
  ];
  for (const [name, config, sizes] of setups) {
    for (const players of sizes) {
      it(`${name}, ${players} players: every bot move is legal and the game finishes`, () => {
        for (const seed of [1, 2, 3]) {
          const r = simulate(E, cfg(config), players, seed, { difficulty: ["easy", "medium", "hard"], onStep: (st) => conserve(st) });
          expect(r.finished).toBe(true);
          const out = E.outcome(r.state);
          expect(Math.min(...out.placements)).toBe(1);
        }
      }, 60_000);
    }
  }
});
