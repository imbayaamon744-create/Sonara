import type { EpisodeSummary, PodcastSummary } from '@sonara/shared';
import { CheckCircle2, Pause, Play } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Artwork } from '@/components/ui/artwork';
import { ExplicitBadge } from '@/components/ui/badge';
import { artworkSrcSet } from '@/lib/artwork-url';
import { episodeMeta } from './episode-meta';
import { usePlayEpisode } from './use-play-episode';

/** One episode: artwork, title, notes excerpt, progress and a play/resume button. */
export function EpisodeRow({
  episode: ep,
  podcast,
  showPodcast = false,
}: {
  episode: EpisodeSummary;
  podcast: Pick<PodcastSummary, 'id' | 'title' | 'publisher' | 'imageUrl'>;
  showPodcast?: boolean;
}) {
  const { play, isPlaying, isCurrent } = usePlayEpisode();
  const playing = isPlaying(ep);
  const inProgress = ep.progress && !ep.progress.completed && ep.progress.positionMs > 0;
  const pct =
    inProgress && ep.durationMs
      ? Math.min(100, (ep.progress!.positionMs / ep.durationMs) * 100)
      : 0;
  const verb = playing ? 'Pause' : inProgress ? 'Resume' : 'Play';
  return (
    <li className="flex gap-4 border-b hairline py-4 last:border-0">
      <Artwork
        src={ep.imageUrl ?? podcast.imageUrl}
        srcSet={artworkSrcSet(ep.imageUrl ?? podcast.imageUrl)}
        sizes="112px"
        alt=""
        className="hidden size-28 shrink-0 sm:block"
      />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        {showPodcast && (
          <Link
            to={`/podcast/${podcast.id}`}
            className="truncate text-xs font-semibold text-muted hover:underline"
          >
            {podcast.title}
          </Link>
        )}
        <Link
          to={`/episode/${ep.id}`}
          className={`line-clamp-2 font-semibold hover:underline ${isCurrent(ep) ? 'text-accent-text' : ''}`}
        >
          {ep.title}
        </Link>
        {ep.summary && <p className="line-clamp-2 text-sm text-muted">{ep.summary}</p>}
        <div className="mt-1 flex items-center gap-3">
          <button
            type="button"
            onClick={() => play(ep, podcast)}
            aria-label={`${verb} ${ep.title}`}
            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-foreground text-background transition-transform can-hover:hover:scale-105 touch:size-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            {playing ? (
              <Pause aria-hidden className="size-4" fill="currentColor" />
            ) : (
              <Play aria-hidden className="ml-0.5 size-4" fill="currentColor" />
            )}
          </button>
          {ep.explicit && <ExplicitBadge />}
          <span className="text-sm text-muted">{episodeMeta(ep)}</span>
          {ep.progress?.completed && (
            <span className="flex items-center gap-1 text-sm text-accent-text">
              <CheckCircle2 aria-hidden className="size-4" /> Played
            </span>
          )}
          {inProgress && (
            <span
              role="progressbar"
              aria-label="Listened"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(pct)}
              className="h-1 w-20 overflow-hidden rounded-full bg-foreground/20"
            >
              <span className="block h-full bg-accent" style={{ width: `${pct}%` }} />
            </span>
          )}
        </div>
      </div>
    </li>
  );
}
