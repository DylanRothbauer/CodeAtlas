import { defineConfig } from '@playwright/test'
import process from 'node:process'
export default defineConfig({
  testDir: 'tests/e2e',
  outputDir: '.local/e2e',
  use: {
    baseURL: 'http://127.0.0.1:5184',
    channel: process.env.PW_CHANNEL,
    viewport: { width: 1440, height: 900 },
  },
  globalSetup: './tests/e2e/preview.js',
  timeout: 12000,
})
