import type { EpisodeSummary, PodcastSummary } from '@sonara/shared';
import { Pause, Play } from 'lucide-react';
import { usePlayEpisode } from './use-play-episode';

/** The big round play button on show/episode pages. */
export function PlayLatestButton({
  episode,
  podcast,
  label,
}: {
  episode: EpisodeSummary;
  podcast: Pick<PodcastSummary, 'id' | 'title' | 'publisher' | 'imageUrl'>;
  label?: string;
}) {
  const { play, isPlaying } = usePlayEpisode();
  const playing = isPlaying(episode);
  const resume = episode.progress && !episode.progress.completed && episode.progress.positionMs > 0;
  const name = label ?? `${resume ? 'Resume' : 'Play'} ${episode.title}`;
  return (
    <button
      type="button"
      onClick={() => play(episode, podcast)}
      aria-label={playing ? `Pause ${episode.title}` : name}
      className="flex size-14 items-center justify-center rounded-full bg-accent-gradient text-accent-foreground shadow-lift transition-transform can-hover:hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
    >
      {playing ? (
        <Pause aria-hidden className="size-6" fill="currentColor" />
      ) : (
        <Play aria-hidden className="ml-0.5 size-6" fill="currentColor" />
      )}
    </button>
  );
}
