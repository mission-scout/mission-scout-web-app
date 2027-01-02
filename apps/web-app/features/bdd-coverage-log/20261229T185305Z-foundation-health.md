---
date: 2026-12-29
change: scaffold/foundation (PR pending)
event: added
gate: check-gherkin-valid OK; check-bdd-tags OK (3 scenarios); gen-bdd-index --check OK; check-bdd-coverage OK
---

# Foundation: system health summary

First behavioral feature, added with the repo scaffold to prove the BDD harness
runs end to end (strict Cucumber, bound to real domain code) and the gates hold.

## Scenarios added

- **All dependencies up reports ok** — `@audience:internal @usecase:health-summary @category:happy @quality:reliability @severity:high`
- **A dependency that is down reports degraded** — `@audience:internal @usecase:health-summary @category:error @quality:reliability @severity:high`
- **No dependency checks reports ok** — `@audience:internal @usecase:health-summary @category:empty-overflow @quality:reliability @severity:low`

## Notes

- Audience set for this feature: `internal` (operators reading health). No other
  audience reaches the health summary yet, so no other `@audience` cell applies.
- Bound to `src/domain/health.ts` (`summarizeHealth`, `downDependencies`); run
  strict via `npm run test:bdd`, reconciled by `check-bdd-executed` (see CI).
