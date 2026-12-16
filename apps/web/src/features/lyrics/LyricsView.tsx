import { activeLyricIndex, type LyricLine, type TrackSummary } from '@sonara/shared';
import { useQuery } from '@tanstack/react-query';
import { LocateFixed } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/cn';
import { isEpisodeId } from '@/lib/episode-track';
import { usePlayer } from '@/features/player/player-store';
import { fetchLyrics, lyricsKeys } from './api';

/** After the listener scrolls by hand, auto-scroll waits this long before taking over again. */
const MANUAL_SCROLL_PAUSE_MS = 5000;

const reducedMotion = () =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/**
 * Lyrics for the given (playing) track. Synced (LRC) lyrics highlight and follow the current
 * line; tapping a line seeks there. Falls back to plain text.
 */
export function LyricsView({ track, large = false }: { track: TrackSummary; large?: boolean }) {
  const episode = isEpisodeId(track.id);
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: lyricsKeys.track(track.id),
    queryFn: () => fetchLyrics(track.id),
    enabled: !episode,
    staleTime: Infinity,
    retry: 1,
  });

  if (episode) return <Notice>Lyrics aren’t available for podcast episodes.</Notice>;
  if (isPending)
    return (
      <div aria-label="Loading lyrics" className="flex flex-col gap-4">
        {[80, 60, 72, 50, 66].map((w, i) => (
          <Skeleton key={i} className="h-7" style={{ width: `${w}%` }} />
        ))}
      </div>
    );
  if (isError)
    return (
      <Notice>
        Couldn’t load lyrics.{' '}
        <button type="button" className="underline" onClick={() => void refetch()}>
          Try again
        </button>
      </Notice>
    );
  if (!data) return <Notice>No lyrics for this song yet.</Notice>;
  if (data.instrumental) return <Notice>♪ Instrumental — enjoy the music.</Notice>;
  if (data.synced) return <SyncedLyrics lines={data.synced} large={large} />;
  return (
    <div
      className={cn(
        'whitespace-pre-line font-display font-bold leading-relaxed',
        large ? 'text-3xl sm:text-4xl' : 'text-2xl',
      )}
    >
      {data.plain}
      <p className="mt-6 text-sm font-normal text-muted">
        These lyrics aren’t synced to the music.
      </p>
    </div>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return <p className="py-10 text-center text-lg text-muted">{children}</p>;
}

function SyncedLyrics({ lines, large }: { lines: LyricLine[]; large: boolean }) {
  const positionMs = usePlayer((s) => s.positionMs);
  const seek = usePlayer((s) => s.seek);
  const loaded = usePlayer((s) => s.loaded);
  // Highlight slightly early so the line lights up as it's sung, not after.
  const active = activeLyricIndex(lines, positionMs + 250);
  const listRef = useRef<HTMLOListElement>(null);
  const manualAt = useRef(0);
  const [following, setFollowing] = useState(true);

  useEffect(() => {
    if (!following || active < 0) return;
    const el = listRef.current?.children[active] as HTMLElement | undefined;
    el?.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
  }, [active, following]);

  useEffect(() => {
    if (following) return;
    const t = setTimeout(() => {
      if (Date.now() - manualAt.current >= MANUAL_SCROLL_PAUSE_MS) setFollowing(true);
    }, MANUAL_SCROLL_PAUSE_MS);
    return () => clearTimeout(t);
  }, [following]);

  const onManual = () => {
    manualAt.current = Date.now();
    setFollowing(false);
  };

  return (
    <div className="relative" onWheel={onManual} onTouchMove={onManual}>
      <ol ref={listRef} aria-label="Lyrics" className="flex flex-col gap-2 pb-[40vh]">
        {lines.map((l, i) => (
          <li key={`${l.timeMs}-${i}`}>
            <button
              type="button"
              aria-current={i === active ? 'true' : undefined}
              disabled={!loaded}
              onClick={() => {
                seek(l.timeMs);
                setFollowing(true);
              }}
              className={cn(
                'w-full rounded-lg py-1 text-left font-display font-bold transition-[color,opacity] duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default',
                large ? 'text-3xl sm:text-4xl lg:text-5xl' : 'text-2xl sm:text-3xl',
                i === active
                  ? 'text-foreground'
                  : i < active
                    ? 'text-foreground/45 can-hover:hover:text-foreground/80'
                    : 'text-foreground/25 can-hover:hover:text-foreground/70',
                'forced-colors:text-[CanvasText] forced-colors:aria-[current=true]:text-[Highlight]',
              )}
            >
              {l.text || '♪'}
            </button>
          </li>
        ))}
      </ol>
      {!following && (
        <div className="pointer-events-none sticky bottom-4 flex justify-center">
          <Button
            size="sm"
            className="pointer-events-auto shadow-lift"
            onClick={() => setFollowing(true)}
          >
            <LocateFixed aria-hidden /> Back to current line
          </Button>
        </div>
      )}
    </div>
  );
}
