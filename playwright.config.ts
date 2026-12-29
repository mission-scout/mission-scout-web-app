import { defineConfig } from "@playwright/test";

// End-to-end layer (top of the pyramid). Kept deliberately small: the few
// journeys that genuinely need the whole system running. The foundation ships one
// API smoke against the health endpoint; UI journeys are added with the first
// screen. Playwright starts the app itself via webServer.
export default defineConfig({
  testDir: "test/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["junit", { outputFile: "reports/e2e-junit.xml" }]],
  use: {
    baseURL: process.env.BASE_URL ?? "http://localhost:3000",
    trace: "on-first-retry",
  },
  webServer: {
    command: "npm run start",
    url: "http://localhost:3000",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
