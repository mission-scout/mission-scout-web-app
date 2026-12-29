# 0003 - Test strategy and verifiable quality gates

- Status: Accepted
- Date: 2026-12-29
- Deciders: Mission Scout owner (mdenner), this build session
- Implements (requirements): UC77 "Block vulnerable or untrusted code from reaching production" (requirements ADR-0051); Week 5 Enterprise QA (test pyramid, CI on every PR)
- Relates to: bdd-comprehensive-testing, comprehensive-test-strategy, verifiable-quality-gates

## Context and problem statement

The owner requires 100% test coverage per Fowler's test pyramid, with all BDD and all
ADRs covered in CI from the start. Coverage alone is a weak signal (it measures
execution, not detection), and a gate that cannot itself fail is theater. We need the
pyramid, a strict coverage bar that is honest, and gates proven able to fail.

## Decision drivers

- Pyramid shape: many unit, fewer integration, fewest e2e; each behavior tested at the lowest layer that proves it.
- "100%" must mean every line of logic we wrote, without padding the number on generated or vendored code.
- Every gate must be proven to detect what it claims (mutation/discrimination), or it is not trusted.
- All of it runs in CI and blocks merge.

## Considered options (coverage bar)

1. **90%+ line/branch + mutation on critical modules** - pragmatic, but does not meet the owner's "100%".
2. **100% line + branch, standard exclusions (generated, vendored, config, type-only), + mutation** - every authored line of logic is executed and the number is not gamed on boilerplate.
3. **100% of absolutely everything, no exclusions** - forces low-value tests on generated/vendored files, which pushes toward vacuous tests (the exact failure verifiable-quality-gates warns against).

## Decision outcome

**Chosen: option 2 (owner answered "Strict").** The stack:

- **Unit** - Vitest, strict **100%** lines/branches/functions/statements over the layers
  we author logic in (`src/domain`, `src/application`, `src/lib`), excluding vendored
  shadcn (`src/lib/utils.ts`, `src/components/ui/**`), Next route/layout files
  (`src/app/**`, covered by e2e), config, generated, and type-only files.
- **BDD** - Cucumber-js, strict mode, scenarios bound to real code; the datastore
  (`features/bdd-index.json` + `INDEX.md`) is generated from the feature files, and an
  append-only coverage log lives in `features/bdd-coverage-log/`.
- **e2e** - Playwright, reserved for whole-system journeys (foundation ships one API smoke).
- **Shape** - `check-test-shape.mjs` reads the JUnit report and fails if the pyramid inverts.
- **Gate honesty** - each gate ships a discriminating test, and `verify-check-discrimination.mjs`
  (`npm run check:gates`) no-ops each check and requires its test to go red.

Integration tests (real Supabase/Postgres via a test DB) are **deliberately deferred**
to the first data-touching feature (tenancy/RLS), because the foundation has no DB seam
yet; adding a DB integration test with nothing to exercise would be over-engineering
(YAGNI). This is a stated gap, not an omission.

## Consequences

- Good: a change cannot merge without legal, tagged, executed BDD; 100% authored-logic
  coverage; a non-inverted pyramid; and gates proven able to fail.
- Good: the "100%" number is honest - it excludes generated/vendored code by rule, documented here.
- Bad / cost: strict 100% can pressure toward trivial tests; mitigated by the mutation
  gate and by excluding code we did not author rather than testing boilerplate.
- Bad / cost / gap: `verify-check-discrimination.mjs` does not yet have its own
  discrimination test (the meta-gate is not self-proven); integration-layer tests are not
  present yet. Both are tracked to the first feature PR.

## Confirmation

- CI (`.github/workflows/ci.yml`) runs, blocking: lint (zero warnings), typecheck,
  `check:architecture`, `test:coverage` (100%), `check-test-shape`, `check:bdd`,
  `test:bdd:verify` (strict run + `check-bdd-executed`), `check:gates` (mutation), build, e2e.
- Discriminating tests exist for all seven checks (`test/unit/check-*.test.ts`); `npm run
  check:gates` passed this session (7/7 checks fail when neutralized).
- For these to block merges, the `ci` check must be marked Required in branch protection for `main` (see README).
