import { defineConfig } from '@playwright/test'
import { existsSync } from 'node:fs'
const installations = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
]
const executablePath = process.env.BROWSER_EXECUTABLE || installations.find(existsSync)
export default defineConfig({
  testDir: './scenarios',
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 8000 },
  retries: 0,
  use: {
    actionTimeout: 9000,
    launchOptions: { executablePath },
    headless: true,
    viewport: { width: 1366, height: 900 },
    locale: 'vi-VN',
    timezoneId: 'Asia/Ho_Chi_Minh',
    screenshot: 'only-on-failure',
    trace: 'off',
  },
  reporter: 'list',
})
