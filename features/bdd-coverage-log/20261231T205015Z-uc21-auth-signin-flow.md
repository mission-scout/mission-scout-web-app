---
date: 2026-12-31
change: feat/auth-signin-flow (UC21 sign-in, OAuth flow slice)
event: added
gate: check-gherkin-valid OK; check-bdd-tags OK (30 scenarios); gen-bdd-index --check OK; check-bdd-coverage OK; test:bdd 30/30 passed; check-bdd-executed OK (30/30)
---

# UC21: Sign in securely and reach only what the role permits (OAuth flow slice)

Second slice of UC21. It adds the Supabase-brokered Google OIDC flow on top of the
domain rules from the first slice: the application `AuthGateway` port and
`AuthService`, the brokered-identity policy (`verifyBrokeredIdentity`), the Supabase
adapter, the middleware (CSRF + session refresh), and the `/auth/signin`,
`/auth/callback`, and `/auth/signout` route handlers. The new `@security` scenarios
bind the one new security DECISION that is a pure, executable rule: how an identity
Supabase brokered is re-checked by our own policy (ADR-0005).

## Scenarios added (4, all `@security @quality:security @usecase:auth-brokered`)

Brokered identity verification — bound to `verifyBrokeredIdentity` (application
layer), run at the lowest layer that proves it:
- **A Supabase-brokered verified identity is accepted and linked by issuer and subject** — `@category:happy @severity:critical @adr:0005`
- **A brokered identity whose email is not provider-verified is refused** — `@category:negative @severity:critical @adr:0005`
- **A brokered identity from an unexpected issuer is refused as a mix-up defence** — `@category:adverse @severity:critical @adr:0005`
- **A brokered identity missing its subject fails closed** — `@category:boundary @severity:high @adr:0005`

## Why only four behavioral scenarios here

ADR-0005 records the composition: Supabase, as the OIDC relying party, verifies the
ID token's signature, audience, issuer, and expiry during the code exchange and does
not re-expose the raw `aud`/`exp`. So the raw-claims rule (`validateIdentity`,
already bound by the first slice's `@usecase:auth-google` scenarios) is not the live
path; `verifyBrokeredIdentity` is, and these four scenarios bind it. The CSRF rule
(`evaluateCsrf`) the middleware applies and the safe-redirect rule
(`safeRedirectPath`) the routes apply are already bound by the first slice's
`@usecase:auth-csrf` and `@usecase:auth-redirect` scenarios; the routes and
middleware only wire those proven rules to HTTP, so they add no new decision.

## Notes

- `AuthService.completeSignIn` composition (gateway failure surfaced; policy applied
  on success) is proven at the unit layer in `test/unit/application/auth/service.test.ts`
  (100% branch coverage), the lowest layer that proves it, so it is not duplicated as
  a BDD scenario.
- Deferred to the next slice, tracked not dropped: the `__Host-`/HttpOnly/Secure/
  SameSite=Lax cookie-attribute scenarios and the live-session `evaluateSession`
  wiring (60-min idle / 24-h absolute enforcement via the activity cookie), the
  invite-gating activation against the real memberships/invites DB + RLS (needs the
  Supabase-local integration layer), and the live Google round-trip (verified in
  staging once the provider is wired).
- The Supabase adapter, server client, middleware refresh, and route handlers are
  infrastructure/edge I/O, covered by integration tests and the staging round-trip,
  not unit coverage (ADR-0003, ADR-0004).
