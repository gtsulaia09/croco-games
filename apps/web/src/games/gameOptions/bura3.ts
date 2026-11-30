import type { OptionSpec } from "./types";

/**
 * 3-Card Bura table options (validated again by the engine schema). The pack is always the
 * 20-card rules pack, face-down surrender is always the rule and calls (davi … shashi) are part of
 * every game, so none of them is an option.
 */
export const bura3Options: OptionSpec[] = [
  { key: "targetPoints", kind: "select", options: [1, 3, 5, 7, 9, 11], default: 11 },
  /** The creator's colour call, made once here: right colour of the first trump card = first move. */
  { key: "firstColor", kind: "select", options: ["red", "black"], default: "red", hints: true },
  { key: "malutkaMode", kind: "select", options: ["outOfTurn", "byTurn"], default: "outOfTurn", hints: true },
  { key: "royalBura", kind: "boolean", default: false },
  { key: "fast", kind: "boolean", default: false },
  { key: "memoryAid", kind: "boolean", default: false },
];
