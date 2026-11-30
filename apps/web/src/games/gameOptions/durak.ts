import type { OptionSpec } from "./types";

export const durakOptions: OptionSpec[] = [
  { key: "variant", kind: "select", options: ["combined", "throwIn", "transfer", "classic"], default: "combined", hints: true },
];
