#!/usr/bin/env node
// Generates the centralized BDD datastore FROM the feature files, so it can
// never drift into a second source of truth:
//   features/bdd-index.json  (canonical, machine-readable)
//   features/INDEX.md        (human-readable view)
//
// Default: write both. With --check: regenerate in memory and fail if the
// committed files differ (drift), without writing. Output is deterministic (no
// timestamps). Fails CLOSED on no features. Exit: 0 ok, 1 drift, 2 nothing.

import { writeFileSync, readFileSync, existsSync } from "node:fs";
import {
  buildIndex,
  indexToJson,
  renderIndexMd,
  INDEX_JSON_PATH,
  INDEX_MD_PATH,
} from "./lib/bdd.mjs";

const index = buildIndex();
if (index.total === 0) {
  console.error("gen-bdd-index: FAIL (closed) — 0 scenarios found under features/");
  process.exit(2);
}

const jsonStr = indexToJson(index);
const mdStr = renderIndexMd(index);

if (process.argv.includes("--check")) {
  const problems = [];
  for (const [path, want] of [
    [INDEX_JSON_PATH, jsonStr],
    [INDEX_MD_PATH, mdStr],
  ]) {
    if (!existsSync(path)) problems.push(`missing ${path}`);
    else if (readFileSync(path, "utf8") !== want) problems.push(`stale ${path}`);
  }
  if (problems.length > 0) {
    console.error("gen-bdd-index --check: FAIL — datastore out of sync with feature files:");
    for (const p of problems) console.error(`  ${p}`);
    console.error("Run `npm run bdd:index` and commit the result.");
    process.exit(1);
  }
  console.log(`gen-bdd-index --check: OK — datastore matches ${index.total} scenario(s).`);
  process.exit(0);
}

writeFileSync(INDEX_JSON_PATH, jsonStr);
writeFileSync(INDEX_MD_PATH, mdStr);
console.log(`gen-bdd-index: wrote index for ${index.total} scenario(s).`);
process.exit(0);
