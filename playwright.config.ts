import { defineConfig, devices } from '@playwright/test';

// Locally an existing server on this port is reused, even one serving another checkout's build,
// so parallel worktrees should each pick their own E2E_PORT.
const PORT = Number(process.env.E2E_PORT) || 4321;

/**
 * End-to-end tests run against the production build (`vite preview`) so they
 * exercise the same asset paths (pdf.js worker, CMaps, fonts) users get.
 */
export default defineConfig({
  testDir: 'e2e',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // Past four, parallel browsers rendering PDFs on one machine time each other out without
  // finishing any sooner.
  workers: process.env.CI ? 2 : 4,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  timeout: 45_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    // Each fresh context would otherwise install the offline worker and precache the whole
    // pdf.js runtime; offline behaviour is covered by its own spec, which opts back in.
    serviceWorkers: 'block',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
  ],
  webServer: {
    command: `bun run build && bunx vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    // Builds with Google Drive sync, whose Google endpoints the Drive spec stubs.
    env: { VITE_GOOGLE_CLIENT_ID: 'e2e.apps.googleusercontent.com' },
  },
});
