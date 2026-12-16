import type {
  AlbumDetail,
  AlbumSummary,
  ArtistDetail,
  GenreDetail,
  GenreSummary,
  PlaylistDetail,
  RadioResponse,
  SearchResults,
  SearchSuggestion,
  SearchType,
  StreamResponse,
  TrackSummary,
} from '@sonara/shared';
import { api } from '@/lib/api';

const enc = encodeURIComponent;

export const catalogKeys = {
  genres: ['catalog', 'genres'] as const,
  genre: (slug: string) => ['catalog', 'genre', slug] as const,
  album: (id: string) => ['catalog', 'album', id] as const,
  artist: (id: string) => ['catalog', 'artist', id] as const,
  playlist: (id: string) => ['playlist', id] as const,
  track: (id: string) => ['catalog', 'track', id] as const,
  charts: ['catalog', 'charts'] as const,
  newReleases: ['catalog', 'new-releases'] as const,
  radio: (seed: string) => ['catalog', 'radio', seed] as const,
  search: (q: string, type: SearchType) => ['search', type, q] as const,
  suggest: (q: string) => ['search', 'suggest', q] as const,
};

export const catalogApi = {
  genres: () => api<GenreSummary[]>('/api/genres'),
  genre: (slug: string) => api<GenreDetail>(`/api/genres/${enc(slug)}`),
  album: (id: string) => api<AlbumDetail>(`/api/albums/${enc(id)}`),
  artist: (id: string) => api<ArtistDetail>(`/api/artists/${enc(id)}`),
  playlist: (id: string) => api<PlaylistDetail>(`/api/playlists/${enc(id)}`),
  track: (id: string) => api<TrackSummary>(`/api/tracks/${enc(id)}`),
  tracks: (ids: string[]) => api<TrackSummary[]>(`/api/tracks?ids=${ids.map(enc).join(',')}`),
  stream: (id: string, quality?: string, signal?: AbortSignal) =>
    api<StreamResponse>(
      `/api/tracks/${enc(id)}/stream${quality ? `?quality=${enc(quality)}` : ''}`,
      { signal },
    ),
  charts: () => api<{ global: PlaylistDetail | null }>('/api/browse/charts'),
  newReleases: () => api<AlbumSummary[]>('/api/browse/new-releases'),
  radio: (seed: string, limit = 50) =>
    api<RadioResponse>(`/api/radio?seed=${enc(seed)}&limit=${limit}`),
  search: (q: string, type: SearchType, signal?: AbortSignal) =>
    api<SearchResults>(`/api/search?q=${enc(q)}&type=${type}&limit=${type === 'all' ? 10 : 50}`, {
      signal,
    }),
  suggest: (q: string, signal?: AbortSignal) =>
    api<SearchSuggestion[]>(`/api/search/suggest?q=${enc(q)}`, { signal }),
};
