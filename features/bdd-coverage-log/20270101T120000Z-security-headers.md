---
date: 2027-01-01
change: feat/security-headers-csp (browser security headers + strict nonce CSP)
event: added
gate: check-gherkin-valid OK; check-bdd-tags OK; gen-bdd-index --check OK; check-bdd-coverage OK; check-security-coverage OK (security-headers surface); test:bdd passed; check-bdd-executed OK
---

# Protect every screen with security headers and a strict content policy

Phase 1a security backbone. Adds a strict, nonce-based Content Security Policy in
enforce mode plus the framing, referrer, transport, and sniffing headers
(requirements ADR-0044; repo ADR-0014). The policy decisions live in a pure domain
module (`src/domain/security/headers.ts`); the proxy mints the per-request nonce and
applies the headers to every response.

## Scenarios added (6, all `@security @quality:security @usecase:security-headers`)

Bound to the pure policy module `src/domain/security/headers.ts`:
- **Every screen carries a strict nonce-based CSP** — `@category:happy @severity:critical @owasp:Content_Security_Policy @adr:0044`
- **An inline script without the nonce is not allowed to run** — `@category:negative @severity:critical @owasp:Content_Security_Policy @adr:0044`
- **Framing the app is denied on every screen** — `@category:boundary @severity:high @owasp:Clickjacking_Defense @adr:0044`
- **No referrer is leaked to an outside site** — `@category:boundary @severity:medium @owasp:HTTP_Headers @adr:0044`
- **Transport is pinned to HTTPS and MIME sniffing is refused** — `@category:happy @severity:high @owasp:HTTP_Strict_Transport_Security @adr:0044`
- **Development relaxes only what the local tooling needs** — `@category:edge @severity:low @owasp:Content_Security_Policy @adr:0044`

## Where the authoritative control is proven

The BDD scenarios bind the policy CONTENT (the strict directives, no unsafe-inline).
That the browser then ENFORCES the policy, and that the app's own scripts still run
under it, is proven by `test/e2e/security-headers.spec.ts`: it loads `/` and
`/sign-in` in Chromium, Firefox, and WebKit against the production build, asserts
every header is present and strict, and fails on any CSP violation (a blocked
script or style). The pages are rendered per request (`await connection()`) so Next
can stamp the nonce onto its scripts; a prerendered shell could not.

## Security-coverage gate

A new `security-headers` surface was added to `scripts/security-coverage.config.json`
(matches the CSP/header code), requiring an `@owasp:Content_Security_Policy`
scenario, so any future change to the headers that ships without a covering scenario
fails CI.

## Notes / deferred (tracked, not dropped)

- The CSP violation **report endpoint** (requirements ADR-0044 item 7: reports to an
  in-app, rate-limited endpoint) is the next slice; the policy enforces without it.
- `style-src` is nonce-based with no `unsafe-inline`; this holds because there are no
  client components or inline `style=` attributes yet. A future Radix-heavy component
  that injects inline styles will need that policy point revisited.
