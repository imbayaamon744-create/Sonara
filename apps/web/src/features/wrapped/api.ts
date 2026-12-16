import type { WrappedSummary } from '@sonara/shared';
import { api } from '@/lib/api';

const timeZone = (): string => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
};

export const wrappedApi = {
  get: (year: number | undefined) => {
    const p = new URLSearchParams({ tz: timeZone() });
    if (year) p.set('year', String(year));
    return api<WrappedSummary>(`/api/me/wrapped?${p.toString()}`);
  },
};
