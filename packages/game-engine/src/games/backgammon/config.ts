/**
 * Table configuration shared by the three nardi / backgammon rule sets played under the game id
 * "backgammon". The rule sets themselves live in independent modules:
 *  - `international.ts` — International Backgammon (InternationalRules);
 *  - `georgian.ts`      — Georgian Nardi (GeorgianRules);
 *  - `long.ts`          — Long Nardi (LongNardiRules, the original implementation of this id).
 */
import { z } from "zod";

export const VARIANTS = ["international", "georgian", "long"] as const;
export type Variant = (typeof VARIANTS)[number];

/** Owner decision: a new table without an explicit variant plays Georgian Nardi. */
export const DEFAULT_VARIANT: Variant = "georgian";

export const MATCH_LENGTHS = [1, 3, 5, 7, 9, 11] as const;

export const backgammonConfigSchema = z.strictObject({
  variant: z.enum(VARIANTS).default(DEFAULT_VARIANT),
  matchLength: z.union([z.literal(1), z.literal(3), z.literal(5), z.literal(7), z.literal(9), z.literal(11)]).default(3),
});
export type BackgammonConfig = z.infer<typeof backgammonConfigSchema>;

/**
 * Variant of a stored config. Games saved before the variant existed were all Long Nardi, so a
 * missing key means "long" (a freshly parsed config always carries the key).
 */
export function variantOf(config: { variant?: Variant }): Variant {
  return config.variant ?? "long";
}
