import type { OptionSpec } from "./types";

/** Joker rules the table creator picks before the game (see the engine's `setBonus` / `hist`). */
export const JOKER_PREMIA = ["eraseLast", "eraseHighest"] as const;
export const JOKER_KHISHTI = ["perCard", "fixed100", "fixed200", "fixed300", "fixed500"] as const;
export const JOKER_NINE_TRUMP = ["choose", "lastCard"] as const;
export type JokerPremia = (typeof JOKER_PREMIA)[number];
export type JokerNineTrump = (typeof JOKER_NINE_TRUMP)[number];
export type JokerKhishti = (typeof JOKER_KHISHTI)[number];

export const jokerOptions: OptionSpec[] = [
  { key: "ruleset", kind: "select", options: ["standard", "nines"], default: "standard" },
  // Pairs (2 v 2): partners sit opposite (seats 1+3 against 2+4); the team score is the partners' sum.
  { key: "pairs", kind: "boolean", default: false },
  // Chosen by the table creator before the game: პრემია (ბოლო იშლება / არ იშლება) and ხიშტი.
  { key: "setBonus", kind: "select", options: [...JOKER_PREMIA], default: "eraseLast", hints: true },
  { key: "hist", kind: "select", options: [...JOKER_KHISHTI], default: "perCard", hints: true },
  { key: "nineTrump", kind: "select", options: [...JOKER_NINE_TRUMP], default: "choose", hints: true },
  { key: "ledJokerTrumped", kind: "select", options: ["trumpWins", "jokerWins"], default: "trumpWins" },
];
