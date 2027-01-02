import { defineConfig, devices } from "@playwright/test";

// Accessibility + cross-browser gate for the marketing site (repo ADR-0028, UC-86).
// Runs the axe/WCAG spec against the real built site in three browser engines, so the
// accessibility claim is enforced, not asserted. Only *.spec.ts are Playwright tests; the
// drift-check discrimination tests are *.test.mjs and run under `node --test`.
export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.spec.ts",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: "http://localhost:4321",
  },
  // Build then serve the static output; the spec runs against what actually ships.
  webServer: {
    command: "npm run build && npm run preview",
    url: "http://localhost:4321",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],
});
