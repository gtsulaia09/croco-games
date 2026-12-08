import type { OptionSpec } from "./types";

/**
 * Mafia room option: the role set to start from. Every role, its options and the day / night
 * rules are edited by the host in the room before the start (games/mafia/MafiaSetup.tsx).
 */
export const mafiaOptions: OptionSpec[] = [{ key: "preset", kind: "select", options: ["classic", "extended", "city", "full", "custom"], default: "classic", hints: true }];
