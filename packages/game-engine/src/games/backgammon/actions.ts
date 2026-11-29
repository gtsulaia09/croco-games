import { z } from "zod";

/**
 * Client actions for every variant. Coordinates are relative to the moving player
 * (25 = bar, 0 = borne off). Long Nardi accepts only "roll" and "move".
 */
export const moveSchema = z.strictObject({
  from: z.number().int().min(1).max(25),
  to: z.number().int().min(0).max(24),
  die: z.number().int().min(1).max(6).optional(),
});

export const backgammonActionSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("roll") }),
  /** A complete turn (International: "remove the dice"; Long Nardi: confirm), or — Georgian — several final moves. */
  z.strictObject({ type: z.literal("move"), moves: z.array(moveSchema).max(4) }),
  /** One checker move, committed at once (Georgian Nardi). */
  z.strictObject({ type: z.literal("step"), move: moveSchema }),
  /** Doubling cube: offer before rolling, then the opponent takes or refuses ("drop"). */
  z.strictObject({ type: z.literal("double") }),
  z.strictObject({ type: z.literal("take") }),
  z.strictObject({ type: z.literal("drop") }),
  /** Always refused by the server: committed moves are never taken back (staged moves are client-only). */
  z.strictObject({ type: z.literal("undo") }),
]);
export type BackgammonAction = z.infer<typeof backgammonActionSchema>;
export type ActionMove = z.infer<typeof moveSchema>;
