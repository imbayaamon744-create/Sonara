import { expect, test } from '@playwright/test';
import { signUpViaApi } from './support/auth';

test.describe('wrapped, reports, downloads', () => {
  test.beforeEach(async ({ page }) => {
    await signUpViaApi(page);
  });

  test('a new listener sees an empty Wrapped', async ({ page }) => {
    await page.goto('/wrapped');
    await expect(
      page.getByRole('heading', { name: /Nothing to wrap for \d{4} yet/ }),
    ).toBeVisible();
  });

  test('report a song from its menu; downloads need Premium', async ({ page }) => {
    await page.goto('/search?q=neon%20harbor&type=track');
    const songs = page.getByRole('list', { name: 'Songs' });
    await expect(songs.getByText('Midnight City')).toBeVisible();

    await songs.getByRole('button', { name: 'More options for Midnight City' }).click();
    await page.getByRole('menuitem', { name: 'Report song' }).click();
    const dialog = page.getByRole('dialog', { name: 'Report “Midnight City”' });
    await dialog.getByRole('radio', { name: 'Wrong metadata' }).check();
    await dialog.getByRole('button', { name: 'Send report' }).click();
    await expect(page.getByText('Thanks — our team will take a look.')).toBeVisible();
    await expect(dialog).toBeHidden();

    await songs.getByRole('button', { name: 'More options for Midnight City' }).click();
    await page.getByRole('menuitem', { name: 'Download (Premium)' }).click();
    await expect(page.getByText('Downloads are part of Premium.')).toBeVisible();

    await page.goto('/downloads');
    await expect(page.getByRole('heading', { name: 'Downloads', level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Listen without a connection' })).toBeVisible();
  });

  test('non-admins are turned away from the admin dashboard', async ({ page }) => {
    await page.goto('/admin');
    await expect(page.getByRole('heading', { name: 'Admins only' })).toBeVisible();
  });
});

test.describe('installable app', () => {
  test('links a valid web app manifest', async ({ page }) => {
    await page.goto('/design-system');
    const href = await page.locator('link[rel="manifest"]').getAttribute('href');
    expect(href).toBeTruthy();
    const res = await page.request.get(new URL(href!, page.url()).href);
    expect(res.ok()).toBe(true);
    const manifest = (await res.json()) as {
      name: string;
      display: string;
      icons: { sizes: string; purpose?: string }[];
    };
    expect(manifest).toMatchObject({ name: 'Sonara', display: 'standalone' });
    expect(manifest.icons.some((i) => i.sizes === '512x512' && i.purpose === 'maskable')).toBe(
      true,
    );
  });

  test.describe('service worker', () => {
    test.use({ serviceWorkers: 'allow' });

    test('serves the app shell offline and points to downloads', async ({
      page,
      context,
      browserName,
    }) => {
      // Offline emulation of service-worker fetches is reliable only in Chromium.
      test.skip(browserName !== 'chromium', 'Chromium-only offline emulation');
      await signUpViaApi(page);
      await page.goto('/');
      // Once the worker is activated the app shell is precached; the reload below is the
      // first navigation it serves.
      await page.evaluate(() => navigator.serviceWorker.ready);
      await expect
        .poll(() =>
          page.evaluate(
            async () => (await navigator.serviceWorker.getRegistration())?.active?.state,
          ),
        )
        .toBe('activated');
      await context.setOffline(true);
      await page.reload();
      await expect(page.getByRole('heading', { name: 'You’re offline' })).toBeVisible();
      await page.getByRole('link', { name: 'Play your downloads' }).first().click();
      await expect(page.getByRole('heading', { name: 'Downloads', level: 1 })).toBeVisible();
      await expect(page.getByText('You’re offline. Your downloads still play.')).toBeVisible();
      await context.setOffline(false);
    });
  });
});
