import { Given, Then } from "@cucumber/cucumber";
import assert from "node:assert/strict";
import {
  buildContentSecurityPolicy,
  staticSecurityHeaders,
} from "@/domain/security/headers";

// Module-level scenario state. cucumber-js runs scenarios serially and every
// scenario opens with a Given that rebuilds both, so there is no leakage. (The
// single World constructor belongs to auth.steps.ts; these steps do not touch it.)
const NONCE = "test-nonce-value==";
let policy = "";
let headers: Record<string, string> = {};

/** The sources of one CSP directive, or undefined when the directive is absent. */
function directive(csp: string, name: string): string | undefined {
  for (const part of csp.split(";")) {
    const trimmed = part.trim();
    if (trimmed === name) return "";
    if (trimmed.startsWith(`${name} `)) return trimmed.slice(name.length + 1);
  }
  return undefined;
}

Given("the security policy is built for a production response", () => {
  // Production is served over HTTPS.
  policy = buildContentSecurityPolicy(NONCE, { dev: false, secure: true });
  headers = staticSecurityHeaders();
});

Given("the security policy is built for local development", () => {
  // Local development is served over plain HTTP.
  policy = buildContentSecurityPolicy(NONCE, { dev: true, secure: false });
  headers = staticSecurityHeaders();
});

Given("the security policy is built for an insecure HTTP response", () => {
  policy = buildContentSecurityPolicy(NONCE, { dev: false, secure: false });
  headers = staticSecurityHeaders();
});

Then("script trust is rooted in the per-request nonce", () => {
  const scriptSrc = directive(policy, "script-src");
  assert.ok(scriptSrc?.includes(`'nonce-${NONCE}'`), "script-src must carry the nonce");
  assert.ok(scriptSrc?.includes("'strict-dynamic'"), "script-src must use strict-dynamic");
});

Then("the policy allows no inline or eval script", () => {
  assert.ok(!policy.includes("unsafe-inline"), "policy must not allow unsafe-inline");
  assert.ok(!policy.includes("unsafe-eval"), "policy must not allow unsafe-eval");
});

Then("an inline script without the nonce is forbidden by the script policy", () => {
  const scriptSrc = directive(policy, "script-src") ?? "";
  // No unsafe-inline plus a required nonce means an un-nonced inline <script> cannot run.
  assert.ok(!scriptSrc.includes("unsafe-inline"), "no unsafe-inline");
  assert.ok(scriptSrc.includes(`'nonce-${NONCE}'`), "a nonce is required");
});

Then("framing is denied by both frame-ancestors and X-Frame-Options", () => {
  assert.equal(directive(policy, "frame-ancestors"), "'none'");
  assert.equal(headers["X-Frame-Options"], "DENY");
});

Then("the response tells the browser to send no referrer", () => {
  assert.equal(headers["Referrer-Policy"], "no-referrer");
});

Then("strict transport security is sent at preload strength", () => {
  const hsts = headers["Strict-Transport-Security"] ?? "";
  // Two years, all subdomains, and preload-list eligible (repo ADR-0031).
  assert.ok(hsts.includes("max-age=63072000"), "HSTS must pin a two-year max-age");
  assert.ok(hsts.includes("includeSubDomains"), "HSTS must cover subdomains");
  assert.ok(hsts.includes("preload"), "HSTS must advertise preload eligibility");
});

Then("content type sniffing is refused", () => {
  assert.equal(headers["X-Content-Type-Options"], "nosniff");
});

Then("the powerful browser features the app never uses are denied", () => {
  assert.equal(
    headers["Permissions-Policy"],
    "camera=(), microphone=(), geolocation=(), interest-cohort=()",
  );
});

Then("the legacy browser XSS auditor is disabled in favour of the content policy", () => {
  // OWASP: the value must be "0", never "1; mode=block" (repo ADR-0034).
  assert.equal(headers["X-XSS-Protection"], "0");
});

Then("eval is permitted for the development error overlay", () => {
  assert.ok(policy.includes("unsafe-eval"), "dev policy should allow eval");
});

Then("the production policy still allows no inline or eval script", () => {
  const prod = buildContentSecurityPolicy(NONCE, { dev: false, secure: true });
  assert.ok(!prod.includes("unsafe-inline"), "prod allows no unsafe-inline");
  assert.ok(!prod.includes("unsafe-eval"), "prod allows no unsafe-eval");
});

Then("insecure requests are force-upgraded to HTTPS", () => {
  assert.notEqual(
    directive(policy, "upgrade-insecure-requests"),
    undefined,
    "a secure origin must carry upgrade-insecure-requests",
  );
});

Then("insecure requests are not force-upgraded", () => {
  assert.equal(
    directive(policy, "upgrade-insecure-requests"),
    undefined,
    "an HTTP origin must not carry upgrade-insecure-requests",
  );
});

Then("every other protection is still present", () => {
  assert.equal(directive(policy, "default-src"), "'self'");
  assert.equal(directive(policy, "frame-ancestors"), "'none'");
  assert.equal(directive(policy, "object-src"), "'none'");
  const scriptSrc = directive(policy, "script-src") ?? "";
  assert.ok(scriptSrc.includes(`'nonce-${NONCE}'`), "script-src must carry the nonce");
});
