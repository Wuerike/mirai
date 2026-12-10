import { defineConfig } from '@playwright/test'
import { existsSync } from 'node:fs'
import { chromium } from 'playwright'

export default defineConfig({
  testDir: 'tests/ui',
  use: {
    baseURL: 'http://127.0.0.1:4176',
    channel: !existsSync(chromium.executablePath()) && existsSync('/opt/google/chrome/chrome') ? 'chrome' : undefined,
  },
  webServer: { command: 'npm run ui -- --port 4176 --strictPort', url: 'http://127.0.0.1:4176', reuseExistingServer: false },
})
