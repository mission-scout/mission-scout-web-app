# 0013 - Multi-tenant data isolation with Postgres row-level security

- Status: Accepted
- Date: 2026-12-31
- Deciders: Mission Scout owner (mdenner), this build session
- Implements (requirements): requirements ADR-0009 "Multi-tenancy, data isolation at the
  database, roles, and identity resolution" and requirements ADR-0024 "Security:
  database-enforced tenant isolation"; the use case "See only your own organization's data
  after signing in" (Phase 1a, Tenancy & security backbone).
- Relates to: repo ADR-0002 (layered dependency rule), repo ADR-0003 (test strategy; this is
  the first data-touching feature, where the deferred integration layer lands), repo ADR-0004
  (auth) and ADR-0011 (Google-only), requirements ADR-0042 (the two flat roles).

## Context and problem statement

This is the first database slice. Many organizations share one platform, and the product's
core promise is that one organization can never read or write another's data. Requirements
ADR-0009 and ADR-0024 both decide that tenant isolation is enforced at the database with
row-level security (RLS) keyed by organization, so that "isolation does not depend on
application code remembering to filter." The auth slices already model two flat roles
(`member`, `admin`, repo ADR-0004 / requirements ADR-0042) and invite-gated activation, but
nothing is persisted yet: there are no organizations, no memberships, and no database.

We need the tenancy backbone: the `organizations` and `memberships` tables, the RLS that makes
each organization's rows visible and writable only to its own members, a safe way to bootstrap
an organization (which has a chicken-and-egg problem with RLS), and a test that actually proves
the isolation holds.

## Decision drivers

- Isolation must be enforced by the database, not by remembering to filter in application code
  (requirements ADR-0009/0024: one missed filter leaks a tenant's data).
- Deny by default: RLS on, with explicit, least-privilege policies.
- Defense in depth: the application layer should also refuse to act outside the caller's
  organizations, so a bug in one layer is not a breach.
- The control (RLS) must be proven by a test that exercises real policies, not asserted.
- The pattern must be reusable: every future tenant table (scanners, leads) reuses the same
  membership check without copying policy logic.

## Considered options (isolation enforcement)

1. **RLS at the database, keyed by organization (chosen).** Every tenant row carries `org_id`;
   RLS policies allow a row only when the caller is a member of that organization. A
   `SECURITY DEFINER` helper `is_org_member(org_id)` centralizes the check so policies do not
   duplicate it and so the `memberships` policy does not recurse into itself.
2. **Application-layer filtering only (rejected).** Every query filters by organization in code.
   Requirements ADR-0009 rejects this: a single forgotten `where org_id = ...` leaks data
   across tenants, and nothing structural prevents it.
3. **A separate database (or schema) per organization (rejected).** Strong isolation, but it
   does not scale to many thousands of organizations, complicates migrations and connection
   pooling, and is far heavier than the requirement needs.

## Considered options (integration test infrastructure)

1. **Throwaway Postgres container via Testcontainers, with a minimal `auth` shim (chosen).**
   A `postgres:16` container is started for the test run; the harness creates a small `auth`
   schema (`auth.uid()` reading the request JWT claim, the `authenticated`/`anon` roles) exactly
   as Supabase exposes it, applies the real `supabase/migrations/*.sql`, and the tests act as
   different users by setting the JWT claim per connection. Fast, reliable, identical locally
   and in CI, and it exercises the real migration and the real RLS policies.
2. **Full Supabase local stack via `supabase start` (rejected for now).** Most faithful (real
   GoTrue issues the JWT), but it pulls a large multi-image stack, is slow, and is more flaky in
   CI. The only thing it adds over option 1 is real token issuance, which RLS policy behavior
   does not depend on (policies depend only on `auth.uid()`'s value and the DB role).
3. **Fake the database boundary in unit tests (rejected).** Fast, but it never runs the RLS
   policies, so it cannot prove the one control this feature exists to provide.

## Decision outcome

**Chosen: option 1 in both groups.**

- **Schema.** `organizations(id, name, created_at)` and `memberships(id, org_id, user_id,
  role, created_at)` with `unique(org_id, user_id)`, `role in ('member','admin')`, and
  `user_id references auth.users(id) on delete cascade` (a membership cannot name a
  non-existent user, and deleting a user erases their memberships — integrity and erasure).
  Every future tenant table carries `org_id references organizations(id)`.
- **Isolation.** RLS is enabled on both tables. Reads require `is_org_member(org_id)`; writes
  to `memberships` and updates/deletes of an `organization` require `is_org_admin(org_id)`
  (the membership-management split from repo ADR-0004). `is_org_member` /`is_org_admin` are
  `SECURITY DEFINER`, `STABLE`, with a pinned `search_path`, so the `memberships` policy can
  check membership without recursing into its own RLS.
- **Bootstrap.** Creating an organization is a `SECURITY DEFINER` function
  `create_organization(p_name)` that inserts the organization and the caller's `admin`
  membership in one transaction. This resolves the chicken-and-egg problem (you cannot insert a
  membership for an organization you are not yet a member of) without opening a broad insert
  policy on `memberships`.
- **Defense in depth.** A pure domain guard `resolveActiveOrg(memberships, requestedOrgId)`
  (repo layer `src/domain/tenancy`) refuses any organization the caller is not a member of, so
  the application never acts outside the caller's tenants even before a query reaches the
  database. RLS remains the authoritative control; the guard is the second layer.
- **Roles.** The two flat roles stay as repo ADR-0004 / requirements ADR-0042 define them:
  `admin` differs from `member` only in managing membership.
- **Proof.** Integration tests (Testcontainers Postgres) seed two organizations through the
  privileged role and then, acting as a member of one, assert that the other's rows are
  invisible and that cross-organization writes fail. This also lands the integration layer that
  repo ADR-0003 deferred to the first data feature.

## Consequences

- Good: a tenant's data is isolated by the database itself; application code cannot leak it by
  forgetting a filter. The policy logic lives in one helper, so every future tenant table
  reuses it.
- Good: the isolation is proven by a test that runs the real policies, not asserted in prose.
- Good / honest limit: the integration harness shims `auth.uid()` rather than running GoTrue,
  so real token issuance is not exercised here (it is covered by the live sign-in flow and
  e2e). The RLS policies, which depend only on `auth.uid()`'s value and the DB role, are fully
  exercised. If the owner prefers the full `supabase start` stack, only the test globalSetup
  changes; the migration and policies do not.
- Cost: `create_organization` and the membership helpers are `SECURITY DEFINER`, so they run
  with elevated rights; each is small, single-purpose, and pins its `search_path` to avoid
  search-path injection (OWASP). They are reviewed as security-sensitive code. The
  recursion-avoidance on the `memberships` policy also relies on the helpers' owner bypassing
  RLS (the `postgres` role on Supabase, the superuser in the harness); the migration states
  that their owner must not change, or reads of `memberships` would recurse.
- Cost: integration tests need Docker (Testcontainers). CI (Ubuntu) has it; local runs need
  Docker Desktop. Without Docker the integration suite is skipped locally and still runs in CI.

## Confirmation

- `test/integration/tenancy-rls.test.ts` applies the real migration to a throwaway Postgres and
  asserts, acting as a member of organization A: A's rows are visible, B's rows are not, and a
  write targeting B fails. Reverting any SELECT policy turns the test red.
- `src/domain/tenancy/membership.ts` has full unit coverage (`resolveActiveOrg`,
  `organizationsOf`), including the cross-organization denial.
- A `@security` Gherkin scenario ("a member cannot see or touch another organization's data")
  is in the shared feature index and runs in CI; the OWASP security-coverage gate requires it.
- CI runs the migration + RLS integration tests as a blocking step.
