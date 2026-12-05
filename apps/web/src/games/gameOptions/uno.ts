import type { OptionSpec } from "./types";

/**
 * Erti table options. The newer wild cards are off by default and never part of the classic deck;
 * teams need exactly four seats (the server refuses any other table size).
 */
export const unoOptions: OptionSpec[] = [
  { key: "mode", kind: "select", options: ["classic", "teams", "elimination"], default: "classic", hints: true },
  { key: "target", kind: "select", options: [100, 200, 300, 500], default: 500 },
  { key: "specialWild", kind: "select", options: ["none", "swap", "shuffle"], default: "none", hints: true },
  { key: "customWild", kind: "select", options: ["none", "draw3", "allDraw2", "skip"], default: "none", hints: true },
  { key: "customCount", kind: "select", options: [1, 2, 3], default: 3 },
];
