# 0034 - Complete the OWASP response-header baseline and gate NEXT_PUBLIC secret leaks

- Status: Accepted
- Date: 2027-01-02
- Deciders: Mission Scout owner (mdenner), this build session
- Relates to: repo ADR-0031 (HSTS preload), repo ADR-0023 (`upgrade-insecure-requests`),
  requirements ADR-0044 (browser security headers and the nonce CSP). Numbers 0032 and 0033
  are reserved by concurrent branches (AEO fix; info-site headers), so this takes 0034.
- Prompted by: an audit of both Vercel projects against the howtoharden.com Vercel hardening
  guide (sections 5.1 Security Response Headers and 6.4 Block NEXT_PUBLIC Secret Leaks),
  retrieved 2027-01-02.

## Context and problem statement

The app already serves a strict nonce-based CSP plus `X-Frame-Options`, `Referrer-Policy`,
`X-Content-Type-Options`, and HSTS at preload strength (`src/domain/security/headers.ts`;
ADR-0044, ADR-0031). Auditing that module against the OWASP HTTP Headers cheat sheet and the
howtoharden guide surfaced two gaps:

1. **Two recommended response headers are absent.** There is no `Permissions-Policy` (so the
   browser does not pre-emptively deny powerful features the app never uses: camera, microphone,
   geolocation) and no `X-XSS-Protection` header. The OWASP HTTP Headers cheat sheet recommends
   setting `X-XSS-Protection: 0` **to disable** the legacy browser XSS auditor, because that
   auditor is unmaintained and has itself introduced information-leak and false-positive bugs; the
   nonce CSP is the real XSS defense. `0` is counterintuitive (it looks like "protection off"),
   which is exactly why it needs a recorded decision.

2. **Nothing stops a secret-shaped `NEXT_PUBLIC_` variable.** Next.js inlines every
   `NEXT_PUBLIC_*` env var into the client bundle at build time. A variable named like a secret
   (`NEXT_PUBLIC_..._SECRET`, `..._API_KEY`, `..._SERVICE_ROLE`) would ship to every visitor. The
   two current such vars are safe (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`;
   `observed`), but nothing prevents a future leak.

## Decision drivers

- Match the OWASP HTTP Headers posture and the howtoharden 5.1/6.4 checklist without weakening the
  existing CSP-first design.
- Keep the header policy in the pure, framework-free owner (`headers.ts`); transport/browser
  concerns stay data, not logic (dependency direction).
- Make the `NEXT_PUBLIC_` rule a build-time gate that is provably able to detect, and that can
  never itself leak a value.

## Considered options

1. **Add both headers to `staticSecurityHeaders`, and add a name-only `NEXT_PUBLIC_` CI gate
   (chosen).** `Permissions-Policy: camera=(), microphone=(), geolocation=(), interest-cohort=()`
   denies the sensor features the app never requests; `X-XSS-Protection: 0` disables the legacy
   auditor per OWASP. A new `scripts/check-next-public-secrets.mjs` scans `src/` and any committed
   `.env*` file for `NEXT_PUBLIC_` identifiers whose name matches a secret-shaped token, reports
   **names only**, and fails closed. Smallest change; headers stay in their pure owner; the gate
   cannot leak a value because it never reads one.
2. **Add the headers but scan `NEXT_PUBLIC_` values for secret-like entropy (rejected).** Catches a
   secret hiding under an innocuous name, but to do so the check must read values, so the check and
   its logs become a new place a secret can leak. The name heuristic fails safe without that risk;
   entropy scanning can be added later if a leak ever slips the name rule.
3. **Document the headers as "recommended" and skip the `NEXT_PUBLIC_` gate (rejected).** Zero
   code, but advice that is not enforced rots, and the client-bundle leak is exactly the failure a
   gate should make impossible, not a note.

## Decision outcome

- `src/domain/security/headers.ts`: `staticSecurityHeaders` now also returns
  `Permissions-Policy: camera=(), microphone=(), geolocation=(), interest-cohort=()` and
  `X-XSS-Protection: 0`. No other header changes; the CSP and HSTS are untouched.
- `scripts/check-next-public-secrets.mjs` (new): name-only `NEXT_PUBLIC_` secret-leak gate, fails
  closed, wired into CI as `next-public-secrets` and into the discrimination gate.
- `scripts/security-coverage.config.json`: the `security-headers` surface now also triggers on
  `permissions-policy` and `x-xss-protection`, so a future edit to either still requires a covering
  `@security` scenario.

## Consequences

- Good: the response-header set now matches the OWASP HTTP Headers cheat sheet and the howtoharden
  5.1 checklist; powerful-feature access is denied by default; the legacy XSS auditor (a known
  footgun) is explicitly off with the CSP as the real defense.
- Good: a secret-shaped `NEXT_PUBLIC_` name can no longer reach the client bundle unnoticed; the
  build fails first, and the gate reports names only so it cannot itself leak a value.
- Cost / limit: the `NEXT_PUBLIC_` gate is a **name heuristic** (`reported` by the howtoharden
  guide as such), not proof. It fails safe (it flags a suspicious name; it does not read values so
  it cannot catch a secret hidden under an innocuous public name). A genuinely-public variable that
  must carry a flagged token (rare) is handled by amending the token list in a future ADR, never a
  silent edit.
- Neutral: `Permissions-Policy` directives the browser does not recognise (e.g. `interest-cohort`
  on newer engines) are ignored, not rejected, so the header is safe across engines.

## Confirmation

- Unit: `test/unit/security/headers.test.ts` asserts the exact `Permissions-Policy` value and that
  `X-XSS-Protection` is `"0"` and never contains `"1"` (discriminating: reverting the header, or
  setting `1; mode=block`, fails the test).
- BDD: the new `@security @owasp:HTTP_Headers` scenario "Powerful device features are denied and
  the legacy XSS auditor is off" in `features/security/headers.feature` binds both headers.
- E2e: `test/e2e/security-headers.spec.ts` asserts the live response carries the exact
  `permissions-policy` and `x-xss-protection: 0` across Chromium, Firefox, and WebKit.
- Gate: `scripts/check-next-public-secrets.mjs` is proven by its discrimination test
  `test/unit/check-next-public-secrets.test.ts` (no-op'ing the gate turns its FAIL cases green),
  runs in CI as `next-public-secrets`, and is registered in `verify-check-discrimination.mjs`.
