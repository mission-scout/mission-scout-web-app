#!/usr/bin/env node
// Test-pyramid shape gate (comprehensive-test-strategy). Reads a JUnit XML
// report, classifies each test suite into a layer by configured path matches,
// and fails when the suite drifts off the pyramid:
//   - a layer below its floor %, or above its cap %,
//   - the unit >= integration >= e2e count order inverted,
//   - too many unclassified suites.
// Fails CLOSED: a missing report or zero testcases exits non-zero.
// Usage: node scripts/check-test-shape.mjs [--report <junit.xml>] [--config <json>]
// Exit: 0 ok, 1 shape drift, 2 could not run.

import { readFileSync, existsSync } from "node:fs";

function arg(flag, fallback) {
  const i = process.argv.indexOf(flag);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const REPORT = arg("--report", "reports/junit.xml");
const CONFIG = arg("--config", "test-shape.json");

if (!existsSync(REPORT)) {
  console.error(`check-test-shape: FAIL (closed) — report not found: ${REPORT}`);
  process.exit(2);
}
if (!existsSync(CONFIG)) {
  console.error(`check-test-shape: FAIL (closed) — config not found: ${CONFIG}`);
  process.exit(2);
}

const config = JSON.parse(readFileSync(CONFIG, "utf8"));
const xml = readFileSync(REPORT, "utf8");

// Parse <testsuite name="..."> ... </testsuite> blocks and count their testcases.
const suiteRe = /<testsuite\b([^>]*)>([\s\S]*?)<\/testsuite>/g;
const selfClosingSuiteRe = /<testsuite\b([^>]*)\/>/g;
const nameRe = /\bname="([^"]*)"/;
const testcaseRe = /<testcase\b/g;

function classify(name) {
  for (const [layer, def] of Object.entries(config.layers)) {
    if ((def.match ?? []).some((m) => name.includes(m))) return layer;
  }
  return null;
}

const counts = Object.fromEntries(Object.keys(config.layers).map((l) => [l, 0]));
let unclassified = 0;
let total = 0;

function addSuite(attrs, body) {
  const name = (attrs.match(nameRe) || [])[1] ?? "";
  const n = (body.match(testcaseRe) || []).length;
  if (n === 0) return;
  total += n;
  const layer = classify(name);
  if (layer) counts[layer] += n;
  else {
    unclassified += n;
    console.error(`  unclassified suite: ${name} (${n} test[s])`);
  }
}

let m;
while ((m = suiteRe.exec(xml)) !== null) addSuite(m[1], m[2]);
while ((m = selfClosingSuiteRe.exec(xml)) !== null) addSuite(m[1], "");

if (total === 0) {
  console.error("check-test-shape: FAIL (closed) — report contains 0 testcases");
  process.exit(2);
}

const pct = (n) => (n / total) * 100;
const problems = [];

for (const [layer, def] of Object.entries(config.layers)) {
  const p = pct(counts[layer]);
  if (def.floorPct != null && p < def.floorPct)
    problems.push(`${layer} is ${p.toFixed(1)}% of tests, below floor ${def.floorPct}%`);
  if (def.capPct != null && p > def.capPct)
    problems.push(`${layer} is ${p.toFixed(1)}% of tests, above cap ${def.capPct}%`);
}

// Pyramid order: unit >= integration >= e2e (by count), when those layers exist.
const u = counts.unit ?? 0;
const i = counts.integration ?? 0;
const e = counts.e2e ?? 0;
if (i > u) problems.push(`inverted: integration (${i}) > unit (${u})`);
if (e > i && e > 0 && i > 0) problems.push(`inverted: e2e (${e}) > integration (${i})`);
if (e > u) problems.push(`inverted: e2e (${e}) > unit (${u})`);

const maxUnclassified = config.maxUnclassifiedPct ?? 0;
if (pct(unclassified) > maxUnclassified)
  problems.push(
    `${pct(unclassified).toFixed(1)}% unclassified, above max ${maxUnclassified}%`,
  );

const shape = Object.entries(counts)
  .map(([l, n]) => `${l}=${n}`)
  .join(", ");

if (problems.length > 0) {
  console.error(`check-test-shape: FAIL — ${total} tests (${shape}, unclassified=${unclassified}):`);
  for (const p of problems) console.error(`  ${p}`);
  process.exit(1);
}

console.log(`check-test-shape: OK — ${total} tests (${shape}, unclassified=${unclassified}).`);
process.exit(0);
