import { describe, expect, it } from "vitest";
import { DECK_52 } from "../../core/cards";
import { simulate, testCtx } from "../../testing";
import {
  bestCapture,
  comboKey,
  jackTakes,
  layTable,
  optionsFor,
  phurtiActionSchema,
  phurtiConfigSchema,
  phurtiEngine,
  resolvePlay,
  scoreDeal,
  sumCombinations,
  type PhurtiAction,
  type PhurtiState,
} from "./index";

const cfg = (o: Record<string, unknown> = {}) => phurtiConfigSchema.parse(o);
const E = phurtiEngine;

function fresh(players = 2, seed = 1, o: Record<string, unknown> = {}): PhurtiState {
  return E.create(cfg(o), players, testCtx(seed));
}

/** A hand-built mid-deal state: seat 0 to act, given hands and table, the rest of the pack in the deck. */
function rig(hands: string[][], table: string[], o: { deck?: string[]; players?: number; scores?: number[]; target?: 11 | 21 } = {}): PhurtiState {
  const players = o.players ?? hands.length;
  const s = fresh(players, 3, o.target ? { targetPoints: o.target } : {});
  const used = new Set([...hands.flat(), ...table]);
  s.hands = hands.map((h) => [...h]);
  s.table = [...table];
  s.deck = o.deck ?? DECK_52.filter((c) => !used.has(c));
  s.piles = [[], []];
  s.toAct = 0;
  s.dealer = players - 1;
  s.lastCapture = null;
  if (o.scores) s.scores = [...o.scores];
  return s;
}

function play(s: PhurtiState, seat: number, action: Omit<PhurtiAction, "type">) {
  return E.apply(s, seat, { type: "play", ...action } as PhurtiAction, testCtx(9));
}

function ok(s: PhurtiState, seat: number, action: Omit<PhurtiAction, "type">): PhurtiState {
  const r = play(s, seat, action);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}

describe("Phurti setup", () => {
  it("uses a standard 52-card deck without jokers", () => {
    expect(DECK_52).toHaveLength(52);
    expect(new Set(DECK_52).size).toBe(52);
    expect(DECK_52.some((c) => c.startsWith("X"))).toBe(false);
    expect(phurtiActionSchema.safeParse({ type: "play", card: "X1" }).success).toBe(false);
  });

  it("deals 4 cards to each player and 4 to the table (2 and 4 players)", () => {
    for (const players of [2, 4]) {
      const s = fresh(players, 5);
      expect(s.hands.map((h) => h.length)).toEqual(Array(players).fill(4));
      expect(s.table).toHaveLength(4);
      expect(s.deck).toHaveLength(52 - 4 - 4 * players);
      const all = [...s.hands.flat(), ...s.table, ...s.deck];
      expect(new Set(all).size).toBe(52);
    }
  });

  it("rejects three players and sets teams only for four", () => {
    expect(() => fresh(3)).toThrow();
    expect(E.teams!(cfg(), 2)).toBeNull();
    expect(E.teams!(cfg(), 4)).toEqual([0, 1, 0, 1]);
    expect(fresh(4).sideOf).toEqual([0, 1, 0, 1]);
  });

  it("never starts with a jack on the table (jacks are returned and replaced)", () => {
    for (let seed = 1; seed <= 300; seed++) {
      const s = fresh(seed % 2 ? 2 : 4, seed);
      expect(s.table.some((c) => c[0] === "J")).toBe(false);
      expect(new Set([...s.hands.flat(), ...s.table, ...s.deck]).size).toBe(52);
    }
    // A deck whose top cards are jacks: every jack goes back into the deck and is replaced.
    const deck = [...DECK_52.filter((c) => c[0] !== "J"), "JS", "JH", "JD", "JC"];
    const laid = layTable(deck, testCtx(4).rng);
    expect(laid.table).toHaveLength(4);
    expect(laid.table.some((c) => c[0] === "J")).toBe(false);
    expect(laid.returned).toBeGreaterThanOrEqual(1);
    expect(laid.deck).toHaveLength(48);
    expect(laid.deck.filter((c) => c[0] === "J")).toHaveLength(4);
  });

  it("starts with the player after the dealer and rotates the dealer every deal", () => {
    const s = fresh(2, 7);
    expect(s.toAct).toBe((s.dealer + 1) % 2);
    const s4 = fresh(4, 7);
    expect(s4.toAct).toBe((s4.dealer + 1) % 4);
  });
});

describe("Phurti captures", () => {
  it("a number card takes a single card or a combination making 11", () => {
    expect(resolvePlay(["7H", "KD"], "4S", [["7H"]])).toMatchObject({ ok: true, kind: "sum" });
    expect(resolvePlay(["5H", "2D"], "4S", [["5H", "2D"]])).toMatchObject({ ok: true, kind: "sum" });
    expect(resolvePlay(["AH"], "TS", [["AH"]])).toMatchObject({ ok: true }); // ace = 1
    expect(resolvePlay(["TH"], "AS", [["TH"]])).toMatchObject({ ok: true });
  });

  it("takes several independent combinations in one turn (3 takes 8 and 6+2)", () => {
    let s = rig([["3S", "9C"], ["4D"]], ["8H", "6D", "2H", "KC"]);
    s = ok(s, 0, { card: "3S", captures: [["8H"], ["6D", "2H"]] });
    expect(s.table).toEqual(["KC"]);
    expect(s.piles[0]!.sort()).toEqual(["2H", "3S", "6D", "8H"].sort());
    expect(s.lastCapture).toEqual({ seat: 0, side: 0 });
    // The legal options list the full capture as one choice.
    const opts = optionsFor(["8H", "6D", "2H", "KC"], "3S");
    expect(opts.some((a) => a.captures?.flat().length === 3)).toBe(true);
    expect(opts.some((a) => !a.captures)).toBe(true);
  });

  it("a queen takes exactly one queen and a king exactly one king", () => {
    let s = rig([["QS", "KS"], ["4D"]], ["QH", "QD", "KH", "5C"]);
    s = ok(s, 0, { card: "QS", captures: [["QH"]] });
    expect(s.table.sort()).toEqual(["5C", "KH", "QD"].sort());
    expect(s.piles[0]!.sort()).toEqual(["QH", "QS"]);
    expect(resolvePlay(["QH", "QD"], "QS", [["QH", "QD"]])).toEqual({ ok: false, error: "face_takes_one" });
    expect(resolvePlay(["QH", "QD"], "QS", [["QH"], ["QD"]])).toEqual({ ok: false, error: "face_takes_one" });
    expect(resolvePlay(["KH"], "KS", [["KH"]])).toMatchObject({ ok: true, kind: "pair" });
  });

  it("a jack (phurti) takes numbers, aces and jacks, and queens and kings only in pairs", () => {
    // One king and one queen: neither is a pair, so both stay; the jack takes the rest.
    let s = rig([["JS", "4C"], ["4D"]], ["JH", "AC", "9D", "KH", "QC"]);
    expect(jackTakes(["JH", "AC", "9D", "KH", "QC"]).sort()).toEqual(["9D", "AC", "JH"].sort());
    s = ok(s, 0, { card: "JS" });
    expect(s.table.sort()).toEqual(["KH", "QC"]);
    expect(s.piles[0]!.sort()).toEqual(["9D", "AC", "JH", "JS"].sort());
    expect(s.lastPlay?.kind).toBe("sweep");
  });

  it.each([
    [["QH", "QD"], ["QH", "QD"], []],
    [["QH", "QD", "QC"], ["QH", "QD"], ["QC"]],
    [["QH", "QD", "QC", "QS"], ["QH", "QD", "QC", "QS"], []],
    [["KH", "KD"], ["KH", "KD"], []],
    [["KH", "KD", "KC"], ["KH", "KD"], ["KC"]],
    [["KH", "KD", "KC", "KS"], ["KH", "KD", "KC", "KS"], []],
  ])("a jack facing %j takes the largest even number of them", (table, taken, left) => {
    expect(jackTakes(table)).toEqual(taken);
    let s = rig([["JS", "4C"], ["4D"]], table);
    s = ok(s, 0, { card: "JS" });
    expect(s.table).toEqual(left);
    expect(s.piles[0]!.sort()).toEqual([...taken, "JS"].sort());
  });

  it("queens and kings are paired separately, with the numbers taken as before", () => {
    // 3 queens + 2 kings + numbers: 2 queens, both kings and every number; one queen stays.
    const table = ["QH", "5S", "QD", "KH", "QC", "AC", "KD"];
    expect(jackTakes(table)).toEqual(["QH", "5S", "QD", "KH", "AC", "KD"]);
    let s = rig([["JS", "4C"], ["4D"]], table);
    s = ok(s, 0, { card: "JS" });
    expect(s.table).toEqual(["QC"]);
    // 1 queen + 3 kings: the queen stays and one king stays.
    expect(jackTakes(["QS", "KH", "KD", "KC", "7H"])).toEqual(["KH", "KD", "7H"]);
  });

  it("a jack on the table is always taken by another jack", () => {
    let odd = rig([["JS", "4C"], ["4D"]], ["JH", "5S", "KH"]);
    odd = ok(odd, 0, { card: "JS" });
    expect(odd.piles[0]).toEqual(expect.arrayContaining(["JH", "JS", "5S"]));
    expect(odd.table).toEqual(["KH"]);
    let pair = rig([["JS", "4C"], ["4D"]], ["JH", "KH", "KS"]);
    pair = ok(pair, 0, { card: "JS" });
    expect(pair.table).toEqual([]);
    expect(pair.piles[0]!.sort()).toEqual(["JH", "JS", "KH", "KS"].sort());
  });

  it("a jack with nothing it may take stays on the table", () => {
    // A single king: no pair, the jack has nothing to take.
    let s = rig([["JS", "4C"], ["4D"]], ["KH"]);
    s = ok(s, 0, { card: "JS" });
    expect(s.table.sort()).toEqual(["JS", "KH"].sort());
    expect(s.lastCapture).toBeNull();
    // One king and one queen: still no pair of either, so the jack stays.
    let mixed = rig([["JS", "4C"], ["4D"]], ["KH", "QC"]);
    mixed = ok(mixed, 0, { card: "JS" });
    expect(mixed.table).toEqual(["KH", "QC", "JS"]);
    expect(mixed.lastCapture).toBeNull();
    // An empty table.
    expect(jackTakes([])).toEqual([]);
    expect(play(rig([["JS"], ["4D"]], ["5H"]), 0, { card: "JS", captures: [["5H"]] })).toEqual({ ok: false, error: "jack_takes_all" });
  });

  it("allows not capturing: the card stays face up on the table", () => {
    let s = rig([["4S", "9C"], ["4D"]], ["7H"]);
    s = ok(s, 0, { card: "4S" });
    expect(s.table.sort()).toEqual(["4S", "7H"]);
    expect(s.piles[0]).toEqual([]);
    s = rig([["4S", "9C"], ["4D"]], ["7H"]);
    expect(ok(s, 0, { card: "4S", captures: [] }).table).toHaveLength(2);
  });

  it("rejects invalid captures", () => {
    const s = rig([["3S", "QS", "9C"], ["4D"]], ["8H", "6D", "2H", "5C", "KH", "JD"]);
    expect(play(s, 0, { card: "3S", captures: [["6D"]] })).toEqual({ ok: false, error: "capture_wrong_sum" });
    expect(play(s, 0, { card: "3S", captures: [["8H"], ["8H"]] })).toEqual({ ok: false, error: "capture_overlap" });
    expect(play(s, 0, { card: "3S", captures: [["6D", "2H"], ["2H", "6D"]] })).toEqual({ ok: false, error: "capture_overlap" });
    expect(play(s, 0, { card: "3S", captures: [["8D"]] })).toEqual({ ok: false, error: "capture_not_on_table" });
    expect(play(s, 0, { card: "9C", captures: [["JD"]] })).toEqual({ ok: false, error: "capture_face_card" });
    expect(play(s, 0, { card: "QS", captures: [["KH"]] })).toEqual({ ok: false, error: "face_takes_same_rank" });
    expect(play(s, 0, { card: "QS", captures: [["5C"]] })).toEqual({ ok: false, error: "face_takes_same_rank" });
    expect(play(s, 0, { card: "3S", captures: [[]] })).toEqual({ ok: false, error: "capture_empty_group" });
    expect(play(s, 0, { card: "AH" })).toEqual({ ok: false, error: "card_not_in_hand" });
    expect(play(s, 1, { card: "4D" })).toEqual({ ok: false, error: "not_your_turn" });
    // One invalid group spoils the whole capture.
    expect(play(s, 0, { card: "3S", captures: [["8H"], ["6D"]] })).toEqual({ ok: false, error: "capture_wrong_sum" });
  });

  it("face cards never count in an 11 sum", () => {
    expect(sumCombinations(["KH", "QD", "JC", "AS"], 1)).toEqual([["AS"]]);
    expect(sumCombinations(["5H", "3D", "2C", "8S"], 8).map((g) => g.sort().join(","))).toEqual(expect.arrayContaining(["8S", "3D,5H"]));
  });

  it("every legal option is accepted by apply", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const s = fresh(2, seed);
      for (const a of E.legalActions(s, s.toAct)) expect(E.apply(s, s.toAct, a, testCtx()).ok).toBe(true);
    }
  });
});

describe("Phurti identical combinations and the Best capture", () => {
  const nines = (n: number) => ["9S", "9H", "9D"].slice(0, n);

  it.each([3, 2])("a 2 facing %i nines takes exactly one nine (Best and legal options)", (n) => {
    const table = [...nines(n), "5C"];
    const best = bestCapture(table, "2D")!;
    expect(best).toHaveLength(1);
    expect(best.flat()).toHaveLength(1);
    expect(best[0]![0]![0]).toBe("9");
    // No legal option over-collects.
    for (const a of optionsFor(table, "2D")) expect((a.captures ?? []).flat().length).toBeLessThanOrEqual(1);
    // Applied: one nine leaves, the others and the 5 stay in place.
    let s = rig([["2D", "4C"], ["4D"]], table);
    s = ok(s, 0, { card: "2D", captures: best });
    expect(s.table).toEqual(table.filter((c) => c !== best[0]![0]));
    expect(s.table.filter((c) => c[0] === "9")).toHaveLength(n - 1);
    expect(s.piles[0]!.sort()).toEqual(["2D", best[0]![0]!].sort());
  });

  it("a 2 facing one nine takes it", () => {
    expect(bestCapture(["9S", "5C"], "2D")).toEqual([["9S"]]);
    const s = ok(rig([["2D", "4C"], ["4D"]], ["9S", "5C"]), 0, { card: "2D", captures: [["9S"]] });
    expect(s.table).toEqual(["5C"]);
  });

  it("the server rejects several identical combinations sent at once", () => {
    const s = rig([["2D", "4C"], ["4D"]], ["9S", "9H", "9D", "5C"]);
    expect(play(s, 0, { card: "2D", captures: [["9S"], ["9H"]] })).toEqual({ ok: false, error: "capture_duplicate_combination" });
    expect(play(s, 0, { card: "2D", captures: [["9S"], ["9H"], ["9D"]] })).toEqual({ ok: false, error: "capture_duplicate_combination" });
    // Same ranks in a different order and suit are still the same combination: 4 + 7 = 4 + 3 + 4.
    expect(resolvePlay(["4S", "3H", "4D", "3C"], "4H", [["4S", "3H"], ["3C", "4D"]])).toEqual({ ok: false, error: "capture_duplicate_combination" });
    expect(resolvePlay(["4S", "3H", "4D", "3C"], "4H", [["4S", "3H"]])).toMatchObject({ ok: true, kind: "sum" });
  });

  it("different combinations may still be taken together by hand (3 takes 8 and 6+2)", () => {
    expect(resolvePlay(["8H", "6D", "2H"], "3S", [["8H"], ["6D", "2H"]])).toMatchObject({ ok: true });
  });

  it("Best takes exactly one combination, never several merged", () => {
    // 3 needs 8: a lone 8 (two of them) or 6+2. Best is ONE of these, the largest: 6+2.
    const best = bestCapture(["8H", "8C", "6D", "2H", "KC"], "3S")!;
    expect(best).toEqual([["6D", "2H"]]);
    // 2 needs 9: a 9 (two of them) or 5+4 → one combination only, 5+4 (most cards).
    const table = ["9S", "9C", "5H", "4D", "KH"];
    const two = bestCapture(table, "2D")!;
    expect(two).toHaveLength(1);
    expect(two[0]!.sort()).toEqual(["4D", "5H"]);
    expect(resolvePlay(table, "2D", two)).toMatchObject({ ok: true });
    const s = ok(rig([["2D", "4C"], ["6C"]], table), 0, { card: "2D", captures: two });
    expect(s.table).toEqual(["9S", "9C", "KH"]);
  });

  it("Best breaks ties deterministically, preferring scoring cards", () => {
    // Two lone nines: the club (scoring suit) wins, whatever the table order.
    expect(bestCapture(["9S", "9C", "KH"], "2D")).toEqual([["9C"]]);
    expect(bestCapture(["9C", "9S", "KH"], "2D")).toEqual([["9C"]]);
    // 10♦ beats a plain ten for an ace.
    expect(bestCapture(["TS", "TD", "TH"], "AC")).toEqual([["TD"]]);
    // Equal size and value: card order decides, the same on every call.
    expect(bestCapture(["9S", "9H", "9D"], "2C")).toEqual(bestCapture(["9D", "9H", "9S"], "2C"));
  });

  it("repeated Best never duplicates or over-collects", () => {
    const table = ["9S", "9H", "9D", "5C"];
    const first = bestCapture(table, "2D");
    for (let i = 0; i < 5; i++) expect(bestCapture(table, "2D")).toEqual(first);
    const groups = first!.flat();
    expect(new Set(groups).size).toBe(groups.length);
    // Sending the same play twice: the second is refused (the card has left the hand).
    const s = rig([["2D", "4C"], ["4D"]], table);
    const after = ok(s, 0, { card: "2D", captures: first! });
    expect(play(after, 0, { card: "2D", captures: first! })).toMatchObject({ ok: false });
  });

  it("the jack still sweeps every identical card (phurti rules unchanged)", () => {
    const table = ["9S", "9H", "9D", "5C"];
    expect(bestCapture(table, "JS")).toBeNull();
    let s = rig([["JS", "4C"], ["4D"]], table);
    s = ok(s, 0, { card: "JS" });
    expect(s.table).toEqual([]);
    expect(s.piles[0]!.sort()).toEqual(["5C", "9D", "9H", "9S", "JS"].sort());
    expect(s.lastPlay?.kind).toBe("sweep");
  });

  it("no capture, an empty table and a table of only face cards leave the card on the table", () => {
    expect(bestCapture(["5C", "3H"], "2D")).toBeNull();
    expect(bestCapture([], "2D")).toBeNull();
    expect(bestCapture(["KH", "QD"], "2D")).toBeNull();
    expect(bestCapture(["KH", "QD"], "QS")).toEqual([["QD"]]);
    expect(bestCapture(["QH", "QD"], "QS")).toHaveLength(1);
    const s = ok(rig([["2D", "4C"], ["4D"]], ["KH", "QD"]), 0, { card: "2D" });
    expect(s.table).toEqual(["KH", "QD", "2D"]);
    expect(s.lastCapture).toBeNull();
  });

  it("the next player sees the remaining cards and can take another identical card", () => {
    let s = rig([["2D", "4C"], ["2H", "4D"]], ["9S", "9H", "9D", "5C"]);
    s = ok(s, 0, { card: "2D", captures: bestCapture(s.table, "2D")! });
    const v = E.view(s, 1);
    expect(v.toAct).toBe(1);
    expect(v.table).toEqual(s.table);
    expect(v.table.filter((c) => c[0] === "9")).toHaveLength(2);
    // Every seat (and a spectator) sees the same table.
    expect(E.view(s, 0).table).toEqual(v.table);
    expect(E.view(s, null).table).toEqual(v.table);
    const second = bestCapture(v.table, "2H")!;
    expect(second.flat()).toHaveLength(1);
    s = ok(s, 1, { card: "2H", captures: second });
    expect(s.table.filter((c) => c[0] === "9")).toHaveLength(1);
    expect(s.table).toContain("5C");
  });

  it("random tables: every Best capture is one legal combination", () => {
    for (let seed = 1; seed <= 200; seed++) {
      const s = fresh(2, seed);
      for (const card of s.hands[s.toAct]!) {
        const best = bestCapture(s.table, card);
        if (!best) continue;
        expect(resolvePlay(s.table, card, best)).toMatchObject({ ok: true });
        expect(best).toHaveLength(1);
      }
      for (const a of E.legalActions(s, s.toAct)) {
        const g = a.captures ?? [];
        expect(new Set(g.map(comboKey)).size).toBe(g.length);
      }
    }
  });
});

describe("Phurti deals and the last capture", () => {
  it("deals 4 more to each player when all hands are empty, with no new table cards", () => {
    let s = rig([["4S"], ["KD"]], ["7H", "9C"]);
    s.deck = s.deck.slice(0, 20);
    s = ok(s, 0, { card: "4S", captures: [["7H"]] });
    s = ok(s, 1, { card: "KD" });
    expect(s.hands.map((h) => h.length)).toEqual([4, 4]);
    expect(s.table.sort()).toEqual(["9C", "KD"]);
    expect(s.deck).toHaveLength(12);
    expect(s.deal).toBe(1);
  });

  it("gives the remaining table cards (kings and queens too) to the last capturer", () => {
    let s = rig([["4S", "2D"], ["KD", "QH"]], ["7H", "9C"], { deck: [] });
    s = ok(s, 0, { card: "4S", captures: [["7H"]] });
    s = ok(s, 1, { card: "KD" });
    s = ok(s, 0, { card: "2D", captures: [["9C"]] });
    const r = E.apply(s, 1, { type: "play", card: "QH" }, testCtx());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const deal = r.state.lastDeal!;
    expect(deal.remainder.side).toBe(0);
    expect(deal.remainder.cards.sort()).toEqual(["KD", "QH"]);
    expect(deal.cards).toEqual([6, 0]);
    expect(r.events.some((e) => e.type === "remainder")).toBe(true);
    // A new deal has started with the next dealer.
    expect(r.state.deal).toBe(2);
    expect(r.state.dealer).toBe((s.dealer + 1) % 2);
    expect(r.state.table).toHaveLength(4);
  });

  it("leaves the table unclaimed when nobody captured in the deal", () => {
    let s = rig([["4S"], ["KD"]], ["5H"], { deck: [] });
    s = ok(s, 0, { card: "4S" });
    s = ok(s, 1, { card: "KD" });
    expect(s.lastDeal!.remainder).toEqual({ side: null, cards: ["5H", "4S", "KD"] });
    expect(s.lastDeal!.cards).toEqual([0, 0]);
  });
});

describe("Phurti scoring", () => {
  const split = (n: number) => [DECK_52.slice(0, n), DECK_52.slice(n)];

  it("most cards gives 2 points only from 27 cards; 26–26 gives nobody", () => {
    const pack = DECK_52.filter((c) => c !== "TD" && c !== "2C" && c[1] !== "C");
    const clubs = DECK_52.filter((c) => c[1] === "C" && c !== "2C");
    // 27 v 25 (6 clubs each, specials split)
    const a = [...pack.slice(0, 20), ...clubs.slice(0, 6), "TD"];
    const b = [...pack.slice(20), ...clubs.slice(6), "2C"];
    expect(a).toHaveLength(27);
    expect(b).toHaveLength(25);
    const r = scoreDeal([a, b]);
    expect(r.points.cards).toEqual([2, 0]);
    const [x, y] = split(26);
    expect(scoreDeal([x!, y!]).points.cards).toEqual([0, 0]);
  });

  it("most clubs gives 1 point only from 7 clubs", () => {
    const clubs = DECK_52.filter((c) => c[1] === "C");
    const rest = DECK_52.filter((c) => c[1] !== "C");
    expect(scoreDeal([[...clubs.slice(0, 7)], [...clubs.slice(7), ...rest]]).points.clubs).toEqual([1, 0]);
    expect(scoreDeal([[...clubs.slice(0, 6)], [...clubs.slice(6)]]).points.clubs).toEqual([0, 1]);
    // 6 v 6 with one club unclaimed: nobody
    expect(scoreDeal([[...clubs.slice(0, 6)], [...clubs.slice(6, 12)]]).points.clubs).toEqual([0, 0]);
  });

  it("10♦ and 2♣ give 1 point each; a deal is worth at most 5", () => {
    const r = scoreDeal([["TD"], ["2C"]]);
    expect(r.points.tenDiamonds).toEqual([1, 0]);
    expect(r.points.twoClubs).toEqual([0, 1]);
    expect(r.tenDiamonds).toBe(0);
    expect(r.twoClubs).toBe(1);
    const all = scoreDeal([[...DECK_52], []]);
    expect(all.total).toEqual([5, 0]);
  });

  it("scores by team with four players", () => {
    let s = rig([["4S"], ["KD"], ["2D"], ["QH"]], ["7H", "9C", "TD"], { deck: [] });
    s = ok(s, 0, { card: "4S", captures: [["7H"]] });
    s = ok(s, 1, { card: "KD" });
    s = ok(s, 2, { card: "2D", captures: [["9C"]] });
    s = ok(s, 3, { card: "QH" });
    // Team 0 (seats 0 and 2) made the last capture and takes TD, KD, QH.
    expect(s.lastDeal!.cards).toEqual([7, 0]);
    expect(s.lastDeal!.points.tenDiamonds).toEqual([1, 0]);
    expect(s.scores).toEqual([1, 0]);
    expect(E.outcome(s).scores).toEqual([1, 0, 1, 0]);
  });
});

describe("Phurti match end", () => {
  /** Ends the deal at once with seat 0 holding the capture that takes 10♦ and 2♣. */
  function endingDeal(scores: number[], target: 11 | 21 = 11) {
    let s = rig([["9S"], ["KD"]], ["TD", "2C", "AH"], { deck: [], scores, target });
    s = ok(s, 0, { card: "9S", captures: [["2C"]] });
    return ok(s, 1, { card: "KD" }); // seat 0 takes TD, AH, KD as the last capturer: +2
  }

  it("ends at 11 points", () => {
    const s = endingDeal([9, 3]);
    expect(s.scores).toEqual([11, 3]);
    expect(E.isOver(s)).toBe(true);
    expect(E.outcome(s).placements).toEqual([1, 2]);
    expect(E.actors(s)).toEqual([]);
  });

  it("does not end at 11 when the target is 21", () => {
    const s = endingDeal([9, 3], 21);
    expect(E.isOver(s)).toBe(false);
    const done = endingDeal([19, 3], 21);
    expect(E.isOver(done)).toBe(true);
  });

  it("a tie at or over the target plays another deal", () => {
    const s = endingDeal([10, 12]);
    expect(s.scores).toEqual([12, 12]);
    expect(E.isOver(s)).toBe(false);
    expect(s.deal).toBe(2);
  });
});

describe("Phurti privacy", () => {
  it("never shows other hands or the deck order", () => {
    for (const players of [2, 4]) {
      const s = fresh(players, 11);
      for (const seat of [null, ...Array.from({ length: players }, (_, i) => i)]) {
        const v = E.view(s, seat);
        const json = JSON.stringify(v);
        for (let o = 0; o < players; o++) if (o !== seat) for (const c of s.hands[o]!) expect(json).not.toContain(`"${c}"`);
        for (const c of s.deck) expect(json).not.toContain(`"${c}"`);
        expect(v.deckCount).toBe(s.deck.length);
      }
      expect(E.view(s, null).you).toBeNull();
    }
  });

  it("public events carry no hidden cards", () => {
    let s = fresh(2, 12);
    for (let i = 0; i < 30 && !E.isOver(s); i++) {
      const seat = s.toAct;
      const a = E.bot({ view: E.view(s, seat), legal: E.legalActions(s, seat), seat, difficulty: "hard", rng: testCtx(i).rng });
      const r = E.apply(s, seat, a, testCtx(i));
      if (!r.ok) throw new Error(r.error);
      const json = JSON.stringify(r.events);
      for (const h of r.state.hands) for (const c of h) expect(json).not.toContain(`"${c}"`);
      for (const c of r.state.deck) expect(json).not.toContain(`"${c}"`);
      s = r.state;
    }
  });
});

describe("Phurti bots", () => {
  it.each([2, 4])("bots finish whole matches with %i players at every difficulty", (players) => {
    for (const difficulty of ["easy", "medium", "hard"] as const) {
      for (const seed of [1, 2]) {
        const r = simulate(E, cfg(), players, seed, { difficulty });
        expect(r.finished).toBe(true);
        expect(Math.max(...r.state.scores)).toBeGreaterThanOrEqual(11);
        expect(r.state.scores[0]).not.toBe(r.state.scores[1]);
      }
    }
  });

  it("keeps all 52 cards accounted for during a match", () => {
    simulate(E, cfg(), 2, 4, {
      difficulty: ["hard", "easy"],
      onStep: (s) => {
        if (s.phase === "over") return;
        const all = [...s.hands.flat(), ...s.table, ...s.deck, ...s.piles.flat()];
        expect(all).toHaveLength(52);
        expect(new Set(all).size).toBe(52);
      },
    });
  });

  it("hard bots beat easy bots more often than not", () => {
    let hardWins = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const r = simulate(E, cfg(), 2, seed, { difficulty: ["hard", "easy"] });
      if (r.state.scores[0]! > r.state.scores[1]!) hardWins++;
    }
    expect(hardWins).toBeGreaterThan(12);
  });

  it("the timeout action is legal", () => {
    const s = fresh(2, 21);
    const a = E.timeoutAction(s, s.toAct, testCtx());
    expect(E.apply(s, s.toAct, a, testCtx()).ok).toBe(true);
  });
});
