#!/usr/bin/env node
// Gate: every scenario carries the full taxonomy and each value is in the
// committed vocabulary (scripts/lib/bdd.mjs): @audience: (>=1, all in list),
// @usecase: (present), @category:, @quality:, @severity: (each in its set).
// Fails CLOSED when there are no scenarios. Exit: 0 ok, 1 violations, 2 nothing.

import {
  findFeatureFiles,
  normalize,
  AUDIENCES,
  CATEGORIES,
  QUALITIES,
  SEVERITIES,
  tagValue,
} from "./lib/bdd.mjs";

const files = findFeatureFiles();
if (files.length === 0) {
  console.error("check-bdd-tags: FAIL (closed) — no .feature files under features/");
  process.exit(2);
}

const violations = [];
let scenarioCount = 0;

function checkSingle(uri, name, tags, prefix, allowed) {
  const value = tagValue(tags, prefix);
  if (value === null) {
    violations.push(`${uri} :: "${name}" is missing ${prefix}`);
  } else if (allowed && !allowed.includes(value)) {
    violations.push(`${uri} :: "${name}" has ${prefix}${value} (not in vocabulary)`);
  }
}

for (const f of files) {
  const n = normalize(f);
  for (const s of n.scenarios) {
    scenarioCount++;
    const auds = s.tags
      .filter((t) => t.startsWith("@audience:"))
      .map((t) => t.slice("@audience:".length));
    if (auds.length === 0) {
      violations.push(`${n.uri} :: "${s.name}" is missing @audience:`);
    }
    for (const a of auds) {
      if (!AUDIENCES.includes(a)) {
        violations.push(`${n.uri} :: "${s.name}" has @audience:${a} (not in vocabulary)`);
      }
    }
    if (!s.tags.some((t) => t.startsWith("@usecase:"))) {
      violations.push(`${n.uri} :: "${s.name}" is missing @usecase:`);
    }
    checkSingle(n.uri, s.name, s.tags, "@category:", CATEGORIES);
    checkSingle(n.uri, s.name, s.tags, "@quality:", QUALITIES);
    checkSingle(n.uri, s.name, s.tags, "@severity:", SEVERITIES);
  }
}

if (scenarioCount === 0) {
  console.error("check-bdd-tags: FAIL (closed) — parsed feature files but found 0 scenarios");
  process.exit(2);
}

if (violations.length > 0) {
  console.error(`check-bdd-tags: FAIL — ${violations.length} tag violation(s):`);
  for (const v of violations) console.error(`  ${v}`);
  process.exit(1);
}

console.log(
  `check-bdd-tags: OK — ${scenarioCount} scenario(s), every one fully and validly tagged.`,
);
process.exit(0);
