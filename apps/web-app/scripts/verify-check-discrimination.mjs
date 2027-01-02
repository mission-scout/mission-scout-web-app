#!/usr/bin/env node
// Mutation gate for the checks themselves (verifiable-quality-gates). For each
// check script, replace it with a no-op (always exit 0), run its committed test,
// and require that test to FAIL. A test that still passes against a do-nothing
// check asserts nothing about detection — it is vacuous — and blocks the merge.
//
// Originals are snapshotted up front and restored on normal exit, on a thrown
// error, and on SIGINT/SIGTERM, so a no-op can never be left on disk and then be
// mistaken for the "original" by a later run. Fails CLOSED: a missing check or
// test, or an internal error, exits non-zero.
// Exit: 0 all checks discriminate, 1 a vacuous test found, 2 could not run.
//
// Limitation: only an un-catchable kill (SIGKILL / kill -9) mid-run could leave a
// check as a no-op; every catchable exit restores it. This gate does not yet have
// its own discrimination test (gap recorded in docs/adr/0003).

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";

const ROOT = process.cwd();
const VITEST = join(ROOT, "node_modules", "vitest", "vitest.mjs");

// Each check mapped to the committed test that must detect it being neutralized.
const REGISTRY = [
  { check: "scripts/check-architecture.mjs", test: "test/unit/check-architecture.test.ts" },
  { check: "scripts/check-gherkin-valid.mjs", test: "test/unit/check-bdd-gates.test.ts" },
  { check: "scripts/check-bdd-tags.mjs", test: "test/unit/check-bdd-gates.test.ts" },
  { check: "scripts/gen-bdd-index.mjs", test: "test/unit/check-bdd-gates.test.ts" },
  { check: "scripts/check-bdd-coverage.mjs", test: "test/unit/check-bdd-gates.test.ts" },
  { check: "scripts/check-bdd-executed.mjs", test: "test/unit/check-bdd-executed.test.ts" },
  { check: "scripts/check-test-shape.mjs", test: "test/unit/check-test-shape.test.ts" },
  { check: "scripts/check-owasp-lints.mjs", test: "test/unit/check-owasp-lints.test.ts" },
  { check: "scripts/check-security-coverage.mjs", test: "test/unit/check-security-coverage.test.ts" },
  { check: "scripts/check-auth-provider.mjs", test: "test/unit/check-auth-provider.test.ts" },
  {
    check: "scripts/check-next-public-secrets.mjs",
    test: "test/unit/check-next-public-secrets.test.ts",
  },
  { check: "scripts/check-adr.mjs", test: "test/unit/check-adr.test.ts" },
  {
    check: "scripts/check-csp-dynamic-pages.mjs",
    test: "test/unit/check-csp-dynamic-pages.test.ts",
  },
  { check: "scripts/check-crypto-policy.mjs", test: "test/unit/check-crypto-policy.test.ts" },
  {
    check: "scripts/check-session-verification.mjs",
    test: "test/unit/check-session-verification.test.ts",
  },
  { check: "scripts/check-crypto-agility.mjs", test: "test/unit/check-crypto-agility.test.ts" },
  { check: "scripts/check-rls-grants.mjs", test: "test/unit/check-rls-grants.test.ts" },
];

const NOOP = "#!/usr/bin/env node\n// temporary no-op (verify-check-discrimination)\nprocess.exit(0);\n";

if (!existsSync(VITEST)) {
  console.error(`verify-check-discrimination: FAIL (closed) — vitest not found at ${VITEST}`);
  process.exit(2);
}
for (const { check, test } of REGISTRY) {
  for (const p of [check, test]) {
    if (!existsSync(join(ROOT, p))) {
      console.error(`verify-check-discrimination: FAIL (closed) — missing ${p}`);
      process.exit(2);
    }
  }
}

function runTest(testRel) {
  try {
    execFileSync(process.execPath, [VITEST, "run", testRel, "--reporter=dot"], {
      cwd: ROOT,
      encoding: "utf8",
      stdio: "pipe",
    });
    return 0; // tests passed
  } catch (e) {
    return (e && typeof e === "object" && "status" in e ? e.status : 1) ?? 1;
  }
}

// Snapshot every check's original contents BEFORE touching anything, so the
// restore value can never be a no-op this run wrote.
const ORIGINALS = new Map();
for (const { check } of REGISTRY) {
  const abs = join(ROOT, check);
  ORIGINALS.set(abs, readFileSync(abs, "utf8"));
}
function restoreAll() {
  for (const [abs, content] of ORIGINALS) {
    try {
      writeFileSync(abs, content);
    } catch {
      /* best effort: nothing better to do while unwinding */
    }
  }
}
for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, () => {
    restoreAll();
    process.exit(sig === "SIGINT" ? 130 : 143);
  });
}

const vacuous = [];
let checked = 0;

try {
  for (const { check, test } of REGISTRY) {
    const abs = join(ROOT, check);
    writeFileSync(abs, NOOP);
    try {
      const code = runTest(test);
      checked++;
      if (code === 0) {
        // the test passed even though the check does nothing -> vacuous
        vacuous.push({ check, test });
        console.error(`  VACUOUS: ${test} still passes when ${check} is a no-op`);
      } else {
        console.log(`  ok: ${test} fails when ${check} is a no-op (exit ${code})`);
      }
    } finally {
      writeFileSync(abs, ORIGINALS.get(abs));
    }
  }
} finally {
  restoreAll();
}

if (vacuous.length > 0) {
  console.error(
    `\nverify-check-discrimination: FAIL — ${vacuous.length} vacuous test(s); a neutralized check shipped green.`,
  );
  process.exit(1);
}

console.log(`\nverify-check-discrimination: OK — ${checked} check(s) each have a discriminating test.`);
process.exit(0);
