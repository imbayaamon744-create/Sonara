import { useQuery } from '@tanstack/react-query';
import { Shapes } from 'lucide-react';
import { useParams } from 'react-router-dom';
import { ActionBar, PageHero } from '@/components/page/PageHero';
import { CollectionPlayButton } from '@/components/page/actions';
import { Rail, RailItem } from '@/components/page/Rail';
import { catalogApi, catalogKeys } from '@/features/catalog/api';
import { TrackList } from '@/features/catalog/TrackList';
import { albumCard, artistCard, playlistCard } from '@/features/catalog/to-ui';
import { PageError, PageLoading } from '@/features/errors/PageStates';
import { PlayableCard } from '@/features/player/PlayableCard';
import { usePlayActions } from '@/features/player/use-play-actions';

export default function GenrePage() {
  const { slug = '' } = useParams();
  const { startRadio, playList } = usePlayActions();
  const {
    data: g,
    isPending,
    error,
    refetch,
  } = useQuery({
    queryKey: catalogKeys.genre(slug),
    queryFn: () => catalogApi.genre(slug),
  });
  if (isPending) return <PageLoading />;
  if (error || !g) return <PageError error={error} onRetry={() => void refetch()} />;
  const context = { type: 'genre' as const, id: g.slug };
  return (
    <div className="pb-10">
      <PageHero
        eyebrow="Genre"
        title={g.name}
        imageUrl={g.imageUrl}
        color={g.color}
        fallbackIcon={Shapes}
        art={false}
        meta={<span className="text-muted">{g.topTracks.length} popular songs</span>}
      />
      <ActionBar>
        <CollectionPlayButton
          context={context}
          label={g.name}
          disabled={g.topTracks.length === 0}
          onPlay={() => playList(g.topTracks, 0, context)}
        />
        <button
          type="button"
          onClick={() => void startRadio(`genre:${g.slug}`)}
          className="min-h-11 rounded-full border border-foreground/40 px-5 text-sm font-bold hover:border-foreground"
        >
          Start {g.name} radio
        </button>
      </ActionBar>
      <div className="flex flex-col gap-10">
        {g.playlists.length > 0 && (
          <Rail id="genre-playlists" title={`${g.name} playlists`}>
            {g.playlists.map((p) => (
              <RailItem key={p.id}>
                <PlayableCard {...playlistCard(p)} play={{ type: 'playlist', id: p.id }} />
              </RailItem>
            ))}
          </Rail>
        )}
        {g.topTracks.length > 0 && (
          <section aria-labelledby="genre-top" className="px-2 sm:px-4">
            <h2 id="genre-top" className="mb-2 px-2 font-display text-2xl font-bold">
              Popular {g.name} songs
            </h2>
            <TrackList
              tracks={g.topTracks.slice(0, 10)}
              label={`Popular ${g.name} songs`}
              context={context}
            />
          </section>
        )}
        {g.artists.length > 0 && (
          <Rail id="genre-artists" title="Artists">
            {g.artists.map((a) => (
              <RailItem key={a.id}>
                <PlayableCard {...artistCard(a)} play={{ type: 'artist', id: a.id }} />
              </RailItem>
            ))}
          </Rail>
        )}
        {g.newReleases.length > 0 && (
          <Rail id="genre-new" title="New releases">
            {g.newReleases.map((a) => (
              <RailItem key={a.id}>
                <PlayableCard {...albumCard(a)} play={{ type: 'album', id: a.id }} />
              </RailItem>
            ))}
          </Rail>
        )}
      </div>
    </div>
  );
}
