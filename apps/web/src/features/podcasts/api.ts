import type {
  EpisodeDetail,
  EpisodeProgressInput,
  PodcastBrowseResponse,
  PodcastDetail,
  PodcastDirectoryResult,
  StreamResponse,
} from '@sonara/shared';
import { api } from '@/lib/api';

export const podcastKeys = {
  browse: ['podcasts', 'browse'] as const,
  detail: (id: string) => ['podcasts', 'detail', id] as const,
  episode: (id: string) => ['podcasts', 'episode', id] as const,
  discover: (q: string) => ['podcasts', 'discover', q] as const,
};

export const podcastApi = {
  browse: () => api<PodcastBrowseResponse>('/api/podcasts'),
  detail: (id: string) => api<PodcastDetail>(`/api/podcasts/${encodeURIComponent(id)}`),
  episode: (id: string) => api<EpisodeDetail>(`/api/episodes/${encodeURIComponent(id)}`),
  stream: (id: string) => api<StreamResponse>(`/api/episodes/${encodeURIComponent(id)}/stream`),
  discover: (q: string, signal?: AbortSignal) =>
    api<PodcastDirectoryResult[]>(`/api/podcasts/discover?q=${encodeURIComponent(q)}`, { signal }),
  importShow: (itunesId: number) =>
    api<{ id: string }>('/api/podcasts/import', { method: 'POST', body: { itunesId } }),
  subscribe: (id: string, on: boolean) =>
    api<void>(`/api/me/podcasts/${encodeURIComponent(id)}`, { method: on ? 'PUT' : 'DELETE' }),
  saveProgress: (id: string, body: EpisodeProgressInput, keepalive = false) =>
    api<void>(`/api/me/episodes/${encodeURIComponent(id)}/progress`, {
      method: 'PUT',
      body,
      keepalive,
    }),
};
