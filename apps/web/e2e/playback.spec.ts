import { expect, test, type Page } from '@playwright/test';
import { signUpViaApi } from './support/auth';

const player = (page: Page) => page.getByRole('region', { name: 'Player' });

/** The seek slider lives in the bar on larger screens and in the full-screen player on phones. */
async function seekSlider(page: Page, isMobile: boolean) {
  if (isMobile) {
    await player(page)
      .getByRole('button', { name: /^Now playing:/ })
      .click();
    return page.getByRole('dialog', { name: 'Now playing' }).getByRole('slider', { name: 'Seek' });
  }
  return player(page).getByRole('slider', { name: 'Seek' });
}

/** Desktop: the row's play button. Phones: tap the row itself (the button is screen-reader only). */
async function playRow(page: Page, title: string, artist: string, isMobile: boolean) {
  const songs = page.getByRole('list', { name: 'Songs' });
  if (isMobile) {
    await songs
      .getByRole('listitem')
      .filter({ hasText: title })
      .first()
      .getByText(title, { exact: true })
      .tap();
  } else {
    await songs.getByRole('button', { name: `Play ${title} by ${artist}` }).click();
  }
}

/** Open the queue through the UI (keeps in-memory state, like a real user would). */
async function openQueue(page: Page, isMobile: boolean) {
  if (isMobile) {
    await player(page)
      .getByRole('button', { name: /^Now playing:/ })
      .click();
    await page
      .getByRole('dialog', { name: 'Now playing' })
      .getByRole('button', { name: 'Queue' })
      .click();
  } else {
    await player(page).getByRole('button', { name: 'Queue' }).click();
  }
  await expect(page).toHaveURL(/\/queue$/);
}

async function closeFullScreen(page: Page, isMobile: boolean) {
  if (isMobile) await page.getByRole('button', { name: 'Close full-screen player' }).click();
}

test.describe('playback', () => {
  test.beforeEach(async ({ page }) => {
    await signUpViaApi(page);
  });

  test('play a song, advance automatically, and restore the queue after a reload', async ({
    page,
    isMobile,
  }) => {
    await page.goto('/search?q=neon%20harbor&type=track');
    const songs = page.getByRole('list', { name: 'Songs' });
    await expect(songs.getByText('Midnight City')).toBeVisible();
    const titles = await songs
      .getByRole('listitem')
      .evaluateAll((lis) =>
        lis.map(
          (li) => li.querySelector('[data-track-title]')?.textContent ?? li.textContent ?? '',
        ),
      );
    expect(titles.length).toBeGreaterThanOrEqual(2);

    await playRow(page, 'Midnight City', 'Neon Harbor', isMobile);
    await expect(
      player(page).getByText('Midnight City').filter({ visible: true }).first(),
    ).toBeVisible();
    await expect(player(page).getByRole('button', { name: 'Pause', exact: true })).toBeVisible();

    // Time moves forward (the fixture is a 6-second tone).
    const slider = await seekSlider(page, isMobile);
    await expect
      .poll(async () => Number(await slider.getAttribute('aria-valuenow')), { timeout: 10_000 })
      .toBeGreaterThan(0);
    await closeFullScreen(page, isMobile);

    // Lock-screen / media-key metadata (where the Media Session API exists).
    const sessionTitle = await page.evaluate(() =>
      'mediaSession' in navigator ? (navigator.mediaSession.metadata?.title ?? null) : 'n/a',
    );
    expect(['Midnight City', 'n/a']).toContain(sessionTitle);

    // When the tone ends the next song in the list starts on its own.
    const second = songs.getByRole('listitem').nth(1);
    const secondTitle = (await second
      .getByRole('button', { name: /^Play / })
      .getAttribute('aria-label'))!
      .replace(/^Play /, '')
      .replace(/ by .*$/, '');
    await expect(player(page).getByText(secondTitle).filter({ visible: true }).first()).toBeVisible(
      { timeout: 15_000 },
    );

    // The queue is saved to the server and comes back (paused) after a reload.
    const saved = page.waitForResponse(
      (r) => r.url().includes('/api/me/player/queue') && r.request().method() === 'PUT',
    );
    await player(page).getByRole('button', { name: 'Pause', exact: true }).click();
    await saved;
    await page.reload();
    await expect(
      player(page).getByText(secondTitle).filter({ visible: true }).first(),
    ).toBeVisible();
    await expect(player(page).getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  });

  test('queue: play next, reorder with Move up / Move down, remove', async ({ page, isMobile }) => {
    await page.goto('/search?q=neon%20harbor&type=track');
    const songs = page.getByRole('list', { name: 'Songs' });
    await playRow(page, 'Midnight City', 'Neon Harbor', isMobile);
    await expect(player(page).getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
    await player(page).getByRole('button', { name: 'Pause', exact: true }).click();

    // "Play next" from a row's menu.
    await songs.getByRole('button', { name: 'More options for Pulse' }).click();
    await page.getByRole('menuitem', { name: 'Play next' }).click();

    await openQueue(page, isMobile);
    const next = page.getByRole('list', { name: 'Next up' });
    await expect(next.getByRole('listitem').first()).toContainText('Pulse');
    await page.getByRole('button', { name: 'Move Pulse down' }).first().click();
    await expect(next.getByRole('listitem').nth(1)).toContainText('Pulse');
    await page.getByRole('button', { name: 'Remove Pulse from queue' }).first().click();
    await expect(next.getByText('Pulse')).toHaveCount(1); // the original album copy remains
  });

  test('previews show a Preview badge', async ({ page, isMobile }) => {
    await page.goto('/search?q=preview%20parade&type=track');
    await playRow(page, 'Preview Parade', 'Chart Star', isMobile);
    await expect(
      player(page).getByText('Preview', { exact: true }).filter({ visible: true }).first(),
    ).toBeVisible();
  });
});
