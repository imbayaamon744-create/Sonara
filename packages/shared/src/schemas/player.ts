import { z } from '../zod.js';

const id = z.string().min(1).max(64);

export const REPEAT_MODES = ['OFF', 'ALL', 'ONE'] as const;
export type RepeatMode = (typeof REPEAT_MODES)[number];

export const CONTEXT_TYPES = [
  'album',
  'playlist',
  'artist',
  'genre',
  'radio',
  'search',
  'liked',
  'queue',
  'chart',
  'episode',
] as const;
export const playContextSchema = z.object({
  type: z.enum(CONTEXT_TYPES),
  id: z.string().max(80).nullable(),
});
export type PlayContext = z.infer<typeof playContextSchema>;

/** Persisted queue: the ordered tracks, which one is current, and how far into it. */
export const queueStateSchema = z.object({
  trackIds: z.array(id).max(500),
  currentIndex: z.number().int().min(-1).max(499),
  positionMs: z
    .number()
    .int()
    .min(0)
    .max(24 * 3600 * 1000),
  shuffle: z.boolean(),
  repeat: z.enum(REPEAT_MODES),
  context: playContextSchema.nullable(),
});
export type QueueStateInput = z.infer<typeof queueStateSchema>;

export const listenSchema = z.object({
  trackId: id,
  msPlayed: z
    .number()
    .int()
    .min(0)
    .max(24 * 3600 * 1000),
  completed: z.boolean(),
  context: playContextSchema.nullable().optional(),
});
export type ListenInput = z.infer<typeof listenSchema>;
