import { defineConfig, devices } from "@playwright/test";

// End-to-end layer (top of the pyramid). Kept deliberately small: the few
// journeys that genuinely need the whole system running. The foundation ships one
// API smoke against the health endpoint; UI journeys are added with the first
// screen. Playwright starts the app itself via webServer.
//
// Cross-browser support matrix (universal-browser-device-support; see ADR-0009):
// every e2e test — including the axe accessibility scan — runs on all three
// engines, Chromium (Chrome/Edge), Firefox (Gecko), and WebKit (Safari), so a
// break in one engine fails CI rather than shipping. Device/viewport breakpoints
// are added with the screens that depend on them.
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
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],
  webServer: {
    command: "npm run start",
    url: "http://localhost:3000",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
