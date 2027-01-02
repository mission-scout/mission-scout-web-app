// Waitlist popup behaviour + its security invariants (ADR-0039, features/marketing/waitlist-popup.feature).
//
// These assertions are DETERMINISTIC: the one external dependency (Fillout's embed script) is
// routed to a local stub that mimics Fillout's documented trigger wiring
// (`if (el.tagName !== "DIV") el.onclick = open`). So CI enforces OUR contract — the initial
// response is zero-JS, the third-party script loads only on a click and only from the pinned
// origin, our button is the trigger, and there is a no-JS fallback — without depending on
// Fillout's uptime (which would make the suite flaky). The real Fillout render is verified
// manually/observed, per ADR-0039.
import { test, expect } from "@playwright/test";

const FILLOUT = "https://server.fillout.com/embed/v1/";

// A stub that stands in for Fillout's embed script: it wires onclick onto each non-<div>
// popup trigger (exactly as Fillout's `F` function does) to append a marker dialog.
const STUB = `
  document.querySelectorAll('[data-fillout-embed-type="popup"]').forEach(function (el) {
    if (el.tagName !== "DIV") {
      el.onclick = function (ev) {
        if (ev && ev.preventDefault) ev.preventDefault();
        if (!document.getElementById("stub-fillout-popup")) {
          var d = document.createElement("div");
          d.id = "stub-fillout-popup";
          d.setAttribute("role", "dialog");
          document.body.appendChild(d);
        }
      };
    }
  });
`;

test("initial response is zero-JS: no third-party script loads before any interaction", async ({ page }) => {
  let filloutBefore = 0;
  page.on("request", (r) => { if (r.url().includes("fillout.com")) filloutBefore++; });
  await page.goto("/", { waitUntil: "networkidle" });
  expect(filloutBefore).toBe(0);
  // Exactly one inline loader; no <script src> in the served HTML.
  const srcScripts = await page.$$eval("script[src]", (els) => els.map((e) => (e as HTMLScriptElement).src));
  expect(srcScripts).toHaveLength(0);
  await expect(page.locator("#waitlist-popup-loader")).toHaveCount(1);
});

test("every waitlist CTA carries the Fillout trigger attributes and a no-JS href fallback", async ({ page }) => {
  await page.goto("/");
  const ctas = page.locator('a[data-fillout-embed-type="popup"]');
  await expect(ctas).toHaveCount(7);
  for (let i = 0; i < 7; i++) {
    const a = ctas.nth(i);
    await expect(a).toHaveAttribute("data-fillout-id", "w2gwd5KSBGus");
    await expect(a).toHaveAttribute("aria-haspopup", "dialog");
    // The href fallback is the hosted Fillout form, over HTTPS.
    expect(await a.getAttribute("href")).toBe("https://forms.fillout.com/t/w2gwd5KSBGus");
  }
});

test("clicking a waitlist CTA lazily loads Fillout from the pinned origin and opens the popup in-page", async ({ page }) => {
  let filloutRequested: string | null = null;
  await page.route("**/server.fillout.com/embed/v1/**", (route) => {
    filloutRequested = route.request().url();
    return route.fulfill({ contentType: "application/javascript", body: STUB });
  });

  await page.goto("/", { waitUntil: "networkidle" });
  const cta = page.locator('.d-hero-actions a[data-fillout-embed-type="popup"]').first();
  await cta.click();

  // Popup opens in-page...
  await expect(page.locator("#stub-fillout-popup")).toHaveCount(1, { timeout: 5000 });
  // ...loaded only now, and only from the pinned Fillout origin...
  expect(filloutRequested).toBe(FILLOUT);
  // ...and the page did NOT navigate away (the href fallback was suppressed).
  expect(new URL(page.url()).pathname).toBe("/");
});

test("no-JS fallback: with scripting disabled the CTA is a plain link to the hosted form", async ({ browser }) => {
  const ctx = await browser.newContext({ javaScriptEnabled: false });
  const page = await ctx.newPage();
  await page.goto("/");
  const cta = page.locator('a[data-fillout-embed-type="popup"]').first();
  // With no JS, the loader never runs; the element is just its href.
  expect(await cta.getAttribute("href")).toBe("https://forms.fillout.com/t/w2gwd5KSBGus");
  await ctx.close();
});
