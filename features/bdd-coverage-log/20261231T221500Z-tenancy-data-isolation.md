---
date: 2026-12-31
change: feat/tenancy-org-isolation (org data isolation, RLS backbone)
event: added
gate: check-gherkin-valid OK; check-bdd-tags OK (34 scenarios); gen-bdd-index --check OK; check-bdd-coverage OK; test:bdd 34/34 passed; check-bdd-executed OK (34/34)
---

# See only your own organization's data after signing in (tenancy backbone)

First database slice (Phase 1a). It adds the `organizations` and `memberships`
tables, the Postgres row-level-security policies that isolate each organization's
data, the `is_org_member` / `is_org_admin` helpers and the `create_organization`
bootstrap (supabase/migrations), the pure application-layer guard
(`src/domain/tenancy/membership.ts`), and the integration layer that repo ADR-0003
deferred to the first data feature. Repo ADR-0013; requirements ADR-0009 / ADR-0024.

## Scenarios added (4, all `@security @quality:security @usecase:tenant-active-org @owasp:Authorization`)

Bound to `resolveActiveOrg` (domain) — the defense-in-depth guard that refuses any
organization the caller does not belong to, run at the lowest layer that proves it:
- **A member may act in an organization they belong to** — `@category:happy @severity:high @adr:0013`
- **A member cannot act in an organization they do not belong to** — `@category:permission @severity:critical @adr:0013`
- **A user with no membership can act in no organization** — `@category:negative @severity:critical @adr:0013`
- **A member acts with the role of the organization they act in** — `@category:boundary @severity:high @adr:0013`

## Where the authoritative control is proven

Row-level security, not the application guard, is the control that makes isolation
structural. It is proven against a real Postgres by `test/integration/tenancy-rls.test.ts`
(7 assertions): a member sees only their own organization and roster, cannot read or
rename another organization, cannot insert a membership into another, `create_organization`
makes the caller an admin of the new organization, and a signed-out caller sees
nothing. These run in CI (Docker) and are not part of the unit JUnit report, so they
do not feed the pyramid-shape gate. The BDD scenarios above bind the app-layer guard;
the integration tests bind the database policies.

## Notes

- The integration tests caught two real migration defects before review: the `anon`
  role lacked `EXECUTE` on `is_org_member` (the SELECT policy errored for signed-out
  callers), and the `auth.uid()` shim needed Supabase's `nullif(..., '')` guard for an
  empty claims string. Both fixed; the tests now pass 7/7.
- `organizationsOf` (domain) is proven at the unit layer (100% coverage), not
  duplicated as a BDD scenario.
- Deferred, tracked not dropped: listing and switching the current organization in the
  UI, creating an organization from the app, and the invite flow that writes
  memberships (their own Phase-1a cards); and applying this migration to the live
  Supabase project (`supabase db push`, an ops step needing the project link).
