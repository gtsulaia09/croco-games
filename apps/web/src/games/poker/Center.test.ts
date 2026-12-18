import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { holdemEngine, pokerConfigSchema, type HandSummary } from "@corpo/game-engine/games/poker";
import { testCtx } from "@corpo/game-engine/testing";
import { translate, useLocale } from "../../i18n";
import { Center } from "./Center";
import { handDetail } from "./pokerUi";
import { fmt } from "./Seat";

const state = holdemEngine.create(pokerConfigSchema.parse({ startingChips: 1000, smallBlind: 5, bigBlind: 10 }), 3, testCtx(6));
const view = holdemEngine.view(state, 0);
const box = { x: 30, y: 36, w: 40, h: 16 };
const empty = new Set<string>();

const summary = (awards: HandSummary["awards"]): HandSummary => ({
  handNumber: 1,
  board: ["As", "Kd", "7c", "4h", "2s"],
  awards,
  revealed: {},
  refunded: [],
});

function render(result: HandSummary, mySeat: number | null) {
  return renderToString(
    createElement(Center, { view, box, result, runout: empty, lit: empty, used: empty, name: (s: number) => `P${s}`, mySeat, motion: false, live: false }),
  );
}

describe("hand result", () => {
  it("tells you plainly when you won, with the amount and your hand", () => {
    const html = render(summary([{ seat: 0, amount: 340, pot: 0, category: "two_pair" }]), 0);
    const locale = useLocale.getState().locale;
    expect(html).toContain('data-you="won"');
    expect(html).toContain(translate(locale, "gx.poker.youWon", { amount: fmt(340) }));
    expect(html).toContain(translate(locale, "poker.hands.two_pair"));
  });

  it("names the winner when it was someone else", () => {
    const html = render(summary([{ seat: 2, amount: 120, pot: 0, category: "flush" }]), 0);
    const locale = useLocale.getState().locale;
    expect(html).not.toContain('data-you="won"');
    expect(html).toContain(translate(locale, "poker.won", { name: "P2", amount: fmt(120) }));
  });

  it("adds up every pot you won a share of", () => {
    const html = render(
      summary([
        { seat: 1, amount: 300, pot: 0, category: "straight" },
        { seat: 0, amount: 80, pot: 1, category: "one_pair" },
      ]),
      0,
    );
    const locale = useLocale.getState().locale;
    expect(html).toContain(translate(locale, "gx.poker.youWon", { amount: fmt(80) }));
    expect(html).toContain(translate(locale, "poker.won", { name: "P1", amount: fmt(300) }));
  });

  it("says what the winner beat at the showdown", () => {
    const result = summary([{ seat: 0, amount: 200, pot: 0, category: "flush" }]);
    result.hands = {
      0: { category: "flush", cards: ["As", "Js", "8s", "5s", "2s"] },
      1: { category: "straight", cards: ["Kd", "Qc", "Jh", "Ts", "9d"] },
      2: { category: "one_pair", cards: ["7d", "7c", "As", "Kd", "4h"] },
    };
    const html = render(result, 0);
    const locale = useLocale.getState().locale;
    const t = (key: string, params?: Record<string, string | number>) => translate(locale, key, params);
    expect(html).toContain(handDetail(result.hands[0]!, t));
    expect(html).toContain(translate(locale, "gx.poker.beaten", { name: "P1", hand: handDetail(result.hands[1]!, t) }));
  });
});

describe("hand names", () => {
  const t = (key: string, params?: Record<string, string | number>) => translate("en", key, params);
  it.each([
    ["flush", "As Js 8s 5s 2s", "Flush, Ace high"],
    ["two_pair", "Kd Kc 7h 7s 2d", "Two pair, Kings and Sevens"],
    ["full_house", "Kd Kc Kh 7s 7d", "Full house, Kings full of Sevens"],
    ["one_pair", "Ad Ac 9h 7s 2d", "Pair of Aces"],
    ["straight", "5d 4c 3h 2s Ad", "Straight, Five high"],
    ["high_card", "Ad Jc 9h 7s 2d", "High card, Ace"],
  ] as const)("%s reads %s as %s", (category, cards, text) => {
    expect(handDetail({ category, cards: cards.split(" ") }, t)).toBe(text);
  });
});
