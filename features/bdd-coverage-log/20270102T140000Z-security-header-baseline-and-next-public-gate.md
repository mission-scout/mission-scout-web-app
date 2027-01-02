---
date: 2027-01-02
change: feat/security-headers-complete (complete OWASP response-header baseline + NEXT_PUBLIC secret-leak gate)
event: added
gate: check-gherkin-valid OK; check-bdd-tags OK; gen-bdd-index --check OK; check-bdd-coverage OK; check-security-coverage OK (security-headers surface); check:next-public OK; check:gates (discrimination) OK; check:adr OK; test:unit 100% OK; test:bdd passed; check-bdd-executed OK
---

# Complete the response-header baseline and gate NEXT_PUBLIC secret leaks

Closes two gaps found auditing both Vercel projects against the howtoharden.com
Vercel guide (5.1 Security Response Headers, 6.4 Block NEXT_PUBLIC Secret Leaks).
See repo ADR-0034. The header policy decision stays in the pure domain module
`src/domain/security/headers.ts`; the NEXT_PUBLIC rule is a build-time CI gate.

## Scenario added (1, `@security @quality:security @usecase:security-headers`)

- **Powerful device features are denied and the legacy XSS auditor is off**:
  `@category:boundary @severity:medium @owasp:HTTP_Headers @adr:0034`. Binds two new
  response headers to the pure policy module: `Permissions-Policy` denies camera,
  microphone, geolocation, and interest cohorts (features the app never uses), and
  `X-XSS-Protection: 0` disables the legacy browser XSS auditor in favour of the
  nonce CSP (OWASP HTTP Headers cheat sheet: the value must be `0`, never
  `1; mode=block`).

## Where the authoritative controls are proven

- Headers: the BDD scenario binds the exact policy values via the pure module. That
  the browser receives both headers on a real response across engines is proven by
  `test/e2e/security-headers.spec.ts` (asserts the exact `permissions-policy` and
  `x-xss-protection: 0` on `/` and `/sign-in` in Chromium, Firefox, WebKit).
  Discrimination is in `test/unit/security/headers.test.ts` (X-XSS-Protection must be
  `"0"` and must not contain `"1"`).
- NEXT_PUBLIC gate: `scripts/check-next-public-secrets.mjs` fails the build on a
  secret-shaped `NEXT_PUBLIC_` name in `src/` or any committed `.env*`. It is proven
  by its discrimination test `test/unit/check-next-public-secrets.test.ts` (no-op'ing
  the gate turns its FAIL cases green, caught by `check:gates`), runs in CI as
  `next-public-secrets`, and reports names only so it can never leak a value.

## Notes / limits (tracked, not dropped)

- The NEXT_PUBLIC gate is a name heuristic (so `reported` by the howtoharden guide),
  not proof: it fails safe (flags a suspicious name) but does not read values, so a
  secret hidden under an innocuous public name is `not-assessed` by it. Amending the
  token list is a future ADR, never a silent edit (ADR-0034, Consequences).
- The same headers still need duplicating onto the info-site project (served at the
  apex/`www`); that is deferred to the `apps/site` → `apps/info-website` rename and
  reserved ADR-0033, not part of this change.
