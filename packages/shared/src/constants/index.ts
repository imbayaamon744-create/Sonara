export * from './genres.js';
export * from './socket-events.js';

export const AUDIO_QUALITIES = ['low', 'normal', 'high', 'very_high'] as const;
export type AudioQuality = (typeof AUDIO_QUALITIES)[number];

export const PLAN_TIERS = ['free', 'premium'] as const;
export type PlanTier = (typeof PLAN_TIERS)[number];

export const PROVIDER_IDS = [
  'spotify',
  'deezer',
  'jamendo',
  'audius',
  'musicbrainz',
  'local',
] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];
