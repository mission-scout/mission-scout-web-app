# 0033 - Relocate the Next.js platform app from the repo root into apps/web-app

- Status: Accepted
- Date: 2027-01-02
- Deciders: Mission Scout owner (mdenner), relayed through the main coding session; this build session
- Relates to: repo ADR-0028 (Astro marketing site in the monorepo), which deferred this exact move as
  a "later, separate refactor" and chose "Next at root, no workspaces"; this ADR supersedes that
  deferral. Pairs with the apps/site -> apps/info-website rename (tracked separately).

## Context and problem statement

The repository is a two-app monorepo: the Next.js platform app and, later, the Astro marketing site at
`apps/site` (ADR-0028). The marketing site was added *beside* the Next app rather than restructuring the
root, so the layout is asymmetric: `apps/site` has a clear home, but the Next app *is* the repo root,
with `src/`, `scripts/`, `docs/`, `features/`, `test/`, `supabase/`, and every config at the top level.

The owner asked to make the layout symmetric so each app has its own named folder: `apps/web-app` for
the Next platform app and `apps/info-website` for the Astro marketing site. The Next app has no folder to
"rename" - it is the root - so for that app this is a relocation (root -> `apps/web-app`), which touches
every root config, the CI working directory, and the Vercel project Root Directory.

The main coding session initially recommended against doing this now (high blast-radius while several
branches edit overlapping files). The owner overrode that recommendation with an explicit, recorded
rationale: the app is **pre-launch with no real users**, so the deploy/availability risk that motivated
the "not now" recommendation does not apply, and doing the symmetric restructure *before* launch is the
right time - cheaper now than after there is production traffic and more code.

## Decision drivers

- A symmetric, discoverable monorepo: `apps/web-app` (Next) + `apps/info-website` (Astro).
- No behavior change: the Next app's build, tests, gates, and runtime stay identical.
- Preserve every internal relative path, so the move is mechanical and low-risk to the app code.
- Pre-launch timing: do the disruptive structural change while there are no users to affect.
- The outward-facing Vercel Root Directory change is gated: stage it, leave the click to the owner.

## Considered options

1. **Relocate the whole Next app into `apps/web-app`, moving its root files together (chosen).**
   `git mv` every top-level Next-app entry (`src/`, `public/`, `scripts/`, `docs/`, `features/`, `test/`,
   `supabase/`, `reports/`, `.gitignore`, `next.config.ts`, `package.json`, `package-lock.json`,
   `tsconfig.json`, and the other config files) into `apps/web-app/`. Because the whole set moves
   together, every path they reference *each other* by stays valid, so no app-code edit is needed. The
   app's `.gitignore` moves with it (its patterns are anchored, e.g. `/node_modules`, `/.next`, so it
   must sit at the app root to keep ignoring them); a small root `.gitignore` is added as a monorepo-wide
   safety net. Only repo-root-anchored references change: the one CI workflow gets a default working
   directory of `apps/web-app` (the marketing jobs override to `apps/site` per step), the npm cache and
   the two JUnit artifact paths are repointed, and the Vercel Next project Root Directory moves from `.`
   to `apps/web-app`. `.github/`, `apps/`, `.gitattributes`, `LICENSE`, and the git dir stay at the root.
2. **Leave the Next app at the repo root (rejected).** Lowest effort and a valid layout (ADR-0028), but it
   keeps the asymmetry the owner asked to remove. The main session recommended this; the owner overrode it
   on the pre-launch-timing rationale above.
3. **Relocate AND convert to npm workspaces now (deferred, not in this PR).** A root workspace manifest
   with `apps/*` would hoist dependencies and share one lockfile - the "full symmetric monorepo" one
   reviewer asked for. It is a larger, separate change: it alters install and caching behavior for both
   apps and for CI, and the marketing site was deliberately built as a self-contained package with its own
   lockfile (ADR-0028). This PR keeps the two apps as independent packages (each with its own lockfile,
   installing on its own, exactly as today). Workspaces can be a follow-up ADR if shared-dependency
   management becomes worth it; it is called out here so the choice is explicit, not silent.

## Decision outcome

- The Next.js app now lives at `apps/web-app/`; the repo root holds only `.github/`, `apps/`,
  `.gitattributes`, `LICENSE`, the git dir, and a small monorepo-wide `.gitignore`.
- The app's `.gitignore` moved into `apps/web-app/.gitignore` (its `/node_modules`, `/.next`, `/coverage`
  patterns are anchored to the app root). A root `.gitignore` ignores `node_modules/` unanchored (any
  depth) plus common artifacts, so a future install cannot be accidentally staged.
- `.github/workflows/ci.yml` sets a workflow-level `defaults.run.working-directory: apps/web-app`. The
  `marketing-site` and `marketing-a11y` jobs already set `working-directory: apps/site` on every run step,
  which overrides the default, so they are unaffected. `uses:` steps (checkout, setup-node, artifacts) are
  not governed by `working-directory`, so the Next-app jobs gained
  `cache-dependency-path: apps/web-app/package-lock.json` and the JUnit upload/download paths were repointed
  to `apps/web-app/reports`.
- No change to the app's own `package.json` (beyond its `name`), `tsconfig.json`, `next.config.ts`, or any
  gate script: a grep confirmed none of them anchor on the repo root (no `git rev-parse --show-toplevel`, no
  `apps/site`/`apps/web` references), so moving them together preserved every path.
- Repo renamed on GitHub `mission-scout-web-app` -> `mission-scout-app` (GitHub redirects the old URL); the
  in-repo references were updated, and the Next app's package `name` is now `mission-scout-app`.
- npm workspaces are NOT introduced here (option 3); the two apps stay independent packages.
- Vercel (owner action, gated): the Next project's Root Directory changes from `.` to `apps/web-app`, and
  its git connection is the renamed repo. Exact steps are in the PR description; nothing is published here.

## Consequences

- Good: symmetric, discoverable layout; each app in its own folder with its own lockfile and `.gitignore`;
  the marketing-site CI path is unchanged; the move is mechanical and the app code is untouched.
- Good: done pre-launch, so no users are affected by the structural change.
- Good: reversible. The whole change is `git mv` plus a handful of CI and config edits; application logic is
  untouched.
- Cost / accepted: branches cut from the old layout will conflict on the moved paths and need rebasing onto
  `apps/web-app/`; this PR should merge after any such open branch (e.g. a BotID branch editing the root
  `package.json`) lands.
- Cost: the Vercel Root Directory change is a manual, gated step; until the owner applies it, a production
  deploy from this branch would build from the wrong root. The PR says so explicitly.
- Neutral: ADR-0028's "later apps/web move" is now done (as `apps/web-app`); 0028 stays as the historical
  record and links here.

## Confirmation

- Build/typecheck: `npm ci && npm run typecheck && npm run build` run from `apps/web-app` pass (the move
  preserved all relative paths; this proves it).
- CI: the relabeled `ci.yml` runs every Next-app gate with `working-directory: apps/web-app` and the
  marketing jobs with `apps/site`; the aggregate `ci` check stays green only when all gates pass.
- `check-adr` passes on the relocated `apps/web-app/docs/adr`.
- No `node_modules` is tracked (the relocated `.gitignore` plus the root `.gitignore` both cover it).
