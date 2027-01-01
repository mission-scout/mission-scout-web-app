# Arch review — multi-tenant data isolation (RLS backbone)

- Date: 2027-01-01
- Change ref: branch `feat/tenancy-org-isolation` (ADR-0013)
- Reviewer: fresh-context subagent (general-purpose), did not write the change
- Method: full read of the migration, domain guard, both test layers + harness,
  integration config, CI step, package.json, the .feature + steps, and ADR-0013;
  grep battery over `src/`; verified against ADR-0002 and authorization.ts.
- Scope (reviewed in full): `supabase/migrations/20261231000001_tenancy.sql`,
  `src/domain/tenancy/membership.ts`, `test/unit/tenancy/membership.test.ts`,
  `test/integration/tenancy-rls.test.ts`, `test/integration/support/*`,
  `vitest.integration.config.mts`, `.github/workflows/ci.yml`, `package.json`,
  `features/tenancy/data-isolation.feature`, `features/steps/tenancy.steps.ts`,
  `docs/adr/0013-...md`.

## Verdict

Architecture gate: **PASS** (after fixes). No live tenant-isolation break was found.
The four-question matrix is clean across every file. The reviewer confirmed with
evidence: correct dependency direction (the domain guard imports only `@/domain/*`;
no domain/application file imports the framework, supabase, or pg), SECURITY DEFINER
hardening (pinned `search_path` + fully-qualified references), deny-by-default RLS
(enabled on both tables, no broad insert path, a member cannot add themselves to
another org or self-escalate), least-privilege grants, and a single data owner (only
`create_organization` and the RLS-gated policies write the tables).

## Findings and dispositions

- **F1 (medium) — the role gate was not discriminated.** Both seeded users were
  `admin`, and every negative write test acted against an org the actor was not even a
  member of, so swapping `is_org_admin` for `is_org_member` in any write policy would
  have stayed green (a real privilege-escalation regression). FIXED: the integration
  suite now seeds a plain `member` of organization A and asserts the member is denied
  org rename, membership insert, role self-escalation, and member removal, while an
  admin is allowed the rename. The role branch is now discriminated (12 tests pass).
- **F2 (medium) — `memberships.user_id` had no FK to `auth.users`.** A membership could
  name a non-existent user, and deleting a user orphaned memberships (no erasure
  cascade). FIXED: `user_id references auth.users(id) on delete cascade`; the harness
  gained a minimal `auth.users` shim and seeds it. ADR-0013 records the decision.
- **F3 (low) — implicit BYPASSRLS-owner assumption.** The recursion-avoidance relies on
  the helpers' owner bypassing RLS, which was undocumented. FIXED: the migration and
  ADR-0013 now state the owner must not change, and why.
- **F4 (low/info) — the security-coverage gate scans `src` only**, not the migration
  SQL. ADDRESSED by F1: the authoritative DB control is proven by the discriminating
  integration test (the right proof for RLS), as ADR-0013 and the coverage log state;
  extending the grep-based gate to SQL was judged lower-value than the live test.
- **F5 (low/info) — `create policy` is not idempotent.** Correct under Supabase's
  one-shot migration model and the fresh-container harness; not a live defect. No change.

## Mechanical gate (observed, post-fix)

typecheck 0 · lint 0 · check:architecture 0 · check:adr 0 · check:bdd 0 (34 scenarios)
· test:bdd:verify 0 (34/34) · check:security-coverage 0 · check:owasp 0 · check:shape 0
· check:gates 0 (11/11) · unit coverage 100% (188/188) · integration 12/12 · build 0.
