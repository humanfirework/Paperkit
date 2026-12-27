import { defineConfig } from '@playwright/test';

// playwright.config.ts
// UI specs live under test/ui and target the Vite dev server (port 1420 — the
// same one `npm run dev` uses for Tauri dev mode). `reuseExistingServer` lets
// a developer keep their own `npm run dev` running while iterating on specs.

export default defineConfig({
  testDir: './test/ui',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: 'http://localhost:1420',
    headless: true,
    trace: 'on-first-retry',
  },
  webServer: {
    command: 'npm run dev',
    port: 1420,
    reuseExistingServer: !process.env.CI,
    timeout: 30000,
  },
});
