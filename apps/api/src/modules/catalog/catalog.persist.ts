import { GENRES } from '@sonara/shared';
import type {
  NormalizedAlbum,
  NormalizedArtist,
  NormalizedTrack,
  ExternalIds,
} from './catalog.types.js';
import { GENRE_SOURCES } from './genre-map.js';
import { mapLimit } from '../../lib/concurrency.js';
import type { Prisma, PrismaClient } from '../../generated/prisma/client.js';

type IdField = 'deezerId' | 'audiusId' | 'jamendoId' | 'spotifyId' | 'mbid';
const ID_FIELDS: [keyof ExternalIds, IdField][] = [
  ['deezer', 'deezerId'],
  ['audius', 'audiusId'],
  ['jamendo', 'jamendoId'],
  ['spotify', 'spotifyId'],
  ['mbid', 'mbid'],
];

/** Provider id columns for an entity, e.g. { deezerId: '1', audiusId: 'x' }. */
export function idColumns(ids: ExternalIds): Partial<Record<IdField, string>> {
  const out: Partial<Record<IdField, string>> = {};
  for (const [k, col] of ID_FIELDS) if (ids[k]) out[col] = ids[k];
  return out;
}

/** Stable identity key for de-duplicating entities before writing. */
export function entityKey(ids: ExternalIds): string | null {
  for (const [k] of ID_FIELDS) if (ids[k]) return `${k}:${ids[k]}`;
  return null;
}

/** First available provider id as a unique `where` clause. */
function uniqueWhere(ids: ExternalIds): Partial<Record<IdField, string>> {
  for (const [k, col] of ID_FIELDS) if (ids[k]) return { [col]: ids[k] };
  throw new Error('Entity has no provider id');
}

const PROVIDER_ENUM = {
  deezer: 'DEEZER',
  audius: 'AUDIUS',
  jamendo: 'JAMENDO',
  spotify: 'SPOTIFY',
  musicbrainz: 'MUSICBRAINZ',
  local: 'LOCAL',
} as const;

export interface PersistSummary {
  genres: number;
  artists: number;
  albums: number;
  tracksCreated: number;
  tracksUpdated: number;
  playlists: number;
}

export async function seedPlans(db: PrismaClient): Promise<void> {
  await db.plan.upsert({
    where: { tier: 'FREE' },
    update: {},
    create: { tier: 'FREE', name: 'Sonara Free', priceCents: 0, maxAudioQuality: 'normal' },
  });
  await db.plan.upsert({
    where: { tier: 'PREMIUM' },
    update: {},
    create: {
      tier: 'PREMIUM',
      name: 'Sonara Premium',
      priceCents: 999,
      maxAudioQuality: 'very_high',
      offlineDownloads: true,
      unlimitedSkips: true,
    },
  });
}

export async function seedGenres(db: PrismaClient): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  for (const [position, g] of GENRES.entries()) {
    const row = await db.genre.upsert({
      where: { slug: g.slug },
      update: { name: g.name, color: GENRE_SOURCES[g.slug].color, position },
      create: { slug: g.slug, name: g.name, color: GENRE_SOURCES[g.slug].color, position },
    });
    map.set(g.slug, row.id);
  }
  return map;
}

export async function persistCatalog(
  db: PrismaClient,
  tracks: NormalizedTrack[],
  genreIds: Map<string, string>,
  log: (m: string) => void,
  concurrency = 6,
): Promise<{ summary: Omit<PersistSummary, 'playlists' | 'genres'>; trackIds: string[] }> {
  // 1. Artists (from tracks and albums), each written once.
  const artists = new Map<string, NormalizedArtist>();
  for (const t of tracks) {
    for (const a of [...t.artists, ...(t.album?.artists ?? [])]) {
      const k = entityKey(a.ids);
      if (k && !artists.has(k)) artists.set(k, a);
    }
  }
  const artistIds = new Map<string, string>();
  await mapLimit([...artists.entries()], concurrency, async ([key, a]) => {
    const data = { name: a.name, imageUrl: a.imageUrl, verified: a.verified };
    const row = await db.artist.upsert({
      where: uniqueWhere(a.ids) as Prisma.ArtistWhereUniqueInput,
      update: data,
      create: { ...data, ...idColumns(a.ids) },
      select: { id: true },
    });
    artistIds.set(key, row.id);
  });
  log(`  artists: ${artistIds.size}`);

  // 2. Albums.
  const albums = new Map<string, NormalizedAlbum>();
  for (const t of tracks) {
    const k = t.album && entityKey(t.album.ids);
    if (t.album && k && !albums.has(k)) albums.set(k, t.album);
  }
  const albumIds = new Map<string, string>();
  await mapLimit([...albums.entries()], concurrency, async ([key, al]) => {
    const data = {
      title: al.title,
      imageUrl: al.imageUrl,
      albumType: al.albumType,
      releaseDate:
        al.releaseDate &&
        /^\d{4}-\d{2}-\d{2}$/.test(al.releaseDate) &&
        !al.releaseDate.startsWith('0000')
          ? new Date(`${al.releaseDate}T00:00:00Z`)
          : null,
    };
    const row = await db.album.upsert({
      where: uniqueWhere(al.ids) as Prisma.AlbumWhereUniqueInput,
      update: data,
      create: { ...data, ...idColumns(al.ids) },
      select: { id: true },
    });
    albumIds.set(key, row.id);
    const links = al.artists
      .map((a, position) => ({
        albumId: row.id,
        artistId: artistIds.get(entityKey(a.ids) ?? '') ?? '',
        position,
      }))
      .filter((l) => l.artistId);
    if (links.length) await db.albumArtist.createMany({ data: links, skipDuplicates: true });
  });
  log(`  albums: ${albumIds.size}`);

  // 3. Tracks — matched by ISRC first, then by any provider id.
  let created = 0;
  let updated = 0;
  let n = 0;
  const trackIds = await mapLimit(tracks, concurrency, async (t) => {
    const cols = idColumns(t.ids);
    const or: Prisma.TrackWhereInput[] = [
      ...(t.isrc ? [{ isrc: t.isrc }] : []),
      ...Object.entries(cols).map(([k, v]) => ({ [k]: v })),
    ];
    const existing = await db.track.findFirst({ where: { OR: or }, select: { id: true } });
    const data = {
      title: t.title,
      durationMs: t.durationMs,
      isrc: t.isrc,
      explicit: t.explicit,
      popularity: t.popularity,
      bpm: t.bpm,
      trackNumber: t.trackNumber,
      discNumber: t.discNumber,
      streamKind: t.stream.kind,
      audioSource: t.stream.source ? PROVIDER_ENUM[t.stream.source] : null,
      audioRef: t.stream.ref,
      albumId: t.album ? (albumIds.get(entityKey(t.album.ids) ?? '') ?? null) : null,
      ...cols,
    };
    const trackId = existing
      ? (await db.track.update({ where: { id: existing.id }, data, select: { id: true } })).id
      : (await db.track.create({ data, select: { id: true } })).id;
    if (existing) updated++;
    else created++;

    const artistLinks = t.artists
      .map((a, position) => ({
        trackId,
        artistId: artistIds.get(entityKey(a.ids) ?? '') ?? '',
        position,
        role: position === 0 ? ('MAIN' as const) : ('FEATURED' as const),
      }))
      .filter((l) => l.artistId);
    await db.$transaction([
      db.trackArtist.deleteMany({ where: { trackId } }),
      db.trackArtist.createMany({ data: artistLinks, skipDuplicates: true }),
    ]);

    const gIds = t.genres.map((s) => genreIds.get(s)).filter((x): x is string => !!x);
    if (gIds.length) {
      await db.trackGenre.createMany({
        data: gIds.map((genreId) => ({ trackId, genreId })),
        skipDuplicates: true,
      });
      const mainArtist = artistLinks[0]?.artistId;
      if (mainArtist) {
        await db.artistGenre.createMany({
          data: gIds.map((genreId) => ({ artistId: mainArtist, genreId })),
          skipDuplicates: true,
        });
      }
    }
    if (++n % 100 === 0) log(`  tracks: ${n}/${tracks.length}`);
    return trackId;
  });

  return {
    summary: {
      artists: artistIds.size,
      albums: albumIds.size,
      tracksCreated: created,
      tracksUpdated: updated,
    },
    trackIds,
  };
}

/** Replaces a system playlist's items atomically (idempotent by systemKey). */
export async function upsertSystemPlaylist(
  db: PrismaClient,
  args: {
    systemKey: string;
    kind: 'EDITORIAL' | 'CHART' | 'MIX';
    title: string;
    description: string;
    genreId?: string;
    trackIds: string[];
    imageUrl: string | null;
    /** Personal mixes belong to (and are only visible to) their user. */
    ownerId?: string;
  },
): Promise<string> {
  const playlist = await db.playlist.upsert({
    where: { systemKey: args.systemKey },
    update: {
      title: args.title,
      description: args.description,
      imageUrl: args.imageUrl,
      kind: args.kind,
      genreId: args.genreId,
    },
    create: {
      systemKey: args.systemKey,
      kind: args.kind,
      title: args.title,
      description: args.description,
      imageUrl: args.imageUrl,
      genreId: args.genreId,
      ownerId: args.ownerId,
      isPublic: !args.ownerId,
    },
    select: { id: true },
  });
  await db.$transaction([
    db.playlistTrack.deleteMany({ where: { playlistId: playlist.id } }),
    db.playlistTrack.createMany({
      data: args.trackIds.map((trackId, i) => ({
        playlistId: playlist.id,
        trackId,
        position: (i + 1) * 1024,
      })),
    }),
  ]);
  return playlist.id;
}

export async function seedSystemPlaylists(
  db: PrismaClient,
  genreIds: Map<string, string>,
  globalChartDeezerIds: string[],
): Promise<number> {
  let count = 0;
  for (const g of GENRES) {
    const genreId = genreIds.get(g.slug);
    if (!genreId) continue;
    const rows = await db.track.findMany({
      where: { genres: { some: { genreId } }, streamKind: { not: 'NONE' }, takenDownAt: null },
      orderBy: [{ popularity: 'desc' }, { title: 'asc' }],
      take: 50,
      select: { id: true, album: { select: { imageUrl: true } } },
    });
    if (rows.length === 0) continue;
    await upsertSystemPlaylist(db, {
      systemKey: `genre:${g.slug}:essentials`,
      kind: 'EDITORIAL',
      title: `${g.name} Essentials`,
      description: `The ${g.name.toLowerCase()} tracks everyone is playing right now.`,
      genreId,
      trackIds: rows.map((r) => r.id),
      imageUrl: rows.find((r) => r.album?.imageUrl)?.album?.imageUrl ?? null,
    });
    count++;
  }

  if (globalChartDeezerIds.length) {
    const rows = await db.track.findMany({
      where: { deezerId: { in: globalChartDeezerIds } },
      select: { id: true, deezerId: true, album: { select: { imageUrl: true } } },
    });
    const byDeezer = new Map(rows.map((r) => [r.deezerId, r]));
    const ordered = globalChartDeezerIds.map((id) => byDeezer.get(id)).filter((r) => !!r);
    if (ordered.length) {
      await upsertSystemPlaylist(db, {
        systemKey: 'chart:global:top-50',
        kind: 'CHART',
        title: 'Top 50 — Global',
        description: 'The most played tracks right now.',
        trackIds: ordered.map((r) => r.id),
        imageUrl: ordered[0]?.album?.imageUrl ?? null,
      });
      count++;
    }
  }
  return count;
}
