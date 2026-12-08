import { defineConfig, devices } from "@playwright/test";

const PORT = 3200;
const E2E_DATABASE_URL = process.env.E2E_DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/sklad_e2e";

export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "off",
    locale: "cs-CZ",
    timezoneId: "Europe/Prague",
  },
  projects: [
    { name: "mobil", use: { ...devices["Pixel 7"] }, testMatch: /mobil\..*\.spec\.ts/ },
    { name: "desktop", use: { ...devices["Desktop Chrome"] }, testMatch: /desktop\..*\.spec\.ts/ },
  ],
  webServer: {
    command: `npm run build && npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/login`,
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
    env: {
      DATABASE_URL: E2E_DATABASE_URL,
      SESSION_SECRET: "e2e-testovaci-klic-0123456789abcdef0123456789",
      INSECURE_COOKIES: "1",
      NEXT_PUBLIC_DEMO: "1",
    },
  },
});
