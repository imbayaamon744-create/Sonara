import type {
  AlbumSummary,
  ArtistSummary,
  PlaylistSummary,
  SearchResults,
  SearchSuggestion,
  SearchType,
  TrackSummary,
} from '@sonara/shared';
import { useQuery } from '@tanstack/react-query';
import { Clock, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Artwork } from '@/components/ui/artwork';
import { Button } from '@/components/ui/button';
import { MediaCard } from '@/components/ui/media-card';
import { MediaCardSkeleton, TrackRowSkeleton } from '@/components/ui/skeleton';
import { artworkSrcSet } from '@/lib/artwork-url';
import { cn } from '@/lib/cn';
import { catalogApi, catalogKeys } from '../catalog/api';
import { albumCard, artistCard, artistLine, playlistCard } from '../catalog/to-ui';
import { TrackList } from '../catalog/TrackList';
import { PlayableCard } from '../player/PlayableCard';
import { BrowseGenres } from './BrowseGenres';
import { hrefFor, useRecentSearches, type RecentSearch } from './recent-searches';
import { SearchBox } from './SearchBox';

const FILTERS: { type: SearchType; label: string }[] = [
  { type: 'all', label: 'All' },
  { type: 'track', label: 'Songs' },
  { type: 'artist', label: 'Artists' },
  { type: 'album', label: 'Albums' },
  { type: 'playlist', label: 'Playlists' },
  { type: 'profile', label: 'Profiles' },
  { type: 'podcast', label: 'Podcasts' },
];
const isType = (v: string | null): v is SearchType => FILTERS.some((f) => f.type === v);

export default function SearchPage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const urlQ = params.get('q') ?? '';
  const type: SearchType = isType(params.get('type')) ? (params.get('type') as SearchType) : 'all';
  const [input, setInput] = useState(urlQ);
  const addRecent = useRecentSearches((s) => s.add);

  // Typing writes the URL after a pause (replace, so each keystroke isn't a history entry).
  // `pushedQ` remembers that write so the late router update doesn't overwrite what the user
  // has typed (or cleared) since; any other URL change (Back/Forward, links) updates the box.
  const [syncedQ, setSyncedQ] = useState(urlQ);
  const [pushedQ, setPushedQ] = useState<string | null>(null);
  if (urlQ !== syncedQ) {
    setSyncedQ(urlQ);
    if (pushedQ !== null && urlQ === pushedQ) setPushedQ(null);
    else if (urlQ.trim() !== input.trim()) setInput(urlQ);
  }

  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const onType = (value: string) => {
    setInput(value);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const typed = value.trim();
      setParams(
        (prev) => {
          if ((prev.get('q') ?? '') === typed) return prev;
          const next = new URLSearchParams(prev);
          if (typed) next.set('q', typed);
          else next.delete('q');
          setPushedQ(next.get('q') ?? '');
          return next;
        },
        { replace: true },
      );
    }, 300);
  };

  const q = urlQ.trim();
  const results = useQuery({
    queryKey: catalogKeys.search(q, type),
    queryFn: ({ signal }) => catalogApi.search(q, type, signal),
    enabled: q.length > 0,
    placeholderData: (prev) =>
      prev?.query && q.startsWith(prev.query.slice(0, 1)) ? prev : undefined,
    staleTime: 30_000,
  });

  const setType = (t: SearchType) => {
    const next = new URLSearchParams(params);
    if (t === 'all') next.delete('type');
    else next.set('type', t);
    setParams(next);
  };

  const pick = (s: SearchSuggestion) => {
    addRecent({
      type: s.type,
      id: s.id,
      label: s.label,
      sublabel: s.sublabel,
      imageUrl: s.imageUrl,
    });
    navigate(hrefFor(s));
  };

  return (
    <div className="px-4 pb-8 pt-20 sm:px-6">
      <h1 className="sr-only">Search</h1>
      <SearchBox
        value={input}
        onChange={onType}
        onSubmit={(query) => {
          addRecent({ type: 'query', id: query, label: query });
          const next = new URLSearchParams(params);
          next.set('q', query);
          setParams(next);
        }}
        onPick={pick}
        settledQuery={results.data && !results.isPlaceholderData ? results.data.query : undefined}
        autoFocus={!q}
      />

      {q ? (
        <>
          <div
            role="group"
            aria-label="Filter results"
            className="-mx-1 mt-4 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none]"
          >
            {FILTERS.map((f) => (
              <button
                key={f.type}
                type="button"
                aria-pressed={type === f.type}
                onClick={() => setType(f.type)}
                className={cn(
                  'h-9 shrink-0 rounded-full px-4 text-sm font-semibold transition-colors touch:h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
                  type === f.type
                    ? 'bg-foreground text-background'
                    : 'bg-elevated text-foreground can-hover:hover:bg-foreground/15',
                )}
              >
                {f.label}
              </button>
            ))}
          </div>
          <div aria-live="polite" aria-busy={results.isFetching} className="mt-6">
            {results.isError ? (
              <p role="alert" className="text-muted">
                Search isn’t working right now. {results.error.message}
              </p>
            ) : results.data ? (
              <Results data={results.data} type={type} onRecent={addRecent} />
            ) : (
              <ResultsSkeleton />
            )}
          </div>
        </>
      ) : (
        <>
          <RecentSearches />
          <BrowseGenres />
        </>
      )}
    </div>
  );
}

function Results({
  data,
  type,
  onRecent,
}: {
  data: SearchResults;
  type: SearchType;
  onRecent: (r: RecentSearch) => void;
}) {
  const empty =
    !data.tracks.length &&
    !data.artists.length &&
    !data.albums.length &&
    !data.playlists.length &&
    !data.profiles.length &&
    !data.podcasts.length;
  if (empty) {
    return (
      <div className="py-12 text-center">
        <h2 className="text-xl font-bold">No results found for “{data.query}”</h2>
        <p className="mt-2 text-muted">Check the spelling, or try fewer or different keywords.</p>
      </div>
    );
  }
  const remember = (r: RecentSearch) => () => onRecent(r);
  const grid =
    'grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6';

  if (type !== 'all') {
    return (
      <>
        {type === 'track' && (
          <TrackList tracks={data.tracks} label="Songs" context={{ type: 'search', id: null }} />
        )}
        {type === 'artist' && (
          <div className={grid}>
            {data.artists.map((a) => (
              <PlayableCard key={a.id} {...artistCard(a)} play={{ type: 'artist', id: a.id }} />
            ))}
          </div>
        )}
        {type === 'album' && (
          <div className={grid}>
            {data.albums.map((a) => (
              <PlayableCard key={a.id} {...albumCard(a)} play={{ type: 'album', id: a.id }} />
            ))}
          </div>
        )}
        {type === 'playlist' && (
          <div className={grid}>
            {data.playlists.map((p) => (
              <PlayableCard key={p.id} {...playlistCard(p)} play={{ type: 'playlist', id: p.id }} />
            ))}
          </div>
        )}
        {type === 'profile' && (
          <div className={grid}>
            {data.profiles.map((p) => (
              <MediaCard
                key={p.id}
                kind="artist"
                title={p.displayName}
                subtitle="Profile"
                href={`/user/${p.username}`}
                image={{ src: p.avatarUrl }}
              />
            ))}
          </div>
        )}
        {type === 'podcast' && (
          <div className={grid}>
            {data.podcasts.map((p) => (
              <MediaCard
                key={p.id}
                kind="podcast"
                title={p.title}
                subtitle={p.publisher}
                href={`/podcast/${p.id}`}
                image={{ src: p.imageUrl, srcSet: artworkSrcSet(p.imageUrl) }}
              />
            ))}
          </div>
        )}
      </>
    );
  }

  const top = data.top;
  return (
    <div className="flex flex-col gap-10">
      {(top || data.tracks.length > 0) && (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          {top && (
            <section aria-labelledby="top-result">
              <h2 id="top-result" className="mb-4 text-2xl font-bold">
                Top result
              </h2>
              <TopResult top={top} onOpen={onRecent} />
            </section>
          )}
          {data.tracks.length > 0 && (
            <section aria-labelledby="songs" className={cn(!top && 'lg:col-span-2')}>
              <h2 id="songs" className="mb-2 text-2xl font-bold">
                Songs
              </h2>
              <TrackList
                tracks={data.tracks.slice(0, 4)}
                label="Songs"
                showAlbum={false}
                context={{ type: 'search', id: null }}
              />
            </section>
          )}
        </div>
      )}
      {data.artists.length > 0 && (
        <Section title="Artists">
          {data.artists.map((a) => (
            <div
              key={a.id}
              onClickCapture={remember({
                type: 'artist',
                id: a.id,
                label: a.name,
                sublabel: 'Artist',
                imageUrl: a.imageUrl,
              })}
            >
              <PlayableCard {...artistCard(a)} play={{ type: 'artist', id: a.id }} />
            </div>
          ))}
        </Section>
      )}
      {data.albums.length > 0 && (
        <Section title="Albums">
          {data.albums.map((a) => (
            <PlayableCard key={a.id} {...albumCard(a)} play={{ type: 'album', id: a.id }} />
          ))}
        </Section>
      )}
      {data.playlists.length > 0 && (
        <Section title="Playlists">
          {data.playlists.map((p) => (
            <PlayableCard key={p.id} {...playlistCard(p)} play={{ type: 'playlist', id: p.id }} />
          ))}
        </Section>
      )}
      {data.podcasts.length > 0 && (
        <Section title="Podcasts">
          {data.podcasts.map((p) => (
            <MediaCard
              key={p.id}
              kind="podcast"
              title={p.title}
              subtitle={p.publisher}
              href={`/podcast/${p.id}`}
              image={{ src: p.imageUrl }}
            />
          ))}
        </Section>
      )}
      {data.profiles.length > 0 && (
        <Section title="Profiles">
          {data.profiles.map((p) => (
            <MediaCard
              key={p.id}
              kind="artist"
              title={p.displayName}
              subtitle="Profile"
              href={`/user/${p.username}`}
              image={{ src: p.avatarUrl }}
            />
          ))}
        </Section>
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const id = `sec-${title.toLowerCase()}`;
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="mb-4 text-2xl font-bold">
        {title}
      </h2>
      <div className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 [&>*:nth-child(n+7)]:hidden sm:[&>*:nth-child(n+7)]:block lg:[&>*:nth-child(n+9)]:hidden xl:[&>*:nth-child(n+9)]:block">
        {children}
      </div>
    </section>
  );
}

interface TopInfo {
  title: string;
  sub: string;
  img: string | null;
  href: string;
  round: boolean;
}

function describeTop(top: NonNullable<SearchResults['top']>): TopInfo {
  switch (top.type) {
    case 'artist': {
      const a = top.item as ArtistSummary;
      return {
        title: a.name,
        sub: 'Artist',
        img: a.imageUrl,
        href: `/artist/${a.id}`,
        round: true,
      };
    }
    case 'track': {
      const t = top.item as TrackSummary;
      return {
        title: t.title,
        sub: `Song • ${artistLine(t)}`,
        img: t.album?.imageUrl ?? null,
        href: `/track/${t.id}`,
        round: false,
      };
    }
    case 'album': {
      const a = top.item as AlbumSummary;
      return {
        title: a.title,
        sub: `Album • ${a.artists.map((x) => x.name).join(', ')}`,
        img: a.imageUrl,
        href: `/album/${a.id}`,
        round: false,
      };
    }
    case 'playlist': {
      const p = top.item as PlaylistSummary;
      return {
        title: p.title,
        sub: 'Playlist',
        img: p.imageUrl,
        href: `/playlist/${p.id}`,
        round: false,
      };
    }
  }
}

function TopResult({
  top,
  onOpen,
}: {
  top: NonNullable<SearchResults['top']>;
  onOpen: (r: RecentSearch) => void;
}) {
  const info = describeTop(top);
  return (
    <Link
      to={info.href}
      onClick={() =>
        onOpen({
          type: top.type,
          id: top.item.id,
          label: info.title,
          sublabel: info.sub,
          imageUrl: info.img,
        })
      }
      className="group flex flex-col gap-4 rounded-xl bg-surface p-5 transition-colors can-hover:hover:bg-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
    >
      <Artwork
        src={info.img}
        srcSet={artworkSrcSet(info.img)}
        sizes="96px"
        alt=""
        shape={info.round ? 'round' : 'rounded'}
        className="size-24"
      />
      <span>
        <span className="line-clamp-2 text-3xl font-bold">{info.title}</span>
        <span className="mt-1 block text-sm font-medium text-muted">{info.sub}</span>
      </span>
    </Link>
  );
}

function RecentSearches() {
  const { items, remove, clear } = useRecentSearches();
  if (!items.length) return null;
  return (
    <section aria-labelledby="recent" className="mt-8">
      <div className="mb-4 flex items-center justify-between">
        <h2 id="recent" className="text-2xl font-bold">
          Recent searches
        </h2>
        <Button variant="ghost" size="sm" onClick={clear}>
          Clear all
        </Button>
      </div>
      <ul className="flex flex-col">
        {items.map((r) => (
          <li
            key={`${r.type}:${r.id}`}
            className="flex min-h-14 items-center gap-3 rounded-lg px-2 can-hover:hover:bg-foreground/[0.06]"
          >
            {r.type === 'query' ? (
              <span className="flex size-12 shrink-0 items-center justify-center rounded-md bg-elevated text-muted">
                <Clock aria-hidden className="size-5" />
              </span>
            ) : (
              <Artwork
                src={r.imageUrl}
                alt=""
                shape={r.type === 'artist' ? 'round' : 'rounded'}
                className="size-12 shrink-0 rounded-md"
              />
            )}
            <Link
              to={hrefFor(r)}
              className="min-w-0 flex-1 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <span className="block truncate font-medium">{r.label}</span>
              {r.sublabel && (
                <span className="block truncate text-sm text-muted">{r.sublabel}</span>
              )}
            </Link>
            <button
              type="button"
              aria-label={`Remove ${r.label} from recent searches`}
              onClick={() => remove(r)}
              className="flex size-11 shrink-0 items-center justify-center rounded-full text-muted can-hover:hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <X aria-hidden className="size-5" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ResultsSkeleton() {
  return (
    <div role="status" className="flex flex-col gap-8">
      <span className="sr-only">Searching…</span>
      <div className="flex flex-col gap-1">
        {Array.from({ length: 4 }, (_, i) => (
          <TrackRowSkeleton key={i} />
        ))}
      </div>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        {Array.from({ length: 5 }, (_, i) => (
          <MediaCardSkeleton key={i} />
        ))}
      </div>
    </div>
  );
}
