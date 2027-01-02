# Mission Scout - monorepo

Two apps for Mission Scout, a lead scanner for nonprofits, each in its own folder under `apps/`
with its own dependencies, build, and Vercel project.

| App | Path | What it is |
|---|---|---|
| Platform | [`apps/web-app`](apps/web-app) | The Next.js web application nonprofits sign in to, set up their organization, define lead scanners, and work leads. Next.js 16 (App Router, TypeScript) + React 19 + Tailwind v4 + shadcn/ui, on Vercel + Supabase. Its own README and code-level ADRs are in [`apps/web-app/docs/adr`](apps/web-app/docs/adr). |
| Marketing site | [`apps/site`](apps/site) | The public, logged-out marketing pages. Astro, static, zero client JS, for SEO and AEO (repo ADR-0028). Its own lockfile and AEO/a11y drift checks. |

The Python scan worker is a separate service in its own repository (requirements ADR-0037); it is
not in this repo.

## Why each app is its own folder

The Next app lived at the repo root until ADR-0033 relocated it into `apps/web-app`, so the two
apps are now symmetric. They are independent packages (each keeps its own `package-lock.json` and
installs on its own), not npm workspaces.

## Working in the repo

Pick the app you are working in and run its commands there:

```bash
cd apps/web-app && npm ci && npm run dev   # platform app, http://localhost:3000
cd apps/site    && npm ci && npm run dev   # marketing site
```

Requires Node 24. The Next app reads env vars from `apps/web-app/.env.local` as features that need
them land (none are required to run its health endpoint today).

## CI and Vercel

- CI is one workflow, [`.github/workflows/ci.yml`](.github/workflows/ci.yml). Its run steps default
  to `apps/web-app`; the `marketing-site` and `marketing-a11y` jobs override to `apps/site`.
- Vercel hosts each app as its own project: the platform project's Root Directory is `apps/web-app`,
  the marketing project's is `apps/site`.

## Requirements

Requirements, use cases, BDD, and the product/architecture ADRs (ADR-0001 onward) live in the
Mission Scout requirements workspace (Notion plus the local requirements folder). This repo
implements them and keeps its own code-level ADRs per app.
