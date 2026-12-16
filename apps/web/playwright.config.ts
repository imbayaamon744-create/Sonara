import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;
const API_PORT = 4100;
const isCI = !!process.env.CI;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  workers: isCI ? 2 : undefined,
  reporter: isCI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    // The app's service worker is covered by e2e/pwa.spec.ts; elsewhere it would only add caching noise.
    serviceWorkers: 'block',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
    { name: 'mobile-chrome', use: { ...devices['Pixel 7'] } },
    { name: 'mobile-safari', use: { ...devices['iPhone 15'] } },
  ],
  webServer: [
    {
      // Disposable API + embedded Postgres (no Docker); see apps/api/test/e2e-server.mjs.
      command: 'pnpm --filter @sonara/api build && node ../api/test/e2e-server.mjs',
      url: `http://localhost:${API_PORT}/health`,
      env: { E2E_API_PORT: String(API_PORT), E2E_WEB_ORIGIN: `http://localhost:${PORT}` },
      reuseExistingServer: !isCI,
      timeout: 180_000,
      stdout: 'pipe',
    },
    {
      command: 'pnpm exec vite build && pnpm exec vite preview',
      port: PORT,
      env: {
        VITE_API_URL: `http://localhost:${API_PORT}`,
        VITE_WS_URL: `http://localhost:${API_PORT}`,
      },
      reuseExistingServer: !isCI,
      timeout: 180_000,
    },
  ],
});
