#!/usr/bin/env node
// Gate: every .feature file is syntactically valid Gherkin, decided by the
// OFFICIAL parser Cucumber uses (@cucumber/gherkin). Legal syntax always parses;
// illegal syntax cannot. Fails CLOSED when there are no feature files.
// Exit: 0 = all parsed, 1 = a parse error, 2 = nothing to check.

import { findFeatureFiles, parseFeatureFile, relPath } from "./lib/bdd.mjs";

const files = findFeatureFiles();
if (files.length === 0) {
  console.error(
    "check-gherkin-valid: FAIL (closed) — no .feature files found under features/",
  );
  process.exit(2);
}

const errors = [];
for (const f of files) {
  try {
    parseFeatureFile(f);
  } catch (e) {
    errors.push({ file: relPath(f), message: e.message });
  }
}

if (errors.length > 0) {
  console.error(`check-gherkin-valid: FAIL — ${errors.length} file(s) did not parse:`);
  for (const e of errors) console.error(`\n${e.file}:\n${e.message}`);
  process.exit(1);
}

console.log(`check-gherkin-valid: OK — ${files.length} feature file(s) parsed cleanly.`);
process.exit(0);
