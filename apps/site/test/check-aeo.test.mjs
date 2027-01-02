// Discriminating test for scripts/check-aeo.mjs (verifiable-quality-gates).
// Proves the AEO drift check DETECTS: a faithful build passes, and each planted regression
// (extra <h1>, missing JSON-LD node, a client script, a blocked crawler, a site-wide block,
// a missing sitemap, a missing file) makes it exit non-zero. A no-op check would fail these.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const CHECK = join(dirname(fileURLToPath(import.meta.url)), "..", "scripts", "check-aeo.mjs");

// Matches the approved frame's structured data (no FAQ section → no FAQPage node).
const GRAPH = [
  { "@type": "Organization" },
  { "@type": "WebSite" },
  { "@type": "SoftwareApplication" },
  { "@type": "HowTo" },
];

function goodHtml(graph = GRAPH) {
  return `<!doctype html><html lang="en"><head>
<meta name="description" content="x"/>
<link rel="canonical" href="https://www.missionscout.org/"/>
<meta property="og:title" content="x"/>
<meta name="twitter:card" content="summary_large_image"/>
<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@graph": graph })}</script>
</head><body><main id="main"><h1>Title</h1></main></body></html>`;
}

const GOOD_ROBOTS = `User-agent: Googlebot
User-agent: Bingbot
User-agent: GPTBot
User-agent: OAI-SearchBot
User-agent: ChatGPT-User
User-agent: PerplexityBot
User-agent: ClaudeBot
User-agent: Google-Extended
User-agent: Applebot
User-agent: CCBot
Allow: /
Disallow: /org
Disallow: /auth
Disallow: /api
Disallow: /sign-in

User-agent: *
Allow: /
Disallow: /org
Disallow: /auth
Disallow: /api
Disallow: /sign-in

Sitemap: https://www.missionscout.org/sitemap-index.xml
`;

// Build a fixture dir; overrides can replace html/robots or skip a file (null).
function fixture({ html = goodHtml(), robots = GOOD_ROBOTS, sitemap = "<urlset/>" } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "aeo-"));
  if (html !== null) writeFileSync(join(dir, "index.html"), html);
  if (robots !== null) writeFileSync(join(dir, "robots.txt"), robots);
  if (sitemap !== null) writeFileSync(join(dir, "sitemap-index.xml"), sitemap);
  return dir;
}

function run(dir) {
  try {
    execFileSync(process.execPath, [CHECK, "--dir", dir], { stdio: "pipe" });
    return 0;
  } catch (e) {
    return e.status ?? 1;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("passes a faithful build", () => {
  assert.equal(run(fixture()), 0);
});

test("ignores tag names inside HTML comments (not DOM)", () => {
  // A comment that merely mentions <h1> or <script> must not be counted as an element.
  // Without comment-stripping this would read as 2 <h1> / a client script and fail.
  const html = goodHtml().replace(
    '<main id="main">',
    '<!-- docs: the one canonical <h1>, and no <script src="x"></script> here --><main id="main">',
  );
  assert.equal(run(fixture({ html })), 0);
});

test("fails on two <h1>", () => {
  assert.notEqual(run(fixture({ html: goodHtml().replace("</main>", "<h1>Two</h1></main>") })), 0);
});

test("fails when a JSON-LD @graph node is missing", () => {
  const graph = GRAPH.filter((n) => n["@type"] !== "HowTo");
  assert.notEqual(run(fixture({ html: goodHtml(graph) })), 0);
});

test("fails when the page ships a client script", () => {
  const html = goodHtml().replace("</body>", '<script src="/app.js"></script></body>');
  assert.notEqual(run(fixture({ html })), 0);
});

// The one reviewed inline waitlist-popup loader is allowed; nothing else is (ADR-0029).
const LOADER = '<script id="waitlist-popup-loader">var x=1;</script>';

test("passes with the one reviewed inline #waitlist-popup-loader", () => {
  const html = goodHtml().replace("</body>", `${LOADER}</body>`);
  assert.equal(run(fixture({ html })), 0);
});

test("fails with the loader AND an extra unexpected inline script", () => {
  const html = goodHtml().replace("</body>", `${LOADER}<script>evil()</script></body>`);
  assert.notEqual(run(fixture({ html })), 0);
});

test("fails when the loader id is put on a <script src> (no third-party src allowed)", () => {
  const html = goodHtml().replace(
    "</body>",
    '<script id="waitlist-popup-loader" src="https://server.fillout.com/embed/v1/"></script></body>',
  );
  assert.notEqual(run(fixture({ html })), 0);
});

test("fails with two #waitlist-popup-loader scripts", () => {
  const html = goodHtml().replace("</body>", `${LOADER}${LOADER}</body>`);
  assert.notEqual(run(fixture({ html })), 0);
});

test("fails when a required crawler is not named", () => {
  assert.notEqual(run(fixture({ robots: GOOD_ROBOTS.replace("User-agent: GPTBot\n", "") })), 0);
});

test("fails on a site-wide Disallow: /", () => {
  assert.notEqual(run(fixture({ robots: GOOD_ROBOTS + "\nUser-agent: EvilBot\nDisallow: /\n" })), 0);
});

test("fails when an app route is not disallowed", () => {
  assert.notEqual(run(fixture({ robots: GOOD_ROBOTS.replaceAll("Disallow: /org\n", "") })), 0);
});

test("fails when the Sitemap line is missing", () => {
  assert.notEqual(run(fixture({ robots: GOOD_ROBOTS.replace(/Sitemap:.*\n/, "") })), 0);
});

test("fails closed when the build dir is missing", () => {
  assert.notEqual(run(join(tmpdir(), "does-not-exist-" + Date.now())), 0);
});

test("fails closed when index.html is missing", () => {
  assert.notEqual(run(fixture({ html: null })), 0);
});

test("fails closed when robots.txt is missing", () => {
  assert.notEqual(run(fixture({ robots: null })), 0);
});
