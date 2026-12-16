import type { SearchResults, TrackSummary } from '@sonara/shared';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { json, mockApi } from '@/test/fake-api';
import { renderRoute } from '@/test/render';
import { useRecentSearches } from './recent-searches';

const track = (id: string, title: string, artist = 'Neon Harbor'): TrackSummary => ({
  id,
  title,
  durationMs: 200_000,
  explicit: false,
  streamKind: 'FULL',
  popularity: 50,
  artists: [{ id: `a-${artist}`, name: artist }],
  album: { id: `al-${id}`, title: `${title} album`, imageUrl: null },
});

const results = (q: string): SearchResults => ({
  query: q,
  top: {
    type: 'artist',
    item: { id: 'a1', name: 'Neon Harbor', imageUrl: null, verified: false, followerCount: 0 },
  },
  tracks: [track('t1', 'Midnight City'), track('t2', 'Ocean Lights')],
  artists: [{ id: 'a1', name: 'Neon Harbor', imageUrl: null, verified: false, followerCount: 0 }],
  albums: [],
  playlists: [],
  profiles: [],
  podcasts: [],
});

let searchCalls: string[] = [];

beforeEach(() => {
  searchCalls = [];
  useRecentSearches.setState({ items: [] });
  mockApi({
    signedIn: true,
    overrides: {
      'GET /api/genres': () =>
        json(200, [
          { slug: 'pop', name: 'Pop', color: '#EC4899', imageUrl: null },
          { slug: 'jazz', name: 'Jazz', color: '#0EA5E9', imageUrl: null },
        ]),
      'GET /api/search': ({ url }) => {
        const u = new URL(url);
        searchCalls.push(`${u.searchParams.get('type')}:${u.searchParams.get('q')}`);
        const q = u.searchParams.get('q') ?? '';
        return q === 'zzzz'
          ? json(200, { ...results(q), top: null, tracks: [], artists: [] })
          : json(200, results(q));
      },
      'GET /api/search/suggest': () =>
        json(200, [
          { type: 'artist', id: 'a1', label: 'Neon Harbor', sublabel: 'Artist', imageUrl: null },
          {
            type: 'track',
            id: 't1',
            label: 'Midnight City',
            sublabel: 'Neon Harbor',
            imageUrl: null,
          },
        ]),
    },
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('search', () => {
  it('shows genres to browse when the box is empty', async () => {
    renderRoute('/search');
    const browse = await screen.findByRole('region', { name: 'Browse all' });
    expect(await within(browse).findByRole('link', { name: 'Pop' })).toHaveAttribute(
      'href',
      '/genre/pop',
    );
  });

  it('searches as you type and keeps the query in the URL', async () => {
    const { router } = renderRoute('/search');
    await userEvent.type(await screen.findByRole('combobox'), 'neon');
    await waitFor(() => expect(router.state.location.search).toBe('?q=neon'));
    expect(await screen.findByRole('heading', { name: 'Top result' })).toBeInTheDocument();
    expect(
      within(screen.getByRole('list', { name: 'Songs' })).getByText('Midnight City'),
    ).toBeInTheDocument();
    expect(searchCalls).toEqual(['all:neon']); // debounced: one request, not one per keystroke
  });

  it('filters by type', async () => {
    const { router } = renderRoute('/search?q=neon');
    await userEvent.click(await screen.findByRole('button', { name: 'Songs', pressed: false }));
    await waitFor(() => expect(router.state.location.search).toBe('?q=neon&type=track'));
    expect(await screen.findByRole('button', { name: 'Songs', pressed: true })).toBeInTheDocument();
    await waitFor(() => expect(searchCalls).toContain('track:neon'));
  });

  it('offers keyboard-navigable suggestions', async () => {
    const { router } = renderRoute('/search');
    const box = await screen.findByRole('combobox');
    await userEvent.type(box, 'ne');
    const list = await screen.findByRole('listbox', { name: 'Suggestions' });
    expect(within(list).getAllByRole('option')).toHaveLength(2);
    await userEvent.keyboard('{ArrowDown}{ArrowDown}');
    expect(box).toHaveAttribute(
      'aria-activedescendant',
      within(list).getAllByRole('option')[1]!.id,
    );
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(router.state.location.pathname).toBe('/track/t1'));
    expect(useRecentSearches.getState().items[0]).toMatchObject({ type: 'track', id: 't1' });
  });

  it('Escape closes suggestions, then clears the box', async () => {
    renderRoute('/search');
    const box = await screen.findByRole('combobox');
    await userEvent.type(box, 'ne');
    await screen.findByRole('listbox', { name: 'Suggestions' });
    await userEvent.keyboard('{Escape}');
    expect(box).toHaveAttribute('aria-expanded', 'false');
    await userEvent.keyboard('{Escape}');
    expect(box).toHaveValue('');
  });

  it('remembers submitted searches and lets you remove them', async () => {
    renderRoute('/search');
    await userEvent.type(await screen.findByRole('combobox'), 'lofi beats{Enter}');
    expect(useRecentSearches.getState().items[0]).toMatchObject({
      type: 'query',
      id: 'lofi beats',
    });

    await act(() =>
      useRecentSearches.setState({
        items: [{ type: 'query', id: 'lofi beats', label: 'lofi beats' }],
      }),
    );
    renderRoute('/search');
    const recent = await screen.findByRole('region', { name: 'Recent searches' });
    await userEvent.click(
      within(recent).getByRole('button', { name: 'Remove lofi beats from recent searches' }),
    );
    expect(useRecentSearches.getState().items).toEqual([]);
  });

  it('explains when nothing matches', async () => {
    renderRoute('/search?q=zzzz');
    expect(
      await screen.findByRole('heading', { name: 'No results found for “zzzz”' }),
    ).toBeInTheDocument();
  });

  it('Back restores the previous query instead of re-applying the typed one', async () => {
    const { router } = renderRoute('/search?q=first');
    await screen.findByRole('heading', { name: 'Top result' });
    await act(() => router.navigate('/search?q=second'));
    await waitFor(() => expect(screen.getByRole('combobox')).toHaveValue('second'));
    await act(() => router.navigate(-1));
    await waitFor(() => expect(screen.getByRole('combobox')).toHaveValue('first'));
    await new Promise((r) => setTimeout(r, 400)); // let the debounce settle
    expect(router.state.location.search).toBe('?q=first');
  });
});
