import { formatDuration } from '@sonara/shared';
import { useQuery } from '@tanstack/react-query';
import { Disc3, Link2, ListEnd, Radio, User } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ActionBar, PageHero } from '@/components/page/PageHero';
import { CollectionPlayButton, SaveButton } from '@/components/page/actions';
import { Rail, RailItem } from '@/components/page/Rail';
import { ActionMenuButton } from '@/components/ui/menu';
import { catalogApi, catalogKeys } from '@/features/catalog/api';
import { TrackList } from '@/features/catalog/TrackList';
import { albumCard } from '@/features/catalog/to-ui';
import { PageError, PageLoading } from '@/features/errors/PageStates';
import { PlayableCard } from '@/features/player/PlayableCard';
import { usePlayer } from '@/features/player/player-store';
import { usePlayActions } from '@/features/player/use-play-actions';
import { copyLink } from '@/lib/share';
import { toast } from '@/lib/toast';

const TYPE = { ALBUM: 'Album', SINGLE: 'Single', EP: 'EP', COMPILATION: 'Compilation' } as const;

export default function AlbumPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { playList, startRadio } = usePlayActions();
  const {
    data: album,
    isPending,
    error,
    refetch,
  } = useQuery({
    queryKey: catalogKeys.album(id),
    queryFn: () => catalogApi.album(id),
  });
  if (isPending) return <PageLoading />;
  if (error || !album) return <PageError error={error} onRetry={() => void refetch()} />;

  const context = { type: 'album' as const, id: album.id };
  const artist = album.artists[0];
  const minutes = Math.round(album.totalDurationMs / 60_000);
  return (
    <div className="pb-10">
      <PageHero
        eyebrow={TYPE[album.albumType]}
        title={album.title}
        imageUrl={album.imageUrl}
        imageBlurhash={album.imageBlurhash}
        fallbackIcon={Disc3}
        meta={
          <>
            {album.artists.map((a, i) => (
              <span key={a.id} className="font-semibold">
                {i > 0 && ', '}
                <Link to={`/artist/${a.id}`} className="hover:underline">
                  {a.name}
                </Link>
              </span>
            ))}
            {album.releaseDate && (
              <span className="text-muted">• {album.releaseDate.slice(0, 4)}</span>
            )}
            <span className="text-muted">
              • {album.tracks.length} {album.tracks.length === 1 ? 'song' : 'songs'},{' '}
              {minutes >= 1 ? `${minutes} min` : formatDuration(album.totalDurationMs)}
            </span>
          </>
        }
      />
      <ActionBar>
        <CollectionPlayButton
          context={context}
          label={album.title}
          disabled={album.tracks.length === 0}
          onPlay={() => playList(album.tracks, 0, context)}
        />
        <SaveButton kind="album" id={album.id} name={album.title} />
        <ActionMenuButton
          label={`More options for ${album.title}`}
          size="lg"
          items={[
            {
              id: 'queue',
              label: 'Add to queue',
              icon: ListEnd,
              onSelect: () => {
                usePlayer
                  .getState()
                  .addToQueue(album.tracks.filter((t) => t.streamKind !== 'NONE'));
                toast.success('Added to queue');
              },
            },
            {
              id: 'radio',
              label: 'Go to album radio',
              icon: Radio,
              onSelect: () => void startRadio(`album:${album.id}`),
            },
            ...(artist
              ? [
                  {
                    id: 'artist',
                    label: 'Go to artist',
                    icon: User,
                    onSelect: () => navigate(`/artist/${artist.id}`),
                  },
                ]
              : []),
            { kind: 'separator', id: 'sep' },
            {
              id: 'share',
              label: 'Copy album link',
              icon: Link2,
              onSelect: () => void copyLink(`/album/${album.id}`, album.title),
            },
          ]}
        />
      </ActionBar>
      <div className="px-2 sm:px-4">
        <TrackList
          tracks={album.tracks}
          label={`${album.title} tracks`}
          context={context}
          showAlbum={false}
          showArtwork={false}
        />
      </div>
      {album.label && <p className="mt-6 px-4 text-xs text-muted sm:px-6">© {album.label}</p>}
      {album.moreByArtist.length > 0 && artist && (
        <div className="mt-10">
          <Rail id="more-by" title={`More by ${artist.name}`} href={`/artist/${artist.id}`}>
            {album.moreByArtist.map((a) => (
              <RailItem key={a.id}>
                <PlayableCard {...albumCard(a, 'year')} play={{ type: 'album', id: a.id }} />
              </RailItem>
            ))}
          </Rail>
        </div>
      )}
    </div>
  );
}
