import type {
  NormalizedAlbum,
  NormalizedArtist,
  NormalizedTrack,
  ProviderKey,
} from './catalog.types.js';

export type AudioQuality = 'low' | 'normal' | 'high' | 'very_high';
export const AUDIO_QUALITY_ORDER: AudioQuality[] = ['low', 'normal', 'high', 'very_high'];

export interface ResolvedStream {
  url: string;
  kind: 'FULL' | 'PREVIEW';
  protocol: 'progressive' | 'hls';
  mimeType: string | null;
  expiresAt: Date;
  /** Clip length for previews. */
  durationMs: number | null;
}

export interface ProviderAlbum {
  album: NormalizedAlbum;
  tracks: NormalizedTrack[];
  label?: string | null;
}

export interface ProviderArtist {
  artist: NormalizedArtist;
  topTracks: NormalizedTrack[];
  followers?: number;
  popularity?: number;
}

export interface ProviderPlaylist {
  title: string;
  description: string | null;
  imageUrl: string | null;
  tracks: NormalizedTrack[];
}

/**
 * Every catalog source implements this. Adapters only override what their service
 * supports; the base class returns "not supported" (null / []) for the rest.
 * `ref` arguments are provider-native ids.
 */
export interface MusicProvider {
  readonly key: ProviderKey;
  /** False when required keys are missing — the registry then skips this adapter. */
  readonly enabled: boolean;
  search(query: string, limit: number): Promise<NormalizedTrack[]>;
  getTrack(ref: string): Promise<NormalizedTrack | null>;
  getAlbum(ref: string): Promise<ProviderAlbum | null>;
  getArtist(ref: string): Promise<ProviderArtist | null>;
  getPlaylist(ref: string): Promise<ProviderPlaylist | null>;
  getStreamUrl(ref: string, quality: AudioQuality): Promise<ResolvedStream | null>;
  /** Provider-native ids of artists related to `artistRef`. */
  getRelatedArtists(artistRef: string, limit: number): Promise<NormalizedArtist[]>;
  getRecommendations(
    seed: { trackRef?: string; artistRef?: string },
    limit: number,
  ): Promise<NormalizedTrack[]>;
  getCharts(limit: number): Promise<NormalizedTrack[]>;
  /** Cheap liveness probe for /health. */
  ping(): Promise<boolean>;
}

export abstract class BaseProvider implements MusicProvider {
  abstract readonly key: ProviderKey;
  abstract readonly enabled: boolean;
  search(_query: string, _limit: number): Promise<NormalizedTrack[]> {
    return Promise.resolve([]);
  }
  getTrack(_ref: string): Promise<NormalizedTrack | null> {
    return Promise.resolve(null);
  }
  getAlbum(_ref: string): Promise<ProviderAlbum | null> {
    return Promise.resolve(null);
  }
  getArtist(_ref: string): Promise<ProviderArtist | null> {
    return Promise.resolve(null);
  }
  getPlaylist(_ref: string): Promise<ProviderPlaylist | null> {
    return Promise.resolve(null);
  }
  getStreamUrl(_ref: string, _quality: AudioQuality): Promise<ResolvedStream | null> {
    return Promise.resolve(null);
  }
  getRelatedArtists(_artistRef: string, _limit: number): Promise<NormalizedArtist[]> {
    return Promise.resolve([]);
  }
  getRecommendations(
    _seed: { trackRef?: string; artistRef?: string },
    _limit: number,
  ): Promise<NormalizedTrack[]> {
    return Promise.resolve([]);
  }
  getCharts(_limit: number): Promise<NormalizedTrack[]> {
    return Promise.resolve([]);
  }
  abstract ping(): Promise<boolean>;
}
