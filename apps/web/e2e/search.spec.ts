import { expect, test } from '@playwright/test';
import { signUpViaApi } from './support/auth';

test.describe('search', () => {
  test.beforeEach(async ({ page }) => {
    await signUpViaApi(page);
  });

  test('find an artist with a typo, filter to songs, and browse genres', async ({ page }) => {
    await page.goto('/search');
    await expect(
      page.getByRole('region', { name: 'Browse all' }).getByRole('link', { name: 'Electronic' }),
    ).toBeVisible();

    const box = page.getByRole('combobox', { name: 'What do you want to play?' });
    await box.fill('neon harbr');
    await expect(page).toHaveURL(/\?q=neon\+harbr$/);
    await expect(page.getByRole('heading', { name: 'Top result' })).toBeVisible();
    await expect(
      page.getByRole('list', { name: 'Songs' }).getByText('Midnight City'),
    ).toBeVisible();

    await page.getByRole('button', { name: 'Songs', exact: true }).click();
    await expect(page).toHaveURL(/type=track/);
    await expect(page.getByRole('list', { name: 'Songs' }).getByText('Pulse')).toBeVisible();
  });

  test('suggestions are keyboard accessible', async ({ page }) => {
    await page.goto('/search');
    const box = page.getByRole('combobox');
    await box.pressSequentially('glass');
    // Live results replace the dropdown once they load; Arrow Down brings suggestions back.
    await expect(page.getByRole('list', { name: 'Songs' }).getByText('Glass Rivers')).toBeVisible();
    await box.press('ArrowDown');
    const list = page.getByRole('listbox', { name: 'Suggestions' });
    await expect(list.getByRole('option').first()).toContainText('Glass Rivers');
    await expect(box).toHaveAttribute('aria-activedescendant', /.+/);
    await box.press('Escape');
    await expect(box).toHaveAttribute('aria-expanded', 'false');
  });

  test('no results state', async ({ page }) => {
    await page.goto('/search?q=qqqqzzzzxxxx');
    await expect(page.getByRole('heading', { name: /No results found/ })).toBeVisible();
  });
});
