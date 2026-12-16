import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockApi } from '@/test/fake-api';
import { renderRoute } from '@/test/render';

describe('App shell', () => {
  beforeEach(() => void mockApi({ signedIn: true }));
  afterEach(() => vi.unstubAllGlobals());

  it('renders the home page with greeting', async () => {
    renderRoute('/');
    expect(
      await screen.findByRole('heading', { level: 1, name: /good (morning|afternoon|evening)/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /skip to content/i })).toHaveAttribute('href', '#main');
  });

  it('navigates to search via primary nav', async () => {
    const { router } = renderRoute('/');
    await screen.findByRole('heading', { level: 1 });
    const [searchLink] = screen.getAllByRole('link', { name: 'Search' });
    await userEvent.click(searchLink!);
    expect(await screen.findByRole('heading', { level: 1, name: 'Search' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/search');
  });

  it('shows a 404 page for unknown routes', async () => {
    renderRoute('/does-not-exist');
    expect(await screen.findByRole('heading', { name: /page not found/i })).toBeInTheDocument();
  });

  it('renders the design system documentation', async () => {
    renderRoute('/design-system');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Design system' }, { timeout: 10_000 }),
    ).toBeInTheDocument();
    for (const name of ['Buttons', 'Track rows', 'Media cards', 'Dialog', 'Sliders']) {
      expect(screen.getByRole('heading', { level: 2, name })).toBeInTheDocument();
    }
  });
});
