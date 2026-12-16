import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError } from '@/lib/api';
import { json, mockApi, testUser } from '@/test/fake-api';
import { renderRoute } from '@/test/render';
import { fetchMe } from './auth-api';
import { safeNext } from './next-path';

afterEach(() => vi.unstubAllGlobals());

describe('api client', () => {
  it('sends credentials and the CSRF header on unsafe requests only', async () => {
    const { fetchMock } = mockApi({ signedIn: true });
    await api('/api/auth/me');
    await api('/api/auth/logout', { method: 'POST' });
    const [, meInit] = fetchMock.mock.calls.find(([u]) => (u as string).endsWith('/me'))!;
    const [, outInit] = fetchMock.mock.calls.find(([u]) => (u as string).endsWith('/logout'))!;
    expect(meInit?.credentials).toBe('include');
    expect((meInit?.headers as Record<string, string>)['X-CSRF-Token']).toBeUndefined();
    expect((outInit?.headers as Record<string, string>)['X-CSRF-Token']).toBe('csrf-token');
  });

  it('refreshes once on an expired token and retries — concurrent calls share the refresh', async () => {
    let expired = true;
    const { calls } = mockApi({
      signedIn: true,
      overrides: {
        'GET /api/auth/me': () =>
          expired ? json(401, { message: 'expired', code: 'TOKEN_EXPIRED' }) : json(200, testUser),
        'POST /api/auth/refresh': () => ((expired = false), json(200, testUser)),
      },
    });
    const results = await Promise.all([
      api('/api/auth/me'),
      api('/api/auth/me'),
      api('/api/auth/me'),
    ]);
    expect(results).toEqual([testUser, testUser, testUser]);
    expect(calls.filter((c) => c === 'POST /api/auth/refresh')).toHaveLength(1);
  });

  it('treats a refresh race as success', async () => {
    let n = 0;
    mockApi({
      overrides: {
        'GET /api/auth/me': () =>
          n++ === 0 ? json(401, { code: 'TOKEN_EXPIRED' }) : json(200, testUser),
        'POST /api/auth/refresh': () => json(409, { code: 'REFRESH_RACE' }),
      },
    });
    await expect(api('/api/auth/me')).resolves.toEqual(testUser);
  });

  it('retries once with a fresh CSRF token', async () => {
    let first = true;
    const { calls } = mockApi({
      signedIn: true,
      overrides: {
        'POST /api/auth/logout': () =>
          first
            ? ((first = false), json(403, { code: 'CSRF_INVALID', message: 'bad' }))
            : json(204),
      },
    });
    await api('/api/auth/logout', { method: 'POST' });
    expect(calls.filter((c) => c === 'GET /api/auth/csrf')).toHaveLength(2);
  });

  it('surfaces structured errors and never refreshes on login failures', async () => {
    const { calls } = mockApi({
      overrides: {
        'POST /api/auth/login': () =>
          json(401, { message: 'Incorrect email or password', code: 'INVALID_CREDENTIALS' }),
      },
    });
    const err = await api('/api/auth/login', { method: 'POST', body: {} }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({
      status: 401,
      code: 'INVALID_CREDENTIALS',
      message: 'Incorrect email or password',
    });
    expect(calls).not.toContain('POST /api/auth/refresh');
  });

  it('session probe refreshes once when only the refresh cookie is left', async () => {
    let refreshed = false;
    const { calls } = mockApi({
      overrides: {
        'GET /api/auth/session': () =>
          json(
            200,
            refreshed ? { user: testUser, refreshable: false } : { user: null, refreshable: true },
          ),
        'POST /api/auth/refresh': () => ((refreshed = true), json(200, testUser)),
      },
    });
    await expect(fetchMe()).resolves.toEqual(testUser);
    expect(calls.filter((c) => c === 'GET /api/auth/session')).toHaveLength(2);
  });

  it('session probe returns null without refreshing for anonymous visitors', async () => {
    const { calls } = mockApi();
    await expect(fetchMe()).resolves.toBeNull();
    expect(calls).not.toContain('POST /api/auth/refresh');
  });

  it('maps network failures to a friendly error', async () => {
    resetFetch(() => Promise.reject(new TypeError('Failed to fetch')));
    await expect(api('/api/auth/me')).rejects.toMatchObject({ status: 0, code: 'NETWORK' });
  });
});

function resetFetch(impl: () => Promise<Response>) {
  mockApi();
  vi.stubGlobal('fetch', vi.fn(impl));
}

describe('safeNext', () => {
  it.each([
    ['/library', '/library'],
    [null, '/'],
    ['//evil.com', '/'],
    ['/\t/evil.com', '/'],
    ['/\\evil.com', '/'],
    ['https://evil.com', '/'],
    ['/login?next=/x', '/'],
  ])('%s → %s', (input, expected) => expect(safeNext(input)).toBe(expected));
});

describe('auth pages and route guard', () => {
  it('redirects signed-out visitors to login, then back after logging in', async () => {
    mockApi();
    const { router } = renderRoute('/library');
    expect(await screen.findByRole('heading', { name: 'Welcome back' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
    expect(router.state.location.search).toBe('?next=%2Flibrary');

    await userEvent.type(screen.getByLabelText('Email'), 'ada@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'whatever-1A');
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/library'));
  });

  it('validates the login form accessibly before calling the API', async () => {
    const { calls } = mockApi();
    renderRoute('/login');
    await userEvent.click(await screen.findByRole('button', { name: 'Log in' }));
    const email = screen.getByLabelText('Email');
    expect(await screen.findByText('Enter a valid email address.')).toBeInTheDocument();
    expect(email).toHaveAttribute('aria-invalid', 'true');
    expect(email).toHaveAccessibleDescription('Enter a valid email address.');
    expect(calls).not.toContain('POST /api/auth/login');
  });

  it('shows server errors from a failed login', async () => {
    mockApi({
      overrides: {
        'POST /api/auth/login': () =>
          json(401, { message: 'Incorrect email or password', code: 'INVALID_CREDENTIALS' }),
      },
    });
    renderRoute('/login');
    await userEvent.type(await screen.findByLabelText('Email'), 'ada@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'nope');
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Incorrect email or password');
  });

  it('flags a taken email on the sign-up form', async () => {
    mockApi({
      overrides: {
        'POST /api/auth/register': () => json(409, { message: 'taken', code: 'EMAIL_TAKEN' }),
      },
    });
    renderRoute('/signup');
    await userEvent.type(await screen.findByLabelText('Email'), 'ada@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'Correct-Horse-9');
    await userEvent.type(screen.getByLabelText('What should we call you?'), 'Ada');
    await userEvent.click(screen.getByRole('button', { name: 'Sign up' }));
    expect(
      await screen.findByText('An account with this email already exists.'),
    ).toBeInTheDocument();
  });

  it('shows Google sign-in only when the API enables it', async () => {
    mockApi({ google: true });
    renderRoute('/login');
    const link = await screen.findByRole('link', { name: 'Continue with Google' });
    expect(link.getAttribute('href')).toMatch(/\/api\/auth\/google\?next=%2F$/);
  });

  it('logs out from the account menu', async () => {
    const { state } = mockApi({ signedIn: true });
    const { router } = renderRoute('/');
    await userEvent.click(
      await screen.findByRole('button', { name: 'Account menu for Ada Lovelace' }),
    );
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Log out' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(state.user).toBeNull();
  });

  it('keeps the design system public', async () => {
    mockApi();
    renderRoute('/design-system');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Design system' }, { timeout: 10_000 }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Log in' })).toBeInTheDocument();
  });
});
