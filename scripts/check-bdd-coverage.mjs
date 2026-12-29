#!/usr/bin/env node
// Gate: prove the BDD matrix is complete enough to trust. Self-contained (reads
// the feature files, not a diff). Fails CLOSED. It checks:
//   1. there are feature files at all (else exit 2),
//   2. each feature has at least one NON-happy scenario,
//   3. each feature has at least one @audience-tagged scenario,
//   4. the committed datastore (bdd-index.json + INDEX.md) matches the features,
//   5. the append-only coverage log exists and has at least one entry.
// Exit: 0 ok, 1 a coverage failure, 2 nothing to check.
//
// NOT in this gate (stated, per the bdd skill): per-scenario tag validity lives
// in check-bdd-tags; "a changed behavior ships a scenario + a log entry" needs
// the PR diff and rests on the author + PR checklist.

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  findFeatureFiles,
  normalize,
  buildIndex,
  indexToJson,
  renderIndexMd,
  INDEX_JSON_PATH,
  INDEX_MD_PATH,
  FEATURES_DIR,
} from "./lib/bdd.mjs";

const LOG_DIR = join(FEATURES_DIR, "bdd-coverage-log");

const files = findFeatureFiles();
if (files.length === 0) {
  console.error("check-bdd-coverage: FAIL (closed) — no .feature files under features/");
  process.exit(2);
}

const problems = [];

// 2 + 3: per-feature non-happy and audience presence.
for (const f of files) {
  const n = normalize(f);
  if (n.scenarios.length === 0) {
    problems.push(`${n.uri}: feature has no scenarios`);
    continue;
  }
  const hasNonHappy = n.scenarios.some((s) => s.category && s.category !== "happy");
  if (!hasNonHappy) {
    problems.push(`${n.uri}: only happy-path scenarios (needs at least one non-happy path)`);
  }
  const hasAudience = n.scenarios.some((s) => s.tags.some((t) => t.startsWith("@audience:")));
  if (!hasAudience) {
    problems.push(`${n.uri}: no scenario declares an @audience:`);
  }
}

// 4: datastore sync.
const index = buildIndex();
for (const [path, want] of [
  [INDEX_JSON_PATH, indexToJson(index)],
  [INDEX_MD_PATH, renderIndexMd(index)],
]) {
  if (!existsSync(path)) problems.push(`datastore missing: ${path} (run npm run bdd:index)`);
  else if (readFileSync(path, "utf8") !== want)
    problems.push(`datastore stale: ${path} (run npm run bdd:index)`);
}

// 5: append-only coverage log present and non-empty.
let logEntries = 0;
if (!existsSync(LOG_DIR) || !statSync(LOG_DIR).isDirectory()) {
  problems.push(`coverage log missing: ${LOG_DIR}`);
} else {
  logEntries = readdirSync(LOG_DIR).filter((f) => f.endsWith(".md")).length;
  if (logEntries === 0) problems.push(`coverage log empty: ${LOG_DIR} has no .md entries`);
}

if (problems.length > 0) {
  console.error(`check-bdd-coverage: FAIL — ${problems.length} problem(s):`);
  for (const p of problems) console.error(`  ${p}`);
  process.exit(1);
}

console.log(
  `check-bdd-coverage: OK — ${files.length} feature(s), ${index.total} scenario(s), ` +
    `${logEntries} log entr(ies); datastore in sync.`,
);
process.exit(0);
