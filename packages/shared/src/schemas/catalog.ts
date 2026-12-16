import { z } from 'zod';
import { idSchema, providerIdSchema } from './common.js';

export const imageSchema = z.object({
  url: z.url(),
  width: z.number().int().positive().nullable(),
  height: z.number().int().positive().nullable(),
});
export type Image = z.infer<typeof imageSchema>;

export const artistRefSchema = z.object({ id: idSchema, name: z.string() });
export type ArtistRef = z.infer<typeof artistRefSchema>;

export const trackSchema = z.object({
  id: idSchema,
  title: z.string(),
  durationMs: z.number().int().nonnegative(),
  isrc: z.string().nullable(),
  explicit: z.boolean(),
  artists: z.array(artistRefSchema),
  album: z.object({ id: idSchema, title: z.string(), images: z.array(imageSchema) }).nullable(),
  /** True when only a short preview is streamable (e.g. Deezer 30s clips). */
  isPreview: z.boolean(),
  source: providerIdSchema,
});
export type Track = z.infer<typeof trackSchema>;
