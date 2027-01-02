import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// End-to-end coverage of the create-org Step-1 screen (UC29 rich flow; repo ADR-0022),
// run across every supported browser engine by the Playwright project matrix. The page
// renders publicly (the auth gate is POST /org, which fails closed); these tests cover
// what the UI must show and that it is accessible. The authenticated create path is
// proven at the unit/integration layer (ADR-0016/0021), not re-driven through the UI.

test.describe("create-org screen", () => {
  test("renders the shell, stepper, and every profile field", async ({ page }) => {
    await page.goto("/org/new");

    await expect(
      page.getByRole("heading", { name: "Create organization", level: 1 }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Organization details" }),
    ).toBeVisible();

    // The stepper: step 1 current, step 2 upcoming.
    await expect(page.getByText("Information")).toBeVisible();
    await expect(page.getByText("Invite members")).toBeVisible();

    // Every field is reachable by its accessible label.
    await expect(page.getByLabel("Organization name")).toBeVisible();
    await expect(page.getByLabel("Organization website")).toBeVisible();
    await expect(page.getByLabel("Business legal entity")).toBeVisible();
    await expect(page.getByLabel("Country")).toBeVisible();
    await expect(page.getByLabel("State")).toBeVisible();

    // Required vs optional: the name is required, the rest are not.
    await expect(page.getByLabel("Organization name")).toHaveAttribute(
      "required",
      "",
    );

    await expect(page.getByRole("button", { name: /continue/i })).toBeVisible();
    await expect(page.getByRole("link", { name: /cancel/i })).toBeVisible();
  });

  test("the country selector offers the curated options", async ({ page }) => {
    await page.goto("/org/new");
    await expect(
      page.getByLabel("Country").locator("option", { hasText: "United States" }),
    ).toHaveCount(1);
  });

  test("shows a friendly error and marks the field invalid on ?error=empty", async ({
    page,
  }) => {
    await page.goto("/org/new?error=empty");
    // Target the page's own alert by id — the generic getByRole("alert") also matches
    // Next's route announcer.
    await expect(page.locator("#create-org-error")).toContainText(
      "Enter an organization name",
    );
    await expect(page.getByLabel("Organization name")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
  });

  test("maps a gateway error to a generic, non-leaking message", async ({ page }) => {
    await page.goto("/org/new?error=create-failed");
    await expect(page.locator("#create-org-error")).toContainText(
      "couldn't create your organization",
    );
  });

  test("has no detectable WCAG 2.2 A/AA violations", async ({ page }) => {
    await page.goto("/org/new");
    await expect(page.getByLabel("Organization name")).toBeVisible();

    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();

    expect(results.violations).toEqual([]);
  });
});
