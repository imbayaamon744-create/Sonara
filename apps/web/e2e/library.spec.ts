import { expect, test, type Page } from '@playwright/test';
import { signUpViaApi } from './support/auth';

async function trackMenu(page: Page, title: string) {
  await page
    .getByRole('list', { name: 'Songs' })
    .getByRole('button', { name: `More options for ${title}` })
    .click();
}

test.describe('library', () => {
  test.beforeEach(async ({ page }) => {
    await signUpViaApi(page);
  });

  test('like a song, put it in a new playlist, then rename the playlist', async ({ page }) => {
    await page.goto('/search?q=neon%20harbor&type=track');
    await expect(
      page.getByRole('list', { name: 'Songs' }).getByText('Midnight City'),
    ).toBeVisible();

    await trackMenu(page, 'Midnight City');
    await page.getByRole('menuitem', { name: 'Save to Liked Songs' }).click();
    await expect(page.getByText('Added to Liked Songs')).toBeVisible();

    await trackMenu(page, 'Midnight City');
    await page.getByRole('menuitem', { name: 'Add to playlist' }).click();
    await page.getByRole('menuitem', { name: 'New playlist' }).click();
    await expect(page.getByText('Created “Midnight City”')).toBeVisible();

    await page.goto('/collection/tracks');
    await expect(page.getByRole('heading', { name: 'Liked Songs', level: 1 })).toBeVisible();
    await expect(page.getByRole('main').getByText('Midnight City').first()).toBeVisible();

    await page.goto('/library');
    await page.getByRole('main').getByRole('link', { name: 'Midnight City' }).first().click();
    await expect(page.getByRole('heading', { name: 'Midnight City', level: 1 })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Midnight City tracks' })).toContainText(
      'Midnight City',
    );

    await page
      .getByRole('main')
      .getByRole('button', { name: 'More options for Midnight City' })
      .first()
      .click();
    await page.getByRole('menuitem', { name: 'Edit details' }).click();
    const dialog = page.getByRole('dialog', { name: 'Edit details' });
    await dialog.getByLabel('Name').fill('Night drive');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('heading', { name: 'Night drive', level: 1 })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Night drive', level: 1 })).toBeVisible();
  });
});
