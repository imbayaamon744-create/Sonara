import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { signUpViaApi } from './support/auth';

/**
 * Applies the production Content-Security-Policy from public/_headers (the preview server
 * doesn't read that file) and checks the main screens raise no violations. Local servers are
 * plain http, so their origins are added to connect-src/media-src for the test only.
 */
const csp = /Content-Security-Policy: (.+)/
  .exec(readFileSync('public/_headers', 'utf8'))![1]!
  .replace(' upgrade-insecure-requests', '')
  .replace('connect-src ', 'connect-src http://localhost:4100 ws://localhost:4100 ')
  .replace('media-src ', 'media-src http://localhost:4100 http://127.0.0.1:* ');

test('the production CSP allows everything the app does', async ({ page, browserName }) => {
  // Chromium treats documents fulfilled by page.route as a different origin, which breaks the
  // credentialed API calls — a test-harness quirk. CSP behaviour is checked in Firefox/WebKit.
  test.skip(browserName === 'chromium', 'route-fulfilled documents break CORS in Chromium');
  const violations: string[] = [];
  page.on('console', (m) => {
    if (/Content.Security.Policy/i.test(m.text())) violations.push(m.text().slice(0, 300));
  });
  await page.route(/^http:\/\/localhost:4173\//, async (route) => {
    if (route.request().resourceType() !== 'document') return route.continue();
    const res = await route.fetch();
    await route.fulfill({
      response: res,
      headers: { ...res.headers(), 'content-security-policy': csp },
    });
  });
  await signUpViaApi(page);
  for (const path of ['/', '/library', '/settings', '/wrapped', '/design-system']) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
  }
  await page.goto('/search?q=neon%20harbor&type=track');
  await expect(page.getByRole('list', { name: 'Songs' }).getByText('Midnight City')).toBeVisible();
  expect(violations).toEqual([]);
});
