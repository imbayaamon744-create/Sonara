export interface AdminStats {
  users: { total: number; premium: number; admins: number; disabled: number; newLast7Days: number };
  catalog: {
    tracks: number;
    fullTracks: number;
    previewTracks: number;
    hiddenTracks: number;
    artists: number;
    albums: number;
    podcasts: number;
    episodes: number;
  };
  activity: { listensLast24h: number; listensLast7Days: number; activeListenersLast7Days: number };
  reports: { open: number };
}

export interface AdminUser {
  id: string;
  email: string;
  displayName: string;
  username: string;
  role: 'USER' | 'ADMIN';
  plan: 'FREE' | 'PREMIUM';
  disabled: boolean;
  createdAt: string;
}

export interface AdminTrack {
  id: string;
  title: string;
  artists: string;
  album: string | null;
  streamKind: 'FULL' | 'PREVIEW' | 'NONE';
  hidden: boolean;
  plays: number;
  sources: string[];
}

export interface AdminReport {
  id: string;
  targetType: string;
  targetId: string;
  /** Human-readable name of the reported item, when it still exists. */
  targetLabel: string | null;
  reason: string;
  details: string | null;
  status: 'OPEN' | 'RESOLVED' | 'DISMISSED';
  reporter: { id: string; displayName: string } | null;
  createdAt: string;
  resolvedAt: string | null;
}

export interface AdminPage<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}
