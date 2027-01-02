# 0008 - Mutation testing on the auth modules (Stryker)

- Status: Accepted
- Date: 2026-12-31
- Deciders: Mission Scout owner (mdenner), this build session
- Relates to: ADR-0003 (test strategy & verifiable quality gates), ADR-0006
  (hand-ported skill gates); the skills comprehensive-test-strategy and
  verifiable-quality-gates; the owner's "Strict" coverage choice.

## Context and problem statement

The auth modules carry 100% line and branch coverage (ADR-0003). But coverage
proves the tests **execute** the code, not that they **detect faults** — a test can
run a line and assert nothing meaningful about it. comprehensive-test-strategy, and
the owner's "Strict" coverage choice, call for **mutation testing on the critical
modules** to close that gap: seed small faults (mutants) and require the tests to
kill them.

Running Stryker on the auth domain and application modules confirmed the gap was
real: despite 100% coverage, **12 mutants survived** (csrf 8, session 3,
authorization 1) — places where a test executed the code but did not assert the
outcome strongly enough to notice the fault (e.g. the exact `ok("same-origin")` /
`ok("allowed")` reason codes were never asserted; session boundary equalities were
untested).

## Decision drivers

- Prove the coverage actually kills faults, not just executes (verifiable-quality-gates).
- Keep explicit security guards: do not delete defence-in-depth code to raise a score.
- Handle equivalent mutants honestly (a known limitation: some mutants cannot be
  killed by any test because they produce no observable behaviour change).
- Keep the run fast and focused (critical modules only), so it can gate every push.

## Considered options

1. **Add Stryker on the auth modules, strengthen the tests to kill every killable
   mutant, set a protective break threshold, and document the equivalent survivors.**
   Scoped to `src/domain/auth/*` + `src/application/auth/{identity-policy,service}`,
   run against a focused vitest config (the auth unit tests only), `coverageAnalysis:
   perTest`.
2. **No mutation testing; rely on 100% coverage.** Rejected: the 12 survivors are the
   direct evidence that 100% coverage did not mean 100% detection.
3. **Chase a 100% mutation score by deleting the "redundant" guards** (csrf's explicit
   null-origin check, session's future-issued check). Rejected: those are deliberate,
   readable, fail-closed security guards (OWASP CSRF / Session cheat sheets); removing
   security code to satisfy a metric is the wrong trade.

## Decision outcome

**Chosen: option 1.** Strengthening the tests — asserting the exact `ok(...)` reason
codes and adding the session boundary case `issuedAt === lastActiveAt === now` — killed
6 of the 12 and raised the score **94.52% → 97.26%**.

The remaining **6 survivors are proven-equivalent mutants** from deliberate
defence-in-depth redundancy, which no test can kill:

- `csrf.ts:55` — `if (req.origin === null || req.origin === "null") return err(...)`
  (5 mutants). The exact comparison on `:56` (`req.origin === req.targetOrigin`) already
  returns `err` for any null or `"null"` origin, because those never equal a real,
  trusted `targetOrigin`. So skipping or altering the `:55` guard changes no outcome.
  The guard stays because it is the explicit, readable "fail closed on a missing/null
  origin" the OWASP cheat sheet calls for.
- `session.ts:49` — `now < issuedAt ||` (1 mutant). A future-issued session
  (`issuedAt > now`) with an otherwise consistent clock has `lastActiveAt >= issuedAt >
  now`, so the `lastActiveAt > now` guard on `:50` already rejects it. The `:49` guard
  is explicit protection against a forged future-dated cookie and stays.

The break threshold is **95** (below the 97.26% ceiling): a real test-strength
regression — a new *killable* survivor — drops the score and fails CI, while the known
equivalents do not, and there is a small margin for mutant-count drift.

## Consequences

- The auth tests now assert **outcomes** (the reason codes) and **boundary equalities**,
  not just execution — a genuinely stronger suite, driven by the mutation findings.
- CI (`npm run test:mutation`) fails on a real regression below 95%; the equivalents are
  documented here, not hidden by inline suppressions that would also mask the killable
  mutants on the same lines.
- Cost: ~40s of CI per run, and a dev-only devDependency (Stryker) that brings 7 moderate
  transitive `npm audit` findings — none in the runtime bundle (tracked, not blocking).
- Conformance vs adequacy: a mutation score is a detection **proxy**, not a proof of
  correctness, and equivalent mutants cap the achievable score below 100%. This is the
  honest ceiling for these modules as written.

## Confirmation

- `npm run test:mutation` runs Stryker in CI; observed final score **97.26% ≥ break 95**
  (exit 0), 213 killed / 6 equivalent-survived / 0 no-coverage / 0 errors.
- The strengthened auth unit tests pass (`npx vitest run test/unit/auth
  test/unit/application/auth`, observed 90 passed) and keep 100% line/branch coverage in
  the required `npm run test:coverage` set.
