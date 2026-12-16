import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { json, mockApi } from '@/test/fake-api';
import { FakeEngine, streamRoute, track } from '@/test/fake-engine';
import { renderRoute } from '@/test/render';
import {
  __resetPlayerInternals,
  configureEngine,
  usePlayerStore,
} from '@/features/player/player-store';

const song = track('Midnight City');
const plainSong = track('Plain Song');
const noSong = track('Mystery');
let engine: FakeEngine;
let wakeRequests: number;

beforeEach(() => {
  __resetPlayerInternals();
  usePlayerStore.getState().reset();
  engine = new FakeEngine();
  configureEngine(() => engine);
  wakeRequests = 0;
  const sentinel = { released: false, release: vi.fn(() => Promise.resolve()) };
  Object.defineProperty(navigator, 'wakeLock', {
    configurable: true,
    value: {
      request: vi.fn(() => {
        wakeRequests++;
        return Promise.resolve(sentinel);
      }),
    },
  });
  mockApi({
    signedIn: true,
    overrides: {
      ...streamRoute(),
      [`GET /api/tracks/${song.id}/lyrics`]: () =>
        json(200, {
          source: 'lrclib',
          synced: [
            { timeMs: 0, text: 'First line' },
            { timeMs: 10_000, text: 'Second line' },
            { timeMs: 20_000, text: 'Third line' },
          ],
          plain: null,
          instrumental: false,
        }),
      [`GET /api/tracks/${plainSong.id}/lyrics`]: () =>
        json(200, { source: 'lrclib', synced: null, plain: 'Just words', instrumental: false }),
      [`GET /api/tracks/${noSong.id}/lyrics`]: () => json(404, { code: 'NO_LYRICS' }),
    },
  });
});

async function playAndOpen(t: typeof song) {
  usePlayerStore.getState().playTracks([t]);
  await act(() => new Promise((r) => setTimeout(r, 0)));
  renderRoute('/lyrics');
}

describe('lyrics', () => {
  it('highlights the current line, seeks on tap and keeps the screen awake in full screen', async () => {
    await playAndOpen(song);
    const list = await screen.findByRole('list', { name: 'Lyrics' });
    const line = (name: string) => within(list).getByRole('button', { name });
    expect(line('First line')).toHaveAttribute('aria-current', 'true');

    act(() => engine.cb.onTime(12_000, 180_000, 0));
    expect(line('Second line')).toHaveAttribute('aria-current', 'true');
    expect(line('First line')).not.toHaveAttribute('aria-current');

    await userEvent.click(line('Third line'));
    expect(engine.position).toBe(20_000);

    await userEvent.click(screen.getByRole('button', { name: 'Full-screen lyrics' }));
    expect(await screen.findByRole('button', { name: 'Exit full screen' })).toBeInTheDocument();
    expect(wakeRequests).toBe(1);
  });

  it('falls back to plain lyrics, and says when there are none', async () => {
    await playAndOpen(plainSong);
    expect(await screen.findByText('Just words')).toBeInTheDocument();
    expect(screen.getByText('These lyrics aren’t synced to the music.')).toBeInTheDocument();
  });

  it('says when a song has no lyrics', async () => {
    await playAndOpen(noSong);
    expect(await screen.findByText('No lyrics for this song yet.')).toBeInTheDocument();
  });
});
