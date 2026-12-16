/** Response shapes shared by the API and the web app. All ids are Sonara ids (cuid). */
import type { PodcastSummary } from './podcast.js';

export type StreamKind = 'FULL' | 'PREVIEW' | 'NONE';
export type AlbumType = 'ALBUM' | 'SINGLE' | 'EP' | 'COMPILATION';
export type PlaylistKind = 'USER' | 'EDITORIAL' | 'CHART' | 'MIX';

export interface ArtistRef {
  id: string;
  name: string;
}

export interface AlbumRef {
  id: string;
  title: string;
  imageUrl: string | null;
}

export interface TrackSummary {
  id: string;
  title: string;
  durationMs: number;
  explicit: boolean;
  /** FULL = whole track streamable; PREVIEW = ~30 s clip only; NONE = not playable. */
  streamKind: StreamKind;
  popularity: number;
  artists: ArtistRef[];
  album: AlbumRef | null;
}

export interface ArtistSummary {
  id: string;
  name: string;
  imageUrl: string | null;
  /** Tiny BlurHash of the artwork, shown while the image loads. */
  imageBlurhash?: string | null;
  verified: boolean;
  followerCount: number;
}

export interface AlbumSummary {
  id: string;
  title: string;
  imageUrl: string | null;
  /** Tiny BlurHash of the artwork, shown while the image loads. */
  imageBlurhash?: string | null;
  albumType: AlbumType;
  /** YYYY-MM-DD */
  releaseDate: string | null;
  artists: ArtistRef[];
}

export interface PlaylistSummary {
  id: string;
  title: string;
  description: string | null;
  imageUrl: string | null;
  /** Tiny BlurHash of the artwork, shown while the image loads. */
  imageBlurhash?: string | null;
  kind: PlaylistKind;
  owner: { id: string; displayName: string; username: string } | null;
  trackCount: number;
  isPublic: boolean;
}

export interface GenreSummary {
  slug: string;
  name: string;
  color: string | null;
  imageUrl: string | null;
}

export interface AlbumDetail extends AlbumSummary {
  label: string | null;
  totalDurationMs: number;
  tracks: TrackSummary[];
  moreByArtist: AlbumSummary[];
}

export interface ArtistDetail extends ArtistSummary {
  bio: string | null;
  popularity: number;
  genres: GenreSummary[];
  topTracks: TrackSummary[];
  albums: AlbumSummary[];
  singles: AlbumSummary[];
  related: ArtistSummary[];
  appearsOn: PlaylistSummary[];
}

export interface PlaylistTrackItem {
  /** PlaylistTrack row id (stable across reorders; a track may appear twice). */
  itemId: string;
  addedAt: string;
  addedBy: { id: string; displayName: string } | null;
  track: TrackSummary;
}

export interface PlaylistDetail extends PlaylistSummary {
  isCollaborative: boolean;
  totalDurationMs: number;
  followerCount: number;
  genre: GenreSummary | null;
  items: PlaylistTrackItem[];
  /** Whether the current user may edit (owner or collaborator). */
  editable: boolean;
}

export interface GenreDetail extends GenreSummary {
  playlists: PlaylistSummary[];
  topTracks: TrackSummary[];
  artists: ArtistSummary[];
  newReleases: AlbumSummary[];
}

export interface Page<T> {
  items: T[];
  total: number;
  offset: number;
  limit: number;
}

export interface ProfileSummary {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
}

export interface SearchResults {
  query: string;
  /** The single best match across all types, if any is strong enough. */
  top: {
    type: 'track' | 'artist' | 'album' | 'playlist';
    item: TrackSummary | ArtistSummary | AlbumSummary | PlaylistSummary;
  } | null;
  tracks: TrackSummary[];
  artists: ArtistSummary[];
  albums: AlbumSummary[];
  playlists: PlaylistSummary[];
  profiles: ProfileSummary[];
  podcasts: PodcastSummary[];
}

export interface SearchSuggestion {
  type: 'track' | 'artist' | 'album' | 'playlist';
  id: string;
  label: string;
  sublabel: string | null;
  imageUrl: string | null;
}

export interface StreamResponse {
  trackId: string;
  /** Short-lived URL — never cache beyond `expiresAt`. */
  url: string;
  kind: 'FULL' | 'PREVIEW';
  /** 'hls' → play with native HLS (Safari) or hls.js; 'progressive' → plain <audio>. */
  protocol: 'progressive' | 'hls';
  mimeType: string | null;
  /** ISO timestamp after which the URL may stop working. */
  expiresAt: string;
  /** Preview clips: the clip length (ms) — the player shows this, not the full duration. */
  durationMs: number | null;
}

export interface RadioResponse {
  seed: { type: 'track' | 'artist' | 'album' | 'genre'; id: string; title: string };
  tracks: TrackSummary[];
}

export interface QueueStateResponse {
  trackIds: string[];
  currentIndex: number;
  positionMs: number;
  shuffle: boolean;
  repeat: 'OFF' | 'ALL' | 'ONE';
  context: { type: string; id: string | null } | null;
  /** Summaries for `trackIds` that still exist, in the same order. */
  tracks: TrackSummary[];
  updatedAt: string | null;
}

export interface RecentlyPlayedItem {
  playedAt: string;
  track: TrackSummary;
  context: { type: string; id: string | null } | null;
}
