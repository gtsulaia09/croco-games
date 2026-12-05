import { describe, expect, it } from "vitest";
import { DECK_36, suitOf } from "../../core/cards";
import type { PublicEvent } from "../../core/engine";
import { simulate, testCtx } from "../../testing";
import {
  actionError,
  beats,
  dealFrom,
  drawOrder,
  durakActionSchema,
  durakConfigSchema,
  durakEngine,
  firstAttacker,
  planCover,
  type DurakAction,
  type DurakState,
  type DurakVariant,
  type DurakView,
} from "./index";

const E = durakEngine;
const cfg = (variant: DurakVariant = "combined") => durakConfigSchema.parse({ variant });
const VARIANTS: DurakVariant[] = ["classic", "throwIn", "transfer", "combined"];

/**
 * A hand-built position: given hands and stock (stock[0] is the face-up trump card, drawn last);
 * every other card is already in the discard pile, so the 36 cards are always accounted for.
 */
function rig(o: { variant?: DurakVariant; hands: string[][]; stock?: string[]; trumpCard?: string; attacker?: number; battles?: number; dealer?: number }): DurakState {
  const players = o.hands.length;
  const s = E.create(cfg(o.variant ?? "combined"), players, testCtx(1));
  s.hands = o.hands.map((h) => [...h]);
  s.stock = [...(o.stock ?? [])];
  s.trumpCard = o.trumpCard ?? s.stock[0] ?? "AC";
  s.trump = suitOf(s.trumpCard);
  const used = new Set([...s.hands.flat(), ...s.stock]);
  s.discard = DECK_36.filter((c) => !used.has(c));
  s.attacker = o.attacker ?? 0;
  s.dealer = o.dealer ?? players - 1;
  s.battle = null;
  s.battles = o.battles ?? 1;
  s.finished = [];
  s.over = false;
  s.durak = null;
  s.draw = false;
  return s;
}

function apply(s: DurakState, seat: number, a: DurakAction) {
  return E.apply(s, seat, a, testCtx(7, 1_700_000_500_000));
}
function act(s: DurakState, seat: number, a: DurakAction): DurakState {
  const r = apply(s, seat, a);
  if (!r.ok) throw new Error(`${JSON.stringify(a)} by ${seat}: ${r.error}`);
  return r.state;
}
function actE(s: DurakState, seat: number, a: DurakAction): { state: DurakState; events: PublicEvent[] } {
  const r = apply(s, seat, a);
  if (!r.ok) throw new Error(r.error);
  return r;
}
function err(s: DurakState, seat: number, a: DurakAction): string | null {
  const r = apply(s, seat, a);
  return r.ok ? null : r.error;
}
const attack = (...cards: string[]): DurakAction => ({ type: "attack", cards });
const coverA = (...pairs: [string, string][]): DurakAction => ({ type: "cover", covers: pairs.map(([attack, card]) => ({ attack, card })) });
const throwA = (...cards: string[]): DurakAction => ({ type: "throwIn", cards });
const transferA = (...cards: string[]): DurakAction => ({ type: "transfer", cards });
const TAKE: DurakAction = { type: "take" };
const PASS: DurakAction = { type: "pass" };

function tableCards(s: DurakState): string[] {
  return (s.battle?.pairs ?? []).flatMap((p) => (p.defense ? [p.attack, p.defense] : [p.attack]));
}
/** Every one of the 36 cards is in exactly one place: hands, stock, table or discard. */
function expectConserved(s: DurakState) {
  const all = [...s.hands.flat(), ...s.stock, ...tableCards(s), ...s.discard];
  expect(all).toHaveLength(36);
  expect(new Set(all).size).toBe(36);
}

// ───────────────────────────── deck, deal, trump ─────────────────────────────

describe("Duraka deck and deal", () => {
  it("uses the 36-card pack and rejects unknown cards in actions", () => {
    expect(DECK_36).toHaveLength(36);
    for (const bad of ["2H", "5S", "X1", "ZZ", "", "6h"]) expect(durakActionSchema.safeParse({ type: "attack", cards: [bad] }).success).toBe(false);
    expect(durakActionSchema.safeParse({ type: "attack", cards: [] }).success).toBe(false);
    expect(durakActionSchema.safeParse({ type: "attack", cards: ["6H"], extra: 1 }).success).toBe(false);
  });

  it("deals one card at a time clockwise from the dealer's left and turns the next card up as trump", () => {
    const pack = [...DECK_36];
    const d = dealFrom(pack, 3, 1, 6);
    // Top of the pack is the end; seat 2 (dealer's left) gets the first card, then seat 0, then seat 1.
    expect(d.hands[2]![0]).toBe(pack[35]);
    expect(d.hands[0]![0]).toBe(pack[34]);
    expect(d.hands[1]![0]).toBe(pack[33]);
    expect(d.hands[2]![1]).toBe(pack[32]);
    expect(d.hands.map((h) => h.length)).toEqual([6, 6, 6]);
    // The 19th card is the trump card: it lies under the stock (stock[0]) and is drawn last.
    expect(d.trumpCard).toBe(pack[17]);
    expect(d.stock[0]).toBe(d.trumpCard);
    expect(d.stock).toHaveLength(18);
    expect(d.trump).toBe(suitOf(pack[17]!));
  });

  it("deals 6 cards in every variant and enforces the seat limits", () => {
    for (const variant of VARIANTS) {
      const lim = E.seatLimits(cfg(variant));
      expect(lim).toEqual(variant === "classic" ? { min: 2, max: 5 } : { min: 2, max: 6 });
      for (let n = lim.min; n <= lim.max; n++) {
        const s = E.create(cfg(variant), n, testCtx(n));
        expect(s.hands.every((h) => h.length === 6)).toBe(true);
        expectConserved(s);
      }
      expect(() => E.create(cfg(variant), 1, testCtx(1))).toThrow();
      expect(() => E.create(cfg(variant), lim.max + 1, testCtx(1))).toThrow();
    }
    expect(E.configSchema.parse({})).toEqual({ variant: "combined" });
  });

  it("six players: no stock, the last dealt card (the dealer's) names the trump and is shown to everybody", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const s = E.create(cfg("combined"), 6, testCtx(seed));
      expect(s.stock).toHaveLength(0);
      expect(s.hands[s.dealer]![5]).toBe(s.trumpCard);
      expect(s.trump).toBe(suitOf(s.trumpCard));
      for (const seat of [null, 0, 1, 2, 3, 4, 5]) {
        const v = E.view(s, seat);
        expect(v.trumpCard).toBe(s.trumpCard);
        expect(v.trumpInStock).toBe(false);
        expect(v.stockCount).toBe(0);
      }
      expectConserved(s);
    }
  });
});

describe("Duraka first attacker", () => {
  it("is the holder of the lowest trump, with a public event on the opening attack", () => {
    const hands = [
      ["9H", "KC", "7S"],
      ["8C", "6D", "AH"],
      ["7C", "QS", "JD"],
    ];
    expect(firstAttacker(hands, "C", 0)).toEqual({ seat: 2, card: "7C", reason: "lowestTrump" });
    // Also from a full deal: recompute from the hands (every variant, Classic included).
    for (const variant of VARIANTS) {
      for (let seed = 1; seed <= 20; seed++) {
        const lim = E.seatLimits(cfg(variant));
        const n = lim.min + (seed % (lim.max - lim.min + 1));
        const s = E.create(cfg(variant), n, testCtx(seed));
        const trumps = s.hands.flatMap((h, seat) => h.filter((c) => suitOf(c) === s.trump).map((c) => ({ seat, c })));
        const order = "6789TJQKA";
        trumps.sort((a, b) => order.indexOf(a.c[0]!) - order.indexOf(b.c[0]!));
        expect(s.attacker).toBe(trumps[0] ? trumps[0].seat : (s.dealer + 1) % s.players);
        expect(s.firstAttacker.reason).toBe(trumps[0] ? "lowestTrump" : "noTrump");
        expect(E.actors(s)).toEqual([s.attacker]);
      }
    }
  });

  it("falls back to the dealer's left when nobody holds a trump", () => {
    expect(firstAttacker([["9H"], ["8D"], ["7S"]], "C", 1)).toEqual({ seat: 2, card: null, reason: "noTrump" });
    expect(firstAttacker([["9H"], ["8D"], ["7S"]], "C", 2)).toEqual({ seat: 0, card: null, reason: "noTrump" });
  });
});

// ───────────────────────────── battles ─────────────────────────────

describe("Duraka battles", () => {
  it("standard attack and successful defence: cards are discarded, attacker draws first, defender attacks next", () => {
    let s = rig({
      variant: "throwIn",
      hands: [
        ["6H", "9S", "KD", "7C", "8D", "AS"],
        ["7H", "TS", "QD", "8C", "9D", "6S"],
      ],
      stock: ["JC", "TH", "JH"],
    });
    s = act(s, 0, attack("6H"));
    expect(E.view(s, 1).phase).toBe("defend");
    // Defender primary; only the attacker side may throw in early (neighbours wait).
    expect(E.actors(s)).toEqual([1, 0]);
    s = act(s, 1, coverA(["6H", "7H"]));
    // All covered: the attacker may throw in (7C matches the 7) or call it beaten.
    expect(E.view(s, 0).phase).toBe("throwIn");
    expect(E.actors(s)).toEqual([0]);
    expect(E.legalActions(s, 0)).toContainEqual(throwA("7C"));
    const r = actE(s, 0, PASS);
    s = r.state;
    expect(s.battle).toBeNull();
    expect(s.discard.slice(-2)).toEqual(["6H", "7H"]);
    expect(s.hands[0]).toContain("JH"); // attacker draws first (top of the stock)
    expect(s.hands[1]).toContain("TH");
    expect(s.stock).toEqual(["JC"]);
    expect(s.attacker).toBe(1);
    expect(s.lastBattle).toMatchObject({ result: "beaten", attacker: 0, defender: 1 });
    expect(r.events.map((e) => e.type)).toEqual(["pass", "battle_end", "draw", "draw"]);
    expectConserved(s);
  });

  it("defender takes everything, throw-ins after Take are taken too, next attacker is after the defender", () => {
    let s = rig({
      variant: "throwIn",
      hands: [
        ["6H", "6D", "9S", "KD", "8D", "AS"],
        ["7S", "TS", "QD", "8C", "9D", "JS"],
        ["6S", "7D", "QH", "KH", "AD", "TD"],
      ],
      stock: ["JC", "TH", "JH", "QS"],
    });
    s = act(s, 0, attack("6H"));
    s = act(s, 1, TAKE);
    expect(s.battle!.taking).toBe(true);
    expect(E.view(s, 0).phase).toBe("throwIn");
    // Attacker throws in first; the neighbour (seat 2) waits until the lead passes.
    expect(E.actors(s)).toEqual([0]);
    expect(err(s, 1, coverA(["6H", "7S"]))).toBe("already_taking");
    expect(err(s, 2, throwA("6S"))).toBe("not_your_turn");
    s = act(s, 0, throwA("6D"));
    expect(E.actors(s)).toEqual([0]); // throw resets passes — lead still first
    s = act(s, 0, PASS);
    expect(E.actors(s)[0]).toBe(2); // neighbour is primary; lead may still throw out of turn
    s = act(s, 2, throwA("6S"));
    s = act(s, 0, PASS); // lead again after the neighbour's throw
    expect(E.actors(s)[0]).toBe(2);
    s = act(s, 2, PASS);
    expect(s.battle).toBeNull();
    expect(s.hands[1]).toEqual(expect.arrayContaining(["6H", "6D", "6S"]));
    expect(s.hands[1]).toHaveLength(9);
    expect(s.lastBattle).toMatchObject({ result: "taken", defender: 1 });
    expect(s.attacker).toBe(2);
    // Draw order: attacker (seat 0) first, then seat 2; the defender has more than 6 and draws nothing.
    expect(s.hands[0]).toEqual(expect.arrayContaining(["QS", "JH"]));
    expect(s.hands[2]).toContain("TH");
    expectConserved(s);
  });

  it("attacker throws in first; neighbours of the defender may throw in after the lead passes (distant seats never)", () => {
    let s = rig({
      variant: "combined",
      hands: [
        ["8H", "8D", "KH", "QD", "7D", "AD"],
        ["9H", "TD", "JD", "JH", "QH", "6D"],
        ["9D", "7S", "JS", "QS", "6H", "8C"],
        ["8S", "TH", "TS", "AS", "AH", "7H"],
      ],
      stock: ["6C", "7C"],
    });
    s = act(s, 0, attack("8H"));
    // Defender + lead only while the lead has not passed (seat 3 is not a neighbour of defender 1).
    expect(E.actors(s)).toEqual([1, 0]);
    expect(err(s, 2, throwA("8C"))).toBe("not_your_turn"); // matching rank, but neighbours wait
    expect(err(s, 3, throwA("8S"))).toBe("not_your_turn");
    s = act(s, 0, throwA("8D")); // lead may throw in early
    expect(E.view(s, 1).phase).toBe("defend");
    s = act(s, 1, coverA(["8H", "9H"], ["8D", "TD"]));
    expect(E.actors(s)).toEqual([0]);
    s = act(s, 0, PASS);
    // Neighbour of defender 1 (seat 2) may now throw in; seat 3 still cannot.
    expect(E.actors(s)[0]).toBe(2);
    expect(err(s, 3, throwA("8S"))).toBe("not_your_turn");
    s = act(s, 2, throwA("9D"));
    expect(E.view(s, 1).phase).toBe("defend");
    s = act(s, 1, coverA(["9D", "JD"]));
    expect(E.actors(s)[0]).toBe(0); // lead first again after the table changed
    s = act(s, 0, PASS);
    s = act(s, 2, PASS);
    expect(s.battle).toBeNull();
    expect(s.lastBattle!.cards).toHaveLength(6);
    expect(s.attacker).toBe(1);
    expectConserved(s);
  });

  it("multi-card attack of one rank, covered in one action; mixed ranks are rejected", () => {
    let s = rig({
      variant: "throwIn",
      hands: [
        ["9H", "9S", "9D", "TH", "6S", "7S"],
        ["TS", "JH", "KD", "8C", "6H", "QS"],
      ],
      stock: ["AC", "6D"],
    });
    expect(err(s, 0, attack("9H", "TH"))).toBe("mixed_ranks");
    expect(E.legalActions(s, 0).filter((a) => a.type === "attack" && a.cards.length === 3)).toHaveLength(1);
    s = act(s, 0, attack("9H", "9S", "9D"));
    expect(err(s, 1, coverA(["9H", "JH"], ["9S", "6H"]))).toBe("wrong_suit");
    s = act(s, 1, coverA(["9H", "JH"], ["9S", "TS"], ["9D", "KD"]));
    expect(E.view(s, 0).phase).toBe("throwIn");
    s = act(s, 0, PASS);
    expect(s.discard.slice(-6)).toEqual(["9H", "JH", "9S", "TS", "9D", "KD"]);
    expectConserved(s);
  });

  it("covering: higher same suit, any trump on a plain card, a trump only by a higher trump", () => {
    expect(beats("6H", "7H", "C")).toBe(true);
    expect(beats("7H", "6H", "C")).toBe(false);
    expect(beats("AH", "6C", "C")).toBe(true);
    expect(beats("6C", "AH", "C")).toBe(false);
    expect(beats("8C", "7C", "C")).toBe(false);
    expect(beats("8C", "9C", "C")).toBe(true);
    expect(beats("6H", "7S", "C")).toBe(false);
  });
});

describe("Duraka attack limits", () => {
  it("at most 6 attacking cards in a battle", () => {
    let s = rig({
      variant: "throwIn",
      hands: [
        ["6H", "6S", "6D", "6C", "7C", "8H", "8D"],
        ["7H", "7S", "7D", "8C", "AH", "AS", "AD", "KH", "KS", "JC"],
      ],
      stock: ["9C", "TC"],
    });
    s = act(s, 0, attack("6H", "6S", "6D"));
    expect(s.battle!.limit).toBe(6);
    expect(E.view(s, 0).limit).toBe(6);
    s = act(s, 1, coverA(["6H", "7H"], ["6S", "7S"], ["6D", "7D"]));
    s = act(s, 0, throwA("6C", "7C"));
    s = act(s, 1, coverA(["6C", "8C"], ["7C", "JC"]));
    s = act(s, 0, throwA("8H"));
    expect(s.battle!.pairs).toHaveLength(6);
    expect(err(s, 0, throwA("8D"))).toBe("attack_limit");
    // The limit reached: once covered the battle ends without waiting for passes.
    s = act(s, 1, coverA(["8H", "AH"]));
    expect(s.battle).toBeNull();
    expect(s.lastBattle!.result).toBe("beaten");
  });

  it("the first battle of the game allows at most 5", () => {
    let s = rig({
      variant: "throwIn",
      battles: 0,
      hands: [
        ["6H", "6S", "6D", "7S", "7D", "6C"],
        ["7H", "8S", "8D", "9H", "KH", "AH"],
      ],
      stock: ["9C", "TC"],
    });
    expect(E.view(s, 0).limit).toBe(5);
    s = act(s, 0, attack("6H", "6S", "6D"));
    expect(s.battle!.limit).toBe(5);
    s = act(s, 1, coverA(["6H", "7H"], ["6S", "8S"], ["6D", "8D"]));
    s = act(s, 0, throwA("7S", "7D"));
    expect(err(s, 0, throwA("6C"))).toBe("attack_limit");
    expect(E.legalActions(s, 0).some((a) => a.type === "throwIn")).toBe(false);
  });

  it("never more than the defender holds at the start of the battle", () => {
    let s = rig({
      variant: "throwIn",
      hands: [
        ["6H", "6S", "6D", "7H"],
        ["9H", "9S"],
      ],
      trumpCard: "AC",
    });
    expect(E.view(s, 0).limit).toBe(2);
    expect(err(s, 0, attack("6H", "6S", "6D"))).toBe("attack_limit");
    expect(E.legalActions(s, 0).some((a) => a.type === "attack" && a.cards.length > 2)).toBe(false);
    s = act(s, 0, attack("6H", "6S"));
    expect(s.battle!.limit).toBe(2);
    expect(err(s, 0, throwA("6D"))).toBe("attack_limit");
    s = act(s, 1, TAKE);
    expect(s.battle).toBeNull(); // limit reached: the take resolved at once
    expect(s.hands[1]).toHaveLength(4);
  });

  it("the defender with fewer cards than the limit: the limit is the hand size, also after covering some", () => {
    let s = rig({
      variant: "throwIn",
      hands: [
        ["7H", "7S", "7D", "9S", "8H"],
        ["9H", "TS", "JD"],
      ],
      stock: ["6C", "6D", "6S"],
    });
    s = act(s, 0, attack("7H"));
    expect(s.battle!.limit).toBe(3);
    s = act(s, 1, coverA(["7H", "9H"]));
    s = act(s, 0, throwA("7S", "7D"));
    expect(s.battle!.pairs).toHaveLength(3);
    expect(err(s, 0, throwA("9S"))).toBe("attack_limit"); // a nine is on the table, but the defender started with 3
    expect(err(s, 0, throwA("8H"))).toBe("rank_not_on_table");
    s = act(s, 1, coverA(["7S", "TS"]));
    expect(err(s, 0, throwA("9S"))).toBe("attack_limit");
    s = act(s, 1, coverA(["7D", "JD"]));
    expect(s.battle).toBeNull();
    // The attacker draws first and empties the stock; the defender, out of cards, is out.
    expect(s.hands[0]).toHaveLength(5);
    expect(s.hands[1]).toHaveLength(0);
    expect(s.over).toBe(true);
    expect(s.durak).toBe(0);
  });
});

describe("Duraka transfers", () => {
  const three = () =>
    rig({
      variant: "combined",
      hands: [
        ["7H", "KS", "QD", "9C", "AD", "JS"],
        ["7S", "TD", "9S", "JH", "QH", "6D"],
        ["7D", "8H", "8S", "AH", "TS", "KD"],
      ],
      stock: ["6C", "8C", "TC", "JC", "QC", "KC"],
    });

  it("a successful transfer passes the attack on; the new defender's hand sets the limit", () => {
    let s = three();
    s = act(s, 0, attack("7H"));
    expect(E.legalActions(s, 1)).toContainEqual(transferA("7S"));
    expect(E.view(s, 1).transferTarget).toBe(2);
    const r = actE(s, 1, transferA("7S"));
    s = r.state;
    expect(r.events[0]).toMatchObject({ type: "transfer", seat: 1, defender: 2 });
    expect(s.battle).toMatchObject({ attacker: 0, lead: 1, defender: 2, transfers: 1, limit: 6 });
    expect(E.actors(s)[0]).toBe(2);
    expect(err(s, 1, coverA(["7H", "TD"]))).toBe("not_your_turn");
    s = act(s, 2, coverA(["7H", "8H"], ["7S", "8S"]));
    // Throw-in order: the transferring player first, then clockwise (skipping the defender).
    expect(E.actors(s)[0]).toBe(1);
    s = act(s, 1, PASS);
    expect(E.actors(s)[0]).toBe(0);
    s = act(s, 0, PASS);
    expect(s.lastBattle).toMatchObject({ result: "beaten", defender: 2, transfers: 1 });
    expect(s.attacker).toBe(2);
    expectConserved(s);
  });

  it("consecutive transfers; with the attack back on the opener, the opener draws last", () => {
    let s = three();
    s = act(s, 0, attack("7H"));
    s = act(s, 1, transferA("7S"));
    expect(E.legalActions(s, 2)).toContainEqual(transferA("7D"));
    s = act(s, 2, transferA("7D"));
    expect(s.battle).toMatchObject({ lead: 2, defender: 0, transfers: 2 });
    // Defender + lead; seat 1 (neighbour) waits until the lead passes.
    expect(E.actors(s)).toEqual([0, 2]);
    expect(err(s, 0, transferA("KS"))).toBe("transfer_rank");
    s = act(s, 0, TAKE);
    s = act(s, 2, PASS);
    s = act(s, 1, PASS);
    expect(s.hands[0]).toHaveLength(8);
    expect(drawOrder(3, 0, 0)).toEqual([1, 2, 0]);
    // Seat 1 draws first (needs 1), then seat 2 (needs 1); the opener now has 8.
    expect(s.hands[1]).toContain("KC");
    expect(s.hands[2]).toContain("QC");
    expect(s.attacker).toBe(1);
  });

  it("is rejected once the defender has covered a card", () => {
    let s = rig({
      variant: "combined",
      hands: [
        ["7H", "7C", "KS", "QD"],
        ["7D", "8H", "AC", "6S"],
        ["9D", "8S", "AH", "TS"],
      ],
      stock: ["6C", "8C"],
    });
    s = act(s, 0, attack("7H", "7C"));
    s = act(s, 1, coverA(["7H", "8H"]));
    expect(err(s, 1, transferA("7D"))).toBe("transfer_after_cover");
    expect(E.legalActions(s, 1).some((a) => a.type === "transfer")).toBe(false);
  });

  it("is rejected when the next player has fewer cards than the attack would hold", () => {
    let s = rig({
      variant: "combined",
      hands: [
        ["7H", "KS", "QD", "9C"],
        ["7S", "TD", "9S", "JH"],
        ["AH"],
      ],
      trumpCard: "6C",
    });
    s = act(s, 0, attack("7H"));
    expect(E.view(s, 1).transferTarget).toBe(2);
    expect(err(s, 1, transferA("7S"))).toBe("transfer_not_enough_cards");
    expect(E.legalActions(s, 1).some((a) => a.type === "transfer")).toBe(false);
  });

  it("two players: transfers back to the attacker; transfers are off in Classic and Throw-in", () => {
    let s = rig({
      variant: "transfer",
      hands: [
        ["7H", "KS", "QD"],
        ["7S", "TD", "9S"],
      ],
      stock: ["6C", "8C"],
    });
    s = act(s, 0, attack("7H"));
    s = act(s, 1, transferA("7S"));
    expect(s.battle).toMatchObject({ defender: 0, lead: 1 });
    // Transfer variant: no throw-ins.
    expect(err(s, 1, throwA("TD"))).toBe("throw_in_off");
    for (const variant of ["classic", "throwIn"] as const) {
      let c = rig({ variant, hands: [["7H", "KS"], ["7S", "TD"]], stock: ["6C", "8C"] });
      c = act(c, 0, attack("7H"));
      expect(err(c, 1, transferA("7S"))).toBe("transfer_off");
    }
  });
});

describe("Duraka variants", () => {
  it("Classic: no throw-ins; once everything is covered the battle ends at once", () => {
    let s = rig({
      variant: "classic",
      hands: [
        ["7H", "7S", "8D", "KS", "QD", "AD"],
        ["8H", "9S", "TD", "6C", "JH", "QH"],
      ],
      stock: ["AC", "9D", "JC", "QC"],
    });
    s = act(s, 0, attack("7H"));
    expect(E.actors(s)).toEqual([1]);
    expect(err(s, 0, throwA("7S"))).toBe("throw_in_off");
    s = act(s, 1, coverA(["7H", "8H"]));
    expect(s.battle).toBeNull();
    expect(s.attacker).toBe(1);
    expect(s.hands.map((h) => h.length)).toEqual([6, 6]);
  });

  it("Transfer variant: a take ends the battle at once", () => {
    let s = rig({ variant: "transfer", hands: [["7H", "7S", "KS"], ["8D", "9S", "6D"]], stock: ["AC", "9D"] });
    s = act(s, 0, attack("7H"));
    s = act(s, 1, TAKE);
    expect(s.battle).toBeNull();
    expect(s.hands[1]).toContain("7H");
  });
});

describe("Duraka drawing, going out and the end", () => {
  it("the final stock card and then the trump card are drawn last, attacker before defender", () => {
    let s = rig({
      variant: "throwIn",
      hands: [
        ["6H", "9S", "KD", "8D", "AS", "7S"],
        ["7H", "TS", "QD", "9D", "6S", "8S"],
      ],
      stock: ["TC", "QH"],
    });
    s = act(s, 0, attack("6H"));
    s = act(s, 1, coverA(["6H", "7H"]));
    const r = actE(s, 0, PASS);
    s = r.state;
    expect(s.hands[0]).toContain("QH");
    expect(s.hands[1]).toContain("TC");
    expect(s.stock).toEqual([]);
    expect(r.events).toContainEqual({ type: "trump_drawn", seat: 1, card: "TC" });
    const v = E.view(s, 0);
    expect(v.trumpInStock).toBe(false);
    expect(v.trumpCard).toBe("TC");
    expect(v.trump).toBe("C");
  });

  it("the attacker may take both last cards, the trump card last", () => {
    let s = rig({
      variant: "throwIn",
      hands: [
        ["6H", "6D", "9S", "KD", "8D", "AS"],
        ["7H", "7D", "TS", "QD", "9D", "6S"],
      ],
      stock: ["TC", "QH"],
    });
    s = act(s, 0, attack("6H", "6D"));
    s = act(s, 1, coverA(["6H", "7H"], ["6D", "7D"]));
    const r = actE(s, 0, PASS);
    expect(r.state.hands[0]!.slice(-2)).toEqual(["QH", "TC"]);
    expect(r.state.hands[1]).toHaveLength(4);
    expect(r.events).toContainEqual({ type: "trump_drawn", seat: 0, card: "TC" });
  });

  it("a player with no cards while the stock lasts is not out: they refill", () => {
    let s = rig({
      variant: "throwIn",
      hands: [["6H"], ["7H", "8S", "9D", "TD", "JD", "QD"]],
      stock: ["9C", "TH", "JH", "QH"],
    });
    s = act(s, 0, attack("6H"));
    s = act(s, 1, coverA(["6H", "7H"]));
    // The attacker has nothing to throw in: the battle ends without a pass.
    expect(s.battle).toBeNull();
    expect(s.finished).toEqual([]);
    expect(s.hands[0]).toHaveLength(4);
    expect(s.over).toBe(false);
  });

  it("after the stock is empty a player without cards is out and skipped", () => {
    let s = rig({
      variant: "combined",
      hands: [["6H"], ["7H", "8S"], ["9D", "TD"]],
      trumpCard: "AC",
    });
    s = act(s, 0, attack("6H"));
    s = act(s, 1, coverA(["6H", "7H"]));
    // Seat 0 is empty; seat 2 may still throw in, so it is asked.
    expect(E.actors(s)).toEqual([2]);
    s = act(s, 2, PASS);
    expect(s.finished).toEqual([[0]]);
    expect(s.over).toBe(false);
    expect(s.attacker).toBe(1);
    const v = E.view(s, 1);
    expect(v.out).toEqual([true, false, false]);
    expect(v.defender).toBe(2);
    // Seat 1 attacks seat 2, who takes: the next attacker skips seat 0.
    s = act(s, 1, attack("8S"));
    s = act(s, 2, TAKE);
    expect(s.battle).toBeNull();
    expect(s.finished).toEqual([[0], [1]]);
    expect(s.over).toBe(true);
    expect(s.durak).toBe(2);
    expect(E.outcome(s)).toEqual({ placements: [1, 2, 3], scores: [0, 0, 3] });
    expect(E.view(s, 0).summary).toMatchObject({ durak: 2, draw: false, durakCards: expect.arrayContaining(["8S", "9D", "TD"]), finalCounts: [0, 0, 3], battles: 3 });
  });

  it("the attacker running out while the defender beats the last cards: a draw", () => {
    let s = rig({ variant: "throwIn", hands: [["6H"], ["7H"]], trumpCard: "AC" });
    s = act(s, 0, attack("6H"));
    const r = actE(s, 1, coverA(["6H", "7H"]));
    s = r.state;
    expect(s.over).toBe(true);
    expect(s.draw).toBe(true);
    expect(s.durak).toBeNull();
    expect(s.finished).toEqual([[0, 1]]);
    expect(s.finishedAt).toBe(1_700_000_500_000);
    expect(E.outcome(s).placements).toEqual([1, 1]);
    expect(r.events.at(-1)).toMatchObject({ type: "game_over", draw: true, durak: null });
    expect(E.actors(s)).toEqual([]);
    expect(err(s, 0, PASS)).toBe("match_over");
    expect(err(s, 1, attack("7H"))).toBe("match_over");
  });

  it("the last player holding cards is the durak", () => {
    let s = rig({ variant: "combined", hands: [["6H"], ["7S", "8D"]], trumpCard: "AC" });
    s = act(s, 0, attack("6H"));
    expect(E.legalActions(s, 1)).toEqual([TAKE]);
    s = act(s, 1, TAKE);
    expect(s.over).toBe(true);
    expect(s.durak).toBe(1);
    expect(E.outcome(s)).toEqual({ placements: [1, 2], scores: [0, 3] });
  });
});

// ───────────────────────────── validation ─────────────────────────────

describe("Duraka validation", () => {
  const base = () =>
    rig({
      variant: "combined",
      hands: [
        ["7H", "7S", "7C", "KD", "QS", "6D"],
        ["6H", "8H", "6C", "TC", "9D", "AS"],
        ["9H", "TS", "JD", "QH", "KH", "AD"],
      ],
      stock: ["JC", "6S"],
    });

  it("rejects illegal attacks and acting out of turn", () => {
    const s = base();
    expect(err(s, 0, attack("7H", "KD"))).toBe("mixed_ranks");
    expect(err(s, 0, attack("AH"))).toBe("card_not_in_hand");
    expect(err(s, 0, attack("7H", "7H"))).toBe("duplicate_cards");
    expect(err(s, 1, attack("6H"))).toBe("not_your_turn");
    expect(err(s, 0, PASS)).toBe("not_your_turn");
    expect(err(s, 0, TAKE)).toBe("not_your_turn");
    expect(err(s, 0, throwA("7S"))).toBe("table_empty");
    expect(err(s, 7, attack("7H"))).toBe("not_your_turn");
  });

  it("rejects illegal covers", () => {
    let s = base();
    s = act(s, 0, attack("7H", "7S"));
    expect(err(s, 1, coverA(["7H", "6H"]))).toBe("cover_too_low");
    expect(err(s, 1, coverA(["7H", "AS"]))).toBe("wrong_suit");
    expect(err(s, 1, coverA(["7H", "AH"]))).toBe("card_not_in_hand");
    expect(err(s, 1, coverA(["KD", "AS"]))).toBe("not_on_table");
    expect(err(s, 1, coverA(["7H", "8H"], ["7H", "TC"]))).toBe("duplicate_cards");
    expect(err(s, 1, coverA(["7H", "8H"], ["7S", "8H"]))).toBe("duplicate_cards");
    expect(err(s, 0, coverA(["7H", "KD"]))).toBe("not_your_turn");
    s = act(s, 1, coverA(["7H", "8H"]));
    expect(err(s, 1, coverA(["7H", "TC"]))).toBe("already_covered");
    // Trumps (clubs): a plain card never covers a trump; a trump only by a higher one.
    s = act(s, 0, throwA("7C"));
    expect(err(s, 1, coverA(["7C", "AS"]))).toBe("trump_needed");
    expect(err(s, 1, coverA(["7C", "6C"]))).toBe("trump_too_low");
    expect(err(s, 1, coverA(["7C", "TC"]))).toBeNull();
  });

  it("rejects illegal throw-ins and passes", () => {
    let s = base();
    s = act(s, 0, attack("7H"));
    expect(err(s, 1, throwA("6H"))).toBe("defender_cannot_throw");
    expect(err(s, 0, throwA("KD"))).toBe("rank_not_on_table");
    expect(err(s, 2, throwA("AH"))).toBe("card_not_in_hand");
    expect(err(s, 0, PASS)).toBe("not_your_turn"); // nobody passes while cards are uncovered
    expect(err(s, 1, PASS)).toBe("defender_cannot_pass");
    s = act(s, 1, coverA(["7H", "8H"]));
    expect(E.actors(s)[0]).toBe(0);
    expect(err(s, 2, PASS)).toBe("not_your_turn"); // only the primary thrower passes
    expect(err(s, 1, TAKE)).toBe("nothing_to_take");
    expect(err(s, 1, transferA("7S"))).toBe("transfer_after_cover");
    expect(err(s, 0, attack("7S"))).toBe("table_not_empty");
  });

  it("validation in the engine matches the view-based check for every listed action", () => {
    const r = simulate(E, cfg("combined"), 4, 99, {
      onStep: (state) => {
        for (let seat = 0; seat < 4; seat++) {
          for (const a of E.legalActions(state, seat)) expect(actionError(E.view(state, seat), a)).toBeNull();
        }
      },
    });
    expect(r.finished).toBe(true);
  });
});

// ───────────────────────────── privacy ─────────────────────────────

function strings(x: unknown, out: Set<string> = new Set()): Set<string> {
  if (typeof x === "string") out.add(x);
  else if (Array.isArray(x)) x.forEach((y) => strings(y, out));
  else if (x && typeof x === "object") Object.values(x).forEach((y) => strings(y, out));
  return out;
}

describe("Duraka hidden information", () => {
  it("no view, bot view or event ever shows another hand or the stock order", () => {
    for (const [variant, players, seed] of [
      ["combined", 4, 5],
      ["throwIn", 3, 6],
      ["transfer", 2, 7],
      ["classic", 5, 8],
      ["combined", 6, 9],
    ] as const) {
      const ctx = testCtx(seed);
      let s = E.create(cfg(variant), players, ctx);
      let steps = 0;
      // Cards everybody has seen face up: the trump card, the lowest trump shown, anything that was on the table.
      const open = new Set([s.trumpCard, ...(s.firstAttacker.card ? [s.firstAttacker.card] : [])]);
      while (!E.isOver(s) && steps++ < 3000) {
        for (const c of [...tableCards(s), ...s.discard, ...(s.lastBattle?.cards ?? [])]) open.add(c);
        for (const seat of [null, ...Array.from({ length: players }, (_, i) => i)]) {
          for (const v of seat === null ? [E.view(s, null)] : [E.view(s, seat), E.botView!(s, seat)]) {
            const seen = strings(v);
            s.hands.forEach((h, owner) => {
              if (owner === seat) return;
              for (const c of h) if (!open.has(c)) expect(seen.has(c), `${c} of seat ${owner} in view of ${seat}`).toBe(false);
            });
            for (const c of s.stock) if (c !== s.trumpCard) expect(seen.has(c)).toBe(false);
          }
        }
        // Where every card was: a card that stays in the same hand, or comes from the stock, must stay hidden.
        const where = new Map<string, string>();
        s.hands.forEach((h, i) => h.forEach((c) => where.set(c, `h${i}`)));
        s.stock.forEach((c) => where.set(c, "stock"));
        const actor = E.actors(s)[0]!;
        const view = E.botView!(s, actor);
        const a = E.bot({ view, legal: E.legalActions(s, actor), seat: actor, difficulty: "hard", rng: ctx.rng });
        const r = E.apply(s, actor, a, ctx);
        if (!r.ok) throw new Error(r.error);
        const evSeen = strings(r.events);
        const hidden: string[] = [];
        r.state.hands.forEach((h, i) => h.forEach((c) => (where.get(c) === `h${i}` || where.get(c) === "stock") && !open.has(c) && hidden.push(c)));
        r.state.stock.forEach((c) => c !== r.state.trumpCard && hidden.push(c));
        for (const c of hidden) expect(evSeen.has(c), `${c} leaked in ${JSON.stringify(r.events)}`).toBe(false);
        s = r.state;
      }
      expect(E.isOver(s)).toBe(true);
    }
  });

  it("the durak's cards are revealed only at the end", () => {
    const r = simulate(E, cfg("combined"), 3, 11);
    const v = E.view(r.state, null);
    expect(v.summary).not.toBeNull();
    if (r.state.durak !== null) expect(v.summary!.durakCards.sort()).toEqual([...r.state.hands[r.state.durak]!].sort());
  });
});

// ───────────────────────────── bots and full games ─────────────────────────────

describe("Duraka AI matches", () => {
  const DIFFS = ["easy", "medium", "hard", ["easy", "medium", "hard"]] as const;

  it("bots finish every variant for every table size and difficulty; cards are always conserved", () => {
    let games = 0;
    let draws = 0;
    for (const variant of VARIANTS) {
      const { min, max } = E.seatLimits(cfg(variant));
      for (let players = min; players <= max; players++) {
        for (const difficulty of DIFFS) {
          for (let seed = 1; seed <= 3; seed++) {
            const r = simulate(E, cfg(variant), players, seed * 31 + players, {
              difficulty: difficulty as never,
              maxSteps: 5000,
              onStep: (state) => {
                expectConserved(state);
                if (!state.over) {
                  const actor = E.actors(state)[0]!;
                  expect(E.legalActions(state, actor).length).toBeGreaterThan(0);
                  // The timeout move is always legal.
                  expect(actionError(E.view(state, actor), E.timeoutAction(state, actor, testCtx(1)))).toBeNull();
                }
              },
            });
            expect(r.finished, `${variant} ${players} ${String(difficulty)} ${seed}`).toBe(true);
            const s = r.state;
            const left = s.hands.filter((h) => h.length > 0).length;
            expect(left).toBe(s.draw ? 0 : 1);
            expect(s.stock).toHaveLength(0);
            const o = E.outcome(s);
            expect(o.placements).toHaveLength(players);
            if (s.durak !== null) expect(o.placements[s.durak]).toBe(Math.max(...o.placements));
            if (s.draw) draws++;
            games++;
          }
        }
      }
    }
    expect(games).toBe((4 + 5 * 3) * 4 * 3);
    expect(draws).toBeLessThan(games);
  }, 300_000);

  it("hard bots beat easy bots more often than not (heads-up)", () => {
    let hardLost = 0;
    let easyLost = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const r = simulate(E, cfg("combined"), 2, seed, { difficulty: seed % 2 ? ["hard", "easy"] : ["easy", "hard"] });
      const hardSeat = seed % 2 ? 0 : 1;
      if (r.state.durak === hardSeat) hardLost++;
      else if (r.state.durak !== null) easyLost++;
    }
    expect(easyLost).toBeGreaterThan(hardLost);
  }, 120_000);

  it("bots defend with the cheapest full cover", () => {
    const plan = planCover(
      [
        { attack: "7H", by: 0, defense: null },
        { attack: "7S", by: 0, defense: null },
      ],
      ["8H", "AH", "8S", "6C"],
      "C",
      (c) => (c[1] === "C" ? 20 : "6789TJQKA".indexOf(c[0]!)),
    );
    expect(plan).toEqual(
      expect.arrayContaining([
        { attack: "7H", card: "8H" },
        { attack: "7S", card: "8S" },
      ]),
    );
  });

  it("every view stays consistent for the board: actors start with the primary, phase matches", () => {
    simulate(E, cfg("combined"), 5, 3, {
      onStep: (state) => {
        const v: DurakView = E.view(state, null);
        expect(v.actors).toEqual(E.actors(state));
        if (!state.over) expect(v.primary).toBe(v.actors[0]);
        if (v.phase === "defend") expect(v.primary).toBe(v.defender);
      },
    });
  });
});
