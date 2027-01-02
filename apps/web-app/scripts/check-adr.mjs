#!/usr/bin/env node
// Ported from architectural-decision-records/scripts/check_adr.sh to Node, for
// Windows-dev / Linux-CI parity (this repo's gates are all .mjs). Logic preserved,
// with two deliberate, documented changes: (1) the Considered-Options count accepts
// numbered MADR lists (1. 2.) as well as bullets (* -), because this repo's ADRs
// number their options; (2) a directory with zero ADR files fails closed (zero-scan),
// per verifiable-quality-gates. See ADR-0006 (why the skill gates are hand-ported).
//
// Checks per file:
//   - filename matches NNNN-kebab-title.md
//   - no unfilled {placeholder} / <placeholder> tokens remain (prose only; fenced
//     code and inline `code` are ignored; markdown autolinks <https://…> excluded)
//   - a Status is present
//   - a Context section is present and non-trivial (>= 40 non-space chars)
//   - a Consequences section is present
//   - if MADR (has "Considered Options"), at least two options are listed
// Per directory scanned:
//   - no two ADRs share a number (compared by numeric value); see ADR-0036.
//
// Exit: 0 all pass; 1 one or more files fail; 2 bad usage / zero-scan (fail closed).
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { basename, join } from "node:path";

const args = process.argv.slice(2);
if (args.length < 1) {
  console.error("usage: check-adr.mjs <adr-file.md | adr-directory>...");
  process.exit(2);
}

const FNAME = /^[0-9]{3,4}-[a-z0-9]+(-[a-z0-9]+)*\.md$/;

// Strip fenced code blocks (``` … ```) and inline `code` spans, so an ADR that
// discusses placeholder syntax in code formatting is not flagged — only bare,
// unfilled placeholders in prose are.
function proseOf(text) {
  const kept = [];
  let inFence = false;
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*```/.test(line)) { inFence = !inFence; continue; }
    if (!inFence) kept.push(line);
  }
  return kept.join("\n").replace(/`[^`]*`/g, "");
}

// Body of the section whose heading matches headingRe, up to the next top-level "## ".
function sectionBody(text, headingRe) {
  const body = [];
  let inSec = false;
  for (const line of text.split(/\r?\n/)) {
    if (headingRe.test(line)) { inSec = true; continue; }
    if (inSec && /^## /.test(line)) break;
    if (inSec) body.push(line);
  }
  return body.join("\n");
}

function checkFile(f) {
  const errs = [];
  let text;
  try { text = readFileSync(f, "utf8"); } catch (e) { return [`could not read (${e.message})`]; }

  if (!FNAME.test(basename(f))) errs.push("filename should be NNNN-kebab-case-title.md");

  const hasPlaceholder = proseOf(text).split(/\r?\n/).some(
    (ln) => /\{[^}]*[A-Za-z][^}]*\}|<[A-Za-z][^>]*>/.test(ln) && !/<https?:\/\//.test(ln),
  );
  if (hasPlaceholder) errs.push("unfilled placeholder tokens remain ({…} or <…>)");

  // Status may be a "## Status" heading (Nygard) or a metadata line, which this
  // repo writes as a bullet: "- Status: Accepted". Accept both.
  if (!/^## Status/im.test(text) && !/^\s*[-*]?\s*status\s*:/im.test(text)) errs.push("missing Status");

  if (/^## (Context|Context and Problem Statement)/im.test(text)) {
    const ctx = sectionBody(text, /^## context/i).replace(/\s/g, "");
    if (ctx.length < 40) errs.push("Context section is empty or too thin");
  } else {
    errs.push("missing Context section");
  }

  if (!/^(##|###) Consequences/im.test(text)) errs.push("missing Consequences section");

  if (/^## Considered Options/im.test(text)) {
    const opts = sectionBody(text, /^## Considered Options/i)
      .split(/\r?\n/)
      .filter((ln) => /^\s*([*-]|\d+\.)\s/.test(ln)).length;
    if (opts < 2) errs.push("MADR ADR lists fewer than 2 considered options");
  }
  return errs;
}

let failTotal = 0;
let checked = 0;
function report(f) {
  const errs = checkFile(f);
  if (errs.length === 0) { console.log(`PASS  ${f}`); }
  else { console.log(`FAIL  ${f}`); for (const e of errs) console.log(`      - ${e}`); failTotal++; }
  checked++;
}

for (const target of args) {
  if (!existsSync(target)) { console.error(`error: no such file or directory: ${target}`); failTotal++; continue; }
  if (statSync(target).isDirectory()) {
    const adrs = readdirSync(target).filter((n) => /^[0-9].*-.*\.md$/.test(n)).sort();
    if (adrs.length === 0) {
      console.error(`check-adr: no ADR files (NNNN-*.md) in ${target} (zero-scan — fail closed)`);
      process.exit(2);
    }
    // Number-uniqueness: two ADRs must never share a number. This is the clash that
    // motivated the rule (two 0032-*.md files merged to main at once); the per-file
    // checks above validate each file in isolation and cannot see it. Compare by
    // numeric value so 032 and 0032 also collide, not just identical prefixes.
    const byNum = new Map();
    for (const n of adrs) {
      const num = parseInt(n.match(/^(\d+)/)[1], 10);
      if (!byNum.has(num)) byNum.set(num, []);
      byNum.get(num).push(n);
    }
    for (const [num, files] of [...byNum.entries()].sort((a, b) => a[0] - b[0])) {
      if (files.length > 1) {
        console.log(`FAIL  duplicate ADR number ${String(num).padStart(4, "0")} in ${target}`);
        for (const f of files) console.log(`      - ${f}`);
        failTotal++;
      }
    }
    for (const n of adrs) report(join(target, n));
  } else {
    report(target);
  }
}

if (failTotal > 0) { console.log(`\n${failTotal} file(s) failed ADR checks.`); process.exit(1); }
console.log(`\nAll ADR checks passed (${checked} file(s)).`);
process.exit(0);
