# 0004 - Authentication and session architecture (UC21 sign-in)

- Status: Accepted
- Date: 2026-12-30
- Deciders: Mission Scout owner (mdenner), this build session
- Relates to: requirements ADR-0041 (authentication/session/BFF/CSRF), ADR-0048
  (session lifetime), ADR-0042 (flat roles), ADR-0009 (tenancy, later slice),
  ADR-0057 (hosted Redis for app rate limits, later); code ADR-0002 (layers),
  ADR-0003 (tests); owasp-secure-coding-bdd (Session Management, CSRF, OAuth2,
  Authorization, Email Validation cheat sheets).

## Context and problem statement

UC21 requires every user to "sign in securely and reach only what their role
permits." The product decisions are already fixed by requirements ADR-0041/0048/0042:
Google-only sign-in through Supabase Auth (OIDC), no app passwords and no MFA in
v1, a server-held session surfaced only as a hardened cookie, CSRF defence on every
state-changing request, a flat role model, invite-gated activation, and a 60-minute
idle / 24-hour absolute session cap. The open question is the *code* architecture
that realizes this in a Next.js app on Vercel with Supabase as the identity and data
provider, without leaking provider credentials to the browser and without scattering
security decisions across route handlers where they cannot be reused or tested.

## Decision drivers

- The browser must never hold a Supabase token or call the Supabase API directly
  (requirements ADR-0041 decisions 14/66): keys and authorization stay server-side.
- Security decisions (session validity, CSRF, role checks, identity linking, invite
  matching, redirect safety) must be pure and unit-testable in isolation, not tangled
  with HTTP/cookie plumbing (code ADR-0002 dependency rule).
- The identity provider (Supabase) must sit behind a boundary we can fake in tests,
  because the live Google round-trip cannot run in CI.
- Every control must ship an executable `@security` scenario (owasp-secure-coding-bdd).

## Considered options

1. **Backend-for-frontend (BFF) with a server-held session cookie, Supabase behind a
   port.** The browser only ever holds an opaque `__Host-` session cookie; the Next
   server performs all Supabase calls; pure domain rules own every security decision;
   a `AuthGateway` port abstracts Supabase so tests use a fake.
2. **Client-side Supabase session** (the Supabase JS default): the browser holds the
   access/refresh tokens and calls Supabase directly with RLS as the only guard.
   Rejected: it ships tokens to the browser (XSS-exfiltratable), exposes the data API
   to the client, and violates requirements ADR-0041 decisions 14/30/66.
3. **Custom/roll-your-own auth** (own OIDC client, own password or token store).
   Rejected: re-implements what Supabase Auth provides, widens the attack surface
   (token handling, hashing), and contradicts the requirements decision to delegate
   sign-in to Google via Supabase.

## Decision outcome

**Chosen: option 1 (BFF, server-held session, Supabase behind a port).**

Realization, by layer (code ADR-0002):

- **`src/domain/auth` (this slice):** the pure security policy, each rule its own
  module returning a `Result`:
  - `session.ts` - idle (60 min) and absolute (24 h) expiry, decided from the
    session's own timestamps; fails closed on a malformed/forged clock (ADR-0048).
  - `csrf.ts` - `Sec-Fetch-Site` primary signal with an exact `Origin` fallback for
    requests that omit it; fails closed on a missing/`null` origin; safe methods pass
    (ADR-0041 dec. 6/11/12).
  - `authorization.ts` - the flat model: only membership-management capabilities
    (`invite-member`, `remove-member`, `set-member-role`) require admin; everything
    else is allowed to any member (ADR-0042).
  - `identity.ts` - validates the OIDC claims Supabase asserts (issuer, audience,
    expiry, verified email) and links the account by `issuer|subject`, never email
    alone (ADR-0041 dec. 19/28/73).
  - `invitation.ts` - a verified email activates membership only against a *pending*
    invitation for that address (ADR-0041 dec. 19).
  - `redirect.ts` - reduces a post-sign-in destination to a safe local path
    (open-redirect defence).
- **`src/application/auth` (next slice):** an `AuthService` use-case plus the
  `AuthGateway` **port** (interface) it depends on - start the OIDC flow, exchange the
  callback code for a session, read the current user. Depends on domain only.
- **`src/infrastructure/auth` (next slice):** the Supabase adapter implementing
  `AuthGateway` with `@supabase/ssr`, reading cookies via `next/headers`; wired from
  environment variables. Thin I/O, covered by integration tests (Supabase local), not
  unit coverage.
- **`src/app` (next slice):** the sign-in page (Google-only, cloned from the Figma
  frame), the `/auth/callback` and `/auth/signout` route handlers (the composition
  root that constructs the adapter), the CSRF middleware calling `evaluateCsrf`, and
  the cookie writer (`__Host-` prefix, HttpOnly, Secure, SameSite=Lax).

Credentials are placed only in Vercel env + GitHub Actions secrets by the owner; no
Supabase key is ever committed or shipped to the browser.

## Consequences

- Good: every security decision is a pure function, unit-tested to 100% and bound to
  an executable `@security` scenario at the lowest layer that proves it.
- Good: the browser holds only an opaque cookie; a stolen cookie is HttpOnly and
  capped at 24 h; no Supabase key reaches the client.
- Good: the Supabase boundary is a port, so the service layer is testable without the
  live provider; the real Google round-trip is verified in staging.
- Cost: more layers and a composition root than calling Supabase from the browser; the
  live OIDC path cannot be proven in CI (stated limit, verified manually in staging).
- Cost: delivered across slices (domain now; routes/page/adapter next; DB/RLS after),
  so the end-to-end flow is not demonstrable until the route slice lands.

## Pattern-decision record

- **Forces:** an external identity/data provider whose credentials must stay
  server-side and whose live calls cannot run in CI; security policy that must be
  reused and tested apart from HTTP.
- **Decision:** Ports & Adapters (hexagonal) for the Supabase boundary - a domain/
  application-owned `AuthGateway` port, a Supabase adapter in infrastructure - plus
  pure policy functions returning `Result` (railway-oriented) for every decision.
- **Failure/rot prevented:** security logic trapped in route handlers that can only
  run behind a real request, which agents then copy and fork; and provider lock-in in
  the core.
- **Security trade-off:** closes the biggest one (no provider key or token in the
  browser). Adds none; the port does not widen the attack surface.
- **Operational cost:** one indirection (port → adapter) and a composition root per
  entrypoint; modest.
- **Simpler alternative rejected:** calling Supabase directly from routes/browser -
  rejected on the driver "browser never holds a token / calls Supabase."
- **Verify correct application:** `check-architecture` forbids inner layers importing
  the framework or `@/infrastructure`; the `@security` scenarios bind each rule.

## Security-decision record (OWASP threat-model step 4)

- **Surface (this slice):** the pure decisions of sign-in - session validity, CSRF
  judgement, role authorization, OIDC claim validation, invite matching, redirect
  safety. (The HTTP/cookie/Supabase surface is the next slice.)
- **Cheat sheets applied:** Session Management, Cross-Site Request Forgery Prevention,
  Authorization, OAuth2, Email Validation and Verification, Unvalidated Redirects and
  Forwards (OWASP Cheat Sheet Series, retrieved 2026-10-11).
- **Threats and ranking:** stolen/replayed session (high) → server-side idle+absolute
  expiry, fail-closed on tamper; cross-site forged state change (critical) →
  Sec-Fetch-Site + exact-origin, fail-closed; privilege escalation by a member
  (critical) → server-side flat-role check; account takeover via email reassignment
  or mix-up (critical) → link by issuer+subject, issuer/audience/expiry/verified-email
  checks; invitation abuse (high) → pending-invite match on a verified email;
  open redirect of a fresh session (high) → local-path-only redirect.
- **Countermeasures:** each is *mitigated* by the corresponding domain rule above;
  none accepted or transferred this slice.
- **Scenarios added:** 23 `@security` scenarios in `features/auth/sign-in.feature`,
  all executed strict and reconciled by `check-bdd-executed`.
- **Real guarantee vs test:** the scenarios prove one attack each is blocked; the
  structural guarantees are the pure, exhaustively branch-tested decision functions
  (100% coverage) and, in the next slice, the HttpOnly `__Host-` cookie and the
  server-side mediation that keep the provider token off the client.

## Confirmation

- `npm run check:architecture`, `npm run test:coverage` (strict 100% over
  `src/domain`), `npm run check:bdd`, and `npm run test:bdd:verify` all run in CI
  (`.github/workflows/ci.yml`) and block merge.
- The 23 `@security` scenarios execute strict (`npm run test:bdd`) and are reconciled
  by `check-bdd-executed`; the mutation gate (`npm run check:gates`) keeps the gates
  honest.
- Deferred and tracked (not dropped): the route/cookie/adapter slice and its
  integration tests (Supabase local), the "no password / no MFA / no email-change
  endpoint" removal scenarios proven at the HTTP layer, and the live Google
  round-trip verified in staging.
