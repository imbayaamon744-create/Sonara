import type { WrappedSummary } from '@sonara/shared';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { json, mockApi } from '@/test/fake-api';
import { track } from '@/test/fake-engine';
import { renderRoute } from '@/test/render';

const summary = (over: Partial<WrappedSummary> = {}): WrappedSummary => ({
  year: 2026,
  availableYears: [2026, 2025],
  totalMinutes: 1234,
  totalPlays: 300,
  uniqueTracks: 120,
  uniqueArtists: 45,
  topTracks: [{ track: track('Midnight City'), plays: 40 }],
  topArtists: [
    {
      artist: { id: 'a1', name: 'Neon Harbor', imageUrl: null, verified: false, followerCount: 0 },
      plays: 50,
      minutes: 200,
    },
  ],
  topGenres: [{ name: 'Synthpop', slug: 'synthpop', share: 0.42 }],
  peakHour: 21,
  busiestDay: { date: '2026-03-01', minutes: 95 },
  monthlyMinutes: [10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120],
  ...over,
});

describe('wrapped', () => {
  it('walks through the year with buttons and arrow keys', async () => {
    const urls: string[] = [];
    mockApi({
      signedIn: true,
      overrides: {
        'GET /api/me/wrapped': (init) => {
          urls.push(init.url);
          return json(200, summary());
        },
      },
    });
    renderRoute('/wrapped');
    expect(await screen.findByText('1,234')).toBeInTheDocument();
    expect(urls[0]).toContain('tz=');

    await userEvent.click(screen.getByRole('button', { name: 'Next slide' }));
    expect(await screen.findByText('“Midnight City” was on repeat.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Play your top songs/ })).toBeEnabled();

    await userEvent.keyboard('{ArrowRight}');
    expect(await screen.findByText('Neon Harbor led the way.')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Go to slide 4: Top genres' }));
    expect(await screen.findByText('42%')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Go to slide 5: Listening rhythm' }));
    expect(screen.getByRole('button', { name: 'Next slide' })).toBeDisabled();
    expect(screen.getByText(/Minutes per month: Jan 10/)).toBeInTheDocument();
  });

  it('explains an empty year', async () => {
    mockApi({
      signedIn: true,
      overrides: {
        'GET /api/me/wrapped': () =>
          json(
            200,
            summary({
              availableYears: [],
              totalMinutes: 0,
              totalPlays: 0,
              topTracks: [],
              topArtists: [],
              topGenres: [],
              peakHour: null,
              busiestDay: null,
            }),
          ),
      },
    });
    renderRoute('/wrapped');
    expect(
      await screen.findByRole('heading', { name: 'Nothing to wrap for 2026 yet' }),
    ).toBeInTheDocument();
  });
});
