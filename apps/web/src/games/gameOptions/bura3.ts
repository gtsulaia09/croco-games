import type { OptionSpec } from "./types";

/**
 * 3-Card Bura table options (validated again by the engine schema). The pack is always the
 * 20-card rules pack and face-down surrender is always the rule, so neither is an option. The
 * colour is called live at the start of the match by a randomly drawn player.
 */
export const bura3Options: OptionSpec[] = [
  { key: "targetPoints", kind: "select", options: [1, 3, 5, 7, 9, 11], default: 11 },
  /** Party Davi: calls davi … shashi; Normal: every hand is worth 1 point. */
  { key: "gameType", kind: "select", options: ["partyDavi", "normal"], default: "partyDavi", hints: true },
  { key: "malutkaMode", kind: "select", options: ["outOfTurn", "byTurn"], default: "outOfTurn", hints: true },
  { key: "royalBura", kind: "boolean", default: false },
  { key: "fast", kind: "boolean", default: false },
  { key: "memoryAid", kind: "boolean", default: false },
];
