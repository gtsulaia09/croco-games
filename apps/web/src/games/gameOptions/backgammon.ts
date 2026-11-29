import type { OptionSpec } from "./types";

/** Rule set (default Georgian Nardi) and match length; the cube is only used in matches longer than 1. */
export const backgammonOptions: OptionSpec[] = [
  { key: "variant", kind: "select", options: ["georgian", "international", "long"], default: "georgian", hints: true },
  { key: "matchLength", kind: "select", options: [1, 3, 5, 7, 9, 11], default: 3 },
];
