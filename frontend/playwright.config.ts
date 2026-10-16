import { defineConfig, devices } from "@playwright/test";

// Same host name as the API (127.0.0.1, never localhost): the refresh cookie is SameSite=Strict and
// Windows stalls on localhost (IPv6 first). See docs/frontend-api-map.md, section 1.
// E2E_BASE_URL points the run at another app (e.g. a build on an isolated database, see
// docs/frontend-architecture.md "Testing"); then no dev server is started here.
const BASE_URL = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

/** The specs that move a persona's guide "Premiers pas" (run last, see `projects`). */
const GUIDE_SPECS = /guide(-[a-z]+)?\.spec\.ts$/;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 1,
  workers: process.env.CI ? 1 : undefined,
  reporter: [["list"], ["html", { open: "never" }]],
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: BASE_URL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    locale: "fr-FR",
    timezoneId: "Africa/Tunis",
    // The theme never follows the OS (ThemeScript: the stored choice, else dark), so every run
    // starts dark on its own. The OS scheme is still pinned so that what does follow it (favicon,
    // browser defaults) is the same on every machine.
    colorScheme: "dark",
  },
  // The guide "Premiers pas" specs move the guide of personas other specs sign in as (a guide left
  // under way opens over their pages): they run in their own projects, once every other spec is done.
  projects: [
    {
      name: "chromium",
      testIgnore: GUIDE_SPECS,
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
    {
      // Real phone emulation (412x839, touch, mobile UA): the stacked scanner of landing-mobile.
      name: "phone",
      testIgnore: GUIDE_SPECS,
      use: { ...devices["Pixel 7"] },
    },
    {
      name: "guide-chromium",
      testMatch: GUIDE_SPECS,
      dependencies: ["chromium", "phone"],
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
    {
      name: "guide-phone",
      testMatch: GUIDE_SPECS,
      dependencies: ["chromium", "phone"],
      use: { ...devices["Pixel 7"] },
    },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: "pnpm dev",
        url: BASE_URL,
        reuseExistingServer: true,
        timeout: 120_000,
        stdout: "ignore",
        stderr: "pipe",
      },
});
