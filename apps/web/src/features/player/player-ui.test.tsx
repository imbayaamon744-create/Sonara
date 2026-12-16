import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { json, mockApi } from '@/test/fake-api';
import { FakeEngine, streamRoute, track } from '@/test/fake-engine';
import { renderRoute } from '@/test/render';
import { useUi } from '@/stores/ui';
import { __resetPlayerInternals, configureEngine, usePlayerStore } from './player-store';

const tracks = ['One', 'Two', 'Three'].map((t) => track(t));
let engine: FakeEngine;
let saved: unknown[];
let api: ReturnType<typeof mockApi>;

beforeEach(() => {
  __resetPlayerInternals();
  useUi.setState({ shortcutsOpen: false, fullPlayerOpen: false });
  usePlayerStore.getState().reset();
  usePlayerStore.setState({ shuffle: false, repeat: 'OFF' });
  saved = [];
  engine = new FakeEngine();
  configureEngine(() => engine);
  api = mockApi({
    signedIn: true,
    overrides: {
      ...streamRoute(),
      'GET /api/me/player/queue': () =>
        json(200, {
          trackIds: [],
          currentIndex: -1,
          positionMs: 0,
          shuffle: false,
          repeat: 'OFF',
          context: null,
          tracks: [],
          updatedAt: null,
        }),
      'PUT /api/me/player/queue': (init) => {
        saved.push(JSON.parse(init.body as string));
        return json(204);
      },
    },
  });
});

async function startPlaying(path = '/queue') {
  renderRoute(path);
  await screen.findByRole('region', { name: 'Player' });
  // Wait for the signed-in player runtime (it restores the saved queue on mount).
  await waitFor(() => expect(api.calls).toContain('GET /api/me/player/queue'));
  await act(async () => {
    usePlayerStore.getState().playTracks(tracks, 0, { type: 'album', id: 'al1' });
    await new Promise((r) => setTimeout(r, 0));
  });
}

describe('player UI', () => {
  it('shows the current track in the player bar and toggles playback', async () => {
    await startPlaying('/');
    const bar = screen.getByRole('region', { name: 'Player' });
    expect(within(bar).getAllByText('One').length).toBeGreaterThan(0);
    await userEvent.click(within(bar).getAllByRole('button', { name: 'Pause' })[0]!);
    expect(engine.playing).toBe(false);
    expect(within(bar).getAllByRole('button', { name: 'Play' }).length).toBeGreaterThan(0);
    await userEvent.click(within(bar).getAllByRole('button', { name: 'Next' })[0]!);
    await waitFor(() => expect(within(bar).getAllByText('Two').length).toBeGreaterThan(0));
  });

  it('reorders and removes queue items with accessible buttons', async () => {
    await startPlaying();
    const next = await screen.findByRole('list', { name: 'Next up' });
    expect(
      within(next)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual([expect.stringContaining('Two'), expect.stringContaining('Three')]);
    await userEvent.click(screen.getByRole('button', { name: 'Move Two down' }));
    expect(usePlayerStore.getState().items.map((i) => i.track.title)).toEqual([
      'One',
      'Three',
      'Two',
    ]);
    expect(screen.getByRole('button', { name: 'Move Three up' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Remove Two from queue' }));
    expect(usePlayerStore.getState().items.map((i) => i.track.title)).toEqual(['One', 'Three']);
  });

  it('saves the queue to the server after changes', async () => {
    await startPlaying();
    await waitFor(() => expect(saved.length).toBeGreaterThan(0), { timeout: 3000 });
    expect(saved.at(-1)).toMatchObject({
      trackIds: tracks.map((t) => t.id),
      currentIndex: 0,
      context: { type: 'album', id: 'al1' },
    });
  });

  it('supports keyboard shortcuts outside text fields', async () => {
    await startPlaying('/');
    document.body.focus();
    await userEvent.keyboard(' ');
    expect(engine.playing).toBe(false);
    await userEvent.keyboard('{Shift>}{ArrowRight}{/Shift}');
    await waitFor(() => expect(usePlayerStore.getState().index).toBe(1));
    await userEvent.keyboard('m');
    expect(usePlayerStore.getState().muted).toBe(true);
    await userEvent.keyboard('?');
    expect(await screen.findByRole('dialog', { name: 'Keyboard shortcuts' })).toBeInTheDocument();
  });

  it('opens the full-screen player from the bar', async () => {
    await startPlaying('/');
    await userEvent.click(screen.getByRole('button', { name: 'Full-screen player' }));
    const dialog = await screen.findByRole('dialog', { name: 'Now playing' });
    expect(within(dialog).getByText('One')).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Close full-screen player' }));
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Now playing' })).not.toBeInTheDocument(),
    );
  });
});
