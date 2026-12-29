# Mission Scout - Web App (app tier)

The Mission Scout **app tier**: the Next.js web application nonprofits use to set up
their organization, define lead scanners, and work leads. The Python **scan worker** is
a separate service in its own repository (requirements ADR-0037); it is not in this repo.

Requirements, use cases, BDD, and the product/architecture ADRs (ADR-0001…ADR-0059) live
in the Mission Scout requirements workspace (Notion + the local requirements folder).
This repo implements them and keeps its own **code-level** ADRs in [`docs/adr/`](docs/adr).

## Stack

- **Next.js 16** (App Router, TypeScript, `src/`) + **React 19** on **Vercel**
- **Tailwind CSS v4** + **shadcn/ui** for components ([ADR-0001](docs/adr/0001-stack-and-app-tier-baseline.md))
- **Supabase** Postgres with row-level security for multi-tenancy; Supabase Auth, Google sign-in only
- **Stripe** (billing) and **Redis** (app rate limits) — added with the features that need them

## Getting started

```bash
npm ci
npm run dev        # http://localhost:3000
```

Requires Node 24. Add env vars to `.env.local` as features that need them land (none are required to run the health endpoint today).

## Architecture — layers (enforced)

Dependencies point inward only ([ADR-0002](docs/adr/0002-layered-architecture-and-dependency-rule.md)):

```
src/domain          pure business logic — no next/react/framework, no outer layer
src/application     use-cases / services — depend on domain only
src/infrastructure  adapters (DB, Redis, external) implementing ports
src/app             Next routes + API handlers (the edge) — translate in/out, call a service
src/components      UI (shadcn in components/ui)
```

`npm run check:architecture` fails the build if an inner layer imports an outer layer or the framework.

## Testing — the pyramid, gated in CI

Coverage target is **strict 100%** over authored logic (`src/domain`, `src/application`,
`src/lib`), excluding generated/vendored/config ([ADR-0003](docs/adr/0003-test-strategy-and-verifiable-quality-gates.md)).

| Layer | Tool | Command |
|---|---|---|
| Unit | Vitest | `npm run test:coverage` |
| Behavior (BDD) | Cucumber-js (strict) | `npm run test:bdd:verify` |
| End-to-end | Playwright | `npm run test:e2e` |

Gates (all run in CI, each with a discriminating test):

| Gate | Command | Proves |
|---|---|---|
| Architecture | `npm run check:architecture` | dependency rule holds |
| BDD static | `npm run check:bdd` | legal Gherkin, valid tags, datastore in sync, matrix coverage |
| BDD executed | `npm run test:bdd:verify` | every scenario actually ran and passed |
| Test shape | `node scripts/check-test-shape.mjs` | the pyramid has not inverted |
| Mutation | `npm run check:gates` | no gate test is vacuous (no-op a check → its test fails) |

BDD scenarios live in [`features/`](features); the generated index is `features/bdd-index.json`
(+ `INDEX.md`) and the append-only history is `features/bdd-coverage-log/`. Regenerate the
index with `npm run bdd:index`.

## CI / branch protection

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs every gate on each PR and on
push to `main`, fast-to-slow. **To make it actually block merges, mark the `ci` check
Required in the repo's branch-protection ruleset for `main`** (a repo admin setting; not
in this file).

## Decision logs

- **Product / system** decisions: requirements workspace, ADR-0001…ADR-0059.
- **This codebase**: [`docs/adr/`](docs/adr) (independent numbering — see its README).

## For the next contributor

See [`HANDOFF.md`](HANDOFF.md): build-plan order, the first feature to build, the gate
conventions every change must meet, and how the Notion task board is kept in step.
