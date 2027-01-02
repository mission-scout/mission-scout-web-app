// Discriminating test for scripts/check-token-parity.mjs (verifiable-quality-gates).
// Proves the parity check DETECTS drift: matching tokens pass; dropping the 125% base or a
// brand font on either side makes it exit non-zero; a missing file fails closed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const CHECK = join(dirname(fileURLToPath(import.meta.url)), "..", "scripts", "check-token-parity.mjs");

const NEXT_GLOBALS = ":root { font-size: 125%; } body { font-family: var(--font-body); }";
const NEXT_LAYOUT = 'import { Hanken_Grotesk, Lexend } from "next/font/google";';
const ASTRO_GLOBALS =
  ':root { font-size: 125%; } @theme { --font-heading: "Hanken Grotesk Variable"; --font-body: "Lexend Variable"; }';

function run({ next = NEXT_GLOBALS, layout = NEXT_LAYOUT, astro = ASTRO_GLOBALS } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "tok-"));
  const fn = (name, content) => {
    const p = join(dir, name);
    if (content !== null) writeFileSync(p, content);
    return p;
  };
  const args = [
    CHECK,
    "--next-globals", fn("next.css", next),
    "--next-layout", fn("layout.tsx", layout),
    "--astro-globals", fn("astro.css", astro),
  ];
  try {
    execFileSync(process.execPath, args, { stdio: "pipe" });
    return 0;
  } catch (e) {
    return e.status ?? 1;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("passes when both sides agree", () => {
  assert.equal(run(), 0);
});

test("fails when the Astro base scale drifts off 125%", () => {
  assert.notEqual(run({ astro: ASTRO_GLOBALS.replace("125%", "100%") }), 0);
});

test("fails when the Next base scale drifts off 125%", () => {
  assert.notEqual(run({ next: NEXT_GLOBALS.replace("125%", "112.5%") }), 0);
});

test("fails when the Astro app drops Lexend", () => {
  assert.notEqual(run({ astro: ASTRO_GLOBALS.replace(/Lexend[^"]*/, "Inter") }), 0);
});

test("fails when the Next app drops Hanken Grotesk", () => {
  assert.notEqual(run({ layout: 'import { Inter, Lexend } from "next/font/google";' }), 0);
});

test("fails closed when a token file is missing", () => {
  assert.notEqual(run({ astro: null }), 0);
});
