/** Strict input schemas for the admin tools (announcements, voids, filters, exports, statistics). */
import { z } from "zod";
import { avatarSchema, GAME_TYPES, gameTypeSchema, isPermission, PERMISSION_KEYS, sanitizeText, userIdSchema } from "@corpo/shared";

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

// ───────────── staff & permissions ─────────────

export const adminAvatarSchema = z.strictObject({ avatar: avatarSchema });
export const adminReportAssignSchema = z.strictObject({ userId: userIdSchema.nullable() });

const gamesScope = z.array(gameTypeSchema).min(1).max(GAME_TYPES.length).nullable().default(null);
/** Expiry in the future, at most one year ahead; null = permanent. */
const expiry = z
  .number()
  .int()
  .nullable()
  .default(null)
  .refine((v) => v === null || (v > Date.now() + 60_000 && v < Date.now() + 366 * 86_400_000), "invalid_expiry");
const permissionKey = z.string().refine(isPermission, "unknown_permission");

export const staffRoleSchema = z.strictObject({
  name: cleanText(2, 40),
  description: cleanText(0, 200).default(""),
  permissions: z.array(permissionKey).max(PERMISSION_KEYS.length),
  maxSuspendDays: z.number().int().min(0).max(3650).nullable(),
  maxMuteHours: z.number().int().min(0).max(87_600).nullable(),
});

export const staffAssignSchema = z.strictObject({
  roleId: z.string().regex(/^[a-z_]{2,40}$|^cr_[A-Za-z0-9]{16,32}$/),
  games: gamesScope,
  expiresAt: expiry,
  note: cleanText(0, 300).default(""),
});

export const staffGrantSchema = z.strictObject({
  permission: permissionKey,
  effect: z.enum(["allow", "deny"]),
  games: gamesScope,
  expiresAt: expiry,
  reason: cleanText(3, 300),
});

export const staffConfigSchema = z.strictObject({
  twoPersonApproval: z.boolean(),
  elevatedModeMinutes: z.number().int().min(5).max(60),
});

export const staffNoteSchema = z.strictObject({ body: cleanText(1, 1000) });
export const staffDecisionSchema = z.strictObject({ note: cleanText(0, 300).default("") });
