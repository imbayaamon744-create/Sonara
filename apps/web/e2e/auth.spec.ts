import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { PASSWORD, signUpViaApi, uniqueEmail } from './support/auth';

test.describe('authentication', () => {
  test('sign up, log out, log back in — and land where you were going', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => msg.type() === 'error' && errors.push(msg.text()));
    const email = uniqueEmail('signup');

    await page.goto('/library');
    await expect(page).toHaveURL(/\/login\?next=%2Flibrary$/);
    await page.getByRole('link', { name: 'Create an account' }).click();
    await expect(page.getByRole('heading', { name: 'Sign up to start listening' })).toBeVisible();

    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByLabel('What should we call you?').fill('Grace Hopper');
    await page.getByRole('button', { name: 'Sign up' }).click();
    await expect(page).toHaveURL(/\/library$/);
    // Wait for each page to finish rendering before navigating away, as a person would —
    // otherwise browsers abort in-flight code-chunk downloads and log errors.
    const library = page.getByRole('heading', { level: 1, name: 'Your Library' });
    await expect(library).toBeVisible();

    // Session survives a reload (httpOnly cookies, no client-side token storage).
    await page.reload();
    await expect(library).toBeVisible();

    await page.getByRole('button', { name: 'Account menu for Grace Hopper' }).click();
    await page.getByRole('menuitem', { name: 'Log out', exact: true }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();

    await page.goto('/library');
    await expect(page).toHaveURL(/\/login\?next=%2Flibrary$/);
    await page.getByLabel('Email').fill(email.toUpperCase());
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(library).toBeVisible();

    expect(errors).toEqual([]);
  });

  test('wrong password shows an inline error and keeps you on the page', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Email').fill(uniqueEmail('nobody'));
    await page.getByLabel('Password', { exact: true }).fill('Not-The-Password-1');
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(page.getByRole('alert')).toHaveText('Incorrect email or password');
    await expect(page).toHaveURL(/\/login$/);
  });

  test('client-side validation is accessible', async ({ page }) => {
    await page.goto('/signup');
    await page.getByRole('button', { name: 'Sign up' }).click();
    const email = page.getByLabel('Email');
    await expect(email).toHaveAttribute('aria-invalid', 'true');
    await expect(email).toBeFocused();
  });

  test('signed-in users skip the login page', async ({ page }) => {
    await signUpViaApi(page);
    await page.goto('/login?next=%2Fsearch');
    await expect(page).toHaveURL(/\/search$/);
  });

  test('session refreshes transparently when the access cookie is gone', async ({
    page,
    context,
  }) => {
    await signUpViaApi(page, 'Refresh Tester');
    // Simulate the 15-minute access cookie expiring: drop it, keep the refresh cookie.
    const cookies = await context.cookies();
    await context.clearCookies();
    await context.addCookies(cookies.filter((c) => c.name !== 'sonara_at'));

    await page.goto('/library');
    await expect(page).toHaveURL(/\/library$/);
    await expect(
      page.getByRole('button', { name: 'Account menu for Refresh Tester' }),
    ).toBeVisible();
  });

  for (const path of ['/login', '/signup']) {
    for (const scheme of ['dark', 'light'] as const) {
      test(`${path} has no WCAG A/AA violations (${scheme})`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await page.goto(path);
        await expect(page.getByRole('main')).toBeVisible();
        const results = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .analyze();
        expect(results.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
      });
    }
  }
});
