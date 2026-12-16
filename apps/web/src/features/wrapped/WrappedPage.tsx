import type { WrappedSummary } from '@sonara/shared';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Play, Sparkles } from 'lucide-react';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Artwork } from '@/components/ui/artwork';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { Skeleton } from '@/components/ui/skeleton';
import { PageError } from '@/features/errors/PageStates';
import { usePlayer } from '@/features/player/player-store';
import { wrappedApi } from './api';
import { cn } from '@/lib/cn';

const fmt = new Intl.NumberFormat();
const MONTHS = Array.from({ length: 12 }, (_, m) =>
  new Intl.DateTimeFormat(undefined, { month: 'short' }).format(new Date(2024, m, 1)),
);
const hourLabel = (h: number) =>
  new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).format(new Date(2024, 0, 1, h));
const dayLabel = (iso: string) =>
  new Intl.DateTimeFormat(undefined, { month: 'long', day: 'numeric' }).format(
    new Date(`${iso}T12:00:00`),
  );

function Slide({
  eyebrow,
  title,
  children,
}: {
  eyebrow: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-[26rem] animate-fade-up flex-col gap-6">
      <div>
        <p className="text-sm font-semibold uppercase tracking-widest opacity-80">{eyebrow}</p>
        <h2 className="mt-1 text-balance font-display text-3xl font-bold sm:text-4xl">{title}</h2>
      </div>
      {children}
    </div>
  );
}

function slidesFor(w: WrappedSummary): { id: string; label: string; node: ReactNode }[] {
  const slides: { id: string; label: string; node: ReactNode }[] = [
    {
      id: 'minutes',
      label: 'Minutes listened',
      node: (
        <Slide eyebrow={`Your ${w.year} in sound`} title="You pressed play, a lot.">
          <p className="font-display text-6xl font-bold tabular-nums sm:text-7xl">
            {fmt.format(w.totalMinutes)}
          </p>
          <p className="text-lg opacity-90">
            minutes across {fmt.format(w.totalPlays)} plays, {fmt.format(w.uniqueTracks)} songs and{' '}
            {fmt.format(w.uniqueArtists)} artists.
          </p>
        </Slide>
      ),
    },
  ];
  if (w.topTracks.length)
    slides.push({
      id: 'songs',
      label: 'Top songs',
      node: (
        <Slide eyebrow="Top songs" title={`“${w.topTracks[0]!.track.title}” was on repeat.`}>
          <ol className="flex flex-col gap-3">
            {w.topTracks.map(({ track, plays }, i) => (
              <li key={track.id} className="flex items-center gap-3">
                <span className="w-6 text-right font-display text-xl font-bold tabular-nums">
                  {i + 1}
                </span>
                <Artwork src={track.album?.imageUrl} alt="" className="size-12 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{track.title}</p>
                  <p className="truncate text-sm opacity-80">
                    {track.artists.map((a) => a.name).join(', ')}
                  </p>
                </div>
                <span className="text-sm tabular-nums opacity-80">
                  {plays} {plays === 1 ? 'play' : 'plays'}
                </span>
              </li>
            ))}
          </ol>
          <Button
            variant="secondary"
            className="self-start"
            disabled={w.topTracks.every((t) => t.track.streamKind === 'NONE')}
            onClick={() =>
              usePlayer.getState().playTracks(
                w.topTracks.map((t) => t.track).filter((t) => t.streamKind !== 'NONE'),
                0,
              )
            }
          >
            <Play aria-hidden /> Play your top songs
          </Button>
        </Slide>
      ),
    });
  if (w.topArtists.length)
    slides.push({
      id: 'artists',
      label: 'Top artists',
      node: (
        <Slide eyebrow="Top artists" title={`${w.topArtists[0]!.artist.name} led the way.`}>
          <ol className="flex flex-col gap-3">
            {w.topArtists.map(({ artist, minutes }, i) => (
              <li key={artist.id} className="flex items-center gap-3">
                <span className="w-6 text-right font-display text-xl font-bold tabular-nums">
                  {i + 1}
                </span>
                <Artwork src={artist.imageUrl} alt="" shape="round" className="size-12 shrink-0" />
                <Link
                  to={`/artist/${artist.id}`}
                  className="min-w-0 flex-1 truncate font-semibold hover:underline"
                >
                  {artist.name}
                </Link>
                <span className="text-sm tabular-nums opacity-80">{fmt.format(minutes)} min</span>
              </li>
            ))}
          </ol>
        </Slide>
      ),
    });
  if (w.topGenres.length)
    slides.push({
      id: 'genres',
      label: 'Top genres',
      node: (
        <Slide eyebrow="Top genres" title={`Mostly ${w.topGenres[0]!.name}.`}>
          <ul className="flex flex-col gap-3">
            {w.topGenres.map((g) => {
              const pct = Math.round(g.share * 100);
              return (
                <li key={g.slug} className="flex flex-col gap-1">
                  <div className="flex justify-between text-sm font-semibold">
                    <Link to={`/genre/${g.slug}`} className="hover:underline">
                      {g.name}
                    </Link>
                    <span className="tabular-nums">{pct}%</span>
                  </div>
                  <div aria-hidden className="h-2 overflow-hidden rounded-full bg-black/15">
                    <div className="h-full rounded-full bg-current" style={{ width: `${pct}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
        </Slide>
      ),
    });
  if (w.peakHour !== null) {
    const peak = Math.max(1, ...w.monthlyMinutes);
    slides.push({
      id: 'rhythm',
      label: 'Listening rhythm',
      node: (
        <Slide eyebrow="Your rhythm" title={`Peak listening: around ${hourLabel(w.peakHour)}.`}>
          {w.busiestDay && (
            <p className="text-lg opacity-90">
              Your biggest day was {dayLabel(w.busiestDay.date)}, with{' '}
              {fmt.format(w.busiestDay.minutes)} minutes.
            </p>
          )}
          <figure>
            <div className="flex h-36 items-end gap-1.5" aria-hidden>
              {w.monthlyMinutes.map((m, i) => (
                <div key={MONTHS[i]} className="flex flex-1 flex-col items-center gap-1">
                  <div
                    className="w-full rounded-t-md bg-current opacity-80"
                    style={{ height: `${Math.max(2, (m / peak) * 100)}%` }}
                  />
                  <span className="text-[0.625rem] opacity-80">{MONTHS[i]}</span>
                </div>
              ))}
            </div>
            <figcaption className="sr-only">
              Minutes per month: {w.monthlyMinutes.map((m, i) => `${MONTHS[i]} ${m}`).join(', ')}.
            </figcaption>
          </figure>
        </Slide>
      ),
    });
  }
  return slides;
}

/** Year in review, told as a handful of slides. No auto-advance; arrows, swipe-free buttons and keys. */
export default function WrappedPage() {
  const [year, setYear] = useState<number | undefined>();
  const [index, setIndex] = useState(0);
  const q = useQuery({
    queryKey: ['wrapped', year ?? 'latest'],
    queryFn: () => wrappedApi.get(year),
  });
  const slides = q.data ? slidesFor(q.data) : [];
  const count = slides.length;
  const go = useCallback((i: number) => setIndex(Math.max(0, Math.min(i, count - 1))), [count]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el?.closest('input, select, textarea, [role="slider"]')) return;
      if (e.key === 'ArrowRight') go(index + 1);
      else if (e.key === 'ArrowLeft') go(index - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, index]);

  if (q.error) return <PageError error={q.error} onRetry={() => void q.refetch()} />;

  const w = q.data;
  const years = w ? Array.from(new Set([w.year, ...w.availableYears])).sort((a, b) => b - a) : [];
  const current = slides[Math.min(index, count - 1)];

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6 px-4 pb-16 pt-20 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 font-display text-3xl font-bold">
          <Sparkles className="size-7 text-accent-text" aria-hidden /> Wrapped
        </h1>
        {years.length > 1 && (
          <select
            aria-label="Year"
            value={w?.year}
            onChange={(e) => {
              setYear(Number(e.target.value));
              setIndex(0);
            }}
            className="h-11 rounded-lg border border-foreground/15 bg-elevated px-3 text-sm"
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        )}
      </div>

      {!w ? (
        <Skeleton className="h-[30rem] w-full rounded-2xl" />
      ) : w.totalPlays === 0 && w.totalMinutes === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-2xl bg-surface p-8">
          <h2 className="font-display text-2xl font-bold">Nothing to wrap for {w.year} yet</h2>
          <p className="text-muted">
            Listen to a few songs and your year in review will appear here.
          </p>
          <Link to="/" className="font-semibold underline">
            Find something to play
          </Link>
        </div>
      ) : (
        <section
          aria-roledescription="carousel"
          aria-label={`Your ${w.year} Wrapped`}
          className="relative overflow-hidden rounded-2xl bg-accent-gradient p-6 text-accent-foreground shadow-lift sm:p-10"
        >
          <div
            role="group"
            aria-roledescription="slide"
            aria-label={`${index + 1} of ${count}: ${current?.label ?? ''}`}
            aria-live="polite"
            key={current?.id}
          >
            {current?.node}
          </div>
          <div className="mt-8 flex items-center justify-between gap-4">
            <IconButton
              label="Previous slide"
              icon={<ChevronLeft aria-hidden />}
              variant="solid"
              disabled={index === 0}
              onClick={() => go(index - 1)}
            />
            <div className="flex gap-2">
              {slides.map((s, i) => (
                <button
                  key={s.id}
                  type="button"
                  aria-label={`Go to slide ${i + 1}: ${s.label}`}
                  aria-current={i === index ? 'step' : undefined}
                  onClick={() => go(i)}
                  className="grid size-11 place-items-center"
                >
                  <span
                    className={cn(
                      'block h-2 rounded-full bg-current transition-all',
                      i === index ? 'w-6' : 'w-2 opacity-50',
                    )}
                  />
                </button>
              ))}
            </div>
            <IconButton
              label="Next slide"
              icon={<ChevronRight aria-hidden />}
              variant="solid"
              disabled={index >= count - 1}
              onClick={() => go(index + 1)}
            />
          </div>
        </section>
      )}
    </div>
  );
}
