import type { StreamResponse, TrackSummary } from '@sonara/shared';
import { create } from 'zustand';
import { api } from '@/lib/api';

/**
 * Offline downloads (Premium): whole audio files kept in Cache Storage, listed in
 * localStorage, and played from a blob: URL so seeking works everywhere — no service
 * worker involvement and nothing to go stale. Downloads belong to one account per device;
 * signing in as someone else clears them.
 */
const CACHE = 'sonara-offline-audio-v1';
const META_KEY = 'sonara:downloads';
const keyFor = (trackId: string) => `/offline-audio/${encodeURIComponent(trackId)}`;

export interface DownloadedTrack {
  track: TrackSummary;
  bytes: number;
  mimeType: string;
  savedAt: string;
}

interface Meta {
  ownerId: string | null;
  items: DownloadedTrack[];
}

export const offlineSupported = (): boolean =>
  typeof window !== 'undefined' && 'caches' in window && typeof Blob !== 'undefined';

function readMeta(): Meta {
  try {
    const raw = JSON.parse(localStorage.getItem(META_KEY) ?? 'null') as Meta | null;
    if (raw && Array.isArray(raw.items)) return raw;
  } catch {
    /* fall through */
  }
  return { ownerId: null, items: [] };
}

interface DownloadsState extends Meta {
  /** trackId → 0–1 progress (or -1 when the size is unknown). */
  pending: Record<string, number>;
}

export const useDownloads = create<DownloadsState>()(() => ({ ...readMeta(), pending: {} }));

function save(next: Partial<Meta>): void {
  useDownloads.setState(next);
  const { ownerId, items } = useDownloads.getState();
  try {
    localStorage.setItem(META_KEY, JSON.stringify({ ownerId, items }));
  } catch {
    /* quota: the list stays correct in memory for this session */
  }
}

const setPending = (trackId: string, value: number | null): void =>
  useDownloads.setState((s) => {
    const pending = { ...s.pending };
    if (value === null) delete pending[trackId];
    else pending[trackId] = value;
    return { pending };
  });

export const isDownloaded = (trackId: string): boolean =>
  useDownloads.getState().items.some((i) => i.track.id === trackId);

/** Called with the signed-in user: a different account starts with an empty download list. */
export async function claimDownloads(userId: string): Promise<void> {
  const { ownerId } = useDownloads.getState();
  if (ownerId === userId) return;
  if (ownerId && offlineSupported()) await caches.delete(CACHE).catch(() => false);
  save({ ownerId: userId, items: [] });
}

export class DownloadError extends Error {}

async function readWithProgress(res: Response, onProgress: (p: number) => void): Promise<Blob> {
  const total = Number(res.headers.get('content-length')) || 0;
  if (!res.body) return res.blob();
  const reader = res.body.getReader();
  const chunks: BlobPart[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    got += value.byteLength;
    onProgress(total ? Math.min(1, got / total) : -1);
  }
  return new Blob(chunks, { type: res.headers.get('content-type') ?? undefined });
}

export async function downloadTrack(track: TrackSummary, userId: string): Promise<void> {
  if (!offlineSupported()) throw new DownloadError('This browser can’t save music for offline.');
  if (isDownloaded(track.id) || track.id in useDownloads.getState().pending) return;
  await claimDownloads(userId);
  setPending(track.id, 0);
  try {
    const s = await api<StreamResponse>(`/api/tracks/${encodeURIComponent(track.id)}/download`);
    let res: Response;
    try {
      res = await fetch(s.url, { mode: 'cors', credentials: 'omit' });
    } catch {
      // Most often the audio host doesn't allow cross-origin reads (CORS).
      throw new DownloadError('This track’s source doesn’t allow offline saving.');
    }
    if (!res.ok) throw new DownloadError('The download failed. Try again.');
    const blob = await readWithProgress(res, (p) => setPending(track.id, p));
    const mimeType = blob.type || s.mimeType || 'audio/mpeg';
    const cache = await caches.open(CACHE);
    await cache.put(
      keyFor(track.id),
      new Response(blob, { headers: { 'Content-Type': mimeType } }),
    );
    // Ask the browser not to evict downloads under storage pressure (best effort).
    void navigator.storage?.persist?.().catch(() => false);
    save({
      items: [
        { track, bytes: blob.size, mimeType, savedAt: new Date().toISOString() },
        ...useDownloads.getState().items.filter((i) => i.track.id !== track.id),
      ],
    });
  } finally {
    setPending(track.id, null);
  }
}

const blobUrls = new Map<string, string>();

export async function removeDownload(trackId: string): Promise<void> {
  if (offlineSupported()) {
    const cache = await caches.open(CACHE);
    await cache.delete(keyFor(trackId));
  }
  const url = blobUrls.get(trackId);
  if (url) {
    URL.revokeObjectURL(url);
    blobUrls.delete(trackId);
  }
  save({ items: useDownloads.getState().items.filter((i) => i.track.id !== trackId) });
}

/** A playable source for a downloaded track, or null (not downloaded / evicted). */
export async function offlineStream(trackId: string): Promise<StreamResponse | null> {
  const item = useDownloads.getState().items.find((i) => i.track.id === trackId);
  if (!item || !offlineSupported()) return null;
  let url = blobUrls.get(trackId);
  if (!url) {
    const res = await caches
      .open(CACHE)
      .then((c) => c.match(keyFor(trackId)))
      .catch(() => undefined);
    if (!res) {
      // The browser evicted it: forget the entry so the UI stays honest.
      save({ items: useDownloads.getState().items.filter((i) => i.track.id !== trackId) });
      return null;
    }
    url = URL.createObjectURL(await res.blob());
    blobUrls.set(trackId, url);
  }
  return {
    trackId,
    url,
    kind: 'FULL',
    protocol: 'progressive',
    mimeType: item.mimeType,
    expiresAt: new Date(Date.now() + 365 * 86_400_000).toISOString(),
    durationMs: null,
  };
}
