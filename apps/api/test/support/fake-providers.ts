import type { INestApplication } from '@nestjs/common';
import type {
  NormalizedArtist,
  NormalizedTrack,
  ProviderKey,
} from '../../src/modules/catalog/catalog.types.js';
import {
  BaseProvider,
  type AudioQuality,
  type ResolvedStream,
} from '../../src/modules/catalog/music-provider.js';
import { ProviderRegistry } from '../../src/modules/catalog/provider-registry.js';

/** In-memory MusicProvider for tests — no network. */
export class FakeProvider extends BaseProvider {
  readonly enabled: boolean;
  searchResults: NormalizedTrack[] = [];
  charts: NormalizedTrack[] = [];
  related: NormalizedArtist[] = [];
  failStreams = false;
  streamCalls: { ref: string; quality: AudioQuality }[] = [];
  searchCalls: string[] = [];

  constructor(
    readonly key: ProviderKey,
    readonly streamKind: 'FULL' | 'PREVIEW' | null,
    enabled = true,
  ) {
    super();
    this.enabled = enabled;
  }

  override search(q: string): Promise<NormalizedTrack[]> {
    this.searchCalls.push(q);
    return Promise.resolve(this.searchResults);
  }

  override getStreamUrl(ref: string, quality: AudioQuality): Promise<ResolvedStream | null> {
    this.streamCalls.push({ ref, quality });
    if (this.failStreams) return Promise.reject(new Error('provider down'));
    if (!this.streamKind) return Promise.resolve(null);
    return Promise.resolve({
      url: `https://${this.key}.example/${ref}?q=${quality}`,
      kind: this.streamKind,
      protocol: 'progressive',
      mimeType: 'audio/mpeg',
      expiresAt: new Date(Date.now() + 15 * 60_000),
      durationMs: this.streamKind === 'PREVIEW' ? 30_000 : null,
    });
  }

  override getCharts(): Promise<NormalizedTrack[]> {
    return Promise.resolve(this.charts);
  }

  override getRelatedArtists(): Promise<NormalizedArtist[]> {
    return Promise.resolve(this.related);
  }

  override ping(): Promise<boolean> {
    return Promise.resolve(true);
  }
}

export interface Fakes {
  deezer: FakeProvider;
  audius: FakeProvider;
  jamendo: FakeProvider;
}

/** Replaces every real adapter with an offline fake. Call after app.init(). */
export function installFakeProviders(app: INestApplication): Fakes {
  const registry = app.get(ProviderRegistry);
  const fakes: Fakes = {
    deezer: new FakeProvider('deezer', 'PREVIEW'),
    audius: new FakeProvider('audius', 'FULL'),
    jamendo: new FakeProvider('jamendo', 'FULL'),
  };
  for (const f of [fakes.deezer, fakes.audius, fakes.jamendo]) registry.register(f);
  registry.register(new FakeProvider('spotify', null, false));
  registry.register(new FakeProvider('musicbrainz', null));
  registry.register(new FakeProvider('local', null, false));
  return fakes;
}

let n = 0;
/** Builds a normalized track; ids are unique per call unless given. */
export function fakeTrack(
  title: string,
  artist: string,
  opts: Partial<{
    isrc: string;
    genres: string[];
    popularity: number;
    source: 'deezer' | 'audius' | 'jamendo';
    album: string;
    artistId: string;
    releaseDate: string;
  }> = {},
): NormalizedTrack {
  n++;
  const source = opts.source ?? 'audius';
  const artistObj: NormalizedArtist = {
    name: artist,
    imageUrl: null,
    verified: false,
    ids: { [source]: opts.artistId ?? `artist-${artist.toLowerCase().replace(/\W+/g, '-')}` },
  };
  return {
    title,
    durationMs: 180_000 + n * 1000,
    isrc: opts.isrc ?? null,
    explicit: false,
    popularity: opts.popularity ?? 50,
    bpm: null,
    trackNumber: 1,
    discNumber: 1,
    ids: { [source]: `t${n}-${title.toLowerCase().replace(/\W+/g, '-')}` },
    artists: [artistObj],
    album: {
      title: opts.album ?? `${title} (Single)`,
      imageUrl: `https://img.example/${n}.jpg`,
      releaseDate: opts.releaseDate ?? '2024-01-01',
      albumType: opts.album ? 'ALBUM' : 'SINGLE',
      ids: { [source]: `al-${(opts.album ?? title).toLowerCase().replace(/\W+/g, '-')}` },
      artists: [artistObj],
    },
    stream: { kind: source === 'deezer' ? 'PREVIEW' : 'FULL', source, ref: `ref-${n}` },
    genres: opts.genres ?? [],
  };
}
