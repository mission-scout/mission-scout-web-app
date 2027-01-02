// Discriminating tests for the perf/a11y budget gate (verifiable-quality-gates):
// a clean built page passes, and every planted violation makes the REAL gate exit non-zero.
// If the gate were neutered to always pass, every `fails` case below would fail — that is the
// proof it actually detects.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const GATE = join(dirname(fileURLToPath(import.meta.url)), "..", "scripts", "check-perf-budget.mjs");

// A clean, conformant built page: one h1, landmarks present and named, CSS inlined,
// descriptive link, a small WebP content image.
const CLEAN_HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="x"><title>T</title><style>.a{color:#000}</style></head>
<body>
<a href="#main">Skip to main content</a>
<header><nav aria-label="Primary"><a href="/about">About Mission Scout</a></nav></header>
<main id="main"><h1>Find funders</h1>
<section aria-labelledby="intro-h"><h2 id="intro-h">Intro</h2>
<img src="/img/pic.webp" alt="" width="200" height="200" loading="lazy">
<a href="/r" aria-label="Source: Candid nonprofit data, 2024 (opens in a new tab)">Source</a>
</section></main>
<footer><nav aria-label="Site"><a href="/privacy">Privacy policy</a></nav></footer>
</body></html>`;

/** Build a fixture dist dir; returns its path. opts.html overrides the page; opts.images maps rel path -> byte length. */
function fixture(opts = {}) {
  const dir = mkdtempSync(join(tmpdir(), "perf-gate-"));
  if (opts.html !== null) writeFileSync(join(dir, "index.html"), opts.html ?? CLEAN_HTML);
  const images = opts.images ?? { "img/pic.webp": 2 * 1024 };
  for (const [rel, len] of Object.entries(images)) {
    const p = join(dir, rel);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, Buffer.alloc(len, 1));
  }
  return dir;
}

/** Run the real gate against a dir; return its exit code (0 = pass). */
function run(dir) {
  try {
    execFileSync(process.execPath, [GATE, "--dir", dir], { stdio: "pipe" });
    return 0;
  } catch (e) {
    return e.status ?? 1;
  }
}

function withFixture(opts, fn) {
  const dir = fixture(opts);
  try {
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("passes on a clean, conformant built page", () => {
  withFixture({}, (dir) => assert.equal(run(dir), 0));
});

test("accepts a bare `alt` attribute (valueless, equivalent to alt='') as Astro emits it", () => {
  const html = CLEAN_HTML.replace('alt=""', "alt");
  withFixture({ html }, (dir) => assert.equal(run(dir), 0));
});

const violations = {
  "no <h1> (heading structure)": CLEAN_HTML.replace("<h1>Find funders</h1>", ""),
  "skipped heading level (h1 -> h3)": CLEAN_HTML.replace('<h2 id="intro-h">Intro</h2>', '<h3 id="intro-h">Intro</h3>'),
  "a <noscript> element": CLEAN_HTML.replace("</main>", "<noscript>JS off</noscript></main>"),
  "render-blocking stylesheet link": CLEAN_HTML.replace(
    "<style>.a{color:#000}</style>",
    '<link rel="stylesheet" href="/x.css">',
  ),
  "vague link text (bare 'Source')": CLEAN_HTML.replace(
    '<a href="/r" aria-label="Source: Candid nonprofit data, 2024 (opens in a new tab)">Source</a>',
    '<a href="/r">Source</a>',
  ),
  "vague link text ('read more')": CLEAN_HTML.replace(
    '<a href="/about">About Mission Scout</a>',
    '<a href="/about">read more</a>',
  ),
  "link with an empty accessible name (2.4.4/4.1.2)": CLEAN_HTML.replace(
    '<a href="/about">About Mission Scout</a>',
    '<a href="/about"></a>',
  ),
  "missing <main> landmark": CLEAN_HTML.replace('<main id="main">', "<div>").replace("</main>", "</div>"),
  "missing <header> landmark": CLEAN_HTML.replace(/<header>[\s\S]*?<\/header>/, ""),
  "unlabelled <nav>": CLEAN_HTML.replace('<nav aria-label="Primary">', "<nav>"),
  "unlabelled <section>": CLEAN_HTML.replace('<section aria-labelledby="intro-h">', "<section>"),
  // Section 508 / WCAG 2.0 mechanical rules
  "missing <html lang> (3.1.1)": CLEAN_HTML.replace('<html lang="en">', "<html>"),
  "empty <title> (2.4.2)": CLEAN_HTML.replace("<title>T</title>", "<title></title>"),
  "viewport disables zoom (1.4.4)": CLEAN_HTML.replace(
    'content="width=device-width, initial-scale=1"',
    'content="width=device-width, user-scalable=no"',
  ),
  "viewport maximum-scale < 2 (1.4.4)": CLEAN_HTML.replace(
    'content="width=device-width, initial-scale=1"',
    'content="width=device-width, maximum-scale=1"',
  ),
  "no skip link (2.4.1)": CLEAN_HTML.replace('<a href="#main">Skip to main content</a>', ""),
  "an <img> with no alt (1.1.1)": CLEAN_HTML.replace(
    '<img src="/img/pic.webp" alt="" width="200" height="200" loading="lazy">',
    '<img src="/img/pic.webp" width="200" height="200" loading="lazy">',
  ),
  "positive tabindex (2.4.3)": CLEAN_HTML.replace('<a href="/about"', '<a tabindex="3" href="/about"'),
  "a <marquee> (2.2.2/2.3.1)": CLEAN_HTML.replace("</main>", "<marquee>hi</marquee></main>"),
  "autoplaying media without controls (1.4.2)": CLEAN_HTML.replace(
    "</main>",
    '<video autoplay src="/v.mp4"></video></main>',
  ),
  "duplicate id (4.1.1)": CLEAN_HTML.replace('<main id="main">', '<main id="main"><span id="intro-h"></span>'),
  "aria-labelledby points to a non-heading (1.3.1)": CLEAN_HTML.replace(
    '<h2 id="intro-h">Intro</h2>',
    '<p id="intro-h">Intro</p>',
  ),
};
for (const [label, html] of Object.entries(violations)) {
  test(`fails on ${label}`, () => {
    withFixture({ html }, (dir) => assert.notEqual(run(dir), 0));
  });
}

test("fails when a content image is a raw PNG (not WebP/AVIF)", () => {
  const html = CLEAN_HTML.replace("/img/pic.webp", "/img/pic.png");
  withFixture({ html, images: { "img/pic.png": 2 * 1024 } }, (dir) => assert.notEqual(run(dir), 0));
});

test("fails when a loaded image exceeds the per-image budget", () => {
  withFixture({ images: { "img/pic.webp": 90 * 1024 } }, (dir) => assert.notEqual(run(dir), 0));
});

test("fails on a deploy-wide oversized raster (e.g. an un-optimized OG image)", () => {
  withFixture({ images: { "img/pic.webp": 2 * 1024, "landing/og.png": 500 * 1024 } }, (dir) =>
    assert.notEqual(run(dir), 0),
  );
});

test("fails closed on a missing build dir", () => {
  assert.notEqual(run(join(tmpdir(), "does-not-exist-" + Date.now())), 0);
});

test("fails closed on a build dir with no HTML", () => {
  withFixture({ html: null, images: { "img/pic.webp": 1024 } }, (dir) => assert.notEqual(run(dir), 0));
});
