import { expect, test, type Browser, type Page, type TestInfo } from '@playwright/test';
import { signUpViaApi } from './support/auth';

const player = (page: Page) => page.getByRole('region', { name: 'Player' });

async function playMidnightCity(page: Page, isMobile: boolean) {
  await page.goto('/search?q=neon%20harbor&type=track');
  const songs = page.getByRole('list', { name: 'Songs' });
  await expect(songs.getByText('Midnight City')).toBeVisible();
  if (isMobile)
    await songs
      .getByRole('listitem')
      .filter({ hasText: 'Midnight City' })
      .first()
      .getByText('Midnight City', { exact: true })
      .tap();
  else await songs.getByRole('button', { name: 'Play Midnight City by Neon Harbor' }).click();
  await expect(player(page).getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
}

/** A second signed-in browser (same device profile as the running project). */
async function secondUser(browser: Browser, testInfo: TestInfo, name: string) {
  const ctx = await browser.newContext({
    ...testInfo.project.use,
    baseURL: 'http://localhost:4173',
  });
  const page = await ctx.newPage();
  const user = await signUpViaApi(page, name);
  return { ctx, page, user };
}

async function openAccountMenu(page: Page, name: string) {
  await page.getByRole('button', { name: `Account menu for ${name}` }).click();
}

test.describe('lyrics, podcasts, social and Jam', () => {
  test('synced lyrics follow the song', async ({ page, isMobile }) => {
    await signUpViaApi(page);
    await playMidnightCity(page, isMobile);
    if (isMobile) {
      await player(page)
        .getByRole('button', { name: /^Now playing:/ })
        .click();
      await page
        .getByRole('dialog', { name: 'Now playing' })
        .getByRole('button', { name: 'Lyrics' })
        .click();
    } else {
      await player(page).getByRole('button', { name: 'Lyrics' }).click();
    }
    await expect(page).toHaveURL(/\/lyrics$/);
    const lyrics = page.getByRole('list', { name: 'Lyrics' });
    await expect(lyrics.getByRole('button', { name: 'Neon lights are calling' })).toBeVisible();
    await expect(lyrics.getByRole('button', { name: 'City never sleeping' })).toHaveAttribute(
      'aria-current',
      'true',
      { timeout: 10_000 },
    );
    await page.getByRole('button', { name: 'Full-screen lyrics' }).click();
    await expect(page.getByRole('button', { name: 'Exit full screen' })).toBeVisible();
  });

  test('follow a podcast, play an episode and resume it later', async ({ page }) => {
    await signUpViaApi(page);
    await page.goto('/podcasts');
    await page
      .getByRole('region', { name: 'Music' })
      .getByRole('link', { name: /Night Signals/ })
      .first()
      .click();
    await expect(page.getByRole('heading', { name: 'Night Signals', level: 1 })).toBeVisible();
    await page.getByRole('button', { name: 'Follow Night Signals' }).click();
    await expect(page.getByRole('button', { name: 'Unfollow Night Signals' })).toBeVisible();

    const episodes = page.getByRole('list', { name: 'Night Signals episodes' });
    await episodes.getByRole('button', { name: 'Play Episode 2: Static' }).click();
    await expect(
      player(page).getByText('Episode 2: Static').filter({ visible: true }).first(),
    ).toBeVisible();
    await page.waitForTimeout(2500);
    await episodes.getByRole('button', { name: 'Pause Episode 2: Static' }).click();

    await page.reload();
    await expect(
      page
        .getByRole('list', { name: 'Night Signals episodes' })
        .getByRole('button', { name: 'Resume Episode 2: Static' }),
    ).toBeVisible();
    await page.goto('/podcasts');
    await expect(page.getByRole('region', { name: 'Continue listening' })).toContainText(
      'Episode 2: Static',
    );
  });

  test('friends see what you play, live', async ({ page, browser, isMobile }, testInfo) => {
    const host = await signUpViaApi(page, 'Host Hana');
    const friend = await secondUser(browser, testInfo, 'Friend Finn');
    await friend.page.request.put(`http://localhost:4100/api/me/following/${host.id}`, {
      headers: { 'X-CSRF-Token': await csrf(friend.page) },
    });
    await friend.page.goto('/friends');
    await expect(
      friend.page.getByText('Follow friends to see what they’re listening to.', { exact: false }),
    ).toBeVisible();

    await playMidnightCity(page, isMobile);
    const feed = friend.page.getByRole('list', { name: 'Friend activity' });
    await expect(feed.getByText('Host Hana')).toBeVisible({ timeout: 15_000 });
    await expect(feed.getByText('Listening now')).toBeVisible();
    await expect(feed.getByText('Midnight City')).toBeVisible();
    await friend.ctx.close();
  });

  test('a Jam keeps two listeners in sync', async ({ page, browser, isMobile }, testInfo) => {
    await signUpViaApi(page, 'Host Hana');
    await playMidnightCity(page, isMobile);
    // Pause before starting: the fixture songs are 6-second tones, so a playing Jam would move
    // on before a slow browser has joined.
    await player(page).getByRole('button', { name: 'Pause', exact: true }).click();
    await expect(player(page).getByRole('button', { name: 'Play', exact: true })).toBeVisible();
    await openAccountMenu(page, 'Host Hana');
    await page.getByRole('menuitem', { name: 'Start or join a Jam' }).click();
    const dialog = page.getByRole('dialog', { name: 'Start a Jam' });
    await dialog.getByRole('button', { name: 'Start a Jam' }).click();
    const jamDialog = page.getByRole('dialog', { name: 'Your Jam' });
    const codeLabel = await jamDialog.getByLabel(/^Jam code/).getAttribute('aria-label');
    const code = codeLabel!.replace('Jam code ', '').replace(/ /g, '');
    expect(code).toMatch(/^[A-Z2-9]{6}$/);

    await page.keyboard.press('Escape');

    const guest = await secondUser(browser, testInfo, 'Guest Gus');
    await guest.page.goto(`/jam/${code}`);
    await expect(guest.page.getByRole('heading', { name: 'Host Hana’s Jam' })).toBeVisible();
    await guest.page.getByRole('button', { name: 'Join Jam' }).click();
    await expect(guest.page).toHaveURL(/\/queue$/);
    const guestPlayer = player(guest.page);
    await expect(
      guestPlayer.getByText('Midnight City').filter({ visible: true }).first(),
    ).toBeVisible();

    // The guest presses play → the host plays; the guest pauses → the host pauses.
    await guestPlayer.getByRole('button', { name: 'Play', exact: true }).click();
    await expect(player(page).getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
    await guestPlayer.getByRole('button', { name: 'Pause', exact: true }).click();
    await expect(player(page).getByRole('button', { name: 'Play', exact: true })).toBeVisible();

    await openAccountMenu(page, 'Host Hana');
    await page.getByRole('menuitem', { name: 'Start or join a Jam' }).click();
    await expect(jamDialog.getByText('Guest Gus')).toBeVisible();
    await expect(jamDialog.getByText('2 listening')).toBeVisible();

    // Ending the Jam tells the guest.
    await jamDialog.getByRole('button', { name: 'End Jam for everyone' }).click();
    await expect(guest.page.getByText('The host ended the Jam.')).toBeVisible();
    await guest.ctx.close();
  });
});

async function csrf(page: Page): Promise<string> {
  const r = await page.request.get('http://localhost:4100/api/auth/csrf');
  return ((await r.json()) as { csrfToken: string }).csrfToken;
}
