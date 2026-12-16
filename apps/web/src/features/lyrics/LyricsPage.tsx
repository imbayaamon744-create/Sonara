import { hasWakeLock, requestWakeLock, type WakeLockHandle } from '@sonara/platform';
import { Maximize, Minimize, MicVocal } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { useArtColor } from '@/lib/art-color';
import { artistHref } from '@/lib/episode-track';
import { selectCurrent, usePlayer } from '@/features/player/player-store';
import { SeekBar } from '@/features/player/components/SeekBar';
import { TransportControls } from '@/features/player/components/TransportControls';
import { useResolvedTheme } from '@/features/theme/useResolvedTheme';
import { LyricsView } from './LyricsView';

/**
 * Lyrics for whatever is playing. "Full screen" covers the app (and uses the browser's
 * Fullscreen API where available) and keeps the screen awake with the Wake Lock API.
 */
export default function LyricsPage() {
  const track = usePlayer(selectCurrent);
  const mode = useResolvedTheme();
  const color = useArtColor(track?.album?.imageUrl, mode);
  const [full, setFull] = useState(false);
  const [awake, setAwake] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  // Screen Wake Lock while in full-screen lyrics (feature-detected; silently skipped).
  useEffect(() => {
    if (!full) return;
    let handle: WakeLockHandle | null = null;
    let cancelled = false;
    void requestWakeLock().then((h) => {
      if (cancelled) void h?.release();
      else {
        handle = h;
        setAwake(!!h);
      }
    });
    return () => {
      cancelled = true;
      setAwake(false);
      void handle?.release();
    };
  }, [full]);

  // Leaving browser full screen (Esc / system gesture) leaves our full-screen mode too.
  useEffect(() => {
    const onChange = () => {
      if (!document.fullscreenElement) setFull(false);
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  useEffect(() => {
    if (!full) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFull(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [full]);

  const toggleFull = () => {
    const next = !full;
    setFull(next);
    const el = rootRef.current;
    if (next && el?.requestFullscreen) void el.requestFullscreen().catch(() => undefined);
    if (!next && document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
  };

  if (!track) {
    return (
      <div className="flex flex-col items-center gap-4 px-6 pb-10 pt-24 text-center">
        <MicVocal aria-hidden className="size-12 text-muted" />
        <h1 className="font-display text-2xl font-bold">Lyrics</h1>
        <p className="text-muted">Play a song to see its lyrics here.</p>
        <Button asChild variant="outline">
          <Link to="/search">Find something to play</Link>
        </Button>
      </div>
    );
  }

  return (
    <div
      ref={rootRef}
      style={{ backgroundColor: color ?? undefined }}
      className={
        full
          ? 'fixed inset-0 z-50 flex flex-col overflow-y-auto bg-elevated px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1.5rem,env(safe-area-inset-top))] sm:px-12'
          : 'min-h-full bg-elevated px-4 pb-10 pt-20 transition-colors duration-700 sm:px-8'
      }
    >
      <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col">
        <header className="mb-8 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="truncate font-display text-xl font-bold">{track.title}</h1>
            <p className="truncate text-sm text-foreground/70">
              {track.artists.map((a, i) => (
                <span key={a.id}>
                  {i > 0 && ', '}
                  <Link to={artistHref(track, a.id)} className="hover:underline">
                    {a.name}
                  </Link>
                </span>
              ))}
            </p>
          </div>
          <IconButton
            label={full ? 'Exit full screen' : 'Full-screen lyrics'}
            icon={full ? <Minimize /> : <Maximize />}
            onClick={toggleFull}
          />
        </header>
        <div className="flex-1">
          <LyricsView track={track} large={full} />
        </div>
        {full && (
          <footer className="sticky bottom-0 mt-4 flex flex-col gap-2 rounded-xl bg-background/60 p-3 backdrop-blur supports-[not(backdrop-filter:blur(0))]:bg-background">
            <SeekBar />
            <TransportControls />
            {hasWakeLock() && (
              <p className="sr-only" aria-live="polite">
                {awake ? 'Screen will stay on while lyrics are full screen.' : ''}
              </p>
            )}
          </footer>
        )}
      </div>
    </div>
  );
}
