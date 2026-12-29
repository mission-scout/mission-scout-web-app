# Handoff — building the next feature

This repo is the Mission Scout **app tier**. The foundation (scaffold, test pyramid,
architecture + BDD gates, CI) is in place on the `scaffold/foundation` branch. This file
tells the next agent/contributor how to pick up the **first feature** and every one after.

## 0. The one rule about decisions

**Do not invent product decisions.** The requirements workspace (Notion + the local
`Mission Scout Requirements` folder) is the source of truth: use cases (UC…), BDD, and
product ADRs (ADR-0001…ADR-0059). Code-level decisions live in [`docs/adr/`](docs/adr).
If a decision you need is in neither, **ask the owner** — don't choose for them. (The owner
confirmed this explicitly.)

## 1. Current state

- Foundation branch `scaffold/foundation` → open PR (app tier only; the Python scan
  worker is a separate repo, requirements ADR-0037).
- Board: **UC77 "Block vulnerable or untrusted code from reaching production" = In Progress**
  (it is the foundation/CI card). Everything else is Backlog.
- All gates green locally and in CI: lint, typecheck, architecture, unit+coverage (100%),
  test-shape, BDD (static + executed), mutation, build, e2e.

## 2. Build order (documented) and what's next

`Build Phase` in `09 Mission Scout - Task Backlog.csv` is the documented order:

1. **Phase 1a — Tenancy & security backbone** (13) ← start here
2. 1b Trust rules for the scan engine (8)
3. 1c Reliability/scale/cost (6)
4. 1d Human-facing baseline (4)
5. 2 Org setup & ontology (16)
6. 3a Lead scans & fit scoring (15)
7. 3b Lead data bank (7)
8. 4 Lead outreach (10)

The order of cards *within* a phase is not documented; the owner said to **build in
logical/dependency order**. For 1a that means:

1. **UC21 — "Allow a user to sign in securely and see only what their role permits"**
   (Google sign-in, requirements ADR-0041/0009/0024/0042/0048/0050). Auth is the root
   everything else needs, so it is first.
2. **UC1 / UC2 — org data isolation** (RLS, requirements ADR-0009). Needs sign-in to verify.
3. Then the rest of 1a (roles are flat: admin-only = managing membership; everything else
   is member-accessible — requirements ADR-0042, owner decision "full flat").

## 3. The board workflow (owner-decided)

- **In Progress** — set the card when you start building it.
- **In Review** — set it when you open its PR.
- **Done** — the **owner** sets this at merge. You never merge and never set Done.
- Keep **both** Notion and the folder CSV in step. Notion Task DB data source:
  `collection://b4b1a3bd-dce5-822d-a8ea-07d2961f2107` (set the `Status` property); then
  mirror the `Status` column in `09 Mission Scout - Task Backlog.csv`. One writer at a time.

## 4. What every change must satisfy (definition of done)

The enterprise skills are always-on; apply the relevant ones and don't report done until:

- **Placement** — business logic in `src/domain` / `src/application`, not in routes/components
  ([ADR-0002](docs/adr/0002-layered-architecture-and-dependency-rule.md)); `npm run check:architecture` green.
- **Pattern** — `pattern-selector`: name the forces and the choice (or none) in the PR/ADR.
- **Security** — `owasp-secure-coding-bdd` for anything touching input/auth/data; each control ships an `@security` BDD scenario.
- **BDD** — enumerate every use case × audience as Gherkin in `features/<domain>/…`, full
  taxonomy tags (`@audience @usecase @category @quality @severity`), then `npm run bdd:index`
  and add a `features/bdd-coverage-log/` entry. Gates: `npm run check:bdd` and `npm run test:bdd:verify`.
- **Tests** — strict 100% coverage over authored logic (`npm run test:coverage`); push each
  behavior to the lowest layer that proves it; keep the pyramid (`check-test-shape`).
  **Integration tests against a real Postgres/Supabase arrive with the first DB feature
  (tenancy/RLS)** — that's the deferred middle layer; wire them there.
- **Any new gate** — ships a discriminating test and is added to the registry in
  `scripts/verify-check-discrimination.mjs` (`npm run check:gates` must stay green).
- **ADR** — any significant code-level decision gets a `docs/adr/NNNN-*.md` (MADR) in the same PR.
- **Green** — `npm run lint` (zero warnings), `npm run typecheck`, `npm run build`, and the full CI.
- **Review** — run the `judge-arch` skill on the diff; resolve or waive findings before done.
- **Evidence** — report with the skeptical-audit ledger (state + re-runnable source + limitation); no "done" without it.

## 5. Repo map

```
src/domain, src/application, src/infrastructure   layered business code (see ADR-0002)
src/app                                           Next routes/pages + API (e.g. app/api/health)
src/components/ui                                  shadcn components
test/unit/**                                       Vitest unit + every gate's discrimination test
test/e2e/**                                        Playwright
features/**                                         Gherkin + generated index + coverage log
scripts/*.mjs                                       the gates (arch, bdd, shape, executed, mutation)
docs/adr/**                                         code-level ADRs
.github/workflows/ci.yml                            the blocking CI
```

## 6. Gotchas & deferred items

- **Node 24.** Work on a branch, open a PR, **never merge** (owner merges).
- Git identity in this clone is the `mdenner-mission-scout` GitHub account.
- **Next 16 + cacheComponents:** route segment `export const dynamic` is rejected; opt a
  route out of prerender with `await connection()` (see `src/app/api/health/route.ts`).
- **Deferred (tracked, not done):** integration-test layer (first DB feature); a self
  discrimination test for `verify-check-discrimination.mjs` ([ADR-0003](docs/adr/0003-test-strategy-and-verifiable-quality-gates.md));
  making the `ci` check **Required** in branch protection for `main` (owner/admin action).
- Requirements-side cleanup (not code): ~47 lower-confidence ADR relinks + the ADR-0011
  mis-link remain parked in the requirements workspace.
