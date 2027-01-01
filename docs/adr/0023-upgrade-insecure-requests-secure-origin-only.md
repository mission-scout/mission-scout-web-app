# 0023 - Emit `upgrade-insecure-requests` only on a secure (HTTPS) origin

- Status: Accepted
- Date: 2027-01-01
- Deciders: Mission Scout owner (mdenner), this build session
- Relates to: repo ADR-0014 (browser security headers and the nonce CSP), repo ADR-0009
  (cross-browser e2e on three engines), repo ADR-0022 (the create-org screen, the first
  styled UI page run through the cross-browser a11y scan).
- Refines: repo ADR-0014, whose policy listed `upgrade-insecure-requests` unconditionally.

## Context and problem statement

ADR-0014's Content Security Policy ends with the `upgrade-insecure-requests` directive on
every response. That directive tells the browser to re-fetch any `http://` subresource over
`https://`. On a real HTTPS origin (production on Vercel) it is correct and desirable: it
catches mixed content.

The create-org screen (ADR-0022) is the first **styled** page taken through the cross-browser
accessibility scan (ADR-0009: Chromium, Firefox, WebKit). Its WebKit run failed the WCAG 2.2
`target-size` check: the Cancel link rendered at 17px tall. The cause was not the link. The
whole page was **unstyled in WebKit only**. Evidence (captured via a Playwright probe against a
fresh production build, `observed`): WebKit requested every `/_next/static/*` asset (the
stylesheet, the JS chunks, the fonts, the brand SVG) over `https://localhost:PORT` and each
failed with `SSL connect error`; the served origin is plain HTTP, so there is no TLS to connect
to. The stylesheet's `sheet.cssRules` read back as `blocked`. Chromium loaded the identical CSS
over HTTP and applied 86 rules.

The difference is `upgrade-insecure-requests`. Chromium and Firefox treat `localhost` as a
"potentially trustworthy" origin and skip the upgrade; **WebKit upgrades even localhost**, then
cannot connect because the dev/CI server is HTTP. So over HTTP the directive makes the page load
no CSS or JS in WebKit, which is both a broken render and a false-failing a11y gate. The app is
served over HTTP in exactly two places: local development (`next dev`) and CI end-to-end, which
runs the production build via `next start` over HTTP. Production is always HTTPS.

`upgrade-insecure-requests` has no security value on an HTTP origin anyway: the main document is
already insecure, so upgrading its subresources protects nothing. It is a secure-origin
directive.

## Decision drivers

- Keep the directive on the one origin where it matters (production HTTPS).
- Do not tell an HTTP origin to upgrade subresources it cannot serve over TLS, which breaks the
  page in WebKit and false-fails the cross-browser a11y gate (ADR-0009).
- Keep every other protection from ADR-0014 intact on every origin, secure or not.
- Keep the policy decision in the pure, testable owner (`src/domain/security/headers.ts`); the
  request-protocol inspection belongs in the proxy (dependency direction: domain stays
  framework-free).

## Considered options

1. **Emit `upgrade-insecure-requests` only when the request is HTTPS (chosen).** The pure policy
   module gains a `secure: boolean` option and appends the directive only when `secure` is true.
   The proxy derives `secure` from the request (`x-forwarded-proto: https`, as Vercel's edge
   sets, or a `https:` URL protocol). Production keeps the directive; HTTP dev/CI drops it and
   loads normally in all three engines. Smallest change; the directive stays exactly where it is
   meaningful.
2. **Serve the e2e over HTTPS with a self-signed cert and `ignoreHTTPSErrors` (rejected).** Would
   keep the directive unconditional, but it adds cert plumbing to the Playwright `webServer`, and
   `ignoreHTTPSErrors` papers over TLS failures in the very tests meant to prove the app loads
   cleanly. It also leaves the directive pointlessly present on local HTTP dev. More machinery,
   less faithful to how the app actually runs locally.
3. **Drop `upgrade-insecure-requests` entirely (rejected).** Simplest, but it removes a real
   mixed-content protection in production, where HTTPS is guaranteed and the directive is exactly
   right. That is a security regression to fix a test-environment artifact.

## Decision outcome

- `SecurityPolicyOptions` gains `secure: boolean`. `buildContentSecurityPolicy` appends
  `upgrade-insecure-requests` only when `secure` is true; every other directive is unchanged and
  unconditional.
- `src/proxy.ts` computes `secure = x-forwarded-proto === "https" || nextUrl.protocol ===
  "https:"` and passes it. Behind Vercel's edge the header carries the real client protocol; a
  direct TLS connection exposes it on the URL.
- No other header changes. HSTS, framing, referrer, and nosniff are untouched. (HSTS over HTTP is
  ignored by browsers per RFC 6797 and is left as-is to keep this change surgical.)

## Consequences

- Good: WebKit (and Safari) load the page correctly over HTTP, so the cross-browser a11y and
  security-header e2e runs exercise a real, styled page on all three engines instead of silently
  running against an unstyled one. The create-org a11y scan passes on WebKit.
- Good: production (HTTPS) is unchanged. It still upgrades any insecure subresource.
- Neutral: on an HTTP origin the CSP no longer carries `upgrade-insecure-requests`. This is
  correct. The directive has no effect on an insecure origin.
- Cost: one more request-derived input (`secure`) threaded from the proxy into the pure policy.
  Small, and it keeps the protocol inspection out of the domain layer.

## Confirmation

- Unit: `test/unit/security/headers.test.ts` asserts the directive is present when
  `secure: true` and absent when `secure: false`, and that every other protection is still
  present on the insecure origin (discriminating: flipping the gate fails these).
- BDD: two new `@security` scenarios in `features/security/headers.feature` ("A secure origin
  force-upgrades any insecure subresource request" and "An HTTP origin does not force-upgrade its
  subresources").
- E2e: the create-org and security-header scans on WebKit now load a fully styled page over HTTP
  and pass `target-size` (ADR-0009), which was the failing signal that surfaced this.
- Gate: the `security-headers` surface in `scripts/security-coverage.config.json` already fails
  CI if `src/domain/security/headers.ts` changes without a covering
  `@owasp:Content_Security_Policy` scenario; the two new scenarios satisfy it.
