import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Generated / artifact directories (not source):
    "coverage/**",
    "reports/**",
    "playwright-report/**",
    "test-results/**",
    "node_modules/**",
    // Separate packages with their own toolchain (repo ADR-0028):
    // the Astro marketing site is linted/type-checked by its own `astro check`,
    // not the Next app's ESLint.
    "apps/**",
  ]),
]);

export default eslintConfig;
