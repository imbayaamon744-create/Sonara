import type { PodcastDirectoryResult, PodcastSummary } from '@sonara/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Mic2, Search } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Rail, RailItem } from '@/components/page/Rail';
import { MediaCard } from '@/components/ui/media-card';
import { MediaCardSkeleton } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api';
import { artworkSrcSet } from '@/lib/artwork-url';
import { useDebouncedValue } from '@/lib/hooks/use-debounced-value';
import { toast } from '@/lib/toast';
import { PageError } from '@/features/errors/PageStates';
import { podcastApi, podcastKeys } from './api';
import { EpisodeRow } from './EpisodeRow';

const showCard = (p: PodcastSummary) => (
  <MediaCard
    kind="podcast"
    title={p.title}
    subtitle={p.publisher}
    href={`/podcast/${p.id}`}
    image={{ src: p.imageUrl, srcSet: artworkSrcSet(p.imageUrl) }}
  />
);

/** Podcasts home: your shows, continue listening, new episodes, categories and directory search. */
export default function PodcastsPage() {
  const [q, setQ] = useState('');
  const term = useDebouncedValue(q.trim(), 350);
  const browse = useQuery({ queryKey: podcastKeys.browse, queryFn: podcastApi.browse });

  return (
    <div className="flex flex-col gap-10 pb-10 pt-20">
      <header className="flex flex-col gap-4 px-4 sm:px-6">
        <h1 className="font-display text-3xl font-bold">Podcasts</h1>
        <label className="relative block max-w-xl">
          <span className="sr-only">Find a podcast</span>
          <Search
            aria-hidden
            className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted"
          />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Find a podcast"
            className="h-12 w-full rounded-full bg-elevated pl-12 pr-4 text-base placeholder:text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          />
        </label>
      </header>

      {term.length >= 2 ? (
        <DirectoryResults term={term} />
      ) : browse.isPending ? (
        <ul className="grid grid-cols-2 gap-4 px-4 sm:grid-cols-4 sm:px-6 lg:grid-cols-6">
          {Array.from({ length: 6 }, (_, i) => (
            <li key={i}>
              <MediaCardSkeleton />
            </li>
          ))}
        </ul>
      ) : browse.isError ? (
        <PageError error={browse.error} onRetry={() => void browse.refetch()} />
      ) : (
        <>
          {browse.data.continueListening.length > 0 && (
            <section aria-labelledby="continue" className="px-4 sm:px-6">
              <h2 id="continue" className="mb-1 font-display text-2xl font-bold">
                Continue listening
              </h2>
              <ul>
                {browse.data.continueListening.slice(0, 4).map((ep) => (
                  <EpisodeRow key={ep.id} episode={ep} podcast={ep.podcast} showPodcast />
                ))}
              </ul>
            </section>
          )}
          {browse.data.subscriptions.length > 0 && (
            <Rail id="your-shows" title="Your shows">
              {browse.data.subscriptions.map((p) => (
                <RailItem key={p.id}>{showCard(p)}</RailItem>
              ))}
            </Rail>
          )}
          {browse.data.latestFromSubscriptions.length > 0 && (
            <section aria-labelledby="new-eps" className="px-4 sm:px-6">
              <h2 id="new-eps" className="mb-1 font-display text-2xl font-bold">
                New episodes
              </h2>
              <ul>
                {browse.data.latestFromSubscriptions.slice(0, 6).map((ep) => (
                  <EpisodeRow key={ep.id} episode={ep} podcast={ep.podcast} showPodcast />
                ))}
              </ul>
            </section>
          )}
          {browse.data.categories.map((c) => (
            <Rail key={c.name} id={`cat-${c.name}`} title={c.name}>
              {c.podcasts.map((p) => (
                <RailItem key={p.id}>{showCard(p)}</RailItem>
              ))}
            </Rail>
          ))}
          {browse.data.categories.length === 0 && browse.data.subscriptions.length === 0 && (
            <div className="flex flex-col items-center gap-3 px-6 text-center text-muted">
              <Mic2 aria-hidden className="size-10" />
              <p>Search above to find shows to follow.</p>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function DirectoryResults({ term }: { term: string }) {
  const navigate = useNavigate();
  const { data, isPending, isError } = useQuery({
    queryKey: podcastKeys.discover(term),
    queryFn: ({ signal }) => podcastApi.discover(term, signal),
    staleTime: 10 * 60_000,
  });
  const open = useMutation({
    mutationFn: async (r: PodcastDirectoryResult) =>
      r.podcastId ?? (await podcastApi.importShow(r.itunesId)).id,
    onSuccess: (id) => navigate(`/podcast/${id}`),
    onError: (e) =>
      toast.error(e instanceof ApiError ? e.message : 'Couldn’t open that show. Try again.'),
  });
  if (isPending)
    return (
      <p role="status" className="px-4 text-muted sm:px-6">
        Searching…
      </p>
    );
  if (isError || !data.length)
    return (
      <p role="status" className="px-4 text-muted sm:px-6">
        {isError ? 'Search isn’t available right now.' : `No shows found for “${term}”.`}
      </p>
    );
  return (
    <section aria-label="Podcast results" className="px-4 sm:px-6">
      <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5 2xl:grid-cols-6">
        {data.map((r) => (
          <li key={r.itunesId}>
            <button
              type="button"
              onClick={() => open.mutate(r)}
              disabled={open.isPending}
              className="flex w-full flex-col gap-2 rounded-xl p-2 text-left transition-colors can-hover:hover:bg-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
            >
              <img
                src={r.imageUrl ?? undefined}
                alt=""
                loading="lazy"
                className="aspect-square w-full rounded-lg bg-elevated object-cover"
              />
              <span className="line-clamp-2 font-semibold">{r.title}</span>
              <span className="truncate text-sm text-muted">{r.publisher}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
