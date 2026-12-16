import { z } from '../zod.js';
import { AUDIO_QUALITIES } from '../constants/index.js';

const id = z.string().min(1).max(64);
const title = z.string().trim().min(1, 'Give it a name').max(100);
const description = z.string().trim().max(300);

export const createPlaylistSchema = z.object({
  title: title.default('My playlist'),
  description: description.optional(),
  isPublic: z.boolean().default(true),
  folderId: id.nullable().optional(),
  /** Optional tracks to start with (e.g. "Save queue as playlist"). */
  trackIds: z.array(id).max(500).optional(),
});
export type CreatePlaylistInput = z.infer<typeof createPlaylistSchema>;

export const updatePlaylistSchema = z
  .object({
    title,
    description: description.nullable(),
    isPublic: z.boolean(),
    isCollaborative: z.boolean(),
    folderId: id.nullable(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdatePlaylistInput = z.infer<typeof updatePlaylistSchema>;

export const addPlaylistTracksSchema = z.object({
  trackIds: z.array(id).min(1).max(100),
  /** 0-based insert position; omitted → append. */
  position: z.number().int().min(0).optional(),
  /** Skip tracks that are already in the playlist. */
  skipDuplicates: z.boolean().default(false),
});
export type AddPlaylistTracksInput = z.infer<typeof addPlaylistTracksSchema>;

export const removePlaylistItemsSchema = z.object({ itemIds: z.array(id).min(1).max(100) });
export type RemovePlaylistItemsInput = z.infer<typeof removePlaylistItemsSchema>;

export const reorderPlaylistSchema = z.object({ itemId: id, toIndex: z.number().int().min(0) });
export type ReorderPlaylistInput = z.infer<typeof reorderPlaylistSchema>;

export const createFolderSchema = z.object({
  name: z.string().trim().min(1).max(60),
  parentId: id.nullable().optional(),
});
export type CreateFolderInput = z.infer<typeof createFolderSchema>;

export const updateFolderSchema = z
  .object({ name: z.string().trim().min(1).max(60), parentId: id.nullable() })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateFolderInput = z.infer<typeof updateFolderSchema>;

export const pageQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(10_000).default(0),
});
export type PageQuery = z.infer<typeof pageQuerySchema>;

export const idsQuerySchema = z
  .string()
  .max(64 * 51)
  .transform((s) => s.split(',').filter(Boolean))
  .pipe(z.array(id).min(1).max(50));

export const updateProfileSchema = z
  .object({
    displayName: z.string().trim().min(1).max(50),
    bio: z.string().trim().max(300).nullable(),
    isPrivate: z.boolean(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

export const LANGUAGES = ['en', 'es', 'fr', 'de', 'pt', 'sw'] as const;
/** 'auto' = the best quality the plan allows. */
export const QUALITY_PREFERENCES = ['auto', ...AUDIO_QUALITIES] as const;

/** Account-level preferences synced across devices (theme/accent stay per device). */
export const preferencesSchema = z
  .object({
    language: z.enum(LANGUAGES),
    streamingQuality: z.enum(QUALITY_PREFERENCES),
    allowExplicit: z.boolean(),
    showListeningActivity: z.boolean(),
    showRecentlyPlayed: z.boolean(),
  })
  .partial();
export type Preferences = z.infer<typeof preferencesSchema>;

export const DEFAULT_PREFERENCES: Required<Preferences> = {
  language: 'en',
  streamingQuality: 'auto',
  allowExplicit: true,
  showListeningActivity: true,
  showRecentlyPlayed: true,
};

const isTimeZone = (tz: string): boolean => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

export const wrappedQuerySchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100).optional(),
  tz: z
    .string()
    .max(64)
    .regex(/^[A-Za-z0-9_+\-/]+$/)
    .refine(isTimeZone, 'Unknown time zone')
    .default('UTC'),
});
export type WrappedQuery = z.infer<typeof wrappedQuerySchema>;
