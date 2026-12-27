import { defineConfig, devices } from "@playwright/test";

/** Runs against the production build: `npm run build` first. */
export default defineConfig({
  testDir: "tests/e2e", fullyParallel: true, workers: 3, timeout: 30000,
  use: { actionTimeout: 4000, baseURL: "http://localhost:3217", ...(process.env.CHROMIUM ? { launchOptions: { executablePath: process.env.CHROMIUM } } : {}) },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 } }, testIgnore: /mobile/ },
    { name: "mobile", use: { ...devices["Pixel 7"] }, testMatch: /mobile/ },
  ],
  webServer: [
    // No database: the app runs from the browser copy alone.
    { command: "npx next start -p 3217", url: "http://localhost:3217", reuseExistingServer: !process.env.CI, env: { DATABASE_URL: "", APP_PASSCODE: "", SESSION_SECRET: "" } },
    ...(process.env.TEST_DATABASE_URL ? [{ command: "npm run db:setup && npx next start -p 3218", url: "http://localhost:3218", env: { DATABASE_URL: process.env.TEST_DATABASE_URL, DATABASE_URL_UNPOOLED: "", APP_PASSCODE: "correct horse battery", SESSION_SECRET: "test-only-".repeat(5) } }] : []),
  ],
});
