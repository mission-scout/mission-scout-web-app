import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

// Unit + component test runner (the base of the pyramid). Integration tests
// that need a real database run under a separate project/config in CI; e2e
// runs under Playwright. See docs/adr/0003 (test strategy).
//
// Coverage gate: STRICT 100% (lines, branches, functions, statements) over the
// layers we author logic in — domain, application, and our own lib. Vendored
// shadcn components (src/components/ui/**, src/lib/utils.ts), Next.js route and
// layout files (src/app/**, covered by e2e/integration), config, generated
// files, and type-only declarations are excluded. This is the honest form of
// "100%": every line of logic we wrote is executed by a test, without padding
// the number on vendored or generated code. The pyramid-shape gate and the BDD
// execution gate cover routes and UI.
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    include: ["test/unit/**/*.test.ts", "test/unit/**/*.test.tsx"],
    setupFiles: ["test/setup.ts"],
    reporters: ["default", "junit"],
    outputFile: { junit: "reports/junit.xml" },
    coverage: {
      provider: "v8",
      reporter: ["text", "json-summary", "lcov"],
      reportsDirectory: "coverage",
      include: ["src/domain/**", "src/application/**", "src/lib/**"],
      exclude: [
        "src/lib/utils.ts", // vendored by shadcn init
        "**/*.d.ts",
        "**/index.ts",
      ],
      thresholds: {
        lines: 100,
        branches: 100,
        functions: 100,
        statements: 100,
      },
    },
  },
});
