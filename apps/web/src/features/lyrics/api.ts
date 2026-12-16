import type { LyricsResponse } from '@sonara/shared';
import { api, ApiError } from '@/lib/api';

export const lyricsKeys = { track: (id: string) => ['lyrics', id] as const };

/** Lyrics for a song, or null when there aren't any. */
export async function fetchLyrics(trackId: string): Promise<LyricsResponse | null> {
  try {
    return await api<LyricsResponse>(`/api/tracks/${encodeURIComponent(trackId)}/lyrics`);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
}
