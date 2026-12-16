import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { json, mockApi } from '@/test/fake-api';
import { track } from '@/test/fake-engine';
import {
  claimDownloads,
  DownloadError,
  downloadTrack,
  isDownloaded,
  offlineStream,
  removeDownload,
  useDownloads,
} from './offline-store';

/** Minimal in-memory Cache Storage (jsdom has none). */
function fakeCaches() {
  const stores = new Map<string, Map<string, Response>>();
  const open = (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const m = stores.get(name)!;
    return Promise.resolve({
      put: (k: string, r: Response) => (m.set(k, r), Promise.resolve()),
      match: (k: string) => Promise.resolve(m.get(k)?.clone()),
      delete: (k: string) => Promise.resolve(m.delete(k)),
    });
  };
  vi.stubGlobal('caches', { open, delete: (n: string) => Promise.resolve(stores.delete(n)) });
  return stores;
}

const revoke = vi.fn();
const song = { ...track('Offline Song'), streamKind: 'FULL' as const };

beforeEach(() => {
  localStorage.clear();
  useDownloads.setState({ ownerId: null, items: [], pending: {} });
  fakeCaches();
  URL.createObjectURL = vi.fn(() => 'blob:offline-1');
  revoke.mockClear();
  URL.revokeObjectURL = revoke;
});
afterEach(() => vi.unstubAllGlobals());

function stubDownload(audioOk = true) {
  const api = mockApi({
    signedIn: true,
    overrides: {
      'GET /api/tracks/*/download': () =>
        json(200, {
          trackId: song.id,
          url: 'https://cdn.example.com/a.mp3',
          kind: 'FULL',
          protocol: 'progressive',
          mimeType: 'audio/mpeg',
          expiresAt: new Date(Date.now() + 3600_000).toISOString(),
          durationMs: null,
        }),
    },
  });
  const apiFetch = api.fetchMock.getMockImplementation()!;
  api.fetchMock.mockImplementation((input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (url.startsWith('https://cdn.example.com/'))
      return audioOk
        ? Promise.resolve(
            new Response(new Uint8Array(2048), { headers: { 'content-type': 'audio/mpeg' } }),
          )
        : Promise.reject(new TypeError('CORS'));
    return apiFetch(input, init);
  });
}

describe('offline downloads', () => {
  it('saves a track, plays it from a blob URL and removes it', async () => {
    stubDownload();
    await downloadTrack(song, 'u1');
    expect(isDownloaded(song.id)).toBe(true);
    expect(useDownloads.getState().items[0]).toMatchObject({ bytes: 2048, mimeType: 'audio/mpeg' });
    expect(JSON.parse(localStorage.getItem('sonara:downloads')!)).toMatchObject({ ownerId: 'u1' });

    const s = await offlineStream(song.id);
    expect(s).toMatchObject({ url: 'blob:offline-1', protocol: 'progressive', kind: 'FULL' });

    await removeDownload(song.id);
    expect(isDownloaded(song.id)).toBe(false);
    expect(revoke).toHaveBeenCalledWith('blob:offline-1');
    expect(await offlineStream(song.id)).toBeNull();
  });

  it('explains sources that refuse cross-origin reads', async () => {
    stubDownload(false);
    await expect(downloadTrack(song, 'u1')).rejects.toBeInstanceOf(DownloadError);
    expect(isDownloaded(song.id)).toBe(false);
    expect(useDownloads.getState().pending).toEqual({});
  });

  it('clears downloads when a different account signs in, and forgets evicted files', async () => {
    stubDownload();
    await downloadTrack(song, 'u1');
    await claimDownloads('u1');
    expect(isDownloaded(song.id)).toBe(true);
    await claimDownloads('u2');
    expect(useDownloads.getState()).toMatchObject({ ownerId: 'u2', items: [] });

    // Metadata without a cached file (browser eviction) is dropped on first play.
    useDownloads.setState({
      items: [{ track: song, bytes: 1, mimeType: 'audio/mpeg', savedAt: '' }],
    });
    expect(await offlineStream(song.id)).toBeNull();
    expect(isDownloaded(song.id)).toBe(false);
  });
});
