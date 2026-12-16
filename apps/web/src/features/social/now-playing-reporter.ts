import { isEpisodeId } from '@/lib/episode-track';
import { usePlayerStore, type PlayerState } from '@/features/player/player-store';
import { socialApi } from './api';

/** Re-announce while still playing, so followers keep seeing it as live. */
export const NOW_PLAYING_HEARTBEAT_MS = 4 * 60_000;

const isPlaying = (s: PlayerState) => s.status === 'playing' || s.status === 'buffering';

/**
 * Tells the API what this listener is playing (when a song starts, then every few minutes),
 * which powers friends' live activity. Episodes aren't shared. Returns a stop function.
 */
export function startNowPlayingReporter(): () => void {
  let lastId: string | null = null;
  let lastAt = 0;

  const report = (s: PlayerState, force: boolean) => {
    const item = s.items[s.index];
    if (!item || !isPlaying(s) || isEpisodeId(item.track.id)) return;
    const now = Date.now();
    if (!force && item.track.id === lastId && now - lastAt < NOW_PLAYING_HEARTBEAT_MS) return;
    lastId = item.track.id;
    lastAt = now;
    void socialApi
      .nowPlaying({ trackId: item.track.id, context: s.context })
      .catch(() => undefined);
  };

  const unsub = usePlayerStore.subscribe((s, prev) => {
    const changed = s.items[s.index]?.uid !== prev.items[prev.index]?.uid;
    if (changed || (isPlaying(s) && !isPlaying(prev))) report(s, changed);
  });
  const timer = setInterval(() => report(usePlayerStore.getState(), false), 30_000);
  return () => {
    unsub();
    clearInterval(timer);
  };
}
