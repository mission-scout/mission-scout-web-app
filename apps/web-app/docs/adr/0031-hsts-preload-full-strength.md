# 0031 - Raise HSTS to full preload strength (two years, includeSubDomains, preload)

- Status: Accepted
- Date: 2027-01-01
- Deciders: Mission Scout owner (mdenner), this build session
- Relates to: repo ADR-0014 (browser security headers and the nonce CSP), repo ADR-0023
  (`upgrade-insecure-requests` only on a secure origin), requirements ADR-0044 decision 4
  (HSTS rollout).
- Refines: repo ADR-0014 / requirements ADR-0044, whose HSTS started at a short rollout
  max-age (one day, `includeSubDomains`, no `preload`).

## Context and problem statement

The app is served only over HTTPS in production (Vercel provisions and auto-renews TLS for every
domain, and every `http://` request is 308-redirected to `https://` at the edge; `observed`
2027-01-01). HSTS tells the browser to refuse HTTP for the origin for `max-age` seconds without
even attempting a request, which closes the first-visit-over-HTTP and SSL-stripping window that
the edge redirect alone leaves open.

requirements ADR-0044 decision 4 deliberately shipped HSTS at a **short** `max-age` (86400, one
day) during rollout, with `includeSubDomains`, so that if HTTPS turned out to be unhealthy on any
host the commitment would expire within a day. HTTPS has since been healthy across the apex,
`www`, and `app` hosts (four valid auto-renewing certificates; `observed` via `vercel certs ls`).
The owner has decided to move to the strongest, list-backed form: eligibility for the browser
**HSTS preload list**, which hard-codes the HTTPS-only policy into the browsers themselves so even
the very first visit is never sent over HTTP.

The preload list has fixed admission rules (hstspreload.org, per RFC 6797 + the Chromium list
policy): the header must serve `max-age` >= 31536000 (one year), include `includeSubDomains`, and
include the `preload` token, on the base domain over HTTPS. This is a near-permanent, hard-to-
reverse commitment: every current and future `*.missionscout.org` subdomain must serve valid
HTTPS, and removal from the list is slow (a separate removal request plus browser-release lag).

## Decision drivers

- Close the first-visit/SSL-strip gap that the edge HTTP→HTTPS redirect cannot (the redirect
  itself travels over HTTP on visit one).
- Meet the OWASP HTTP Strict Transport Security cheat sheet's recommended posture
  (max-age >= one year, `includeSubDomains`, `preload`) rather than the rollout minimum.
- Keep the policy in the pure, framework-free owner (`src/domain/security/headers.ts`); do not
  leak transport concerns into the domain beyond a plain number (dependency direction).
- Make a future rollback safe-by-construction: a shorter max-age must never keep advertising
  `preload` eligibility it no longer meets.

## Considered options

1. **Emit the full preload header, with `preload` gated on the max-age meeting the one-year floor
   (chosen).** The default max-age becomes 63072000 (two years). A `preload` token is appended
   only when `hstsMaxAgeSeconds >= HSTS_PRELOAD_MIN_MAX_AGE_SECONDS` (31536000). Production serves
   `max-age=63072000; includeSubDomains; preload`. The gate means a deliberate rollback to a
   shorter max-age drops `preload` automatically instead of shipping an invalid/over-claiming
   header. Smallest change; correct-by-construction; keeps the rollout parameter usable.
2. **Hard-code `max-age=63072000; includeSubDomains; preload` with no floor check (rejected).**
   One line simpler, but a later rollback that lowers only the max-age would leave a header that
   claims preload eligibility below the list minimum — a misconfiguration the type system would
   not catch. The small guard in option 1 removes that footgun for negligible cost.
3. **Raise max-age to two years but do not add `preload` or submit to the list (rejected).**
   Stronger than the rollout value and fully reversible, but it stops short of what the owner
   asked for and leaves the first-ever-visit gap that only the preload list closes.

## Decision outcome

- `src/domain/security/headers.ts`: `HSTS_ROLLOUT_MAX_AGE_SECONDS` (86400) is replaced by
  `HSTS_MAX_AGE_SECONDS` (63072000) and a new `HSTS_PRELOAD_MIN_MAX_AGE_SECONDS` (31536000).
  `staticSecurityHeaders` defaults to the two-year max-age and appends `; preload` only when the
  effective max-age meets the floor. No other header changes.
- The production response now carries `Strict-Transport-Security: max-age=63072000;
  includeSubDomains; preload`.
- Submission of the apex `missionscout.org` to <https://hstspreload.org> is a **manual operator
  step** the owner performs after this deploys (the list scanner must first see the qualifying
  header live). That step is outside this code change and outside CI.

## Consequences

- Good: after preload admission, browsers refuse HTTP for `missionscout.org` and every subdomain
  on the very first visit, closing the SSL-strip / first-visit gap the edge redirect cannot.
- Good: matches the OWASP-recommended HSTS posture; strengthens the NIST SC-8 transmission-
  confidentiality control from "redirect-enforced" to "browser-enforced".
- Cost / risk (the load-bearing one): this is **hard to reverse**. Every current and future
  `*.missionscout.org` subdomain must serve valid HTTPS indefinitely, or it becomes unreachable in
  browsers that have the preload entry. A subdomain served over plain HTTP (an internal tool, a
  staging host on a bare subdomain) will break. Removal from the preload list is slow.
- Neutral: HSTS over HTTP is ignored by browsers (RFC 6797), so local dev and the CI e2e (served
  over HTTP via `next start`) are unaffected in behavior; the header is still emitted and asserted
  there.

## Confirmation

- Unit: `test/unit/security/headers.test.ts` asserts the default header is
  `max-age=63072000; includeSubDomains; preload`, that the floor value (31536000) still gets
  `preload`, and that a below-floor max-age (86400) does **not** carry `preload` (discriminating:
  removing the floor gate fails the rollback test; hard-coding `preload` fails it too).
- BDD: the `@security @owasp:HTTP_Strict_Transport_Security` scenario in
  `features/security/headers.feature` now asserts preload strength via the step "strict transport
  security is sent at preload strength".
- E2e: `test/e2e/security-headers.spec.ts` asserts the live response carries
  `max-age=63072000`, `includeSubDomains`, and `preload` across Chromium, Firefox, and WebKit.
- Gate: the `security-headers` surface in `scripts/security-coverage.config.json` fails CI if
  `src/domain/security/headers.ts` changes without a covering `@owasp` security scenario; the
  updated scenario satisfies it.
- Operator step (outside CI, `not-assessed` until done): submit `missionscout.org` at
  <https://hstspreload.org> once the header is live in production.
