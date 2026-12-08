import { describe, expect, it } from "vitest";
import { DECK_36_JOKERS, isJoker } from "../../core/cards";
import { simulate, testCtx } from "../../testing";
import { answerOffer, canOffer, freshDoubling, makeOffer, maxMultiplier, nextMultiplier } from "./doubling";
import { japaneseJokerConfigSchema, japaneseJokerEngine, japaneseTrickWinner, roundPoints, type JapaneseJokerAction, type JapaneseJokerState } from "./index";

const cfg = (o: Record<string, unknown> = {}) => japaneseJokerConfigSchema.parse(o);
const E = japaneseJokerEngine;

function started(seed = 1, o: Record<string, unknown> = {}): JapaneseJokerState {
  const s = E.create(cfg(o), 2, testCtx(seed));
  const r = E.apply(s, s.toAct, { type: "trump", suit: "H" }, testCtx(seed));
  if (!r.ok) throw new Error(r.error);
  return r.state;
}

function act(s: JapaneseJokerState, seat: number, action: JapaneseJokerAction): JapaneseJokerState {
  const r = E.apply(s, seat, action, testCtx());
  if (!r.ok) throw new Error(r.error);
  return r.state;
}

/** A small hand-made position: both players' hands and piles, table cards already open. */
function position(hands: [string[], string[]], tables: [Array<[string | null, string | null]>, Array<[string | null, string | null]>], o: Record<string, unknown> = {}, trump: JapaneseJokerState["trump"] = "S") {
  const s = started(11, o);
  s.hands = [hands[0], hands[1]];
  s.table = tables.map((t) => t.map(([up, down]) => ({ up, down }))) as JapaneseJokerState["table"];
  s.trump = trump;
  s.toAct = 0;
  s.leader = 0;
  s.trick = [];
  s.playedThisDeal = [true, true];
  return s;
}

const p = (seat: number, card: string) => ({ seat, card, from: "hand" as const });
const jokerLed = (seat: number, card: string, suit: "S" | "H" | "D" | "C") => ({ ...p(seat, card), demand: { kind: "highest" as const, suit } });

describe("Japanese Joker deck", () => {
  it("has 36 unique cards, two jokers instead of the black sixes, 18 pairs", () => {
    expect(DECK_36_JOKERS).toHaveLength(36);
    expect(new Set(DECK_36_JOKERS).size).toBe(36);
    expect(DECK_36_JOKERS.filter(isJoker)).toHaveLength(2);
    expect(DECK_36_JOKERS).not.toContain("6S");
    expect(DECK_36_JOKERS).not.toContain("6C");
    // A pair is one trick: one card of each player. 18 cards each → 18 tricks per deal.
    const s = started(1);
    expect(s.hands[0]!.length + s.table[0]!.length * 2).toBe(18);
    expect(s.hands[1]!.length + s.table[1]!.length * 2).toBe(18);
  });
});

describe("Japanese Joker deal", () => {
  it("lets the declarer choose trump after seeing three cards", () => {
    const s = E.create(cfg(), 2, testCtx(2));
    expect(s.phase).toBe("trump");
    expect(s.toAct).toBe(1 - s.dealer);
    expect(s.hands.every((h) => h.length === 3)).toBe(true);
    expect(E.apply(s, s.dealer, { type: "trump", suit: "S" }, testCtx())).toEqual({ ok: false, error: "not_your_turn" });
    // The other cards are not shown before trump is chosen.
    expect(E.view(s, s.toAct).table).toEqual([[], []]);
    expect(E.view(s, s.toAct).you!.hand).toHaveLength(3);
  });

  it("picks the first declarer at random", () => {
    const declarers = new Set(Array.from({ length: 30 }, (_, i) => E.create(cfg(), 2, testCtx(100 + i)).toAct));
    expect(declarers).toEqual(new Set([0, 1]));
  });

  it("the declarer leads the deal; the right to declare alternates", () => {
    const s0 = E.create(cfg(), 2, testCtx(3));
    const declarer = s0.toAct;
    const s = act(s0, declarer, { type: "trump", suit: "D" });
    expect(s.trump).toBe("D");
    expect(s.toAct).toBe(declarer);
    expect(s.leader).toBe(declarer);
    // Finish the deal quickly: empty both sides except one card each.
    s.hands = [["7H"], ["8H"]];
    s.table = [[], []];
    s.toAct = declarer;
    const a = act(s, declarer, { type: "play", card: s.hands[declarer]![0]! });
    const b = act(a, 1 - declarer, { type: "play", card: a.hands[1 - declarer]![0]! });
    expect(b.round).toBe(2);
    expect(b.phase).toBe("trump");
    expect(b.toAct).toBe(1 - declarer);
  });

  it("then gives each player 8 cards in hand and 5 face-up-on-face-down piles; all 36 cards accounted for", () => {
    const s = started();
    expect(s.hands.map((h) => h.length)).toEqual([8, 8]);
    for (const t of s.table) {
      expect(t).toHaveLength(5);
      expect(t.every((p) => p.up && p.down)).toBe(true);
    }
    const all = [...s.hands.flat(), ...s.table.flat().flatMap((p) => [p.up!, p.down!])];
    expect(new Set(all).size).toBe(36);
  });

  it("supports playing without trumps (bez)", () => {
    const s = E.create(cfg(), 2, testCtx(3));
    const r = E.apply(s, s.toAct, { type: "trump", suit: "none" }, testCtx());
    expect(r.ok && r.state.trump).toBeNull();
    expect(r.ok && r.state.trumpChosen).toBe(true);
  });
});

describe("Japanese Joker table cards", () => {
  it("hides the opponent's hand and face-down cards but shows face-up table cards", () => {
    const s = started(4);
    for (const seat of [0, 1]) {
      const v = E.view(s, seat);
      const json = JSON.stringify(v);
      for (const c of s.hands[1 - seat]!) expect(json).not.toContain(`"${c}"`);
      for (const pile of s.table[seat]!) expect(json).not.toContain(`"${pile.down}"`);
      for (const pile of s.table[1 - seat]!) expect(v.table[1 - seat]!.some((t) => t.up === pile.up)).toBe(true);
    }
  });

  it("each player's first card of a deal comes from the hand — the whole first trick is played from hands", () => {
    const s = started(5);
    const leader = s.toAct;
    const follower = 1 - leader;
    const tableCard = (st: JapaneseJokerState, seat: number) => st.table[seat]!.find((pile) => pile.up && !pile.up.startsWith("X"))!.up!;
    // The leader cannot open the deal from the table.
    expect(E.apply(s, leader, { type: "play", card: tableCard(s, leader) }, testCtx())).toEqual({ ok: false, error: "first_card_from_hand" });
    const v = E.view(s, leader).you!;
    expect(v.firstFromHand).toBe(true);
    expect(v.playable.every((c) => s.hands[leader]!.includes(c))).toBe(true);
    expect(E.legalActions(s, leader).every((a) => a.type !== "play" || s.hands[leader]!.includes(a.card))).toBe(true);

    // Lead from the hand. The follower has not played yet, so their table is still closed too.
    const lead = E.legalActions(s, leader).find((a) => a.type === "play")!;
    const after = act(s, leader, lead);
    expect(E.view(after, leader).you!.firstFromHand).toBe(false);
    expect(E.view(after, follower).you!.firstFromHand).toBe(true);
    expect(E.view(after, follower).you!.playable.every((c) => after.hands[follower]!.includes(c))).toBe(true);
    for (const a of E.legalActions(after, follower)) if (a.type === "play") expect(after.hands[follower]).toContain(a.card);
    for (const pile of after.table[follower]!) {
      const r = E.apply(after, follower, { type: "play", card: pile.up!, ...(pile.up!.startsWith("X") ? { joker: { mode: "high" as const } } : {}) }, testCtx());
      expect(r).toEqual({ ok: false, error: "first_card_from_hand" });
    }
    // Even with no card of the led suit in the hand, a table card of that suit does not oblige the follower.
    const free = { ...after, trick: [] } as JapaneseJokerState;
    expect(E.view({ ...free, toAct: follower, leader: follower }, follower).you!.playable.every((c) => after.hands[follower]!.includes(c))).toBe(true);

    // Once the follower has answered from the hand, both tables are open.
    const answer = E.legalActions(after, follower).find((a) => a.type === "play")!;
    const trick2 = act(after, follower, answer);
    expect(trick2.trick).toEqual([]);
    for (const seat of [0, 1]) expect(E.view(trick2, seat).you!.firstFromHand).toBe(false);
    const next = trick2.toAct;
    const open = { ...trick2, doubling: { ...trick2.doubling, offer: null } } as JapaneseJokerState;
    expect(E.view(open, next).you!.playable).toEqual(expect.arrayContaining(trick2.table[next]!.map((pile) => pile.up!).filter((c) => !c.startsWith("X"))));
  });

  it("a new deal closes the tables again", () => {
    let s = position([["AH"], ["7H"]], [[], []], { targetPoints: 21 });
    s.won = [9, 8];
    s = act(act(s, 0, { type: "play", card: "AH" }), 1, { type: "play", card: "7H" });
    expect(s.phase).toBe("trump");
    expect(s.playedThisDeal).toEqual([false, false]);
    s = act(s, s.toAct, { type: "trump", suit: "S" });
    for (const seat of [0, 1]) expect(E.view(s, seat).you!.firstFromHand).toBe(true);
  });

  it("the covered card goes to the player's hand when its open card is played", () => {
    const s = position([["7D"], ["8D"]], [[["AH", "KC"]], [[null, null]]]);
    expect(E.view(s, 1).handCounts[0]).toBe(1);
    const r = act(s, 0, { type: "play", card: "AH" });
    expect(r.table[0]![0]).toEqual({ up: null, down: null });
    expect(r.hands[0]).toEqual(["7D", "KC"]);
    expect(r.trick[0]).toMatchObject({ seat: 0, card: "AH", from: "table" });
    // The opponent sees only one more card in the hand, never which one.
    const opp = E.view(r, 1);
    expect(opp.handCounts[0]).toBe(2);
    expect(opp.table[0]![0]).toEqual({ up: null, hasDown: false });
    expect(JSON.stringify(opp)).not.toContain('"KC"');
    expect(JSON.stringify(E.view(r, null))).not.toContain('"KC"');
    // The owner sees it and may play it next.
    expect(E.view(r, 0).you!.hand).toContain("KC");
  });

  it("ignores the legacy revealMode key: the covered card goes to the hand even with 'flip'", () => {
    expect(cfg({ revealMode: "flip" }).revealMode).toBe("flip");
    const s = position([["7D"], ["8D"]], [[["AH", "KC"]], [[null, null]]], { revealMode: "flip" });
    const r = act(s, 0, { type: "play", card: "AH" });
    expect(r.hands[0]).toContain("KC");
    expect(r.table[0]![0]).toEqual({ up: null, down: null });
  });

  it("keeps the round going until every hand and table card is played (18 tricks)", () => {
    // 1 card + 1 pile each: three tricks with the covered cards.
    let s = position([["7D"], ["8D"]], [[["AH", "KC"]], [["9H", "6D"]]]);
    s = act(s, 0, { type: "play", card: "AH" });
    s = act(s, 1, { type: "play", card: "9H" });
    expect(s.round).toBe(1);
    expect(s.hands.map((h) => h.length)).toEqual([2, 2]);
    s = act(s, 0, { type: "play", card: "KC" });
    s = act(s, 1, { type: "play", card: "8D" }); // void in clubs, no trumps: any card
    expect(s.round).toBe(1);
    s = act(s, 0, { type: "play", card: "7D" });
    s = act(s, 1, { type: "play", card: "6D" });
    expect(s.lastRound).toMatchObject({ round: 1, won: [3, 0], points: [3, 0] });
    expect(s.round).toBe(2);
  });

  it("moves the last table stack (open + covered card) into the hand automatically", () => {
    const s = position([["7D"], ["8D", "9D"]], [[["AH", "KC"], ["QH", "JC"]], [["TS", "6H"]]]);
    const r = act(s, 0, { type: "play", card: "AH" });
    // KC (under AH) and the whole last stack QH + JC go to the hand; the table is empty.
    expect(r.table[0]!.every((pile) => !pile.up && !pile.down)).toBe(true);
    expect([...r.hands[0]!].sort()).toEqual(["7D", "JC", "KC", "QH"]);
    // The opponent sees only the hand count; the covered card is never revealed.
    const opp = E.view(r, 1);
    expect(opp.handCounts[0]).toBe(4);
    expect(JSON.stringify(opp)).not.toContain('"JC"');
    expect(JSON.stringify(opp)).not.toContain('"KC"');
    expect(JSON.stringify(E.view(r, null))).not.toContain('"JC"');
    // Playing on: the owner can use the moved cards straight away; nothing is lost or duplicated.
    const t = act(r, 1, { type: "play", card: "TS" }); // void in hearts: must trump
    expect(E.view(t, t.toAct).you!.playable.length).toBeGreaterThan(0);
  });

  it("is always on — the legacy lastPileToHand key is accepted and ignored", () => {
    expect(cfg({ lastPileToHand: false }).lastPileToHand).toBe(false);
    const s = position([["7D"], ["8D"]], [[["AH", "KC"], ["QH", "JC"]], [[null, null]]], { lastPileToHand: false });
    const r = act(s, 0, { type: "play", card: "AH" });
    expect([...r.hands[0]!].sort()).toEqual(["7D", "JC", "KC", "QH"]);
  });

  it("playing from the hand leaves a table of two or more stacks alone", () => {
    const s = position([["7D"], ["8D"]], [[["AH", "KC"], ["QH", "JC"]], [[null, null]]]);
    const r = act(s, 0, { type: "play", card: "7D" });
    expect(r.table[0]).toEqual([{ up: "AH", down: "KC" }, { up: "QH", down: "JC" }]);
    expect(r.hands[0]).toEqual([]);
  });

  it("when both players are down to their last stacks (2 open + 2 covered), all four reach the hands and the deal finishes", () => {
    // Each player: one card in hand, two stacks. Playing a table card leaves one stack → it moves to the hand.
    let s = position([["7D"], ["8D"]], [[["AH", "KC"], ["QH", "JC"]], [["9H", "6D"], ["TH", "7C"]]]);
    s.won = [6, 7];
    s = act(s, 0, { type: "play", card: "AH" });
    s = act(s, 1, { type: "play", card: "9H" });
    expect(s.table.flat().every((pile) => !pile.up && !pile.down)).toBe(true);
    expect([...s.hands[0]!].sort()).toEqual(["7D", "JC", "KC", "QH"]);
    expect([...s.hands[1]!].sort()).toEqual(["6D", "7C", "8D", "TH"]);
    // Play the rest out from the hands: 4 more tricks, 18 in all, no card lost or played twice.
    const seen = new Set<string>(["AH", "9H"]);
    while (s.phase === "play" && s.round === 1) {
      const a = E.legalActions(s, s.toAct).find((x) => x.type === "play")!;
      if (a.type !== "play") throw new Error("no play");
      expect(seen.has(a.card)).toBe(false);
      seen.add(a.card);
      s = act(s, s.toAct, a);
    }
    expect(seen.size).toBe(10);
    expect(s.lastRound!.won[0]! + s.lastRound!.won[1]!).toBe(18);
  });

  it("rejects unavailable, duplicate, out-of-turn and covered cards", () => {
    const s = position([["7D", "9H"], ["8D"]], [[["AH", "KC"]], [["QS", "JS"]]]);
    expect(E.apply(s, 1, { type: "play", card: "8D" }, testCtx())).toEqual({ ok: false, error: "not_your_turn" });
    expect(E.apply(s, 0, { type: "play", card: "KC" }, testCtx())).toEqual({ ok: false, error: "card_not_available" }); // covered
    expect(E.apply(s, 0, { type: "play", card: "8D" }, testCtx())).toEqual({ ok: false, error: "card_not_available" }); // opponent's
    expect(E.apply(s, 0, { type: "play", card: "QS" }, testCtx())).toEqual({ ok: false, error: "card_not_available" }); // opponent's table
    const r = act(s, 0, { type: "play", card: "7D" });
    expect(E.apply(r, 0, { type: "play", card: "7D" }, testCtx())).toEqual({ ok: false, error: "not_your_turn" });
    expect(E.apply(r, 1, { type: "play", card: "7D" }, testCtx())).toEqual({ ok: false, error: "card_not_available" }); // played already
  });
});

describe("Japanese Joker follow rules", () => {
  it("enforces follow-suit across hand and face-up table cards, then trumping", () => {
    const s = position([["AD"], ["7C", "KS"]], [[[null, null]], [["9D", "8S"]]]);
    const r = act(s, 0, { type: "play", card: "AD" });
    expect(E.apply(r, 1, { type: "play", card: "7C" }, testCtx())).toEqual({ ok: false, error: "must_follow_rules" });
    expect(E.apply(r, 1, { type: "play", card: "KS" }, testCtx())).toEqual({ ok: false, error: "must_follow_rules" });
    expect(E.apply(r, 1, { type: "play", card: "9D" }, testCtx()).ok).toBe(true);
  });

  it("void in the led suit: must trump (or play a joker); without trumps any card", () => {
    const s = position([["AD"], ["7C", "KS", "X2"]], [[[null, null]], [[null, null]]]);
    const r = act(s, 0, { type: "play", card: "AD" });
    expect(E.view(r, 1).you!.playable.sort()).toEqual(["KS", "X2"]);
    const s2 = position([["AD"], ["7C", "KH"]], [[[null, null]], [[null, null]]]);
    expect(E.view(act(s2, 0, { type: "play", card: "AD" }), 1).you!.playable.sort()).toEqual(["7C", "KH"]);
  });

  it("a led joker demands the highest card of a named suit", () => {
    const s = position([["X1"], ["QD", "8D"]], [[[null, null]], [["AH", "6D"]]]);
    expect(E.apply(s, 0, { type: "play", card: "X1" }, testCtx())).toEqual({ ok: false, error: "demand_required" });
    expect(E.actionSchema.safeParse({ type: "play", card: "X1", demand: { kind: "card", card: "AH" } }).success).toBe(false);
    expect(E.apply(s, 0, { type: "play", card: "AH", demand: { kind: "highest", suit: "D" } } as never, testCtx())).toEqual({ ok: false, error: "card_not_available" });
    const r = act(s, 0, { type: "play", card: "X1", demand: { kind: "highest", suit: "D" } });
    expect(E.legalActions(r, 1)).toEqual([{ type: "play", card: "QD" }]);
    expect(E.apply(r, 1, { type: "play", card: "8D" }, testCtx())).toEqual({ ok: false, error: "must_follow_rules" });
    expect(act(r, 1, { type: "play", card: "QD" }).lastTrick!.winner).toBe(0);
  });

  it("the highest card of the demanded suit may sit on the table", () => {
    const s = position([["X1"], ["8D"]], [[[null, null]], [["AD", "6H"]]]);
    const r = act(s, 0, { type: "play", card: "X1", demand: { kind: "highest", suit: "D" } });
    expect(E.legalActions(r, 1)).toEqual([{ type: "play", card: "AD" }]);
  });

  it("the opponent may answer a led joker with the other joker, which wins", () => {
    const s = position([["X1"], ["QD", "X2"]], [[[null, null]], [[null, null]]]);
    const r = act(s, 0, { type: "play", card: "X1", demand: { kind: "highest", suit: "D" } });
    expect(E.view(r, 1).you!.playable.sort()).toEqual(["QD", "X2"]);
    expect(act(r, 1, { type: "play", card: "X2" }).lastTrick!.winner).toBe(1);
  });

  it("without the demanded (non-trump) suit the opponent must trump, and the trump beats the joker", () => {
    const s = position([["X1", "7H"], ["7S", "8D"]], [[[null, null]], [[null, null]]]);
    let r = act(s, 0, { type: "play", card: "X1", demand: { kind: "highest", suit: "C" } });
    expect(E.legalActions(r, 1)).toEqual([{ type: "play", card: "7S" }]);
    r = act(r, 1, { type: "play", card: "7S" });
    expect(r.lastTrick!.winner).toBe(1);
    expect(r.won[1]).toBe(1);
  });

  it("a joker demanding trumps from a player without trumps lets any card go and the joker wins", () => {
    const s = position([["X1", "7H"], ["8D", "9C"]], [[[null, null]], [[null, null]]]);
    const r = act(s, 0, { type: "play", card: "X1", demand: { kind: "highest", suit: "S" } });
    expect(E.view(r, 1).you!.playable.sort()).toEqual(["8D", "9C"]);
    expect(act(r, 1, { type: "play", card: "8D" }).lastTrick!.winner).toBe(0);
  });

  it("decides tricks: trump beats non-trump, higher same suit wins, jokers beat everything", () => {
    expect(japaneseTrickWinner([p(0, "AH"), p(1, "7S")], "S")).toBe(1);
    expect(japaneseTrickWinner([p(0, "AH"), p(1, "KH")], "S")).toBe(0);
    expect(japaneseTrickWinner([p(0, "KH"), p(1, "AH")], "S")).toBe(1);
    expect(japaneseTrickWinner([p(0, "7H"), p(1, "AD")], "S")).toBe(0);
    expect(japaneseTrickWinner([p(0, "AS"), p(1, "X2")], "S")).toBe(1);
    expect(japaneseTrickWinner([p(0, "7S"), p(1, "AS")], "S")).toBe(1);
    expect(japaneseTrickWinner([jokerLed(0, "X1", "H"), p(1, "AH")], "S")).toBe(0);
    expect(japaneseTrickWinner([jokerLed(0, "X1", "H"), p(1, "X2")], "S")).toBe(1);
    expect(japaneseTrickWinner([jokerLed(0, "X2", "H"), p(1, "X1")], null)).toBe(1); // either joker beats the other
    // A trump beats a joker that demanded a non-trump suit; not when trumps were demanded.
    expect(japaneseTrickWinner([jokerLed(0, "X1", "H"), p(1, "7S")], "S")).toBe(1);
    expect(japaneseTrickWinner([jokerLed(0, "X1", "S"), p(1, "7D")], "S")).toBe(0);
  });

  it("bez: no trump priority — only a higher card of the led suit or a joker beats", () => {
    expect(japaneseTrickWinner([p(0, "7H"), p(1, "AS")], null)).toBe(0);
    expect(japaneseTrickWinner([p(0, "7H"), p(1, "8H")], null)).toBe(1);
    expect(japaneseTrickWinner([p(0, "AH"), p(1, "X1")], null)).toBe(1);
    expect(japaneseTrickWinner([jokerLed(0, "X1", "H"), p(1, "7S")], null)).toBe(0);
    // In bez a void player may play any card (no obligation to "trump").
    const s = position([["AD"], ["7C", "KS"]], [[[null, null]], [[null, null]]], {}, null);
    expect(E.view(act(s, 0, { type: "play", card: "AD" }), 1).you!.playable.sort()).toEqual(["7C", "KS"]);
  });

  it("house option jokerLow (off by default) lets a following joker go low", () => {
    const off = position([["AH"], ["X2", "8C"]], [[[null, null]], [[null, null]]]);
    const led = act(off, 0, { type: "play", card: "AH" });
    expect(E.legalActions(led, 1)).toEqual(expect.arrayContaining([{ type: "play", card: "X2" }]));
    expect(E.apply(led, 1, { type: "play", card: "X2", joker: { mode: "low" } }, testCtx())).toEqual({ ok: false, error: "joker_low_disabled" });
    expect(act(led, 1, { type: "play", card: "X2" }).lastTrick!.winner).toBe(1);

    const on = position([["AH"], ["X2", "8C"]], [[[null, null]], [[null, null]]], { jokerLow: true });
    const led2 = act(on, 0, { type: "play", card: "AH" });
    expect(E.legalActions(led2, 1)).toEqual(
      expect.arrayContaining([
        { type: "play", card: "X2", joker: { mode: "high" } },
        { type: "play", card: "X2", joker: { mode: "low" } },
      ]),
    );
    expect(act(led2, 1, { type: "play", card: "X2", joker: { mode: "low" } }).lastTrick!.winner).toBe(0);
    expect(act(led2, 1, { type: "play", card: "X2", joker: { mode: "high" } }).lastTrick!.winner).toBe(1);
    expect(japaneseTrickWinner([jokerLed(0, "X1", "H"), { ...p(1, "X2"), joker: { mode: "low" } }], "S")).toBe(0);
  });
});

describe("Japanese Joker scoring and matches", () => {
  it("uses the defaults: target 11, jokers always high, no doubling", () => {
    expect(cfg()).toEqual({ targetPoints: 11, jokerLow: false, doubling: "off" });
    expect(japaneseJokerConfigSchema.safeParse({ targetPoints: 8 }).success).toBe(false);
    expect(japaneseJokerConfigSchema.safeParse({ doubling: "x5" }).success).toBe(false);
  });

  it("scores the trick difference (11:7 → 4, 9:9 → 0, 18:0 → 18)", () => {
    expect(roundPoints([11, 7])).toEqual([4, 0]);
    expect(roundPoints([7, 11])).toEqual([0, 4]);
    expect(roundPoints([9, 9])).toEqual([0, 0]);
    expect(roundPoints([18, 0])).toEqual([18, 0]);
    expect(roundPoints([10, 8], 3)).toEqual([6, 0]);
  });

  it("ends the match when a player reaches the target, not before", () => {
    const s = position([["AH"], ["7H"]], [[], []], { targetPoints: 3 });
    s.won = [10, 7];
    s.scores = [0, 2];
    const r = act(act(s, 0, { type: "play", card: "AH" }), 1, { type: "play", card: "7H" });
    expect(r.lastRound!.points).toEqual([4, 0]);
    expect(r.scores).toEqual([4, 2]);
    expect(r.phase).toBe("over");
    expect(E.isOver(r)).toBe(true);
    expect(E.outcome(r).placements).toEqual([1, 2]);
    expect(E.apply(r, 0, { type: "trump", suit: "S" }, testCtx())).toEqual({ ok: false, error: "match_over" });

    const t = position([["AH"], ["7H"]], [[], []], { targetPoints: 7 });
    t.won = [8, 9];
    t.scores = [5, 0];
    const u = act(act(t, 0, { type: "play", card: "AH" }), 1, { type: "play", card: "7H" });
    expect(u.lastRound!.points).toEqual([0, 0]); // 9:9 draw
    expect(u.phase).toBe("trump");
    expect(u.round).toBe(2);
  });

  it("target 1: the first decisive deal wins the match (18 tricks: the difference is always even)", () => {
    const s = position([["AH"], ["7H"]], [[], []], { targetPoints: 1 });
    s.won = [9, 8];
    const r = act(act(s, 0, { type: "play", card: "AH" }), 1, { type: "play", card: "7H" });
    expect(r.phase).toBe("over");
    expect(r.scores).toEqual([2, 0]);
  });

  it("does not allow a new deal or play before the current one is finished", () => {
    const s = started(3);
    expect(E.apply(s, s.toAct, { type: "trump", suit: "S" }, testCtx())).toEqual({ ok: false, error: "not_trump_phase" });
  });

  it("plays whole matches with bots; every deal has 18 tricks", () => {
    for (const [seed, o] of [
      [1, {}],
      [2, { jokerLow: true }],
      [3, { doubling: "x4" }],
      [4, { doubling: "x2", lastPileToHand: true }],
    ] as const) {
      const { state, finished } = simulate(E, cfg({ targetPoints: 7, ...o }), 2, seed, {
        difficulty: ["hard", "medium"],
        onStep: (st) => {
          // The last-stack rule: after any play, no table is left with exactly one stack.
          if (st.phase === "play") for (const t of st.table) expect(t.filter((pile) => pile.up || pile.down).length).not.toBe(1);
          if (st.lastRound) {
            expect(st.lastRound.won[0]! + st.lastRound.won[1]!).toBe(18);
            const m = st.lastRound.multiplier ?? 1;
            expect(st.lastRound.points[0]! + st.lastRound.points[1]!).toBe(Math.abs(st.lastRound.won[0]! - st.lastRound.won[1]!) * m);
          }
        },
      });
      expect(finished).toBe(true);
      expect(Math.max(...state.scores)).toBeGreaterThanOrEqual(7);
    }
    expect(simulate(E, cfg({ targetPoints: 3, doubling: "x3" }), 2, 9, { difficulty: "easy" }).finished).toBe(true);
  });
});

describe("Party Doubling", () => {
  it("module: steps one multiplier at a time up to the table's limit", () => {
    expect(maxMultiplier("off")).toBe(1);
    expect(maxMultiplier("x4")).toBe(4);
    let d = freshDoubling();
    expect(nextMultiplier(d, "off")).toBeNull();
    expect(nextMultiplier(d, "x2")).toBe(2);
    d = makeOffer(d, "x3", 0, 0)!;
    expect(d.offer).toEqual({ by: 0, multiplier: 2 });
    expect(canOffer(d, "x3", 1, 0)).toBe(false); // one offer at a time
    d = answerOffer(d, true);
    expect(d).toMatchObject({ multiplier: 2, offer: null });
    expect(canOffer(d, "x3", 0, 0)).toBe(false); // one offer per leading turn
    expect(canOffer(d, "x3", 0, 1)).toBe(true);
    d = answerOffer(makeOffer(d, "x3", 1, 1)!, false);
    expect(d).toMatchObject({ multiplier: 2, offer: null }); // declined: nothing else happens
    d = answerOffer(makeOffer(d, "x3", 0, 2)!, true);
    expect(d.multiplier).toBe(3);
    expect(nextMultiplier(d, "x3")).toBeNull();
    expect(makeOffer(d, "x3", 1, 3)).toBeNull();
  });

  it("is rejected when the table plays without it", () => {
    const s = position([["AH"], ["7H"]], [[], []]);
    expect(E.legalActions(s, 0).some((a) => a.type === "double")).toBe(false);
    expect(E.apply(s, 0, { type: "double" }, testCtx())).toEqual({ ok: false, error: "doubling_disabled" });
    expect(E.view(s, 0).doubling).toBeNull();
  });

  it("is offered on your own turn before leading; the opponent accepts or declines", () => {
    const s = position([["AH", "KH"], ["7H", "8H"]], [[], []], { doubling: "x2" });
    expect(E.legalActions(s, 0)).toContainEqual({ type: "double" });
    expect(E.legalActions(s, 1)).toEqual([]);
    expect(E.apply(s, 1, { type: "double" }, testCtx())).toEqual({ ok: false, error: "not_your_turn" });
    expect(E.view(s, 0).you!.canDouble).toBe(true);

    const offered = act(s, 0, { type: "double" });
    expect(E.actors(offered)).toEqual([1]);
    expect(E.view(offered, 0).toAct).toBe(1);
    expect(E.view(offered, 1).you!.mustAnswer).toBe(true);
    expect(E.view(offered, 0).you!.playable).toEqual([]);
    expect(E.legalActions(offered, 1)).toEqual([
      { type: "doubleAnswer", accept: true },
      { type: "doubleAnswer", accept: false },
    ]);
    expect(E.apply(offered, 0, { type: "play", card: "AH" }, testCtx())).toEqual({ ok: false, error: "offer_pending" });
    expect(E.apply(offered, 1, { type: "play", card: "7H" }, testCtx())).toEqual({ ok: false, error: "answer_offer_first" });
    expect(E.apply(offered, 0, { type: "doubleAnswer", accept: true }, testCtx())).toEqual({ ok: false, error: "not_your_turn" });

    const declined = act(offered, 1, { type: "doubleAnswer", accept: false });
    expect(declined.doubling).toMatchObject({ multiplier: 1, offer: null });
    expect(declined.toAct).toBe(0);
    expect(declined.scores).toEqual(s.scores); // no penalty
    expect(E.legalActions(declined, 0).some((a) => a.type === "double")).toBe(false); // once per lead

    const accepted = act(offered, 1, { type: "doubleAnswer", accept: true });
    expect(E.view(accepted, 1).doubling).toEqual({ max: 2, multiplier: 2, offer: null });
    expect(E.legalActions(accepted, 0).some((a) => a.type === "double")).toBe(false); // limit reached
    expect(E.apply(accepted, 1, { type: "doubleAnswer", accept: true }, testCtx())).toEqual({ ok: false, error: "no_offer" });

    // Not in the middle of a trick.
    const mid = act(accepted, 0, { type: "play", card: "AH" });
    expect(E.legalActions(mid, 1).some((a) => a.type === "double")).toBe(false);
    expect(E.apply(mid, 1, { type: "double" }, testCtx())).toEqual({ ok: false, error: "double_before_lead" });
  });

  it("multiplies the deal's points and resets for the next deal", () => {
    const s = position([["AH"], ["7H"]], [[], []], { doubling: "x3", targetPoints: 21 });
    s.won = [10, 7];
    let r = act(s, 0, { type: "double" });
    r = act(r, 1, { type: "doubleAnswer", accept: true });
    r = act(r, 0, { type: "play", card: "AH" });
    r = act(r, 1, { type: "play", card: "7H" });
    expect(r.lastRound).toMatchObject({ won: [11, 7], points: [8, 0], multiplier: 2 });
    expect(r.scores).toEqual([8, 0]);
    expect(r.doubling).toMatchObject({ multiplier: 1, offer: null });
  });

  it("a timed-out answer declines; a timed-out turn never offers", () => {
    const s = position([["AH"], ["7H"]], [[], []], { doubling: "x2" });
    expect(E.timeoutAction(s, 0, testCtx()).type).toBe("play");
    const offered = act(s, 0, { type: "double" });
    expect(E.timeoutAction(offered, 1, testCtx())).toEqual({ type: "doubleAnswer", accept: false });
  });

  it("accepts saved matches without doubling state", () => {
    const s = position([["AH"], ["7H"]], [[], []], { doubling: "x2" });
    delete s.doubling;
    expect(E.legalActions(s, 0)).toContainEqual({ type: "double" });
    const r = act(act(s, 0, { type: "play", card: "AH" }), 1, { type: "play", card: "7H" });
    expect(r.round).toBe(2);
  });
});
