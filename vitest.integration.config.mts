import { defineConfig } from "vitest/config";

// Integration tests run the REAL Supabase migrations against a throwaway Postgres
// (Testcontainers) and assert the row-level-security policies actually isolate
// tenants (repo ADR-0013). Kept in a separate project from the unit suite: it needs
// Docker, runs in the node environment, and does not feed the unit coverage or the
// test-pyramid shape gate (which reads the unit JUnit report).
export default defineConfig({
  test: {
    include: ["test/integration/**/*.test.ts"],
    globalSetup: ["test/integration/support/global-setup.ts"],
    environment: "node",
    testTimeout: 60_000,
    hookTimeout: 180_000,
    reporters: process.env.CI
      ? ["default", ["junit", { outputFile: "reports/junit-integration.xml" }]]
      : ["default"],
  },
});
