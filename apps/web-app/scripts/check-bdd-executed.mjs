#!/usr/bin/env node
// Gate: prove the BDD suite actually RAN against the code (bdd skill: "the suite
// must actually run"). Reads the Cucumber JSON report and fails closed unless
// every scenario in the datastore executed AND passed, with zero undefined /
// pending / skipped / failed. Closes the vacuous-green hole where a misconfigured
// job runs zero scenarios yet exits 0.
// Usage: node scripts/check-bdd-executed.mjs [--report reports/cucumber.json]
// Exit: 0 all covered scenarios ran and passed, 1 mismatch, 2 could not run.

import { readFileSync, existsSync } from "node:fs";
import { buildIndex } from "./lib/bdd.mjs";

function arg(flag, fallback) {
  const i = process.argv.indexOf(flag);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}
const REPORT = arg("--report", "reports/cucumber.json");

if (!existsSync(REPORT)) {
  console.error(`check-bdd-executed: FAIL (closed) — run report not found: ${REPORT} (run the BDD suite first)`);
  process.exit(2);
}

let report;
try {
  report = JSON.parse(readFileSync(REPORT, "utf8"));
} catch (e) {
  console.error(`check-bdd-executed: FAIL (closed) — cannot parse ${REPORT}: ${e.message}`);
  process.exit(2);
}
if (!Array.isArray(report)) {
  console.error("check-bdd-executed: FAIL (closed) — report is not a Cucumber JSON array");
  process.exit(2);
}

// Collect each scenario's outcome from the report.
const passed = new Set();
const notPassed = []; // { name, status }
let executed = 0;
for (const feature of report) {
  for (const el of feature.elements ?? []) {
    if (el.type && el.type !== "scenario") continue;
    executed++;
    const steps = el.steps ?? [];
    const allPassed =
      steps.length > 0 && steps.every((s) => (s.result?.status ?? "undefined") === "passed");
    if (allPassed) passed.add(el.name);
    else {
      const bad = steps.find((s) => (s.result?.status ?? "undefined") !== "passed");
      notPassed.push({ name: el.name, status: bad?.result?.status ?? "undefined" });
    }
  }
}

if (executed === 0) {
  console.error("check-bdd-executed: FAIL (closed) — the report contains 0 executed scenarios");
  process.exit(2);
}

// Reconciliation is by scenario name, which is only sound if names are unique:
// otherwise a not-executed scenario could be satisfied by a same-named one. Fail
// closed and require disambiguation rather than reconcile ambiguously.
const allScenarios = buildIndex().scenarios;
const names = allScenarios.map((s) => s.scenario);
const dupes = [...new Set(names.filter((n, i) => names.indexOf(n) !== i))];
if (dupes.length > 0) {
  console.error(
    `check-bdd-executed: FAIL (closed) — duplicate scenario name(s) make name-based reconciliation ambiguous: ${dupes.join("; ")}`,
  );
  process.exit(2);
}

// Every datastore scenario marked "covered" must have run and passed.
const expected = allScenarios.filter((s) => s.status === "covered");
const problems = [];
for (const s of expected) {
  if (!passed.has(s.scenario)) {
    const np = notPassed.find((x) => x.name === s.scenario);
    problems.push(
      np
        ? `${s.featureFile} :: "${s.scenario}" did not pass (status: ${np.status})`
        : `${s.featureFile} :: "${s.scenario}" is in the datastore but was not executed`,
    );
  }
}
for (const np of notPassed) {
  problems.push(`executed but not passed: "${np.name}" (status: ${np.status})`);
}

if (problems.length > 0) {
  console.error(`check-bdd-executed: FAIL — ${problems.length} problem(s):`);
  for (const p of [...new Set(problems)]) console.error(`  ${p}`);
  process.exit(1);
}

console.log(
  `check-bdd-executed: OK — ${executed} scenario(s) executed; all ${expected.length} covered scenario(s) passed.`,
);
process.exit(0);
