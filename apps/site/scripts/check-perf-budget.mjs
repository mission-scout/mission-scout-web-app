// install-scope: consumer
// Performance + accessibility budget gate for the built marketing site (apps/site).
//
// Runs against the BUILT output (dist/) — the bytes and HTML a real visitor receives —
// so the rules are enforced on reality, not on source intent. It makes the PageSpeed and
// WAVE findings structurally impossible to regress: any future change that reintroduces
// one fails CI universally, on every page, not just the one that was hand-checked.
//
// It asserts, for EVERY built HTML page:
//   1. Heading structure     — at least one <h1>            (WCAG 1.3.1 / 2.4.6; WAVE "no heading structure")
//   2. No <noscript>         — not an accessible fallback   (WAVE "noscript element")
//   3. No render-blocking CSS — zero non-preload stylesheet <link>s (PageSpeed render-blocking; CSS is inlined)
//   4. Link purpose          — no link whose ACCESSIBLE NAME is a vague/suspicious phrase
//                              (WAVE "suspicious link text" list + "source"; aria-label counts as the name)
//   5. Image delivery        — every image the page LOADS is WebP/AVIF, under a per-image and a
//                              per-page byte budget (PageSpeed "improve image delivery")
// And deploy-wide:
//   6. No raster file in the output over a hard ceiling (catches an un-optimized OG/social image).
//
// Fails closed: a missing build dir, or no HTML in it, is an error, not a silent pass.
// Usage: node scripts/check-perf-budget.mjs [--dir <built-output-dir>]   (default: dist)

import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, extname, relative } from "node:path";

const dirArg = process.argv.indexOf("--dir");
const DIR = dirArg >= 0 && process.argv[dirArg + 1] ? process.argv[dirArg + 1] : "dist";

// Byte budgets. Sized from the real built output with headroom; tightening them only makes
// the gate stricter, so they are a ceiling, never a target to grow into.
const PER_IMAGE_MAX = 80 * 1024; // any single image a page loads (the hero is the largest)
const PAGE_IMAGE_BUDGET = 220 * 1024; // sum of all images one page loads
const DEPLOY_RASTER_MAX = 400 * 1024; // any raster file anywhere in the output (OG image included)

// WAVE "suspicious link text" phrases, plus "source" (per the project's own finding). A link
// whose accessible name is only one of these does not describe its destination out of context.
const SUSPICIOUS_NAMES = new Set([
  "click here", "click", "here", "more", "more...", "details", "more details",
  "link", "this page", "continue", "continue reading", "read more", "button", "source",
]);

const RASTER = new Set([".png", ".jpg", ".jpeg", ".webp", ".avif", ".gif"]);
const OPTIMIZED_RASTER = new Set([".webp", ".avif"]); // allowed formats for page-loaded content images

const problems = [];

if (!existsSync(DIR)) {
  console.error(`check-perf-budget: FAIL — build dir not found: ${DIR} (run \`npm run build\` first)`);
  process.exit(1);
}

function walk(d) {
  const out = [];
  for (const e of readdirSync(d, { withFileTypes: true })) {
    const p = join(d, e.name);
    if (e.isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}

const allFiles = walk(DIR);
const htmlFiles = allFiles.filter((f) => f.toLowerCase().endsWith(".html"));
if (htmlFiles.length === 0) {
  console.error(`check-perf-budget: FAIL — no HTML pages found under ${DIR}`);
  process.exit(1);
}

// Deploy-wide raster ceiling (catches an un-optimized social/OG image that no page <img> loads).
for (const f of allFiles) {
  if (RASTER.has(extname(f).toLowerCase())) {
    const sz = statSync(f).size;
    if (sz > DEPLOY_RASTER_MAX) {
      problems.push(
        `${relative(DIR, f)}: ${Math.round(sz / 1024)} KiB raster image exceeds the ${DEPLOY_RASTER_MAX / 1024} KiB deploy ceiling`,
      );
    }
  }
}

const stripComments = (h) => h.replace(/<!--[\s\S]*?-->/g, "");

for (const page of htmlFiles) {
  const html = stripComments(readFileSync(page, "utf8"));
  const name = relative(DIR, page);

  // 1. Heading structure — at least one <h1>, and no skipped levels in document order
  //    (a screen reader builds its outline from these; a jump from h2 to h4 hides a level).
  //    Note: check-aeo.mjs also asserts the <h1> and id="main" for SEO; here they are part of
  //    the a11y outline/landmark rules. The two concerns overlap by design and do not conflict
  //    (check-aeo wants exactly one <h1>, which satisfies this "at least one").
  if (!/<h1[\s>]/i.test(html)) {
    problems.push(`${name}: no <h1> heading (WCAG 1.3.1 / 2.4.6)`);
  }
  const headingLevels = (html.match(/<h([1-6])[\s>]/gi) || []).map((h) => Number(h.match(/[1-6]/)[0]));
  for (let i = 1; i < headingLevels.length; i++) {
    if (headingLevels[i] - headingLevels[i - 1] > 1) {
      problems.push(
        `${name}: heading level jumps from h${headingLevels[i - 1]} to h${headingLevels[i]} (skipped a level; WCAG 1.3.1)`,
      );
      break;
    }
  }

  // 2. No <noscript>
  if (/<noscript[\s>]/i.test(html)) {
    problems.push(`${name}: contains a <noscript> element (not an accessible fallback)`);
  }

  // 2b. Landmark completeness — the regions a screen reader navigates by must all be present
  //     and named, so the page reads as a clean outline (not an undifferentiated blob).
  const mainCount = (html.match(/<main[\s>]/gi) || []).length;
  if (mainCount !== 1) problems.push(`${name}: found ${mainCount} <main> landmark(s); there must be exactly one`);
  if (!/<header[\s>]/i.test(html)) problems.push(`${name}: no <header> (banner) landmark`);
  if (!/<footer[\s>]/i.test(html)) problems.push(`${name}: no <footer> (contentinfo) landmark`);
  // Every <nav> and every <section> must carry an accessible name, or it is an unlabelled
  // (or, for <section>, non-) landmark a screen-reader user cannot tell apart from the rest.
  for (const tag of html.match(/<nav\b[^>]*>/gi) || []) {
    if (!/aria-label(ledby)?=/i.test(tag)) problems.push(`${name}: a <nav> has no aria-label/aria-labelledby`);
  }
  for (const tag of html.match(/<section\b[^>]*>/gi) || []) {
    if (!/aria-label(ledby)?=/i.test(tag)) problems.push(`${name}: a <section> has no accessible name (aria-label/aria-labelledby) — it is not a navigable region`);
  }

  // 3. Render-blocking stylesheets (a stylesheet <link> that is not a preload)
  const links = html.match(/<link\b[^>]*>/gi) || [];
  const blocking = links.filter(
    (l) => /rel=["'][^"']*stylesheet/i.test(l) && !/rel=["'][^"']*preload/i.test(l),
  );
  if (blocking.length > 0) {
    problems.push(
      `${name}: ${blocking.length} render-blocking stylesheet link(s); CSS must be inlined (build.inlineStylesheets: "always")`,
    );
  }

  // 4. Link purpose — the accessible name of every <a> must not be a vague phrase.
  const anchors = html.match(/<a\b[^>]*>[\s\S]*?<\/a>/gi) || [];
  for (const a of anchors) {
    const aria = a.match(/aria-label=["']([^"']*)["']/i);
    let accName;
    if (aria) {
      accName = aria[1];
    } else {
      const inner = a.replace(/^<a\b[^>]*>/i, "").replace(/<\/a>$/i, "");
      let text = inner.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      if (!text) {
        const alt = inner.match(/\balt=["']([^"']*)["']/i);
        text = alt ? alt[1].trim() : "";
      }
      accName = text;
    }
    const norm = accName.toLowerCase().replace(/[\s.]+$/, "").trim();
    if (norm === "") {
      problems.push(`${name}: a link has no accessible name (WCAG 2.4.4 / 4.1.2)`);
    } else if (SUSPICIOUS_NAMES.has(norm)) {
      problems.push(`${name}: link with vague accessible name "${accName}" (WCAG 2.4.4 link purpose)`);
    }
  }

  // 5. Images the page loads (from <img src/srcset> and <source srcset>)
  const urls = new Set();
  for (const tag of html.match(/<img\b[^>]*>/gi) || []) {
    const src = tag.match(/\bsrc=["']([^"']+)["']/i);
    if (src) urls.add(src[1]);
    const srcset = tag.match(/\bsrcset=["']([^"']+)["']/i);
    if (srcset) for (const part of srcset[1].split(",")) urls.add(part.trim().split(/\s+/)[0]);
  }
  for (const tag of html.match(/<source\b[^>]*>/gi) || []) {
    const srcset = tag.match(/\bsrcset=["']([^"']+)["']/i);
    if (srcset) for (const part of srcset[1].split(",")) urls.add(part.trim().split(/\s+/)[0]);
  }

  let pageImageBytes = 0;
  for (const url of urls) {
    if (/^(https?:)?\/\//i.test(url) || /^data:/i.test(url)) continue; // external/data URIs are out of budget
    const ext = extname(url.split(/[?#]/)[0]).toLowerCase();
    if (!RASTER.has(ext)) continue; // SVG and the like are vector; skip
    const p = join(DIR, url.replace(/^\//, ""));
    if (!existsSync(p)) {
      problems.push(`${name}: references missing image ${url}`);
      continue;
    }
    const sz = statSync(p).size;
    pageImageBytes += sz;
    if (!OPTIMIZED_RASTER.has(ext)) {
      problems.push(`${name}: loads a raw ${ext} image ${url} (${Math.round(sz / 1024)} KiB); content images must be WebP or AVIF`);
    }
    if (sz > PER_IMAGE_MAX) {
      problems.push(`${name}: image ${url} is ${Math.round(sz / 1024)} KiB (per-image max ${PER_IMAGE_MAX / 1024} KiB)`);
    }
  }
  if (pageImageBytes > PAGE_IMAGE_BUDGET) {
    problems.push(
      `${name}: loads ${Math.round(pageImageBytes / 1024)} KiB of images (per-page budget ${PAGE_IMAGE_BUDGET / 1024} KiB)`,
    );
  }

  // 6. Section 508 / WCAG 2.0 A+AA — the criteria a build gate can decide. The rest (contrast,
  //    name/role/value, keyboard operation, …) are covered by the axe run in e2e/a11y.spec.ts and
  //    the manual rows in docs/section-508-conformance.md. Each rule here is drift-proof: a
  //    regression fails the fast build gate on every page, not just the one a human happened to check.

  // 3.1.1 Language of Page — <html lang="…">
  if (!/<html[^>]*\blang=["'][a-z]/i.test(html)) problems.push(`${name}: <html> has no lang attribute (WCAG 3.1.1)`);

  // 2.4.2 Page Titled — a non-empty <title>
  const titleEl = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (!titleEl || !titleEl[1].trim()) problems.push(`${name}: empty or missing <title> (WCAG 2.4.2)`);

  // 1.4.4 Resize Text — the viewport meta must not block zoom to 200%
  const viewport = html.match(/<meta[^>]*name=["']viewport["'][^>]*>/i);
  if (viewport && /user-scalable\s*=\s*(no|0)/i.test(viewport[0])) {
    problems.push(`${name}: viewport disables zoom (user-scalable=no) (WCAG 1.4.4)`);
  }
  if (viewport) {
    const maxScale = viewport[0].match(/maximum-scale\s*=\s*([0-9.]+)/i);
    if (maxScale && Number(maxScale[1]) < 2) problems.push(`${name}: viewport maximum-scale ${maxScale[1]} blocks 200% zoom (WCAG 1.4.4)`);
  }

  // 2.4.1 Bypass Blocks — a "skip to content" link to an in-page target
  if (!/<a[^>]*href=["']#[^"']+["'][^>]*>[\s\S]*?skip[\s\S]*?<\/a>/i.test(html)) {
    problems.push(`${name}: no "skip to content" bypass link (WCAG 2.4.1)`);
  }

  // 1.1.1 Non-text Content — every <img> carries an alt attribute (empty is allowed for decoration)
  for (const img of html.match(/<img\b[^>]*>/gi) || []) {
    // Accept a bare `alt` (valueless, equivalent to alt="") as well as alt="…".
    if (!/\salt(\s|=|\/|>)/i.test(img)) problems.push(`${name}: an <img> has no alt attribute (WCAG 1.1.1)`);
  }

  // 2.4.3 Focus Order — no positive tabindex (it overrides and breaks the natural order)
  for (const ti of html.match(/tabindex=["'](-?\d+)["']/gi) || []) {
    const v = Number(ti.match(/-?\d+/)[0]);
    if (v > 0) problems.push(`${name}: positive tabindex (${v}) breaks focus order (WCAG 2.4.3)`);
  }

  // 2.2.2 Pause/Stop/Hide + 2.3.1 Flashes — no auto-animating legacy elements, no autoplaying media without controls
  if (/<(marquee|blink)[\s>]/i.test(html)) problems.push(`${name}: uses <marquee>/<blink> (WCAG 2.2.2 / 2.3.1)`);
  for (const media of html.match(/<(video|audio)\b[^>]*>/gi) || []) {
    if (/\bautoplay\b/i.test(media) && !/\bcontrols\b/i.test(media)) {
      problems.push(`${name}: autoplaying media without controls (WCAG 1.4.2 / 2.2.2)`);
    }
  }

  // 4.1.1 Parsing — IDs must be unique within a page
  const ids = (html.match(/\sid=["']([^"']+)["']/gi) || []).map((s) => s.match(/id=["']([^"']+)["']/i)[1]);
  const dupIds = [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];
  if (dupIds.length) problems.push(`${name}: duplicate id(s): ${dupIds.join(", ")} (WCAG 4.1.1)`);

  // 1.3.1 / 2.4.6 — a region named via aria-labelledby must point at a heading, not a styled <p>
  //    (this is the mechanical guard against the "paragraph styled as a heading" regression)
  for (const lb of html.match(/aria-labelledby=["']([^"']+)["']/gi) || []) {
    const id = lb.match(/aria-labelledby=["']([^"']+)["']/i)[1].split(/\s+/)[0];
    const esc = id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const el = html.match(new RegExp(`<([a-z0-9]+)[^>]*\\sid=["']${esc}["']`, "i"));
    if (el && !/^h[1-6]$/i.test(el[1])) {
      problems.push(`${name}: aria-labelledby references <${el[1]}> id="${id}", which is not a heading (WCAG 1.3.1 / 2.4.6)`);
    }
  }
}

if (problems.length > 0) {
  console.error("check-perf-budget: FAIL\n" + problems.map((p) => `  - ${p}`).join("\n"));
  process.exit(1);
}

console.log(
  `check-perf-budget: OK — ${htmlFiles.length} page(s): no render-blocking CSS, all content images ` +
    `WebP/AVIF within budget, and the build-checkable Section 508 / WCAG 2.0 A+AA criteria hold ` +
    `(landmarks, heading outline, lang, title, zoomable viewport, skip link, img alt, focus order, ` +
    `unique ids, no vague link text, no <noscript>/autoplay).`,
);
