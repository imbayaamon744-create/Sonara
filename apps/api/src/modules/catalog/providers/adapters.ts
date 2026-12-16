import type { Env } from '../../../config/env.js';
import { presignS3Url } from '../../../infra/storage/s3-presign.js';
import { DEFAULT_USER_AGENT } from '../../../lib/http.js';
import type { NormalizedArtist, NormalizedTrack } from '../catalog.types.js';
import {
  BaseProvider,
  type AudioQuality,
  type ProviderAlbum,
  type ProviderArtist,
  type ProviderPlaylist,
  type ResolvedStream,
} from '../music-provider.js';
import { AudiusClient, isPlayableAudiusTrack, normalizeAudiusTrack } from './audius.client.js';
import {
  DeezerClient,
  deezerArtistOf,
  deezerUrlExpiry,
  normalizeDeezerTrack,
  type DeezerTrack,
} from './deezer.client.js';
import { JamendoClient, normalizeJamendoTrack } from './jamendo.client.js';
import { MusicBrainzClient, normalizeMbRecording } from './musicbrainz.client.js';
import {
  normalizeSpotifyTrack,
  spotifyAlbumOf,
  spotifyArtistOf,
  SpotifyClient,
} from './spotify.client.js';

const minutes = (n: number) => new Date(Date.now() + n * 60_000);
const DEEZER_PREVIEW_MS = 30_000;

// ── Deezer: metadata, charts, related artists, 30 s previews (no key) ─────────

export class DeezerProvider extends BaseProvider {
  readonly key = 'deezer' as const;
  readonly enabled = true;
  constructor(readonly client = new DeezerClient()) {
    super();
  }

  override async search(q: string, limit: number) {
    return (await this.client.searchTracks(q, limit)).map((t) => normalizeDeezerTrack(t));
  }

  override async getTrack(ref: string) {
    return normalizeDeezerTrack(await this.client.track(ref));
  }

  override async getAlbum(ref: string): Promise<ProviderAlbum | null> {
    const al = await this.client.album(ref);
    const albumTracks: DeezerTrack[] = (al.tracks?.data ?? []).map((t, i) => ({
      ...t,
      track_position: t.track_position ?? i + 1,
      album: {
        id: al.id,
        title: al.title,
        cover_xl: al.cover_xl,
        cover_big: al.cover_big,
        release_date: al.release_date,
        record_type: al.record_type,
      },
    }));
    const tracks = albumTracks.map((t) => normalizeDeezerTrack(t));
    const first = tracks[0]?.album;
    if (!first) return null;
    return { album: first, tracks, label: al.label ?? null };
  }

  override async getArtist(ref: string): Promise<ProviderArtist | null> {
    const [a, top] = await Promise.all([this.client.artist(ref), this.client.artistTop(ref, 10)]);
    return {
      artist: deezerArtistOf(a),
      topTracks: top.map((t) => normalizeDeezerTrack(t)),
      followers: a.nb_fan,
    };
  }

  override async getPlaylist(ref: string): Promise<ProviderPlaylist | null> {
    const p = await this.client.playlist(ref);
    return {
      title: p.title,
      description: p.description ?? null,
      imageUrl: p.picture_xl ?? p.picture_big ?? null,
      tracks: (p.tracks?.data ?? []).map((t) => normalizeDeezerTrack(t)),
    };
  }

  /** Preview URLs are signed and expire — always fetched fresh from the track endpoint. */
  override async getStreamUrl(ref: string): Promise<ResolvedStream | null> {
    const t = await this.client.track(ref);
    if (!t.preview || t.readable === false) return null;
    return {
      url: t.preview,
      kind: 'PREVIEW',
      protocol: 'progressive',
      mimeType: 'audio/mpeg',
      expiresAt: deezerUrlExpiry(t.preview) ?? minutes(10),
      durationMs: DEEZER_PREVIEW_MS,
    };
  }

  override async getRelatedArtists(artistRef: string, limit: number): Promise<NormalizedArtist[]> {
    return (await this.client.relatedArtists(artistRef, limit)).map(deezerArtistOf);
  }

  override async getRecommendations(
    seed: { artistRef?: string },
    limit: number,
  ): Promise<NormalizedTrack[]> {
    if (!seed.artistRef) return [];
    const related = await this.client.relatedArtists(seed.artistRef, 5);
    const tops = await Promise.all(
      related.map((a) => this.client.artistTop(a.id, 3).catch(() => [])),
    );
    return tops
      .flat()
      .slice(0, limit)
      .map((t) => normalizeDeezerTrack(t));
  }

  override async getCharts(limit: number) {
    return (await this.client.chartTracks(0, limit)).map((t) => normalizeDeezerTrack(t));
  }

  override async ping() {
    await this.client.chartTracks(0, 1);
    return true;
  }
}

// ── Audius: full-length free streams (no key) ─────────────────────────────────

export class AudiusProvider extends BaseProvider {
  readonly key = 'audius' as const;
  readonly enabled = true;
  readonly client: AudiusClient;
  constructor(appName: string) {
    super();
    this.client = new AudiusClient(appName);
  }

  override async search(q: string, limit: number) {
    return (await this.client.search(q, limit)).map((t) => normalizeAudiusTrack(t));
  }

  override async getTrack(ref: string) {
    const t = await this.client.track(ref);
    return t && isPlayableAudiusTrack(t) ? normalizeAudiusTrack(t) : null;
  }

  override getStreamUrl(ref: string): Promise<ResolvedStream | null> {
    // A stable API URL that redirects to a content node; the redirect target is short-lived,
    // but the browser re-resolves it on every request.
    return Promise.resolve({
      url: this.client.streamUrl(ref),
      kind: 'FULL',
      protocol: 'progressive',
      mimeType: 'audio/mpeg',
      expiresAt: minutes(60),
      durationMs: null,
    });
  }

  override async getCharts(limit: number) {
    return (await this.client.trending('', limit, 'week'))
      .filter(isPlayableAudiusTrack)
      .map((t) => normalizeAudiusTrack(t));
  }

  override async ping() {
    await this.client.trending('Electronic', 1, 'week');
    return true;
  }
}

// ── Jamendo: full-length Creative Commons streams (client id) ─────────────────

export class JamendoProvider extends BaseProvider {
  readonly key = 'jamendo' as const;
  readonly enabled: boolean;
  private readonly client: JamendoClient | null;
  constructor(clientId: string | undefined) {
    super();
    this.enabled = !!clientId;
    this.client = clientId ? new JamendoClient(clientId) : null;
  }

  override async search(q: string, limit: number) {
    return this.client
      ? (await this.client.search(q, limit)).map((t) => normalizeJamendoTrack(t))
      : [];
  }

  override async getTrack(ref: string) {
    const t = await this.client?.track(ref);
    return t ? normalizeJamendoTrack(t) : null;
  }

  override async getStreamUrl(ref: string, quality: AudioQuality): Promise<ResolvedStream | null> {
    if (!this.client) return null;
    const t = await this.client.track(
      ref,
      quality === 'low' || quality === 'normal' ? 'mp31' : 'mp32',
    );
    if (!t?.audio) return null;
    return {
      url: t.audio,
      kind: 'FULL',
      protocol: 'progressive',
      mimeType: 'audio/mpeg',
      expiresAt: minutes(60),
      durationMs: null,
    };
  }

  override async ping() {
    if (!this.client) return false;
    await this.client.tracksByTag('pop', 1);
    return true;
  }
}

// ── Spotify: metadata enrichment only (client credentials) ────────────────────

export class SpotifyProvider extends BaseProvider {
  readonly key = 'spotify' as const;
  readonly enabled: boolean;
  readonly client: SpotifyClient | null;
  constructor(clientId?: string, clientSecret?: string) {
    super();
    this.enabled = !!(clientId && clientSecret);
    this.client = clientId && clientSecret ? new SpotifyClient(clientId, clientSecret) : null;
  }

  override async search(q: string, limit: number) {
    return this.client
      ? (await this.client.searchTracks(q, limit)).map((t) => normalizeSpotifyTrack(t))
      : [];
  }

  override async getTrack(ref: string) {
    return this.client ? normalizeSpotifyTrack(await this.client.track(ref)) : null;
  }

  override async getAlbum(ref: string): Promise<ProviderAlbum | null> {
    if (!this.client) return null;
    const al = await this.client.album(ref);
    return {
      album: spotifyAlbumOf(al),
      tracks: al.tracks.items.map((t) => normalizeSpotifyTrack(t, al)),
      label: al.label ?? null,
    };
  }

  override async getArtist(ref: string): Promise<ProviderArtist | null> {
    if (!this.client) return null;
    const a = await this.client.artist(ref);
    return {
      artist: spotifyArtistOf(a),
      topTracks: [],
      followers: a.followers?.total,
      popularity: a.popularity,
    };
  }

  /** Exact-name artist match (used to attach Spotify metadata to catalog artists). */
  async findArtist(name: string): Promise<ProviderArtist | null> {
    const a = await this.client?.searchArtist(name);
    return a
      ? {
          artist: spotifyArtistOf(a),
          topTracks: [],
          followers: a.followers?.total,
          popularity: a.popularity,
        }
      : null;
  }

  override async ping() {
    return this.client ? this.client.ping() : false;
  }
}

// ── MusicBrainz + Cover Art Archive: fallback metadata (no key) ───────────────

export class MusicBrainzProvider extends BaseProvider {
  readonly key = 'musicbrainz' as const;
  readonly enabled = true;
  readonly client: MusicBrainzClient;
  constructor(userAgent: string | undefined) {
    super();
    this.client = new MusicBrainzClient(userAgent ?? DEFAULT_USER_AGENT);
  }

  override async search(q: string, limit: number) {
    return (await this.client.searchRecordings(q, limit)).map(normalizeMbRecording);
  }

  /** Lookup by ISRC (the `ref` for MusicBrainz is an ISRC or recording MBID). */
  override async getTrack(ref: string) {
    const isMbid = /^[0-9a-f-]{36}$/i.test(ref);
    const [first] = isMbid ? [] : await this.client.recordingsByIsrc(ref);
    const id = isMbid ? ref : first?.id;
    if (!id) return null;
    const full = await this.client.recording(id);
    const r = full ?? first;
    return r ? normalizeMbRecording(r) : null;
  }

  override async ping() {
    return this.client.ping();
  }
}

// ── Local library: admin-uploaded, rights-cleared audio in S3-compatible storage ─

export class LocalLibraryProvider extends BaseProvider {
  readonly key = 'local' as const;
  readonly enabled: boolean;
  constructor(private readonly env: Env) {
    super();
    this.enabled = !!(
      env.S3_ENDPOINT &&
      env.S3_BUCKET &&
      env.S3_ACCESS_KEY_ID &&
      env.S3_SECRET_ACCESS_KEY
    );
  }

  /** `ref` is the object key; returns a short-lived signed URL (private bucket). */
  override getStreamUrl(ref: string): Promise<ResolvedStream | null> {
    if (!this.enabled) return Promise.resolve(null);
    const expiresInSeconds = 15 * 60;
    const url = presignS3Url({
      endpoint: this.env.S3_ENDPOINT!,
      region: this.env.S3_REGION,
      bucket: this.env.S3_BUCKET!,
      key: ref,
      accessKeyId: this.env.S3_ACCESS_KEY_ID!,
      secretAccessKey: this.env.S3_SECRET_ACCESS_KEY!,
      expiresInSeconds,
    });
    const hls = ref.endsWith('.m3u8');
    return Promise.resolve({
      url,
      kind: 'FULL',
      protocol: hls ? 'hls' : 'progressive',
      mimeType: hls ? 'application/vnd.apple.mpegurl' : mimeFromKey(ref),
      expiresAt: new Date(Date.now() + expiresInSeconds * 1000 - 30_000),
      durationMs: null,
    });
  }

  override async ping() {
    if (!this.enabled) return false;
    // A signed HEAD-equivalent: listing is not needed; a signed GET for a missing key returns 404 (reachable).
    const url = presignS3Url({
      endpoint: this.env.S3_ENDPOINT!,
      region: this.env.S3_REGION,
      bucket: this.env.S3_BUCKET!,
      key: '.sonara-health',
      accessKeyId: this.env.S3_ACCESS_KEY_ID!,
      secretAccessKey: this.env.S3_SECRET_ACCESS_KEY!,
      expiresInSeconds: 60,
    });
    const res = await fetch(url, { signal: AbortSignal.timeout(5_000) });
    return res.status === 200 || res.status === 404;
  }
}

function mimeFromKey(key: string): string | null {
  const ext = key.split('.').pop()?.toLowerCase();
  return (
    {
      mp3: 'audio/mpeg',
      m4a: 'audio/mp4',
      aac: 'audio/aac',
      ogg: 'audio/ogg',
      opus: 'audio/ogg; codecs=opus',
      flac: 'audio/flac',
      wav: 'audio/wav',
    }[ext ?? ''] ?? null
  );
}
