// Domain layer: pure, framework-free (enforced by scripts/check-architecture.mjs).
//
// Browser security headers and the Content Security Policy (requirements ADR-0044;
// OWASP HTTP Headers, Content Security Policy, Clickjacking Defense, and HTTP
// Strict Transport Security cheat sheets, retrieved 2026-10-11). Pairs with
// ADR-0043 (stored content renders as plain text), which removes the main
// injection path; these headers are the second layer that limits what a script
// injection, a framing attack, or a referrer leak can do.
//
// This module owns the POLICY as pure data: given a per-request nonce it returns
// the exact header values. It touches no framework, request, or response object,
// so the policy is unit-testable on its own. The proxy (outer layer) generates
// the nonce and applies these values to the real response.

/** The HSTS max-age: two years, in seconds, at full preload strength (requirements
 *  ADR-0044 decision 4; repo ADR-0031). The browser preload list requires at least
 *  one year plus `includeSubDomains` plus the `preload` token; two years is the
 *  OWASP HTTP Strict Transport Security cheat sheet's recommended value. */
export const HSTS_MAX_AGE_SECONDS = 63_072_000;

/** The minimum max-age the HSTS preload list accepts: one year, in seconds. The
 *  `preload` token is advertised only when the max-age actually meets this floor,
 *  so a deliberate rollback to a shorter max-age can never leave a header claiming
 *  preload eligibility it does not satisfy (repo ADR-0031; OWASP HSTS cheat sheet). */
export const HSTS_PRELOAD_MIN_MAX_AGE_SECONDS = 31_536_000;

/** Options that change the policy between environments. */
export interface SecurityPolicyOptions {
  /** True in local development only. Production is always strict. */
  readonly dev: boolean;
  /** True when the request is served over HTTPS. `upgrade-insecure-requests` is a
   *  secure-origin directive: on an HTTPS page it catches mixed content, but on a
   *  plain-HTTP origin (local dev, CI end-to-end over `next start`) it tells the
   *  browser to fetch every subresource over HTTPS — which on a non-TLS origin just
   *  fails to connect, leaving the page unstyled. WebKit applies it even to
   *  localhost (Chromium and Firefox treat localhost as already-secure and skip it),
   *  so emitting it over HTTP breaks the page in Safari/WebKit specifically. It is
   *  emitted only when the origin is actually HTTPS. Production is always HTTPS, so
   *  production always gets it. See repo ADR-0023. */
  readonly secure: boolean;
}

/**
 * The Content Security Policy for one response, strict and nonce-based
 * (requirements ADR-0044 decision 1): a fresh nonce per response, no inline
 * script, and no `unsafe-inline` or `unsafe-eval` in production. `strict-dynamic`
 * makes the nonced bootstrap the single root of script trust, so a host allowlist
 * cannot be abused and an injected tag without the nonce cannot run. The browser
 * never calls an outside origin directly (the session is a same-origin server
 * backend-for-frontend), so `connect-src` is `'self'` and no vendor is allowlisted.
 *
 * In development only, React uses `eval` for error overlays and injects inline
 * styles for fast refresh, so `unsafe-eval` and inline styles are permitted there
 * (never in production). See the Next.js CSP guide.
 */
export function buildContentSecurityPolicy(
  nonce: string,
  { dev, secure }: SecurityPolicyOptions,
): string {
  const scriptSrc = dev
    ? `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' 'unsafe-eval'`
    : `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`;
  const styleSrc = dev
    ? `style-src 'self' 'unsafe-inline'`
    : `style-src 'self' 'nonce-${nonce}'`;

  const directives = [
    `default-src 'self'`,
    scriptSrc,
    styleSrc,
    `img-src 'self' blob: data:`,
    `font-src 'self'`,
    `connect-src 'self'`,
    `object-src 'none'`,
    `base-uri 'self'`,
    `form-action 'self'`,
    `frame-ancestors 'none'`,
  ];
  // Secure-origin only: on HTTP it makes every subresource fail to load (see the
  // SecurityPolicyOptions.secure note and ADR-0023).
  if (secure) {
    directives.push(`upgrade-insecure-requests`);
  }
  return directives.join("; ");
}

/**
 * The security response headers that do NOT depend on the nonce (requirements
 * ADR-0044 decisions 2 to 4). Applied to every response, prefetches included:
 * - Framing denied (`X-Frame-Options: DENY`), the old-browser partner to the
 *   CSP `frame-ancestors 'none'` above; no feature embeds the app.
 * - `Referrer-Policy: no-referrer`, because lead and organization ids may sit in
 *   page addresses and an outside site must learn nothing about where a visit
 *   came from.
 * - HSTS at full preload strength (two years, `includeSubDomains`, `preload`);
 *   repo ADR-0031.
 * - `X-Content-Type-Options: nosniff` everywhere.
 * - `Permissions-Policy` denies camera, microphone, geolocation, and interest
 *   cohorts: the app requests none of these, so the browser refuses any script
 *   that tries to reach them (repo ADR-0034; OWASP HTTP Headers cheat sheet).
 * - `X-XSS-Protection: 0` deliberately DISABLES the legacy browser XSS auditor.
 *   The nonce-based CSP above is the real cross-site-scripting defense; the legacy
 *   auditor is unmaintained and has itself introduced information-leak and
 *   false-positive bugs, so OWASP recommends the value `0`, never `1; mode=block`
 *   (repo ADR-0034; OWASP HTTP Headers cheat sheet).
 */
export function staticSecurityHeaders(
  { hstsMaxAgeSeconds }: { hstsMaxAgeSeconds: number } = {
    hstsMaxAgeSeconds: HSTS_MAX_AGE_SECONDS,
  },
): Record<string, string> {
  // `preload` is advertised only when the max-age meets the preload-list floor, so
  // lowering the max-age (a rollback) can never leave a non-qualifying header still
  // claiming preload eligibility (repo ADR-0031).
  const preload =
    hstsMaxAgeSeconds >= HSTS_PRELOAD_MIN_MAX_AGE_SECONDS ? "; preload" : "";
  return {
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), interest-cohort=()",
    // 0 disables the legacy XSS auditor in favour of the CSP above (OWASP HTTP
    // Headers cheat sheet; repo ADR-0034). Never "1; mode=block".
    "X-XSS-Protection": "0",
    "Strict-Transport-Security": `max-age=${hstsMaxAgeSeconds}; includeSubDomains${preload}`,
  };
}
