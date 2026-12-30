import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests',
  testMatch: 'browser-*.spec.mjs',
  workers: 1,
  timeout: 180000,
  expect: { timeout: 30000 },
  use: {
    baseURL: process.env.PINLAB_URL || 'http://127.0.0.1:3000/',
    viewport: { width: 1440, height: 900 },
    launchOptions: { executablePath: process.env.PINLAB_CHROMIUM || undefined },
  },
})
