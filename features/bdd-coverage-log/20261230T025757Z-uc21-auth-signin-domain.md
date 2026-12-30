---
date: 2026-12-30
change: feat/auth-signin-domain (UC21 sign-in, domain slice)
event: added
gate: check-gherkin-valid OK; check-bdd-tags OK (26 scenarios); gen-bdd-index --check OK; check-bdd-coverage OK; test:bdd 26/26 passed; check-bdd-executed OK (26/26)
---

# UC21: Sign in securely and reach only what the role permits (domain slice)

First feature slice of UC21. It encodes the security DECISIONS of requirements
ADR-0041 / ADR-0048 / ADR-0042 as pure domain rules under `src/domain/auth/` and
binds each one to an executable `@security` scenario. The HTTP, cookie, and
Supabase (BFF) wiring that carries these rules is a later slice; its route and
integration scenarios will be added to this same feature file then.

## Scenarios added (23, all `@security @quality:security`)

Session lifetime — `@usecase:auth-session`, bound to `evaluateSession`:
- **A session within both limits stays valid** — `@category:happy @severity:high`
- **A session idle past the limit is denied and needs a fresh sign-in** — `@category:timeout @severity:high`
- **A session past the absolute cap is denied even when recently active** — `@category:timeout @severity:high`
- **A tampered session clock is rejected, not trusted** — `@category:negative @severity:critical`

CSRF on state-changing requests — `@usecase:auth-csrf`, bound to `evaluateCsrf`:
- **A same-origin state-changing request is allowed** — `@category:happy @severity:high`
- **A cross-site state-changing request is refused** — `@category:negative @severity:critical`
- **A request with no Fetch-Metadata and no trustworthy origin fails closed** — `@category:adverse @severity:critical`
- **A lookalike origin is rejected by exact comparison** — `@category:boundary @severity:medium`
- **A safe method needs no forgery proof** — `@category:boundary @severity:low`

Flat role model — `@usecase:auth-rbac`, bound to `authorize`:
- **A member is denied a membership-management action** — `@audience:member @category:permission @severity:critical`
- **A member may perform a general action** — `@audience:member @category:happy @severity:high`
- **An admin may manage membership** — `@audience:admin @category:happy @severity:high`

Federated identity — `@usecase:auth-google`, bound to `validateIdentity`:
- **A verified Google identity is accepted and linked by issuer and subject** — `@category:happy @severity:critical`
- **A Google identity with an unverified email is refused** — `@category:negative @severity:critical`
- **A token from an unexpected issuer is refused as a mix-up defence** — `@category:adverse @severity:critical`
- **A token minted for another audience is refused** — `@category:boundary @severity:high`
- **An expired token is refused** — `@category:timeout @severity:high`

Invite-gated activation — `@usecase:auth-invite`, bound to `matchInvitation`:
- **A verified email matching a pending invitation activates membership** — `@category:happy @severity:high`
- **A verified email matching no invitation gets no access** — `@category:negative @severity:high`
- **An already-redeemed invitation cannot be reused** — `@category:adverse @severity:high`

Safe post-sign-in redirect — `@usecase:auth-redirect`, bound to `safeRedirectPath`:
- **A local destination is kept after sign-in** — `@category:happy @severity:medium`
- **An external destination is replaced with the app root** — `@category:negative @severity:high`
- **A protocol-relative destination is rejected** — `@category:boundary @severity:medium`

## Notes

- Audiences for this slice: `user` (the signing-in person), `member`, `admin`
  (the flat role split). `anonymous` has no reachable behavior in these pure
  rules; it enters with the sign-in page and routes (next slice).
- Each scenario runs at the lowest layer that proves it — the domain function —
  bound in `features/steps/auth.steps.ts`, strict via `npm run test:bdd`,
  reconciled by `check-bdd-executed`.
- Deferred to the route/integration slice, tracked not dropped: the cookie
  attribute scenarios (`__Host-`, HttpOnly, Secure, SameSite=Lax), the
  "no password / no MFA / no email-change endpoint" removal scenarios (proven by
  absence at the HTTP layer), and the live Google round-trip (verified in staging).
