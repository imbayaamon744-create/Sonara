import { z } from '../zod.js';

export const REPORT_TARGETS = ['TRACK', 'ALBUM', 'ARTIST', 'PLAYLIST', 'USER', 'EPISODE'] as const;
export type ReportTargetType = (typeof REPORT_TARGETS)[number];
export const REPORT_STATUSES = ['OPEN', 'RESOLVED', 'DISMISSED'] as const;
export type ReportStatusType = (typeof REPORT_STATUSES)[number];

export const REPORT_REASONS = [
  'Offensive or hateful',
  'Sexual content',
  'Violence or dangerous acts',
  'Spam or misleading',
  'Copyright or legal issue',
  'Wrong metadata',
  'Other',
] as const;

export const createReportSchema = z.object({
  targetType: z.enum(REPORT_TARGETS),
  targetId: z.string().min(1).max(64),
  reason: z.enum(REPORT_REASONS),
  details: z.string().trim().max(1000).optional(),
});
export type CreateReportInput = z.infer<typeof createReportSchema>;

export const adminUserUpdateSchema = z
  .object({
    role: z.enum(['USER', 'ADMIN']).optional(),
    plan: z.enum(['FREE', 'PREMIUM']).optional(),
    disabled: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type AdminUserUpdate = z.infer<typeof adminUserUpdateSchema>;

export const adminTrackUpdateSchema = z.object({
  /** Takes a track down (unplayable everywhere) or restores it. */
  hidden: z.boolean(),
});
export type AdminTrackUpdate = z.infer<typeof adminTrackUpdateSchema>;

export const adminReportUpdateSchema = z.object({
  status: z.enum(REPORT_STATUSES),
});

export const adminListQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(0).max(10_000).default(0),
});
