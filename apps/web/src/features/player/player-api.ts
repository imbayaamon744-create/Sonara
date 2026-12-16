import type {
  ListenInput,
  QueueStateInput,
  QueueStateResponse,
  RecentlyPlayedItem,
} from '@sonara/shared';
import { api } from '@/lib/api';

export const playerKeys = {
  queue: ['player', 'queue'] as const,
  recent: ['player', 'recent'] as const,
};

export const playerApi = {
  queue: () => api<QueueStateResponse>('/api/me/player/queue'),
  saveQueue: (body: QueueStateInput, keepalive = false) =>
    api<void>('/api/me/player/queue', { method: 'PUT', body, keepalive }),
  recordListen: (body: ListenInput, keepalive = false) =>
    api<{ recorded: boolean }>('/api/me/player/history', { method: 'POST', body, keepalive }),
  recent: (limit = 20) => api<RecentlyPlayedItem[]>(`/api/me/player/recent?limit=${limit}`),
};
