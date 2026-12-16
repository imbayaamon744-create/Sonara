import type { EpisodeSummary, PodcastDetail } from '@sonara/shared';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { json, mockApi } from '@/test/fake-api';
import { FakeEngine } from '@/test/fake-engine';
import { renderRoute } from '@/test/render';
import {
  __resetPlayerInternals,
  configureEngine,
  selectCurrent,
  usePlayerStore,
} from '@/features/player/player-store';

const show = {
  id: 'p1',
  title: 'Night Signals',
  publisher: 'Harbor Radio',
  imageUrl: null,
  categories: ['Music'],
  explicit: false,
};
const ep = (
  id: string,
  title: string,
  progress: EpisodeSummary['progress'] = null,
): EpisodeSummary => ({
  id,
  podcastId: 'p1',
  title,
  summary: `Notes for ${title}`,
  durationMs: 1_800_000,
  imageUrl: null,
  publishedAt: '2026-11-10T10:00:00.000Z',
  explicit: false,
  progress,
});
const detail = (): PodcastDetail => ({
  ...show,
  description: 'Stories after dark.',
  subscribed: false,
  subscriberCount: 3,
  episodes: [
    ep('e2', 'Static', { positionMs: 600_000, completed: false }),
    ep('e1', 'Hello', { positionMs: 0, completed: true }),
  ],
});

let engine: FakeEngine;
let calls: { key: string; body?: unknown }[];

beforeEach(() => {
  __resetPlayerInternals();
  usePlayerStore.getState().reset();
  engine = new FakeEngine();
  configureEngine(() => engine);
  calls = [];
  const rec = (key: string, res: Response) => (init: RequestInit) => {
    calls.push({ key, body: init.body ? JSON.parse(init.body as string) : undefined });
    return res;
  };
  mockApi({
    signedIn: true,
    overrides: {
      'GET /api/podcasts': () =>
        json(200, {
          subscriptions: [],
          continueListening: [
            { ...ep('e2', 'Static', { positionMs: 600_000, completed: false }), podcast: show },
          ],
          latestFromSubscriptions: [],
          categories: [
            { name: 'Music', podcasts: [show, { ...show, id: 'p2', title: 'Second Show' }] },
          ],
        }),
      'GET /api/podcasts/discover': () =>
        json(200, [
          {
            itunesId: 42,
            title: 'Deep Dive',
            publisher: 'Ocean FM',
            imageUrl: null,
            podcastId: null,
          },
        ]),
      'POST /api/podcasts/import': (init) => rec('import', json(201, { id: 'p9' }))(init),
      'GET /api/podcasts/p1': () => json(200, detail()),
      'GET /api/podcasts/p9': () =>
        json(200, { ...detail(), id: 'p9', title: 'Deep Dive', episodes: [] }),
      'PUT /api/me/podcasts/p1': (init) => rec('subscribe', json(204))(init),
      'GET /api/episodes/e2': () =>
        json(200, {
          ...ep('e2', 'Static', { positionMs: 600_000, completed: false }),
          podcast: show,
          notesHtml: '<p>Great <a href="https://example.com">link</a></p>',
        }),
      'GET /api/episodes/*/stream': (init) =>
        json(200, {
          trackId: 'ep:x',
          url: `https://pod.test${new URL(init.url).pathname}.mp3`,
          kind: 'FULL',
          protocol: 'progressive',
          mimeType: null,
          expiresAt: new Date(Date.now() + 3600_000).toISOString(),
          durationMs: null,
        }),
      'PUT /api/me/episodes/*/progress': (init) => rec('progress', json(204))(init),
    },
  });
});

describe('podcasts', () => {
  it('browses shows, continues an episode and finds new shows in the directory', async () => {
    const { router } = renderRoute('/podcasts');
    const cont = await screen.findByRole('region', { name: 'Continue listening' });
    expect(within(cont).getByText('Static')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Music' })).toBeInTheDocument();

    await userEvent.type(screen.getByRole('searchbox', { name: 'Find a podcast' }), 'deep');
    await userEvent.click(await screen.findByRole('button', { name: /Deep Dive/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/podcast/p9'));
    expect(calls.find((c) => c.key === 'import')?.body).toEqual({ itunesId: 42 });
  });

  it('follows a show and resumes an episode where it was left', async () => {
    renderRoute('/podcast/p1');
    expect(
      await screen.findByRole('heading', { name: 'Night Signals', level: 1 }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Follow Night Signals' }));
    expect(await screen.findByRole('button', { name: 'Unfollow Night Signals' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(calls.some((c) => c.key === 'subscribe')).toBe(true);

    const list = screen.getByRole('list', { name: 'Night Signals episodes' });
    expect(within(list).getByText('Played')).toBeInTheDocument();
    await userEvent.click(within(list).getByRole('button', { name: 'Resume Static' }));
    await act(() => new Promise((r) => setTimeout(r, 0)));
    expect(engine.loaded.at(-1)).toMatchObject({
      src: { url: 'https://pod.test/api/episodes/e2/stream.mp3' },
      opts: { startAtMs: 600_000 },
    });
    expect(selectCurrent(usePlayerStore.getState())?.id).toBe('ep:e2');

    // Pausing saves the position.
    act(() => engine.cb.onTime(650_000, 1_800_000, 0));
    act(() => usePlayerStore.getState().pause());
    await waitFor(() =>
      expect(calls.filter((c) => c.key === 'progress').at(-1)?.body).toEqual({
        positionMs: 650_000,
      }),
    );
  });

  it('shows sanitised episode notes with a link back to the show', async () => {
    renderRoute('/episode/e2');
    expect(await screen.findByRole('heading', { name: 'Static', level: 1 })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Night Signals' })).toHaveAttribute(
      'href',
      '/podcast/p1',
    );
    expect(screen.getByRole('link', { name: 'link' })).toHaveAttribute(
      'href',
      'https://example.com',
    );
    expect(screen.getByRole('button', { name: 'Resume Static' })).toBeInTheDocument();
  });
});
