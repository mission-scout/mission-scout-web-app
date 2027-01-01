# 0015 - One CI check per gate, with a `ci` aggregate for branch protection

- Status: Accepted
- Date: 2027-01-01
- Deciders: Mission Scout owner (mdenner), this build session
- Implements (requirements): the owner's request that each quality gate surface as its
  own CI check (they expected "over 20"), so a failure names the exact gate; Week 5
  Enterprise QA (the gates themselves).
- Relates to: repo ADR-0003 (the verifiable quality gates), ADR-0009 (cross-browser e2e
  on three engines), ADR-0014 (the CSP dynamic-page gate, one of the checks).

## Context and problem statement

CI ran as a single job (`ci`) with ~18 sequential steps. GitHub surfaces a job as one
check, so the PR showed a single green or red `ci` line even though it ran every gate
(lint, typecheck, architecture, coverage, BDD, OWASP, mutation, integration, e2e, and
the rest). Two costs: a failure did not say *which* gate failed without opening the log,
and fast-to-slow sequential steps meant a late gate waited on everything before it. The
owner wanted each gate visible as its own check.

A naive split — rename the single job into many — has a sharp edge: main's branch
protection **requires the `ci` context**. Remove it and the required `ci` check never
runs again, so every PR (including the one making the change) blocks on a check that can
never turn green, and a ruleset cannot list the new checks until they have run once.

## Decision drivers

- Each gate must be its own pass/fail check on the PR.
- The change must not break branch protection or strand open PRs during cutover.
- Keep the YAML maintainable (not 22 copy-pasted job bodies).
- Preserve current behavior of each gate exactly (same commands, same e2e env, the shape
  gate still reads the unit suite's JUnit report).

## Considered options

1. **One job per gate via matrices, plus a `ci` aggregate job (chosen).** 13 fast static
   gates run as one matrix job (13 checks), the heavier unit / test-shape / bdd-run /
   integration / mutation-auth / build jobs run in parallel, and e2e runs as a 3-engine
   matrix (3 checks) — 22 granular checks. A final `ci` job `needs` all of them and
   passes only when every one reports `success` (`if: always()`, fails closed on any
   non-success). The existing required `ci` check keeps working unchanged, so there is no
   cutover gap; the owner can *optionally* add any granular check to the ruleset later.
2. **One job per gate, replace the required `ci` check with the 22 granular ones
   (rejected).** Cleanest end state, but it forces a branch-protection edit in lockstep
   with the merge, cannot pre-list checks the ruleset has never seen, and blocks the very
   PR that introduces it. Operationally fragile for no lasting benefit the aggregate does
   not also provide.
3. **Keep the single job (status quo, rejected).** Simplest and cheapest on compute, but
   it does not meet the requirement: one opaque check, no per-gate visibility.

## Decision outcome

Option 1. The `ci` aggregate is the compatibility layer: branch protection continues to
require `ci`, which is green iff all 22 gates pass, while the 22 are individually visible
and can be promoted to required checks at the owner's pace. Static gates fan out in a
matrix named per leg (`lint`, `typecheck`, …); e2e fans out per browser
(`e2e-chromium/firefox/webkit`). `test-shape` consumes the `unit` job's uploaded JUnit
artifact, preserving the prior behavior where the shape gate reads the unit report.

## Consequences

- Good: a red PR names the exact failing gate; gates run in parallel (wall-clock drops
  from fast-to-slow sequential to the slowest single job); branch protection is untouched,
  so no PR is stranded.
- Cost: each job runs its own `npm ci` (npm-cached), and the three e2e jobs each build, so
  total runner-minutes rise versus one shared install. Accepted for the visibility; a
  shared-install optimization (cache `node_modules` from a setup job, or a reusable
  workflow) is a later option if minutes matter.
- Cost: 22 parallel jobs may queue behind the org's concurrent-job limit on a busy moment;
  they still all run.
- Follow-up (optional, owner's call): add the granular checks to the main ruleset so the
  required set points at the exact gate, then the `ci` aggregate becomes belt-and-braces.

## Confirmation

- The workflow parses and declares 23 checks (22 gates + `ci`), and every `needs`
  reference resolves to a real job (validated before commit).
- Every gate command maps to an existing npm script or committed `scripts/*.mjs`
  (validated before commit); the gates themselves already pass on this branch.
- On this PR, GitHub runs all 22 granular checks plus the `ci` aggregate; the aggregate is
  green only when each dependency reports success, proven by its `if: always()` guard that
  exits non-zero on any non-`success` result.
