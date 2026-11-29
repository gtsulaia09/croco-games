import type { OptionSpec } from "./types";

/** Party Doubling limit chosen by the table creator (engine `doubling`). */
export const JAPANESE_JOKER_DOUBLING = ["off", "x2", "x3", "x4"] as const;

// The covered table card always goes to the hand now (legacy `revealMode` is ignored by the engine).
export const japaneseJokerOptions: OptionSpec[] = [
  { key: "targetPoints", kind: "select", options: [1, 3, 7, 11, 21], default: 11 },
  { key: "doubling", kind: "select", options: [...JAPANESE_JOKER_DOUBLING], default: "off", hints: true },
  { key: "jokerLow", kind: "boolean", default: false },
  { key: "lastPileToHand", kind: "boolean", default: false },
];
