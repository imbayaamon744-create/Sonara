import { episodeIdOf, isEpisodeId } from '@/lib/episode-track';
import { usePlayerStore, type PlayerState } from '@/features/player/player-store';
import { podcastApi } from './api';

const SAVE_EVERY_MS = 15_000;

/**
 * Saves the listening position of podcast episodes (resume on any device): every 15 s while
 * playing, on pause, when switching away, when finished and when the page is hidden.
 */
export function startEpisodeProgressSync(): () => void {
  let lastSaved = 0;

  const current = (s: PlayerState) => {
    const t = s.items[s.index]?.track;
    return t && isEpisodeId(t.id) ? episodeIdOf(t.id) : null;
  };

  const save = (id: string, positionMs: number, completed?: boolean, keepalive = false) => {
    lastSaved = Date.now();
    void podcastApi
      .saveProgress(id, { positionMs: Math.max(0, Math.round(positionMs)), completed }, keepalive)
      .catch(() => undefined);
  };

  const unsub = usePlayerStore.subscribe((s, prev) => {
    const prevId = current(prev);
    const id = current(s);
    // Switched away from an episode: keep where it was.
    if (prevId && prevId !== id && prev.loaded) {
      const ended = prev.durationMs > 0 && prev.positionMs >= prev.durationMs - 2000;
      save(prevId, prev.positionMs, ended || undefined);
      return;
    }
    if (!id || !s.loaded) return;
    const wasPlaying = prev.status === 'playing' || prev.status === 'buffering';
    if (s.status === 'paused' && wasPlaying) {
      // When an episode finishes the player rewinds to 0 — judge by where it was just before.
      const ended = prev.durationMs > 0 && prev.positionMs >= prev.durationMs - 2000;
      save(id, ended ? prev.durationMs : s.positionMs, ended || undefined);
    } else if (s.status === 'playing' && Date.now() - lastSaved > SAVE_EVERY_MS) {
      save(id, s.positionMs);
    }
  });

  const onHide = () => {
    if (document.visibilityState !== 'hidden') return;
    const s = usePlayerStore.getState();
    const id = current(s);
    if (id && s.loaded) save(id, s.positionMs, undefined, true);
  };
  document.addEventListener('visibilitychange', onHide);
  return () => {
    unsub();
    document.removeEventListener('visibilitychange', onHide);
  };
}
