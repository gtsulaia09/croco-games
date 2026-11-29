/** Strict input schemas for the admin tools (announcements, voids, filters, exports, statistics). */
import { z } from "zod";
import { gameTypeSchema, sanitizeText, userIdSchema } from "@croco/shared";

const cleanText = (min: number, max: number) => z.string().transform(sanitizeText).pipe(z.string().min(min).max(max));

export const ANNOUNCEMENT_LIMITS = {
  titleMax: 80,
  textMax: 500,
  /** Platform-wide broadcasts (all admins together) per rolling hour. */
  broadcastsPerHour: 5,
} as const;

export const adminAnnouncementSchema = z.discriminatedUnion("audience", [
  z.strictObject({ audience: z.literal("all"), title: cleanText(3, ANNOUNCEMENT_LIMITS.titleMax), text: cleanText(3, ANNOUNCEMENT_LIMITS.textMax) }),
  z.strictObject({ audience: z.literal("user"), userId: userIdSchema, title: cleanText(3, ANNOUNCEMENT_LIMITS.titleMax), text: cleanText(3, ANNOUNCEMENT_LIMITS.textMax) }),
]);

/** A void needs a written reason (what failed, ticket number…): it lands in the audit log. */
export const adminVoidSchema = z.strictObject({ reason: cleanText(5, 300) });

const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((s) => !Number.isNaN(Date.parse(`${s}T00:00:00Z`)), "invalid_date");

/** Query string of GET /admin/matches and the matches CSV export. */
export const adminMatchQuerySchema = z.strictObject({
  game: gameTypeSchema.optional(),
  user: userIdSchema.optional(),
  status: z.enum(["active", "finished", "void"]).optional(),
  /** UTC days, inclusive. */
  from: isoDay.optional(),
  to: isoDay.optional(),
  cursor: z.string().max(64).optional(),
});
export type AdminMatchQuery = z.infer<typeof adminMatchQuerySchema>;

export const adminStatsQuerySchema = z.strictObject({ days: z.enum(["7", "14", "30"]).default("7") });

/** Routes without query parameters reject any (strict). */
export const adminEmptyQuerySchema = z.strictObject({});
