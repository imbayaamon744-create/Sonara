import type {
  AlbumSummary,
  ArtistSummary,
  GenreSummary,
  PlaylistSummary,
  TrackSummary,
} from './catalog.js';

export interface LikedTrack {
  addedAt: string;
  track: TrackSummary;
}

export interface LibraryPlaylist extends PlaylistSummary {
  folderId: string | null;
  /** The viewer owns it (vs. saved someone else's). */
  owned: boolean;
  addedAt: string;
}

export interface LibraryFolder {
  id: string;
  name: string;
  parentId: string | null;
}

export interface LibraryResponse {
  likedCount: number;
  playlists: LibraryPlaylist[];
  folders: LibraryFolder[];
  albums: (AlbumSummary & { addedAt: string })[];
  artists: (ArtistSummary & { addedAt: string })[];
}

/** Which of the requested ids are in the user's library. */
export type ContainsResponse = Record<string, boolean>;

export type HomeItem =
  | { type: 'album'; album: AlbumSummary }
  | { type: 'playlist'; playlist: PlaylistSummary }
  | { type: 'artist'; artist: ArtistSummary }
  | { type: 'genre'; genre: GenreSummary };

export interface HomeSection {
  id: string;
  title: string;
  subtitle?: string;
  items: HomeItem[];
}

export interface HomeResponse {
  /** Quick-pick grid at the top (recent contexts and mixes). */
  quickPicks: HomeItem[];
  sections: HomeSection[];
}

export interface PublicProfile {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  bio: string | null;
  isPrivate: boolean;
  isMe: boolean;
  followerCount: number;
  followingCount: number;
  /** Whether the viewer follows this user. */
  followedByMe: boolean;
  playlists: PlaylistSummary[];
  topArtists: ArtistSummary[];
}
