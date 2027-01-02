import { test, expect } from "@playwright/test";

// End-to-end proof for requirements ADR-0044: every screen is served with the
// strict, nonce-based Content Security Policy and the framing/referrer/transport/
// sniffing headers, AND the app's own scripts still run under that enforced policy
// (a prerendered static shell would have its scripts blocked, which is why the
// pages render per request). Runs on Chromium, Firefox, and WebKit (ADR-0009).
//
// Playwright serves the PRODUCTION build (`next start`), so this exercises the
// strict production policy, not the relaxed development one.

const SCREENS = ["/", "/sign-in"];

for (const path of SCREENS) {
  test(`${path} carries the strict security headers and renders under them`, async ({
    page,
  }) => {
    // Any CSP violation (a blocked script or style) surfaces as a console message
    // or a page error; collect both and require none.
    const violations: string[] = [];
    page.on("console", (msg) => {
      if (/content security policy|refused to (execute|load|apply)/i.test(msg.text())) {
        violations.push(msg.text());
      }
    });
    page.on("pageerror", (err) => violations.push(String(err)));

    const response = await page.goto(path, { waitUntil: "networkidle" });
    const headers = response?.headers() ?? {};

    const csp = headers["content-security-policy"] ?? "";
    expect(csp, "a per-request nonce").toMatch(/'nonce-[^']+'/);
    expect(csp).toContain("'strict-dynamic'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toContain("unsafe-inline");
    expect(csp).not.toContain("unsafe-eval");

    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["referrer-policy"]).toBe("no-referrer");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["permissions-policy"]).toBe(
      "camera=(), microphone=(), geolocation=(), interest-cohort=()",
    );
    expect(headers["x-xss-protection"]).toBe("0");
    const hsts = headers["strict-transport-security"] ?? "";
    expect(hsts).toContain("max-age=63072000");
    expect(hsts).toContain("includeSubDomains");
    expect(hsts).toContain("preload");

    // The page rendered, and nothing it needs was blocked by the enforced policy.
    await expect(page.locator("h1")).toBeVisible();
    expect(violations, `CSP violations on ${path}:\n${violations.join("\n")}`).toEqual(
      [],
    );
  });
}
