#!/usr/bin/env node
// Adapted from owasp-secure-coding-bdd/scripts/check-security-coverage.mjs for this
// repo (ADR-0010). Two deliberate changes: (1) it is built on the repo's official
// Gherkin parser (scripts/lib/bdd.mjs), so a scenario's INHERITED feature tags count
// — here @security is a feature-level tag and @owasp:<sheet> is per-scenario — and it
// recognises the repo's @quality:security convention as well as a bare @security tag;
// (2) it runs WHOLE-REPO (every security surface present in the code must be covered),
// a stronger invariant than the skill's diff-scoped default, which suits a small, new
// codebase built surface-by-surface.
//
// The idea (like pattern-selector forcing a pattern choice): code that touches a
// security-relevant surface must be matched by an @security BDD scenario carrying the
// surface's @owasp:<sheet> tag, or an explicit, reasoned waiver. It cannot know the
// RIGHT sheet by magic (that stays a judge-arch / author call); what it makes
// impossible is silently shipping security-relevant code with nothing testing it.
//
// Usage:
//   node check-security-coverage.mjs --config <path> [--waivers <path>] <file-or-dir>...
// Exit 0 = every triggered surface covered; 1 = a gap; 2 = fail closed.
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, extname } from "node:path";
import { findFeatureFiles, normalize } from "./lib/bdd.mjs";

function die(code, msg) {
  console.error(`check-security-coverage: ${msg}`);
  process.exit(code);
}

const args = process.argv.slice(2);
function opt(name, def) {
  const i = args.indexOf(name);
  return i !== -1 && args[i + 1] ? args[i + 1] : def;
}
const CONFIG = opt("--config", null);
const WAIVERS = opt("--waivers", null);
const inputs = args.filter(
  (a, i) => !a.startsWith("--") && !(i > 0 && args[i - 1].startsWith("--")),
);
if (!CONFIG) die(2, "missing --config <path>");
if (inputs.length === 0) die(2, "no files or directories given to scan (fail closed)");

let config;
try {
  config = JSON.parse(readFileSync(CONFIG, "utf8"));
} catch (e) {
  die(2, `cannot read config ${CONFIG}: ${e.message}`);
}
const rules = Array.isArray(config?.rules) ? config.rules : null;
if (!rules || rules.length === 0) die(2, "config has no non-empty 'rules' array (fail closed)");
for (const r of rules) {
  r._re = (r.contentMatch || []).map((p) => {
    try {
      return new RegExp(p, "i");
    } catch (e) {
      die(2, `bad contentMatch /${p}/ in rule "${r.surface}": ${e.message}`);
    }
  });
  if (!r.surface || !Array.isArray(r.requireTags) || r.requireTags.length === 0 || r._re.length === 0) {
    die(2, `rule "${r.surface || "(unnamed)"}" needs surface, >=1 contentMatch, and >=1 requireTags`);
  }
}

const CODE_EXT = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"]);
const IGNORE_DIRS = new Set([
  "node_modules", ".git", "dist", "build", "coverage", "out", ".next", "vendor", ".stryker-tmp",
]);
function collect(p) {
  if (!existsSync(p)) die(2, `path does not exist: ${p}`);
  if (statSync(p).isDirectory()) {
    const base = p.split(/[\\/]/).pop();
    if (IGNORE_DIRS.has(base)) return [];
    return readdirSync(p).flatMap((n) => collect(join(p, n)));
  }
  return CODE_EXT.has(extname(p).toLowerCase()) ? [p] : [];
}
const files = inputs.flatMap(collect);
if (files.length === 0) die(2, "no source files found to scan (zero-scan — fail closed)");

// Which security surfaces does the code touch?
const triggered = new Map(); // surface -> { rule, byFile:Set }
for (const f of files) {
  let body;
  try {
    body = readFileSync(f, "utf8");
  } catch (e) {
    console.error(`check-security-coverage: WARNING cannot read ${f} (${e.message}); not scanned`);
    continue;
  }
  for (const r of rules) {
    if (r._re.some((re) => re.test(body))) {
      if (!triggered.has(r.surface)) triggered.set(r.surface, { rule: r, byFile: new Set() });
      triggered.get(r.surface).byFile.add(f);
    }
  }
}
if (triggered.size === 0) {
  console.log(`check-security-coverage: PASS — no security-relevant surface in ${files.length} file(s).`);
  process.exit(0);
}

// The @owasp:<sheet> tags carried by @security scenarios (feature tags inherited).
const featureFiles = findFeatureFiles();
if (featureFiles.length === 0) {
  die(2, "a security surface was triggered but there are no feature files (cannot verify; fail closed)");
}
const haveTags = new Set();
let securityScenarioCount = 0;
for (const ff of featureFiles) {
  for (const s of normalize(ff).scenarios) {
    if (!(s.tags.includes("@security") || s.tags.includes("@quality:security"))) continue;
    securityScenarioCount++;
    for (const t of s.tags) if (t.startsWith("@owasp:")) haveTags.add(t);
  }
}

// Waivers: JSON array of { tag, reason, approvedBy, expires } (the machine-readable
// part of the security-decision record). Placeholder reasons/approvers are refused.
const waived = new Set();
if (WAIVERS) {
  let w;
  try {
    w = JSON.parse(readFileSync(WAIVERS, "utf8"));
  } catch (e) {
    die(2, `cannot read waivers ${WAIVERS}: ${e.message}`);
  }
  if (!Array.isArray(w)) die(2, "waivers file must be a JSON array");
  const placeholder = (s) => {
    const t = String(s).trim();
    return t.length < 3 || /^(n\/?a|tbd|tba|todo|fixme|placeholder|soon|later|none|unknown|\?+|-+|\.+|x+)$/i.test(t);
  };
  for (const [i, x] of w.entries()) {
    for (const k of ["tag", "reason", "approvedBy", "expires"]) if (!x[k]) die(2, `waiver #${i} missing required field "${k}"`);
    if (placeholder(x.reason)) die(2, `waiver #${i} has a blank or placeholder reason`);
    if (placeholder(x.approvedBy)) die(2, `waiver #${i} has a blank or placeholder approvedBy`);
    const exp = new Date(x.expires);
    if (Number.isNaN(exp.getTime())) die(2, `waiver #${i} has an unparseable "expires" date (${x.expires}); fail closed`);
    if (exp >= new Date()) waived.add(x.tag);
  }
}

const violations = [];
for (const [surface, { rule, byFile }] of triggered) {
  for (const tag of rule.requireTags) {
    if (haveTags.has(tag) || waived.has(tag)) continue;
    violations.push(
      `${surface}: ${[...byFile].join(", ")} touches this surface but no @security scenario carries ${tag}. ` +
        `Apply ${(rule.sheets || []).join(", ") || "the matching"} cheat sheet(s) and tag the scenario, or waive ${tag}.`,
    );
  }
}

if (violations.length) {
  console.error(`\ncheck-security-coverage: FAIL — ${violations.length} uncovered security surface(s):\n`);
  for (const v of violations) console.error(`  ✖ ${v}`);
  console.error("");
  process.exit(1);
}
console.log(
  `check-security-coverage: OK — ${triggered.size} security surface(s) across ${files.length} file(s), all covered by an @security scenario (${securityScenarioCount} security scenario(s) scanned).`,
);
process.exit(0);
