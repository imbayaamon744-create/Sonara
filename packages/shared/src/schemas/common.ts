import { z } from '../zod.js';
import { AUDIO_QUALITIES, PLAN_TIERS, PROVIDER_IDS } from '../constants/index.js';

export const idSchema = z.string().min(1).max(128);

export const paginationQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().max(512).optional(),
});
export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

export const paginatedSchema = <T extends z.ZodType>(item: T) =>
  z.object({
    items: z.array(item),
    nextCursor: z.string().nullable(),
  });

export const audioQualitySchema = z.enum(AUDIO_QUALITIES);
export const planTierSchema = z.enum(PLAN_TIERS);
export const providerIdSchema = z.enum(PROVIDER_IDS);

/** ISO 3901 ISRC, e.g. USRC17607839 (hyphens/whitespace stripped before validating). */
export const isrcSchema = z
  .string()
  .transform((v) => v.replace(/[\s-]/g, '').toUpperCase())
  .pipe(z.string().regex(/^[A-Z]{2}[A-Z0-9]{3}\d{7}$/, 'Invalid ISRC'));

export const apiErrorSchema = z.object({
  statusCode: z.number().int(),
  error: z.string(),
  message: z.string(),
  code: z.string().optional(),
  details: z.unknown().optional(),
});
export type ApiError = z.infer<typeof apiErrorSchema>;
