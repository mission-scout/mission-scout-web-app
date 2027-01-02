#!/usr/bin/env node
// install-scope: consumer
// CI drift check for the Mission Scout marketing site's AEO/SEO invariants (repo ADR-0028,
// UC-86/UC-87). Reads the REAL build output (dist/ by default) and fails closed when any
// invariant the site depends on for answer-engine discoverability has regressed.
//
// Enforces, against the shipped HTML and robots.txt:
//   - exactly one <h1> and a <main id="main"> landmark (semantic structure)
//   - canonical, meta description, Open Graph and Twitter tags (SEO/social)
//   - ZERO client JavaScript (only the JSON-LD script) so content is in the first response
//   - a JSON-LD @graph carrying Organization, WebSite, SoftwareApplication, HowTo
//   - robots.txt that names the answer-engine crawlers, blocks only the app routes, lists a
//     sitemap, and sets no nosnippet/noarchive
//   - a generated sitemap
//
// Fail-closed: a missing dist/, index.html, or robots.txt is an error, never a silent pass.
// Usage: node scripts/check-aeo.mjs [--dir <built-output-dir>]   (default: dist)

import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

// The home page's structured data, matching the approved Figma frame (node 62:99), which has
// no FAQ section. Base.astro supplies Organization/WebSite/SoftwareApplication; the page adds
// HowTo from the real "How it works" steps. FAQPage is intentionally NOT required: the design
// has no FAQ, and requiring structured data for content the page does not show would force
// invented copy (arch-gate: the frame is the source of truth for what the page contains).
const REQUIRED_GRAPH_TYPES = [
  "Organization",
  "WebSite",
  "SoftwareApplication",
  "HowTo",
];

// Answer-engine and search crawlers that MUST be named (and not blocked) in robots.txt.
const REQUIRED_BOTS = [
  "Googlebot",
  "Bingbot",
  "GPTBot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "PerplexityBot",
  "ClaudeBot",
  "Google-Extended",
  "Applebot",
  "CCBot",
];

// The authenticated app routes that MUST be disallowed.
const APP_ROUTES = ["/org", "/auth", "/api", "/sign-in"];

function fail(msg) {
  console.error(`check-aeo: FAIL — ${msg}`);
  process.exit(1);
}

function getDir() {
  const i = process.argv.indexOf("--dir");
  if (i !== -1 && process.argv[i + 1]) return process.argv[i + 1];
  return "dist";
}

const dir = getDir();
if (!existsSync(dir)) fail(`build output directory not found: ${dir} (run the build first)`);

const htmlPath = join(dir, "index.html");
if (!existsSync(htmlPath)) fail(`index.html not found in ${dir}`);
// Strip HTML comments before any structural check. Commented-out markup (a <h1>, a <script>)
// is not in the DOM and must not be counted; without this, a comment that merely MENTIONS a
// tag name (documentation, a section marker) would false-trip the one-<h1> or zero-JS checks.
const html = readFileSync(htmlPath, "utf8").replace(/<!--[\s\S]*?-->/g, "");

const problems = [];

// --- Semantic structure ---
const h1Count = (html.match(/<h1\b/g) || []).length;
if (h1Count !== 1) problems.push(`expected exactly one <h1>, found ${h1Count}`);
if (!/id=["']main["']/.test(html)) problems.push(`missing <main id="main"> landmark`);

// --- SEO / social head ---
if (!/<link\s+rel=["']canonical["']/.test(html)) problems.push("missing canonical link");
if (!/<meta\s+name=["']description["']/.test(html)) problems.push("missing meta description");
if (!/property=["']og:title["']/.test(html)) problems.push("missing og:title");
if (!/name=["']twitter:card["']/.test(html)) problems.push("missing twitter:card");

// --- Zero client JavaScript (answer engines do not run JS) ---
const scripts = html.match(/<script\b[^>]*>/gi) || [];
const jsScripts = scripts.filter((s) => !/application\/ld\+json/i.test(s));
if (jsScripts.length > 0) {
  problems.push(
    `page ships ${jsScripts.length} client script(s); marketing pages must be zero-JS so content is in the first response`,
  );
}

// --- JSON-LD @graph ---
const ld = html.match(
  /<script\s+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/i,
);
if (!ld) {
  problems.push("missing JSON-LD (application/ld+json) block");
} else {
  let data;
  try {
    data = JSON.parse(ld[1]);
  } catch (e) {
    problems.push(`JSON-LD does not parse: ${e.message}`);
  }
  if (data) {
    const graph = Array.isArray(data["@graph"]) ? data["@graph"] : [];
    const types = new Set(graph.map((n) => n && n["@type"]));
    for (const t of REQUIRED_GRAPH_TYPES) {
      if (!types.has(t)) problems.push(`JSON-LD @graph missing node type: ${t}`);
    }
  }
}

// --- robots.txt ---
const robotsPath = join(dir, "robots.txt");
if (!existsSync(robotsPath)) {
  problems.push("robots.txt not found");
} else {
  // Scan directives only: drop comment lines so commentary can't false-match (or mask) a rule.
  const robots = readFileSync(robotsPath, "utf8")
    .split(/\r?\n/)
    .filter((l) => !/^\s*#/.test(l))
    .join("\n");
  for (const bot of REQUIRED_BOTS) {
    const re = new RegExp(`User-agent:\\s*${bot}\\b`, "i");
    if (!re.test(robots)) problems.push(`robots.txt does not name crawler: ${bot}`);
  }
  // No group may block the whole site.
  if (/^\s*Disallow:\s*\/\s*$/im.test(robots)) {
    problems.push("robots.txt contains a site-wide 'Disallow: /' (blocks every crawler)");
  }
  for (const route of APP_ROUTES) {
    const re = new RegExp(`Disallow:\\s*${route}\\b`, "i");
    if (!re.test(robots)) problems.push(`robots.txt does not disallow app route: ${route}`);
  }
  if (!/^\s*Sitemap:\s*https?:\/\//im.test(robots)) {
    problems.push("robots.txt has no Sitemap: line");
  }
  if (/nosnippet|noarchive/i.test(robots)) {
    problems.push("robots.txt sets nosnippet/noarchive (suppresses answer-engine use)");
  }
}

// --- sitemap present ---
if (!existsSync(join(dir, "sitemap-index.xml")) && !existsSync(join(dir, "sitemap-0.xml"))) {
  problems.push("no sitemap (sitemap-index.xml / sitemap-0.xml) generated");
}

if (problems.length > 0) {
  console.error("check-aeo: FAIL");
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}

console.log(
  `check-aeo: OK — ${dir}/index.html: 1 <h1>, ${jsScripts.length} client scripts, ` +
    `JSON-LD @graph [${REQUIRED_GRAPH_TYPES.join(", ")}], robots.txt names ${REQUIRED_BOTS.length} crawlers ` +
    `and blocks ${APP_ROUTES.length} app routes, sitemap present.`,
);
