# 0014 - Browser security headers and a strict nonce-based Content Security Policy

- Status: Accepted
- Date: 2027-01-01
- Deciders: Mission Scout owner (mdenner), this build session
- Implements (requirements): requirements ADR-0044 "Browser security headers and Content
  Security Policy (v1)" and requirements ADR-0043 "Stored content renders as plain text
  (output safety)"; the use case "Protect every screen with security headers and a strict
  content policy" (Phase 1a, security backbone).
- Relates to: repo ADR-0001 (Next 16 + Cache Components baseline), repo ADR-0002 (layered
  dependency rule), repo ADR-0004 (the backend-for-frontend session in the proxy), repo
  ADR-0009 (cross-browser e2e on three engines).

## Context and problem statement

Headers are the cross-cutting backstop that limits what a script injection, a framing attack,
or a referrer leak can do. Requirements ADR-0044 decides the policy: a Content Security Policy
in enforce mode from day one, strict and nonce-based (a fresh nonce per response, no inline
script, no `unsafe-inline` or `unsafe-eval`), `frame-ancestors 'none'` with `X-Frame-Options:
DENY`, `Referrer-Policy: no-referrer`, HSTS (short during rollout), and `nosniff` everywhere.
It pairs with ADR-0043, which keeps stored content rendering as plain text, removing the main
injection path; the headers are the second layer.

The realization has one real tension. Next.js injects a nonce only when a page is **dynamically
rendered** (it reads the nonce from the request's CSP header during server rendering); a
prerendered static shell ships framework scripts with no per-request nonce, which the strict
policy would then block. This repo runs with Cache Components on (repo ADR-0001), so pages
prerender a static shell by default, and the sign-in page was built to do exactly that. A naive
strict CSP would block the app's own scripts.

## Decision drivers

- Faithful to requirements ADR-0044: nonce-based, enforce mode, no `unsafe-inline`/`unsafe-eval`.
- The app's own scripts must still run under the enforced policy (proven, not assumed).
- The policy decisions belong in one pure, testable owner, not scattered in the proxy.
- Keep the working backend-for-frontend session refresh correct (repo ADR-0004).
- Prefer the smallest change that honors both ADR-0044 and the ADR-0001 baseline.

## Considered options (reconciling the nonce CSP with Cache Components)

1. **Force each page to render per request with `await connection()` + `export const instant =
   false`, keeping Cache Components (chosen).** `connection()` opts the route into per-request
   rendering so the nonce applies; `instant = false` exempts the blocking route from Cache
   Components' instant-navigation validation. This is the repo's own documented way to force
   dynamic rendering under Cache Components (repo ADR-0001). Requirements ADR-0044 already
   accepts that "per-request rendering gives up some static caching," so the trade-off is
   sanctioned. Cost: every page must opt in, a per-page constraint (see Consequences).
2. **Disable Cache Components globally (rejected).** Would make the nonce CSP work app-wide with
   no per-page opt-in, but it reverses the ADR-0001 baseline for the whole app to solve a
   security concern, and the app barely uses prerendering yet. Larger blast radius than the
   chosen option for no present benefit; revisit only if the per-page constraint proves costly.
3. **Experimental hash-based CSP (SRI), keeping prerendering (rejected).** Keeps static shells
   and a strict CSP, but it is **not nonce-based**, so it contradicts requirements ADR-0044's
   explicit decision, and it is experimental in Next.js. Reconsider only if ADR-0044 is amended.

## Considered options (inline styles)

1. **`style-src 'self' 'nonce-{n}'`, no `unsafe-inline` (chosen).** Faithful to ADR-0044, whose
   confirmation test is "no `unsafe-inline`." It holds today because there are no client
   components or inline `style=` attributes; Next's own injected styles carry the nonce. Proven
   by the e2e, which fails on any blocked style.
2. **`style-src 'self' 'unsafe-inline'` (rejected for now).** The pragmatic default for
   Radix-heavy UIs, but it violates ADR-0044's confirmation and weakens the policy before any
   inline style exists. Deferred to the first component that genuinely needs it, as an explicit,
   reviewed change.

## Decision outcome

- **Pure policy module** `src/domain/security/headers.ts` owns the CSP and the static header
  values as data, given a nonce. The proxy (`src/proxy.ts`) mints the nonce, threads it into the
  request (so Next stamps it onto its scripts) and onto the response (so the browser enforces
  it), and applies the static headers. The nonce is threaded through `updateSession` via a
  generic `extraRequestHeaders` parameter, so the Supabase cookie refresh stays intact and
  session knows nothing about CSP.
- **The policy:** `default-src 'self'`; `script-src 'self' 'nonce-{n}' 'strict-dynamic'`;
  `style-src 'self' 'nonce-{n}'`; `connect-src 'self'` (the browser never calls Supabase
  directly — the session is a same-origin server backend-for-frontend); `object-src 'none'`;
  `base-uri 'self'`; `form-action 'self'`; `frame-ancestors 'none'`; `img-src 'self' blob:
  data:`; `font-src 'self'`; `upgrade-insecure-requests`. Development only adds `'unsafe-eval'`
  and inline styles for React's error overlay and fast refresh; production never does.
- **Static headers** on every response: `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`,
  `X-Content-Type-Options: nosniff`, and HSTS at a short rollout `max-age` (one day), to be
  raised to two years once HTTPS is proven healthy (ADR-0044 decision 4).
- **Prefetch** requests get the static headers and session refresh but **not** the nonce CSP, so
  a prefetched payload cannot bake in a nonce that the later navigation's policy would reject.
- Both existing pages set `export const instant = false` and `await connection()`.

## Consequences

- Good: a strong second layer behind plain-text rendering; an injected script without the nonce
  cannot run; framing, referrer, and transport leaks are closed. Proven on Chromium, Firefox,
  and WebKit by `test/e2e/security-headers.spec.ts`.
- Cost: **every page must be a blocking per-request route** (`instant = false` + `connection()`)
  for the nonce to apply; a new page that forgets this ships a static shell whose scripts the
  policy blocks at runtime, while `next build`, `tsc`, lint, and the architecture gate all stay
  green. This is enforced mechanically by `scripts/check-csp-dynamic-pages.mjs` (a blocking CI
  gate with its own discrimination test), so a forgotten opt-in fails the build rather than
  breaking silently in production.
- Cost: per-request rendering gives up static caching (accepted by requirements ADR-0044).
- Cost: `style-src` forbids inline styles; the first Radix-heavy component that injects inline
  `style=` attributes will need that policy point revisited (its own reviewed change).
- Deferred, tracked not dropped: the CSP **violation-report endpoint** (requirements ADR-0044
  decision 7: an in-app, rate-limited endpoint) is the next slice; the policy enforces without
  it. The HSTS `max-age` is deliberately short until HTTPS is proven healthy.

## Confirmation

- Unit: `test/unit/security/headers.test.ts` asserts the production policy is strict and carries
  no `unsafe-inline`/`unsafe-eval`, the nonce is embedded, framing is denied, and every static
  header is present (100% coverage of the module).
- BDD: six `@security` scenarios in `features/security/headers.feature` bind the policy decisions.
- E2e: `test/e2e/security-headers.spec.ts` loads `/` and `/sign-in` on three engines against the
  production build, asserts every header is present and strict, and fails on any CSP violation,
  proving the app's own scripts run under the enforced policy.
- Gate: a new `security-headers` surface in `scripts/security-coverage.config.json` fails CI if
  the header code ever changes without a covering `@owasp:Content_Security_Policy` scenario.
- Gate: `scripts/check-csp-dynamic-pages.mjs` fails CI if any `src/app/**/page.tsx` omits the
  `export const instant = false` blocking-route marker the nonce CSP depends on.
