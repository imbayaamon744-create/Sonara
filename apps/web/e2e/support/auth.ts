import { expect, type Page } from '@playwright/test';

const API = 'http://localhost:4100';
export const PASSWORD = 'Sonara-E2E-2026';

/** Unique per test + project, since all projects share one E2E database. */
export function uniqueEmail(tag = 'user'): string {
  return `${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@e2e.sonara.test`;
}

/**
 * Creates an account through the API (fast path for tests that aren't about sign-up).
 * `page.request` shares the browser context's cookie jar, so the page is signed in afterwards.
 */
export async function signUpViaApi(page: Page, displayName = 'E2E Listener') {
  const email = uniqueEmail();
  const csrf = await page.request.get(`${API}/api/auth/csrf`);
  const { csrfToken } = (await csrf.json()) as { csrfToken: string };
  const res = await page.request.post(`${API}/api/auth/register`, {
    data: { email, password: PASSWORD, displayName },
    headers: { 'X-CSRF-Token': csrfToken },
  });
  expect(res.status(), await res.text()).toBe(201);
  const user = (await res.json()) as { id: string; profile: { username: string } };
  return { email, displayName, id: user.id, username: user.profile.username };
}
