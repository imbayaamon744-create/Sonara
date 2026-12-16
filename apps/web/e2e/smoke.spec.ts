import { expect, test } from '@playwright/test';
import { signUpViaApi } from './support/auth';

test.describe('app shell', () => {
  test.beforeEach(async ({ page }) => {
    await signUpViaApi(page);
  });

  test('loads home with no console errors', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => msg.type() === 'error' && errors.push(msg.text()));

    await page.goto('/');
    await expect(page).toHaveTitle('Sonara');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      /Good (morning|afternoon|evening)/,
    );
    expect(errors).toEqual([]);
  });

  test('primary navigation works (sidebar on desktop, tabs on mobile)', async ({ page }) => {
    await page.goto('/');
    // Only one "Main" nav is rendered visibly per breakpoint (sidebar ≥ md, bottom tabs < md).
    await page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'Search' })
      .click();
    await expect(page).toHaveURL(/\/search$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Search' })).toBeVisible();
  });

  test('skip link is reachable by keyboard', async ({ page, isMobile, browserName }) => {
    test.skip(isMobile, 'No hardware keyboard on mobile projects');
    await page.goto('/');
    const skip = page.getByRole('link', { name: 'Skip to content' });
    if (browserName === 'webkit') {
      // Safari only tabs to links when "Press Tab to highlight each item" is enabled,
      // which Playwright can't toggle — assert focus styling directly instead.
      await skip.focus();
    } else {
      await page.keyboard.press('Tab');
    }
    await expect(skip).toBeFocused();
    await expect(skip).toBeInViewport();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#main$/);
  });

  test('unknown routes render 404', async ({ page }) => {
    await page.goto('/nope');
    await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  });
});
