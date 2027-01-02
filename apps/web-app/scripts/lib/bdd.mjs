// Shared helpers for the BDD gates. Parsing is delegated to the OFFICIAL
// Gherkin parser (@cucumber/gherkin) so "valid Gherkin" means exactly "what the
// parser Cucumber uses accepts" — no regex guessing.

import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { Parser, AstBuilder, GherkinClassicTokenMatcher } from "@cucumber/gherkin";
import { IdGenerator } from "@cucumber/messages";

export const ROOT = process.cwd();
export const FEATURES_DIR = join(ROOT, "features");

// Committed tag vocabulary. A tag value outside these sets fails check-bdd-tags.
export const AUDIENCES = [
  "anonymous",
  "user",
  "member",
  "admin",
  "api-consumer",
  "internal",
  "partner",
  "assistive-tech",
];
export const CATEGORIES = [
  "happy",
  "edge",
  "error",
  "boundary",
  "negative",
  "adverse",
  "concurrency",
  "permission",
  "empty-overflow",
  "timeout",
];
export const QUALITIES = [
  "functional",
  "security",
  "reliability",
  "release-safety",
  "compliance",
  "performance",
  "accessibility",
];
export const SEVERITIES = ["critical", "high", "medium", "low"];

export function findFeatureFiles(dir = FEATURES_DIR) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) out.push(...findFeatureFiles(full));
    else if (name.endsWith(".feature")) out.push(full);
  }
  return out.sort();
}

export function relPath(full) {
  return relative(ROOT, full).split(sep).join("/");
}

function newParser() {
  return new Parser(new AstBuilder(IdGenerator.uuid()), new GherkinClassicTokenMatcher());
}

/** Parse one feature file. Throws the official parser's error on invalid syntax. */
export function parseFeatureFile(full) {
  const text = readFileSync(full, "utf8");
  return newParser().parse(text);
}

function tagList(node) {
  return (node?.tags ?? []).map((t) => t.name);
}

/**
 * Normalize a parsed document to { uri, domain, featureName, featureTags,
 * scenarios: [{ name, tags, category }] }. Rule children are flattened so a
 * scenario inside a Rule is still counted. Scenario tags inherit the feature's.
 */
export function normalize(full) {
  const doc = parseFeatureFile(full);
  const uri = relPath(full);
  const domain = uri.split("/")[1] ?? ""; // features/<domain>/<file>.feature
  const feature = doc.feature;
  if (!feature) {
    return { uri, domain, featureName: null, featureTags: [], scenarios: [] };
  }
  const featureTags = tagList(feature);
  const scenarios = [];

  const visit = (children) => {
    for (const child of children ?? []) {
      if (child.scenario) {
        const tags = [...featureTags, ...tagList(child.scenario)];
        const category =
          tags.find((t) => t.startsWith("@category:"))?.slice("@category:".length) ?? null;
        scenarios.push({ name: child.scenario.name, tags, category });
      } else if (child.rule) {
        visit(child.rule.children);
      }
    }
  };
  visit(feature.children);

  return { uri, domain, featureName: feature.name, featureTags, scenarios };
}

export function tagValue(tags, prefix) {
  const t = tags.find((x) => x.startsWith(prefix));
  return t ? t.slice(prefix.length) : null;
}

// ---- Centralized datastore, built from the feature files -------------------

import { join as _join } from "node:path";
export const INDEX_JSON_PATH = _join(FEATURES_DIR, "bdd-index.json");
export const INDEX_MD_PATH = _join(FEATURES_DIR, "INDEX.md");

function statusOf(tags) {
  if (tags.some((t) => t.startsWith("@na:") || t === "@na")) return "N/A";
  if (tags.includes("@pending")) return "pending";
  return "covered";
}

/** Deterministic index object built from the feature files (no timestamps). */
export function buildIndex() {
  const files = findFeatureFiles();
  const scenarios = [];
  for (const f of files) {
    const n = normalize(f);
    for (const s of n.scenarios) {
      const audiences = [
        ...new Set(
          s.tags
            .filter((t) => t.startsWith("@audience:"))
            .map((t) => t.slice("@audience:".length)),
        ),
      ].sort();
      scenarios.push({
        domain: n.domain,
        feature: n.featureName,
        featureFile: n.uri,
        scenario: s.name,
        audiences,
        usecase: tagValue(s.tags, "@usecase:"),
        category: tagValue(s.tags, "@category:"),
        quality: tagValue(s.tags, "@quality:"),
        severity: tagValue(s.tags, "@severity:"),
        status: statusOf(s.tags),
      });
    }
  }
  scenarios.sort((a, b) =>
    a.featureFile === b.featureFile
      ? a.scenario.localeCompare(b.scenario)
      : a.featureFile.localeCompare(b.featureFile),
  );
  const tally = (key) =>
    scenarios.reduce((acc, s) => ((acc[s[key]] = (acc[s[key]] ?? 0) + 1), acc), {});
  return {
    note: "Generated from the .feature files by scripts/gen-bdd-index.mjs. Do not edit by hand.",
    total: scenarios.length,
    byDomain: tally("domain"),
    bySeverity: tally("severity"),
    byCategory: tally("category"),
    scenarios,
  };
}

export function indexToJson(index) {
  return JSON.stringify(index, null, 2) + "\n";
}

export function renderIndexMd(index) {
  const lines = [
    "# BDD scenario index",
    "",
    "Generated from the `.feature` files by `scripts/gen-bdd-index.mjs`. Do not edit by hand; run `npm run bdd:index`.",
    "",
    `**${index.total}** scenario(s) total.`,
    "",
    "| Domain | Feature | Scenario | Audiences | Use case | Category | Quality | Severity | Status |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
  ];
  for (const s of index.scenarios) {
    lines.push(
      `| ${s.domain} | ${s.feature} | ${s.scenario} | ${s.audiences.join(", ")} | ${s.usecase} | ${s.category} | ${s.quality} | ${s.severity} | ${s.status} |`,
    );
  }
  lines.push("");
  return lines.join("\n");
}
