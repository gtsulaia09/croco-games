import type { OptionSpec } from "./types";

/**
 * 5-Card Bura table options (validated again by the engine schema). The Crawford rule is always on
 * and every trick is face up, so neither is an option.
 */
export const bura5Options: OptionSpec[] = [
  { key: "targetPoints", kind: "select", options: [6, 11, 21], default: 11 },
  /** Party Davi: calls davi … shashi; Normal: every hand is worth 1 point. */
  { key: "gameType", kind: "select", options: ["partyDavi", "normal"], default: "partyDavi", hints: true },
  { key: "malutkaMode", kind: "select", options: ["outOfTurn", "byTurn"], default: "outOfTurn", hints: true },
  { key: "malutkaAnySuit", kind: "boolean", default: false },
];
