#!/usr/bin/env node
// install-scope: consumer
// CI drift check: the Astro marketing site's visual tokens must stay in parity with the
// Next.js platform (repo ADR-0028). They are separate files by design (the Astro app is a
// self-contained package), so this check stops them diverging silently. It asserts the two
// load-bearing shared invariants:
//   1. the responsive base scale: both apps set the root font-size to 125% (1rem = 20px, ADR-0012)
//   2. the brand fonts: both reference Hanken Grotesk (headings) and Lexend (body)
//
// Fail-closed: a missing source file is an error, never a silent pass.
// Usage: node scripts/check-token-parity.mjs
//   [--next-globals <p>] [--next-layout <p>] [--astro-globals <p>]  (defaults: repo paths)

import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url)); // apps/site/scripts
const repoRoot = join(here, "..", "..", "..");

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

// The Next.js platform app lives at apps/web-app (repo ADR-0033).
const nextGlobals = arg("--next-globals", join(repoRoot, "apps", "web-app", "src", "app", "globals.css"));
const nextLayout = arg("--next-layout", join(repoRoot, "apps", "web-app", "src", "app", "layout.tsx"));
const astroGlobals = arg(
  "--astro-globals",
  join(repoRoot, "apps", "site", "src", "styles", "global.css"),
);

function read(path, label) {
  if (!existsSync(path)) {
    console.error(`check-token-parity: FAIL — ${label} not found: ${path}`);
    process.exit(1);
  }
  return readFileSync(path, "utf8");
}

const next = read(nextGlobals, "Next globals.css");
const nextLay = read(nextLayout, "Next layout.tsx");
const astro = read(astroGlobals, "Astro global.css");

const problems = [];

// 1. Base scale parity: both set root font-size: 125%.
const base125 = /font-size:\s*125%/i;
if (!base125.test(next)) problems.push("Next globals.css no longer sets the 125% base (1rem=20px)");
if (!base125.test(astro)) problems.push("Astro global.css does not set the 125% base (1rem=20px); drifted from the platform");

// 2. Font parity: both reference Hanken Grotesk and Lexend.
const hasHanken = (s) => /hanken/i.test(s) && /grotesk/i.test(s);
const hasLexend = (s) => /lexend/i.test(s);
const nextFonts = `${next}\n${nextLay}`;
if (!hasHanken(nextFonts)) problems.push("Next app no longer references Hanken Grotesk");
if (!hasLexend(nextFonts)) problems.push("Next app no longer references Lexend");
if (!hasHanken(astro)) problems.push("Astro global.css does not reference Hanken Grotesk; drifted from the platform");
if (!hasLexend(astro)) problems.push("Astro global.css does not reference Lexend; drifted from the platform");

if (problems.length > 0) {
  console.error("check-token-parity: FAIL");
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}

console.log(
  "check-token-parity: OK — Astro and Next agree on the 125% base scale and the Hanken Grotesk / Lexend fonts.",
);
