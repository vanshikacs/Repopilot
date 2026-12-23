import { defineConfig } from '@playwright/test';

// Starts the real API and the real web dev server, then drives the UI in Chromium.
// First time only: npx playwright install chromium
export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: { baseURL: 'http://127.0.0.1:4179', trace: 'retain-on-failure', viewport: { width: 1360, height: 900 } },
  globalSetup: './scripts/browser-server.mjs'
});
