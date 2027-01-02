import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// Accessibility gate for the marketing site (repo ADR-0028, UC-86), grounded in the
// WebAIM WCAG 2 Checklist. The axe run enforces the machine-checkable WCAG 2.0/2.1/2.2
// Level A + AA success criteria; the structural tests below turn specific checklist items
// into explicit assertions. Runs in Chromium, Firefox, and WebKit (cross-browser), across
// every page of the site. The checklist items that need human judgment, and the ones not
// applicable to these static pages (media, forms, auth, timing), are recorded in
// docs/wcag-checklist-coverage.md.

const WCAG_A_AA = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

// Every route the static site publishes. New pages MUST be added here so the gate covers
// the whole site, not just the home page.
const ROUTES = ["/", "/accessibility", "/privacy", "/terms"];

for (const route of ROUTES) {
  test.describe(`${route} — WCAG 2.2 A/AA`, () => {
    test("axe finds no violations (the machine-checkable criteria)", async ({ page }) => {
      await page.goto(route);
      const results = await new AxeBuilder({ page }).withTags(WCAG_A_AA).analyze();
      const summary = results.violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        help: v.help,
        nodes: v.nodes.length,
      }));
      expect(summary, JSON.stringify(summary, null, 2)).toEqual([]);
    });

    test("2.4.2 Page Titled — the page has a descriptive <title>", async ({ page }) => {
      await page.goto(route);
      expect((await page.title()).trim().length).toBeGreaterThan(10);
    });

    test("3.1.1 Language of Page — <html lang> is set", async ({ page }) => {
      await page.goto(route);
      expect(await page.locator("html").getAttribute("lang")).toBeTruthy();
    });

    test("1.3.1 Info and Relationships — exactly one <h1> and a <main> landmark", async ({ page }) => {
      await page.goto(route);
      expect(await page.locator("h1").count()).toBe(1);
      expect(await page.locator("main#main").count()).toBe(1);
    });

    test("2.4.1 Bypass Blocks — a skip link targets the main content", async ({ page }) => {
      await page.goto(route);
      const skip = page.locator("a.skip-link");
      await expect(skip).toHaveAttribute("href", "#main");
      expect(await page.locator("#main").count()).toBe(1);
    });

    test("2.4.7 Focus Visible — the skip link shows a focus indicator", async ({ page }) => {
      await page.goto(route);
      const skip = page.locator("a.skip-link");
      await skip.focus();
      const outline = await skip.evaluate((el) => getComputedStyle(el).outlineStyle);
      expect(outline).not.toBe("none");
    });

    test("1.4.10 Reflow — no horizontal scroll at 320px width", async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 800 });
      await page.goto(route);
      const overflows = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      );
      expect(overflows).toBe(false);
    });

    test("2.4.5 Multiple Ways — more than one navigation region", async ({ page }) => {
      await page.goto(route);
      // Primary nav + footer navs give more than one way to reach the site's pages.
      expect(await page.locator("nav").count()).toBeGreaterThanOrEqual(2);
    });

    test("1.1.1 Non-text Content — every <img> has an alt attribute", async ({ page }) => {
      await page.goto(route);
      const imgs = page.locator("img");
      const n = await imgs.count();
      expect(n).toBeGreaterThan(0);
      for (let i = 0; i < n; i++) {
        // Decorative images use alt="" (present but empty); informative images have text.
        expect(await imgs.nth(i).getAttribute("alt"), `img #${i} missing alt`).not.toBeNull();
      }
    });
  });
}
