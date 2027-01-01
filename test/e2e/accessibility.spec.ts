import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// Automated accessibility gate (universal-accessibility-wcag): the rendered sign-in
// page must have zero WCAG 2.2 A/AA violations that axe-core can detect, in every
// supported browser engine. This is the automated half; it does not replace manual
// keyboard and screen-reader testing, which axe cannot perform. See ADR-0009.
test.describe("accessibility — sign-in", () => {
  test("has no detectable WCAG 2.2 A/AA violations", async ({ page }) => {
    await page.goto("/sign-in");
    // The page's primary control must be present before the scan, so axe sees the
    // real rendered DOM (including the Suspense islands), not an empty shell.
    await expect(
      page.getByRole("button", { name: /continue with google/i }),
    ).toBeVisible();

    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();

    expect(results.violations).toEqual([]);
  });
});
