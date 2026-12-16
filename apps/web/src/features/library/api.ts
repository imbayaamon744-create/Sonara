import type {
  AddPlaylistTracksInput,
  AuthUser,
  ContainsResponse,
  CreateFolderInput,
  CreatePlaylistInput,
  HomeResponse,
  LibraryFolder,
  LibraryResponse,
  LikedTrack,
  Page,
  PlaylistSummary,
  Preferences,
  PublicProfile,
  UpdateFolderInput,
  UpdatePlaylistInput,
  UpdateProfileInput,
} from '@sonara/shared';
import { api } from '@/lib/api';

export type SavedKind = 'track' | 'album' | 'artist' | 'playlist';

const enc = encodeURIComponent;

export const libraryKeys = {
  all: ['library'] as const,
  summary: ['library', 'summary'] as const,
  likes: ['library', 'likes'] as const,
  contains: (kind: SavedKind) => ['library', 'contains', kind] as const,
  containsIds: (kind: SavedKind, ids: readonly string[]) =>
    ['library', 'contains', kind, [...ids].sort().join(',')] as const,
  home: ['home'] as const,
  profile: (username: string) => ['profile', username] as const,
  preferences: ['preferences'] as const,
};

export const libraryApi = {
  summary: () => api<LibraryResponse>('/api/me/library'),
  likes: (offset: number, limit = 50) =>
    api<Page<LikedTrack>>(`/api/me/likes?offset=${offset}&limit=${limit}`),
  contains: (kind: SavedKind, ids: readonly string[]) =>
    api<ContainsResponse>(`/api/me/library/contains?type=${kind}&ids=${ids.map(enc).join(',')}`),
  save: (kind: SavedKind, id: string) =>
    api<void>(`/api/me/library/${kind}/${enc(id)}`, { method: 'PUT' }),
  unsave: (kind: SavedKind, id: string) =>
    api<void>(`/api/me/library/${kind}/${enc(id)}`, { method: 'DELETE' }),
  home: () => api<HomeResponse>('/api/me/home'),

  createPlaylist: (body: Partial<CreatePlaylistInput>) =>
    api<PlaylistSummary>('/api/playlists', { method: 'POST', body }),
  updatePlaylist: (id: string, body: UpdatePlaylistInput) =>
    api<PlaylistSummary>(`/api/playlists/${enc(id)}`, { method: 'PATCH', body }),
  deletePlaylist: (id: string) => api<void>(`/api/playlists/${enc(id)}`, { method: 'DELETE' }),
  addTracks: (id: string, body: Partial<AddPlaylistTracksInput> & { trackIds: string[] }) =>
    api<{ added: number }>(`/api/playlists/${enc(id)}/tracks`, { method: 'POST', body }),
  removeItems: (id: string, itemIds: string[]) =>
    api<{ removed: number }>(`/api/playlists/${enc(id)}/tracks/remove`, {
      method: 'POST',
      body: { itemIds },
    }),
  reorder: (id: string, itemId: string, toIndex: number) =>
    api<void>(`/api/playlists/${enc(id)}/tracks/reorder`, {
      method: 'POST',
      body: { itemId, toIndex },
    }),

  createFolder: (body: CreateFolderInput) =>
    api<LibraryFolder>('/api/me/folders', { method: 'POST', body }),
  updateFolder: (id: string, body: UpdateFolderInput) =>
    api<LibraryFolder>(`/api/me/folders/${enc(id)}`, { method: 'PATCH', body }),
  deleteFolder: (id: string) => api<void>(`/api/me/folders/${enc(id)}`, { method: 'DELETE' }),

  profile: (username: string) => api<PublicProfile>(`/api/users/${enc(username)}`),
  updateProfile: (body: UpdateProfileInput) =>
    api<AuthUser>('/api/me/profile', { method: 'PATCH', body }),
  preferences: () => api<Required<Preferences>>('/api/me/preferences'),
  updatePreferences: (body: Preferences) =>
    api<Required<Preferences>>('/api/me/preferences', { method: 'PATCH', body }),
};
