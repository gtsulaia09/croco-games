import type { OptionSpec } from "./types";

/** Dominoes table rules: match target, number of hands (max 3) and game type (normal / Party Davi). */
export const dominoesOptions: OptionSpec[] = [
  { key: "target", kind: "select", options: [75, 175, 255, 355], default: 175 },
  { key: "hands", kind: "select", options: [1, 2, 3], default: 3 },
  { key: "gameType", kind: "select", options: ["normal", "partyDavi"], default: "normal", hints: true },
];
