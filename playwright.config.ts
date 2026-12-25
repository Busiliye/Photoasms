import { defineConfig } from '@playwright/test';

/**
 * Browser acceptance tests. Start the stack first (web on :3000, API on :4000, worker), e.g. `pnpm dev`
 * or the CI job. Uses the system Chrome (channel "chrome"); set PW_CHANNEL to change it.
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3000',
    channel: process.env.PW_CHANNEL === 'chromium' ? undefined : (process.env.PW_CHANNEL ?? 'chrome'),
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    viewport: { width: 412, height: 915 }, // a typical Android phone
  },
});
