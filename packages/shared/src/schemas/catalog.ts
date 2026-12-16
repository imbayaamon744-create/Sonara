import { z } from '../zod.js';

export const SEARCH_TYPES = [
  'all',
  'track',
  'artist',
  'album',
  'playlist',
  'profile',
  'podcast',
] as const;
export type SearchType = (typeof SEARCH_TYPES)[number];

export const searchQuerySchema = z.object({
  q: z.string().trim().min(1).max(100),
  type: z.enum(SEARCH_TYPES).default('all'),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).max(1000).default(0),
});
export type SearchQuery = z.infer<typeof searchQuerySchema>;

export const suggestQuerySchema = z.object({ q: z.string().trim().min(1).max(100) });

export const radioQuerySchema = z.object({
  seed: z
    .string()
    .regex(/^(track|artist|album|genre):[\w-]{1,64}$/, 'Expected <track|artist|album|genre>:<id>'),
  limit: z.coerce.number().int().min(5).max(100).default(50),
});
export type RadioQuery = z.infer<typeof radioQuerySchema>;

export const idParamSchema = z.object({
  id: z
    .string()
    .min(1)
    .max(64)
    .regex(/^[\w-]+$/),
});
