import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

async function setTheme(page: Page, theme: 'dark' | 'light') {
  await page.addInitScript((t) => {
    localStorage.setItem(
      'sonara:prefs',
      JSON.stringify({ state: { theme: t, accent: 'sonara' }, version: 1 }),
    );
  }, theme);
}

async function expectNoA11yViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const summary = results.violations.map(
    (v) =>
      `${v.id} (${v.impact}): ${v.help}\n  ${v.nodes
        .slice(0, 3)
        .map((n) => n.target.join(' '))
        .join('\n  ')}`,
  );
  expect(summary, summary.join('\n\n')).toEqual([]);
}

test.describe('design system', () => {
  for (const theme of ['dark', 'light'] as const) {
    test(`has no WCAG 2.1 AA violations (${theme})`, async ({ page }) => {
      await setTheme(page, theme);
      await page.goto('/design-system');
      await expect(page.getByRole('heading', { level: 1, name: 'Design system' })).toBeVisible();
      await expect(page.locator('html')).toHaveClass(new RegExp(theme));
      // Let entrance animations settle so contrast is measured at full opacity.
      await page.waitForTimeout(400);
      await expectNoA11yViolations(page);
    });

    test(`home has no WCAG 2.1 AA violations (${theme})`, async ({ page }) => {
      await setTheme(page, theme);
      await page.goto('/');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await page.waitForTimeout(400);
      await expectNoA11yViolations(page);
    });
  }

  test('theme choice persists across reloads without a flash', async ({ page }) => {
    await page.goto('/design-system');
    await page.getByRole('radio', { name: 'Light' }).click();
    await expect(page.locator('html')).toHaveClass(/light/);
    // Check the class as early as possible on reload — set by theme-init.js before React runs.
    await page.reload({ waitUntil: 'commit' });
    await page.waitForFunction(() => document.documentElement.classList.length > 0);
    expect(await page.evaluate(() => document.documentElement.className)).toContain('light');
  });

  test('track row actions work by keyboard/touch via the More button', async ({ page }) => {
    await page.goto('/design-system');
    const more = page.getByRole('button', { name: 'More options for Coastline' });
    await more.scrollIntoViewIfNeeded();
    await more.click();
    const menu = page.getByRole('menu');
    await expect(menu).toBeVisible();
    await menu.getByRole('menuitem', { name: 'Add to queue' }).click();
    await expect(page.getByText('Added to queue')).toBeVisible();
  });

  test('dialog traps focus and closes with Escape', async ({ page, isMobile }) => {
    await page.goto('/design-system');
    const trigger = page.getByRole('button', { name: 'Create playlist' });
    await trigger.scrollIntoViewIfNeeded();
    await trigger.click();
    const dialog = page.getByRole('dialog', { name: 'Create playlist' });
    await expect(dialog).toBeVisible();
    if (!isMobile) {
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await expect(trigger).toBeFocused();
    } else {
      await dialog.getByRole('button', { name: 'Close' }).click();
      await expect(dialog).toBeHidden();
    }
  });

  test('play buttons on cards are visible without hover on touch devices', async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'touch-only behaviour');
    await page.goto('/design-system');
    const play = page.getByRole('button', { name: 'Play Late Night Drive' });
    await play.scrollIntoViewIfNeeded();
    await expect(play).toBeVisible();
    expect(await play.evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
  });

  test('right panel toggles on wide screens', async ({ page, isMobile }) => {
    test.skip(isMobile, 'desktop-only panel');
    await page.setViewportSize({ width: 1440, height: 900 });
    // Shell layout test — use a public route so it doesn't depend on signing in.
    await page.goto('/design-system');
    const panel = page.getByRole('complementary', { name: 'Now playing and friends' });
    await expect(panel).toBeVisible();
    await page.getByRole('button', { name: 'Close side panel' }).click();
    await expect(panel).toBeHidden();
    const toggle = page.getByRole('button', { name: 'Now playing view' });
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await toggle.click();
    await expect(panel).toBeVisible();
  });
});
