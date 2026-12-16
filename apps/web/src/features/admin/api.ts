import type {
  AdminPage,
  AdminReport,
  AdminStats,
  AdminTrack,
  AdminUser,
  AdminUserUpdate,
  ReportStatusType,
} from '@sonara/shared';
import { api } from '@/lib/api';

const qs = (params: Record<string, string | number | undefined>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
};

export const adminKeys = {
  all: ['admin'] as const,
  stats: ['admin', 'stats'] as const,
  users: (q: string, page: number) => ['admin', 'users', q, page] as const,
  tracks: (q: string, page: number) => ['admin', 'tracks', q, page] as const,
  reports: (status: ReportStatusType, page: number) => ['admin', 'reports', status, page] as const,
};

export const adminApi = {
  stats: () => api<AdminStats>('/api/admin/stats'),
  users: (q: string, page: number) =>
    api<AdminPage<AdminUser>>(`/api/admin/users${qs({ q, page })}`),
  updateUser: (id: string, body: AdminUserUpdate) =>
    api<AdminUser>(`/api/admin/users/${encodeURIComponent(id)}`, { method: 'PATCH', body }),
  tracks: (q: string, page: number) =>
    api<AdminPage<AdminTrack>>(`/api/admin/tracks${qs({ q, page })}`),
  setTrackHidden: (id: string, hidden: boolean) =>
    api<void>(`/api/admin/tracks/${encodeURIComponent(id)}`, { method: 'PATCH', body: { hidden } }),
  reports: (status: ReportStatusType, page: number) =>
    api<AdminPage<AdminReport>>(`/api/admin/reports${qs({ status, page })}`),
  updateReport: (id: string, status: ReportStatusType) =>
    api<void>(`/api/admin/reports/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: { status },
    }),
};
