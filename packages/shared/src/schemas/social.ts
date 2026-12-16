import { z } from '../zod.js';
import { playContextSchema } from './player.js';

export const episodeProgressSchema = z.object({
  positionMs: z
    .number()
    .int()
    .min(0)
    .max(24 * 3_600_000),
  completed: z.boolean().optional(),
});
export type EpisodeProgressInput = z.infer<typeof episodeProgressSchema>;

const id = z.string().min(1).max(64);

export const createJamSchema = z.object({
  trackIds: z.array(id).max(500).default([]),
  index: z.number().int().min(0).default(0),
  positionMs: z.number().int().min(0).default(0),
  isPlaying: z.boolean().default(false),
});
export type CreateJamInput = z.input<typeof createJamSchema>;

export const jamCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{6}$/, 'Jam codes are 6 letters or digits');

export const jamJoinSchema = z.object({ code: jamCodeSchema });

export const jamControlSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('play'), positionMs: z.number().int().min(0).optional() }),
  z.object({ action: z.literal('pause'), positionMs: z.number().int().min(0).optional() }),
  z.object({ action: z.literal('seek'), positionMs: z.number().int().min(0) }),
  z.object({ action: z.literal('jump'), index: z.number().int().min(0) }),
  /** `fromIndex` makes "track ended → next" idempotent when several clients report it. */
  z.object({ action: z.literal('next'), fromIndex: z.number().int().min(0).optional() }),
  z.object({ action: z.literal('prev') }),
]);
export type JamControl = z.infer<typeof jamControlSchema>;

export const jamQueueSchema = z.object({
  op: z.literal('add'),
  trackIds: z.array(id).min(1).max(50),
});
export type JamQueueUpdate = z.infer<typeof jamQueueSchema>;

export const nowPlayingSchema = z.object({
  trackId: id,
  context: playContextSchema.nullable().default(null),
});
export type NowPlayingInput = z.input<typeof nowPlayingSchema>;
