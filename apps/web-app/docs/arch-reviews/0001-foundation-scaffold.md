# Arch review 0001 — foundation scaffold

- Date: 2026-12-29
- Change reviewed: `9caa563..a8d8aa6` (branch `scaffold/foundation`), 57 files
- Reviewer: judge-arch, fresh context (separate agent; did not write the code)
- Verdict: **PASS** — no blocking findings; 6 low/nit items

## What the review proved by running (not just reading)

`check:architecture` OK (0 violations); `tsc` clean; `test:coverage` 40/40, genuine
100% over `src/domain`; `check:bdd` OK; `test:bdd:verify` 3 scenarios/10 steps,
execution reconciled; `check:gates` 7/7 checks discriminate and the tree is clean
afterward; no business logic leaked into the health route; error handling is
report-not-swallow throughout. (`build` and Playwright `e2e` were not re-run by the
reviewer — they are verified separately in this session and in CI.)

## Findings and disposition

| # | Sev | Finding | Disposition |
|---|-----|---------|-------------|
| 1 | low | `check-test-shape` reads only the Vitest JUnit, so an inverted pyramid won't be caught once e2e/integration grow | **Deferred, documented.** Correct for a single layer today; point the gate at the e2e/integration reports when those land (ADR-0003, HANDOFF). |
| 2 | low | `verify-check-discrimination` restore not signal-safe (Ctrl-C could leave a no-op, self-perpetuating) | **Fixed** — snapshot originals up front + SIGINT/SIGTERM restore handlers (`scripts/verify-check-discrimination.mjs`). |
| 3 | low/nit | `check-bdd-executed` reconciles by scenario name only; duplicate names could cross-satisfy | **Fixed** — fail closed on duplicate scenario names in the datastore (guard + test). |
| 4 | nit | `src/domain/result.ts` `map`/`unwrapOr` unused outside tests | **Kept** — the documented error primitive (ADR-0002); first service (sign-in) uses it imminently. |
| 5 | nit | Scaffold leftovers: "Create Next App" metadata; default starter `page.tsx` | **Fixed** — real metadata; minimal neutral placeholder page (real UI comes from Figma with the first screen). |
| 6 | nit | (a) arch gate enforces direction not placement; (b) inner layers weren't forbidden from importing `@/lib` | **(b) Fixed** — `@/lib` added to the forbidden list for domain/application/infrastructure, with a test (arch-encode). (a) inherent; stays covered by judge-arch review. |

## Receipt

Fixes applied in the follow-up commit on `scaffold/foundation`; the full gate suite
was re-run green after the fixes (see the PR's CI run).
