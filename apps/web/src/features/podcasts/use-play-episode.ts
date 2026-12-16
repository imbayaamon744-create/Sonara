import type { EpisodeSummary, PodcastSummary } from '@sonara/shared';
import { useCallback } from 'react';
import { episodeToTrack } from '@/lib/episode-track';
import { selectCurrent, usePlayer } from '@/features/player/player-store';

type Ep = Pick<
  EpisodeSummary,
  'id' | 'title' | 'durationMs' | 'explicit' | 'imageUrl' | 'progress'
>;
type Show = Pick<PodcastSummary, 'id' | 'title' | 'publisher' | 'imageUrl'>;

/** Plays an episode from where the listener left off (or from the start once finished). */
export function usePlayEpisode() {
  const current = usePlayer(selectCurrent);
  const status = usePlayer((s) => s.status);

  const isCurrent = useCallback(
    (ep: Pick<EpisodeSummary, 'id'>) => current?.id === `ep:${ep.id}`,
    [current],
  );
  const isPlaying = useCallback(
    (ep: Pick<EpisodeSummary, 'id'>) =>
      isCurrent(ep) && (status === 'playing' || status === 'buffering' || status === 'loading'),
    [isCurrent, status],
  );

  const play = useCallback(
    (ep: Ep, show: Show) => {
      const p = usePlayer.getState();
      if (isCurrent(ep)) {
        p.toggle();
        return;
      }
      const resumeAt = ep.progress && !ep.progress.completed ? ep.progress.positionMs : 0;
      p.playTracks([episodeToTrack(ep, show)], 0, { type: 'episode', id: ep.id }, resumeAt);
    },
    [isCurrent],
  );

  return { play, isCurrent, isPlaying };
}
