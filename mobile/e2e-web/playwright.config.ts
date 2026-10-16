/**
 * Flow tests of the phone app in its browser build (react-native-web), at a phone's size, against the
 * e2e API with the demo seed. They borrow the website's Playwright (no extra download):
 *
 *   cd mobile && ../frontend/node_modules/.bin/playwright test -c e2e-web
 *
 * The app must run (`pnpm web`, :8081) with the e2e API (:8001). Native-only parts (camera, push,
 * share) are tested on a device later (Maestro).
 */
import { defineConfig, devices } from "./pw";

export default defineConfig({
  testDir: ".",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  retries: 1,
  workers: 2,
  reporter: [["line"]],
  use: {
    baseURL: process.env.APP_URL ?? "http://localhost:8081",
    ...devices["Pixel 7"],
    locale: "fr-FR",
    trace: "retain-on-failure",
  },
});
