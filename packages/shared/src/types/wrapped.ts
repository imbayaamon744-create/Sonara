import type { ArtistSummary, TrackSummary } from './catalog.js';

/** A listener's year in review ("Wrapped"). Times are in the listener's own time zone. */
export interface WrappedSummary {
  year: number;
  /** Years with any listening, newest first (for the year picker). */
  availableYears: number[];
  totalMinutes: number;
  /** Listens of at least 30 seconds (or played to the end). */
  totalPlays: number;
  uniqueTracks: number;
  uniqueArtists: number;
  topTracks: { track: TrackSummary; plays: number }[];
  topArtists: { artist: ArtistSummary; plays: number; minutes: number }[];
  /** Share of minutes, 0–1. */
  topGenres: { name: string; slug: string; share: number }[];
  /** 0–23, the hour with the most minutes. */
  peakHour: number | null;
  busiestDay: { date: string; minutes: number } | null;
  /** 12 entries, January first. */
  monthlyMinutes: number[];
}
