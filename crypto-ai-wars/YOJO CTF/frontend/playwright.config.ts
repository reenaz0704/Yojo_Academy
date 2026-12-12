import { defineConfig, devices } from "@playwright/test";

// E2E config. Two kinds of specs:
//  - e2e/api.spec.ts  : drives the backend via request context (no browser/UI)
//  - e2e/ui.spec.ts   : full browser flows against the running frontend
//
// Targets (override via env):
//   BASE_URL  — frontend origin (default http://localhost:3000)
//   API_URL   — backend origin for api.spec (default http://localhost:8000)
const BASE_URL = process.env.BASE_URL || "http://localhost:3000";

export default defineConfig({
  testDir: "./e2e",
  timeout: 30_000,
  expect: { timeout: 5_000 },
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["html", { open: "never", outputFolder: "e2e/report" }]],
  use: { baseURL: BASE_URL, trace: "retain-on-failure", screenshot: "only-on-failure" },
  projects: [
    { name: "api", testMatch: /api\.spec\.ts/ },
    { name: "chromium", testMatch: /ui(-auth)?\.spec\.ts/, use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", testMatch: /ui\.spec\.ts/, use: { ...devices["Pixel 7"] } },
  ],
});
