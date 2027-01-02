import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

// Vitest config used ONLY by Stryker mutation runs (npm run test:mutation). It runs
// just the pure auth unit tests (domain + application) against the auth mutants —
// node env, no jsdom, no coverage, no junit, and none of the gate-script tests — so
// mutation testing stays fast and focused on the critical modules. See ADR-0008.
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    globals: true,
    include: [
      "test/unit/auth/**/*.test.ts",
      "test/unit/application/auth/**/*.test.ts",
    ],
  },
});
