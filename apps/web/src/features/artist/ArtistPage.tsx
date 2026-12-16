import { useQuery } from '@tanstack/react-query';
import { BadgeCheck, Link2, Radio, User } from 'lucide-react';
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { ActionBar, PageHero } from '@/components/page/PageHero';
import { CollectionPlayButton, FollowButton } from '@/components/page/actions';
import { Rail, RailItem } from '@/components/page/Rail';
import { ActionMenuButton } from '@/components/ui/menu';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { catalogApi, catalogKeys } from '@/features/catalog/api';
import { TrackList } from '@/features/catalog/TrackList';
import { albumCard, artistCard, playlistCard } from '@/features/catalog/to-ui';
import { PageError, PageLoading } from '@/features/errors/PageStates';
import { useIsSaved, useToggleSaved } from '@/features/library/hooks';
import { PlayableCard } from '@/features/player/PlayableCard';
import { usePlayActions } from '@/features/player/use-play-actions';
import { copyLink } from '@/lib/share';

const nf = new Intl.NumberFormat(undefined, { notation: 'compact' });

export default function ArtistPage() {
  const { id = '' } = useParams();
  const { playList, startRadio } = usePlayActions();
  const following = useIsSaved('artist', id);
  const toggleFollow = useToggleSaved('artist');
  const [showAll, setShowAll] = useState(false);
  const {
    data: artist,
    isPending,
    error,
    refetch,
  } = useQuery({
    queryKey: catalogKeys.artist(id),
    queryFn: () => catalogApi.artist(id),
  });
  if (isPending) return <PageLoading />;
  if (error || !artist) return <PageError error={error} onRetry={() => void refetch()} />;

  const context = { type: 'artist' as const, id: artist.id };
  const top = showAll ? artist.topTracks : artist.topTracks.slice(0, 5);
  return (
    <div className="pb-10">
      <PageHero
        eyebrow={artist.verified ? 'Verified artist' : 'Artist'}
        title={artist.name}
        imageUrl={artist.imageUrl}
        imageBlurhash={artist.imageBlurhash}
        fallbackIcon={User}
        round
        meta={
          <>
            {artist.verified && <BadgeCheck aria-hidden className="size-4 text-accent-text" />}
            {artist.followerCount > 0 && (
              <span className="text-muted">{nf.format(artist.followerCount)} followers</span>
            )}
            {artist.genres.length > 0 && (
              <span className="text-muted">
                {artist.followerCount > 0 && '• '}
                {artist.genres.map((g) => g.name).join(', ')}
              </span>
            )}
          </>
        }
      />
      <ActionBar>
        <CollectionPlayButton
          context={context}
          label={artist.name}
          disabled={artist.topTracks.length === 0}
          onPlay={() => playList(artist.topTracks, 0, context)}
        />
        <FollowButton
          following={following}
          name={artist.name}
          onToggle={() => toggleFollow(artist.id, following)}
        />
        <ActionMenuButton
          label={`More options for ${artist.name}`}
          size="lg"
          items={[
            {
              id: 'radio',
              label: 'Go to artist radio',
              icon: Radio,
              onSelect: () => void startRadio(`artist:${artist.id}`),
            },
            {
              id: 'share',
              label: 'Copy artist link',
              icon: Link2,
              onSelect: () => void copyLink(`/artist/${artist.id}`, artist.name),
            },
          ]}
        />
      </ActionBar>

      {artist.topTracks.length > 0 && (
        <section aria-labelledby="popular" className="px-2 sm:px-4">
          <h2 id="popular" className="mb-2 px-2 font-display text-2xl font-bold">
            Popular
          </h2>
          <TrackList tracks={top} label="Popular tracks" context={context} />
          {artist.topTracks.length > 5 && (
            <button
              type="button"
              onClick={() => setShowAll((v) => !v)}
              aria-expanded={showAll}
              className="mt-2 min-h-11 px-4 text-sm font-bold text-muted hover:text-foreground"
            >
              {showAll ? 'Show less' : 'See more'}
            </button>
          )}
        </section>
      )}

      {(artist.albums.length > 0 || artist.singles.length > 0) && (
        <section aria-labelledby="discography" className="mt-10 px-4 sm:px-6">
          <h2 id="discography" className="mb-3 font-display text-2xl font-bold">
            Discography
          </h2>
          <Tabs defaultValue={artist.albums.length ? 'albums' : 'singles'}>
            <TabsList aria-label="Release type">
              {artist.albums.length > 0 && <TabsTrigger value="albums">Albums</TabsTrigger>}
              {artist.singles.length > 0 && (
                <TabsTrigger value="singles">Singles and EPs</TabsTrigger>
              )}
            </TabsList>
            {(['albums', 'singles'] as const).map((k) => (
              <TabsContent key={k} value={k} className="mt-4">
                <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
                  {artist[k].map((a) => (
                    <li key={a.id}>
                      <PlayableCard {...albumCard(a, 'year')} play={{ type: 'album', id: a.id }} />
                    </li>
                  ))}
                </ul>
              </TabsContent>
            ))}
          </Tabs>
        </section>
      )}

      <div className="mt-10 flex flex-col gap-10">
        {artist.related.length > 0 && (
          <Rail id="related" title="Fans also like">
            {artist.related.map((a) => (
              <RailItem key={a.id}>
                <PlayableCard {...artistCard(a)} play={{ type: 'artist', id: a.id }} />
              </RailItem>
            ))}
          </Rail>
        )}
        {artist.appearsOn.length > 0 && (
          <Rail id="appears-on" title="Appears on">
            {artist.appearsOn.map((p) => (
              <RailItem key={p.id}>
                <PlayableCard {...playlistCard(p)} play={{ type: 'playlist', id: p.id }} />
              </RailItem>
            ))}
          </Rail>
        )}
      </div>

      {artist.bio && (
        <section aria-labelledby="about" className="mt-10 px-4 sm:px-6">
          <h2 id="about" className="mb-3 font-display text-2xl font-bold">
            About
          </h2>
          <p className="max-w-prose whitespace-pre-line text-muted">{artist.bio}</p>
        </section>
      )}
    </div>
  );
}
