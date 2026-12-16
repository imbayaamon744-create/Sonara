import type {
  AlbumSummary,
  ArtistSummary,
  GenreSummary,
  PlaylistSummary,
  TrackSummary,
} from '@sonara/shared';
import type { Prisma } from '../../generated/prisma/client.js';

// ── Prisma selections (single source of truth for every summary shape) ──────────

export const artistRefSelect = { id: true, name: true } satisfies Prisma.ArtistSelect;

export const trackSelect = {
  id: true,
  title: true,
  durationMs: true,
  explicit: true,
  streamKind: true,
  takenDownAt: true,
  popularity: true,
  album: { select: { id: true, title: true, imageUrl: true } },
  artists: { orderBy: { position: 'asc' }, select: { artist: { select: artistRefSelect } } },
} satisfies Prisma.TrackSelect;
export type TrackRow = Prisma.TrackGetPayload<{ select: typeof trackSelect }>;

export const artistSelect = {
  id: true,
  name: true,
  imageUrl: true,
  imageBlurhash: true,
  verified: true,
  followerCount: true,
} satisfies Prisma.ArtistSelect;
export type ArtistRow = Prisma.ArtistGetPayload<{ select: typeof artistSelect }>;

export const albumSelect = {
  id: true,
  title: true,
  imageUrl: true,
  imageBlurhash: true,
  albumType: true,
  releaseDate: true,
  artists: { orderBy: { position: 'asc' }, select: { artist: { select: artistRefSelect } } },
} satisfies Prisma.AlbumSelect;
export type AlbumRow = Prisma.AlbumGetPayload<{ select: typeof albumSelect }>;

export const playlistSelect = {
  id: true,
  title: true,
  description: true,
  imageUrl: true,
  imageBlurhash: true,
  kind: true,
  isPublic: true,
  owner: { select: { id: true, profile: { select: { displayName: true, username: true } } } },
  _count: { select: { tracks: true } },
} satisfies Prisma.PlaylistSelect;
export type PlaylistRow = Prisma.PlaylistGetPayload<{ select: typeof playlistSelect }>;

export const genreSelect = {
  slug: true,
  name: true,
  color: true,
  imageUrl: true,
} satisfies Prisma.GenreSelect;

// ── Mappers ─────────────────────────────────────────────────────────────────────

export const toTrack = (t: TrackRow): TrackSummary => ({
  id: t.id,
  title: t.title,
  durationMs: t.durationMs,
  explicit: t.explicit,
  // Taken-down tracks stay visible (playlists keep their shape) but can't be played.
  streamKind: t.takenDownAt ? 'NONE' : t.streamKind,
  popularity: t.popularity,
  artists: t.artists.map((a) => a.artist),
  album: t.album,
});

export const toArtist = (a: ArtistRow): ArtistSummary => ({ ...a });

export const toAlbum = (a: AlbumRow): AlbumSummary => ({
  id: a.id,
  title: a.title,
  imageUrl: a.imageUrl,
  imageBlurhash: a.imageBlurhash,
  albumType: a.albumType,
  releaseDate: a.releaseDate ? a.releaseDate.toISOString().slice(0, 10) : null,
  artists: a.artists.map((x) => x.artist),
});

export const toPlaylist = (p: PlaylistRow): PlaylistSummary => ({
  id: p.id,
  title: p.title,
  description: p.description,
  imageUrl: p.imageUrl,
  imageBlurhash: p.imageBlurhash,
  kind: p.kind,
  isPublic: p.isPublic,
  trackCount: p._count.tracks,
  owner: p.owner?.profile
    ? {
        id: p.owner.id,
        displayName: p.owner.profile.displayName,
        username: p.owner.profile.username,
      }
    : null,
});

export const toGenre = (
  g: Prisma.GenreGetPayload<{ select: typeof genreSelect }>,
): GenreSummary => ({ ...g });

/** Re-orders rows to match `ids` (SQL `IN` loses order); drops ids that weren't found. */
export function inOrder<T extends { id: string }>(ids: readonly string[], rows: readonly T[]): T[] {
  const byId = new Map(rows.map((r) => [r.id, r]));
  return ids.map((id) => byId.get(id)).filter((r): r is T => !!r);
}

/** Visible to `viewerId`: system/editorial playlists, public ones, or the viewer's own. */
export const playlistVisibleTo = (viewerId: string | undefined): Prisma.PlaylistWhereInput => ({
  OR: [{ ownerId: null }, { isPublic: true }, ...(viewerId ? [{ ownerId: viewerId }] : [])],
});
