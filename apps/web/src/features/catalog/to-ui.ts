import type {
  AlbumSummary,
  ArtistSummary,
  HomeItem,
  PlaylistSummary,
  TrackSummary,
} from '@sonara/shared';
import type { MediaCardProps } from '@/components/ui/media-card';
import type { TrackRowData } from '@/components/ui/track-row';
import { artworkSrcSet } from '@/lib/artwork-url';
import { blurhashToDataUrl } from '@/lib/blurhash';

export const toRow = (t: TrackSummary): TrackRowData => ({
  id: t.id,
  title: t.title,
  artists: t.artists,
  album: t.album,
  durationMs: t.durationMs,
  artworkUrl: t.album?.imageUrl ?? null,
  explicit: t.explicit,
  isPreview: t.streamKind === 'PREVIEW',
});

const image = (src: string | null, blurhash?: string | null) => {
  const placeholder = blurhashToDataUrl(blurhash);
  return {
    src,
    srcSet: artworkSrcSet(src),
    ...(placeholder && { placeholder: { image: placeholder } }),
  };
};
const year = (d: string | null) => (d ? d.slice(0, 4) : null);
const typeLabel = {
  ALBUM: 'Album',
  SINGLE: 'Single',
  EP: 'EP',
  COMPILATION: 'Compilation',
} as const;

type Card = Pick<MediaCardProps, 'kind' | 'title' | 'subtitle' | 'href' | 'image'>;

export const albumCard = (a: AlbumSummary, subtitle: 'artist' | 'year' = 'artist'): Card => ({
  kind: 'album',
  title: a.title,
  subtitle:
    subtitle === 'year'
      ? [year(a.releaseDate), typeLabel[a.albumType]].filter(Boolean).join(' • ')
      : a.artists.map((x) => x.name).join(', ') || typeLabel[a.albumType],
  href: `/album/${a.id}`,
  image: image(a.imageUrl, a.imageBlurhash),
});

export const artistCard = (a: ArtistSummary): Card => ({
  kind: 'artist',
  title: a.name,
  subtitle: 'Artist',
  href: `/artist/${a.id}`,
  image: image(a.imageUrl, a.imageBlurhash),
});

export const playlistCard = (p: PlaylistSummary): Card => ({
  kind: 'playlist',
  title: p.title,
  subtitle: p.description || (p.owner ? `By ${p.owner.displayName}` : 'Sonara'),
  href: `/playlist/${p.id}`,
  image: image(p.imageUrl, p.imageBlurhash),
});

export const artistLine = (t: Pick<TrackSummary, 'artists'>): string =>
  t.artists.map((a) => a.name).join(', ');

export const homeItemKey = (i: HomeItem): string =>
  i.type === 'album'
    ? `album:${i.album.id}`
    : i.type === 'playlist'
      ? `playlist:${i.playlist.id}`
      : i.type === 'artist'
        ? `artist:${i.artist.id}`
        : `genre:${i.genre.slug}`;
