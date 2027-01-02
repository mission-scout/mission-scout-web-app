# 0035 - Integration harness grants coarse privileges on all public tables, with an RLS-grant drift gate

- Status: Accepted
- Date: 2027-01-02
- Deciders: Mission Scout owner (mdenner), this build session
- Relates to: repo ADR-0013 (multi-tenant RLS; the integration harness applies the real
  migrations against a throwaway Postgres and acts as `authenticated`/`anon`), repo ADR-0033
  (organization profile facts, the table whose RLS tests first hit this). Skills:
  `verifiable-quality-gates` (the gate is proven by a discrimination test), `skeptical-audit`.

## Context and problem statement

PR #26 added `organization_profile_facts` with RLS policies and five integration tests
proving tenant isolation at the database. All five failed in CI with `permission denied for
table organization_profile_facts`, and the `ci` aggregate failed only because its
`integration` dependency did.

Root cause: RLS governs which *rows* a role sees, but a role still needs table-level
privileges to touch the table at all. Real Supabase grants those coarse privileges on every
table in `public` by default (via `ALTER DEFAULT PRIVILEGES`) and relies on RLS as the fine
gate. The Testcontainers harness (`test/integration/support/global-setup.ts`) does not run
Supabase's platform bootstrap, so it re-created those grants from a **hand-kept per-table
list**: `organizations`, `memberships`, `invitations`. The new table was not on the list, so
`authenticated`/`anon` had no privilege on it and every RLS test errored before RLS was even
evaluated.

A hand-kept list is a drift trap: it silently diverges from production, and the next person
to add an RLS table must remember to edit a file in a different directory or their tests fail
for a reason that looks nothing like the cause. A quieter sibling failure also exists: a table
shipped with RLS *enabled* but no policy denies every row to everyone — a silent lockout.

## Decision drivers

- Fidelity to production: the harness should grant what Supabase actually grants, so an RLS
  test exercises the same privilege surface CI and prod do.
- No per-table maintenance: a new RLS table must be reachable by the harness automatically,
  not by remembering to edit a list.
- The guarantee must be mechanical, not a convention: drift must fail CI, not wait to be
  noticed when someone's tests break.
- Preserve the existing security posture: `authenticated` reads and writes; `anon` reads only
  (and sees 0 rows via RLS); invariant-bearing writes still go through SECURITY DEFINER RPCs.

## Considered options

1. **Append the new table to the per-table grant list.** Smallest diff. Rejected: it fixes
   this one table and leaves the drift trap fully in place for the next one. It is the
   non-structural fix the owner explicitly ruled out ("make it structurally impossible to
   fail").
2. **Grant coarse privileges on ALL tables in `public`, plus an RLS-grant drift gate.**
   Chosen. The harness grants `authenticated` select/insert/update/delete and `anon` select on
   every `public` table (and usage/select on all sequences), exactly as Supabase's defaults do,
   so every current and future table is reachable with no list to maintain. A new gate
   (`check-rls-grants`) fails CI if any RLS-enabled table is not reachable by the harness or has
   no policy, so even a future revert to a list form cannot merge green.
3. **Replicate Supabase's `ALTER DEFAULT PRIVILEGES` before the migrations run.** Most
   faithful to the exact mechanism. Rejected for now: more machinery than needed, and it does
   not by itself guard the silent-lockout (RLS-without-policy) case the gate also catches.

## Decision outcome

Chosen: option 2. `test/integration/support/global-setup.ts` grants the coarse set on all
tables in schema `public` (authenticated read+write, anon select) and on all sequences, with a
comment stating that RLS is the fine gate and an RPC-only table simply ships no permissive
policy. `scripts/check-rls-grants.mjs` (wired into the CI `static` matrix as `rls-grants` and
into the discrimination registry) parses every migration for RLS-enabled tables and their
policies, parses the harness grants (accepting both the all-tables form and the legacy
per-table-list form), and fails closed unless every RLS table is (a) granted the full coarse
write set to `authenticated`, (b) granted SELECT to `anon`, and (c) covered by at least one
policy.

### Consequences

- Good: a new RLS table is reachable by the harness with zero per-table setup; the harness
  now matches Supabase's real privilege model; drift and silent-lockout both fail CI before
  merge; the five UC78 RLS tests pass for the right reason (0 rows / row-level-security
  rejection, not permission-denied).
- Good: the gate is proven, not asserted — no-opping it turns 7 of its 9 fixture cases red
  (`verifiable-quality-gates`).
- Cost / accepted: `anon` now has SELECT on `invitations` in the harness (previously omitted);
  it still reads 0 rows via RLS and no test asserted otherwise, so the posture is unchanged in
  effect. `authenticated` now has table-level DELETE on `invitations`; with no permissive
  DELETE policy there, the grant is inert and deletes still go through the SECURITY DEFINER
  purge RPC.
- Limitation: the gate proves a coarse grant and a policy *exist* for each RLS table. That a
  policy's `USING` clause scopes the correct rows is proven by the per-table integration RLS
  tests, not by this gate.

## Confirmation

- `node scripts/check-rls-grants.mjs` exits 0 on the repo (4 migrations, 4 RLS tables, all
  reachable and policied) — observed this session.
- `test/unit/check-rls-grants.test.ts` (9 cases) passes; no-opping the gate fails 7 of them —
  observed this session. Registered in `verify-check-discrimination.mjs`, so the mutation gate
  keeps it non-vacuous on every PR.
- The `integration` and `ci` jobs on PR #26 pass — to be confirmed on the CI run after this
  push.
