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
