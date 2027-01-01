# Arch review — create-organization use-case (UC29)

- Date: 2027-01-01
- Change ref: branch `feat/create-org` (ADR-0016)
- Reviewer: fresh-context subagent (general-purpose), did not write the change
- Method: full read of the six new source files, both test layers, the .feature +
  steps, ADR-0016, and the existing `auth` layers it mirrors; grep battery over
  `src/domain/tenancy` and `src/application/tenancy`; verified against ADR-0002,
  ADR-0004, ADR-0013, and the tenancy migration.
- Scope (reviewed in full): `src/domain/tenancy/organization.ts`,
  `src/application/tenancy/gateway.ts`, `src/application/tenancy/service.ts`,
  `src/infrastructure/tenancy/supabase-gateway.ts`,
  `src/infrastructure/tenancy/service-factory.ts`, `src/app/org/route.ts`,
  `test/unit/tenancy/organization.test.ts`, `test/unit/tenancy/service.test.ts`,
  `test/integration/tenancy-rls.test.ts` (edited),
  `features/tenancy/create-organization.feature`,
  `features/steps/create-organization.steps.ts`, `docs/adr/0016-...md`.

## Verdict

Architecture gate: **PASS** (after fixes). The four-question matrix is clean across
every file: boundary placement (the route handler holds no logic — form → service →
redirect, mirroring `auth/signin/route.ts`), data ownership (the only `.rpc()` caller
is the adapter; `create_organization` remains the single owner of the bootstrap
write), and dependency direction (grep battery clean — domain/application import only
`@/domain/*` and the port; the only matches are identifiers and comments, no framework
or supabase import) were all observed clean with no change needed.

## Grep battery (observed)

- `rg -ni '(next/|request|response|cookie|supabase)' src/domain/tenancy` → only
  `membership.ts` (pre-existing, not in this change) on the identifier `requestedOrgId`;
  `organization.ts` = zero.
- `rg -ni '(next/|request|response|cookie|supabase)' src/application/tenancy` → matches
  in comments only (`gateway.ts:2,22`, `service.ts:2,3`); no real import.
- CSRF coverage verified: `src/proxy.ts:43-52` runs `evaluateCsrf` (fail-closed 403) on
  every request; the matcher excludes only `_next`/static, so `POST /org` is covered.

## Findings and dispositions

- **F1 (medium) — the signed-out path mis-mapped, and its `@security` scenario tested a
  fake.** The adapter mapped only `28000` → `not-authenticated`, but an ordinary
  signed-out `anon` caller hits `42501` (permission denied) first, because EXECUTE on
  `create_organization` is granted to `authenticated` only — so a real signed-out
  `POST /org` was surfaced as the generic `create-failed`, never `not-authenticated`.
  The `@security severity:critical` scenario asserting `not-authenticated` was wired to
  a hardcoded fake, so it never exercised the adapter's mapping (a verifiable-quality
  gap). Fail-closed, so no breach — but the intended re-sign-in recovery UX and the
  gate's assurance were both wrong. FIXED: the adapter now maps `28000` **or** `42501`
  → `not-authenticated` (SECURITY DEFINER, so `42501` at this boundary can only be the
  missing grant), and a new `test/unit/tenancy/supabase-gateway.test.ts` drives the real
  adapter through each error shape and asserts the mapped value (7 tests). The
  integration test already proved the DB throws permission-denied for anon; the adapter
  test now proves the code→error mapping. ADR-0016's outcome + Confirmation updated.
- **F2 (low) — every error redirect dead-ends at a not-yet-existent `/org/new`.**
  Self-disclosed in ADR-0016. The reviewer rated it acceptable for a backend slice
  (fail-closed, no partial write, success → `/` works) and NOT an arch-gate violation.
  DISPOSITION: accepted as a tracked deferral. The create-org screen (at `/org/new`) is
  being designed in a parallel Figma session and ships next, cloned from the approved
  frame, closing the transient 404. Tracked by ADR-0016's "deferred" note and the active
  screen slice, not silent.
- **Nit (low) — ADR wording: domain max 100 vs DB check `between 1 and 200`.** No code
  conflict (domain is stricter). FIXED: ADR-0016 now states the bound can widen only up
  to the 200-character DB limit without a migration.

## Mechanical gate (observed, post-fix)

typecheck 0 · lint 0 · check:architecture 0 (0 violations) · check:adr 0 (15 files) ·
check:bdd 0 (46 scenarios) · test:bdd 0 (46/46, 141 steps) · check:security-coverage 0
(6 surfaces) · check:owasp 0 · check:csp-pages 0 · check:auth-provider 0 · check:gates 0
(12/12) · check:shape 0 · unit coverage 100% (224/224) · build 0. Integration
(`tenancy-rls.test.ts`, incl. the new anon-refused assertion) runs in CI (no Docker
locally), per the ADR-0013 pattern.
