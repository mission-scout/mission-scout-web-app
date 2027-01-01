#!/usr/bin/env node
// CSP dynamic-page gate (arch-encode): enforces repo ADR-0014's precondition that
// every App Router page renders per request, so the strict nonce-based Content
// Security Policy (requirements ADR-0044) can stamp a fresh nonce onto Next's
// scripts. A prerendered static shell ships framework scripts with NO per-request
// nonce, which the strict policy then blocks at runtime — the page's own scripts
// fail, silently, while `next build`, `tsc`, lint, and the architecture gate all
// stay green. This is the one drift a reviewer flagged that no other gate catches.
//
// The established pattern (ADR-0014, ADR-0001) is `export const instant = false`
// plus `await connection()` on every page. This gate requires the `instant = false`
// marker on every src/app/**/page.{tsx,ts,jsx,js}, so a page that forgets it fails
// CI instead of breaking under the CSP in production.
//
// Fails CLOSED: a missing src/app tree or zero page files exits non-zero.
// Exit: 0 clean, 1 a page missing the marker, 2 could not run / nothing scanned.
//
// Comments are blanked before matching so a comment that merely MENTIONS
// `instant = false` does not satisfy the requirement for a page that lacks the
// real export.
//
// Limitation: static and marker-based. It checks the explicit opt-in marker, not
// that the page renders dynamically at runtime (the e2e proves that for the pages
// it covers). A page carrying the marker but no dynamic read is a residual bounded
// by the marker's own semantics and Next's build-time instant-navigation validation.
import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { join, relative, sep } from "node:path";

const ROOT = process.cwd();
const APP = join(ROOT, "src", "app");
const PAGE = /^page\.(tsx|ts|jsx|js)$/;
const MARKER = /export\s+const\s+instant\s*=\s*false\b/;

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) {
      if (name === "node_modules" || name === ".next") continue;
      out.push(...walk(full));
    } else if (PAGE.test(name)) {
      out.push(full);
    }
  }
  return out;
}

// Blank /* */ and // comments, keeping length and newlines so a mention inside a
// comment cannot satisfy the marker. `[^:]` before // leaves `https://` intact.
function blankComments(s) {
  return s
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
    .replace(/(^|[^:])\/\/[^\n]*/g, (m, p1) => p1 + " ".repeat(m.length - p1.length));
}

if (!existsSync(APP)) {
  console.error("check-csp-dynamic-pages: FAIL (closed) — no src/app directory found");
  process.exit(2);
}
const pages = walk(APP);
if (pages.length === 0) {
  console.error(
    "check-csp-dynamic-pages: FAIL (closed) — zero page files scanned under src/app",
  );
  process.exit(2);
}

const violations = [];
for (const file of pages) {
  const rel = relative(ROOT, file).split(sep).join("/");
  const src = blankComments(readFileSync(file, "utf8"));
  if (!MARKER.test(src)) {
    violations.push(
      `${rel} has no \`export const instant = false\` — its static-shell scripts would be blocked by the nonce CSP`,
    );
  }
}

if (violations.length > 0) {
  console.error(
    `\ncheck-csp-dynamic-pages: FAIL — ${violations.length} page(s) missing the blocking-route marker:`,
  );
  for (const v of violations) console.error(`  ✖ ${v}`);
  console.error(
    "\nEvery page must render per request for the strict nonce CSP (ADR-0014): add " +
      "`export const instant = false` and `await connection()`. If a page is deliberately " +
      "static and CSP-exempt, record that in an ADR and update this gate in the same change.",
  );
  process.exit(1);
}

console.log(
  `check-csp-dynamic-pages: OK — ${pages.length} page(s) scanned, all opt into per-request rendering.`,
);
process.exit(0);
