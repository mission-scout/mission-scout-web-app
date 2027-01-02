# Arch review — marketing content pages, a11y-all-routes, hero optimization

- Change ref (branch): `feat/landing-page`
- Date: 2027-01-02
- Reviewer: judge-arch (fresh-context subagent), relayed and acted on by the session
- Mechanical gate: `apps/site` — build green, `check-aeo` OK, `check-token-parity` OK, 108 axe tests pass across Chromium/Firefox/WebKit over every route.

## Scope (changed files)

- `apps/site/src/layouts/ContentPage.astro` (new shared content layout)
- `apps/site/src/pages/accessibility.astro`, `privacy.astro`, `terms.astro` (new)
- `apps/site/src/pages/index.astro` (hero → `astro:assets` WebP; no logic/style change beyond the hero)
- `apps/site/e2e/a11y.spec.ts` (ROUTES loop covers all 4 routes)
- `apps/site/features/marketing/content-pages.feature` (new)
- `apps/site/LAUNCH.md` (new)

## Matrix (file × four questions)

Every cell `cleared` or `n/a`:
- Boundary placement: cleared — pure view/content layer; no business logic or data access in any page or layout.
- Data ownership: n/a — static content, no writes.
- Dependency direction: cleared — pages import the layout; the layout imports Base; the hero uses `astro:assets` (framework, build-time). No inward/domain dependency exists to violate.
- Error handling: n/a — no catches, no failure paths in static rendering.
- Over/under-engineering: cleared — the shared layout is DRY across three pages and justified.

## Findings

1. **MED (non-blocking, accepted-with-reason) — footer markup + CSS duplicated between `index.astro` and `ContentPage.astro`.** The reviewer noted the two copies had already diverged: the `.footer-col` heading/link colors were swapped and the base color differed. **Resolved in this change:** the content-page footer colors were reconciled to the home page's canonical mapping (`h2` → `--color-on-ink`, `a` → `--color-on-ink-muted` with hover → `--color-on-ink`, base → `--color-on-ink-muted`), re-verified by axe. The remaining structural duplication (markup + scoped CSS in two places) is documented inline (`ContentPage.astro` header comment) and in `LAUNCH.md` as a tracked follow-up: extract a shared `<Footer/>` component when the home page's scoped styles can be refactored under review. Rationale for deferring: Astro scopes styles per component, so extraction is a real refactor of a live-green page, higher risk than the minor duplication while the owner is away.

2. **LOW — `format="webp" quality={72}` are hardcoded view params on the hero** (`index.astro`). Not an architecture issue; a conscious call for a static marketing hero.

No boundary, data-ownership, dependency-direction, or error-handling violations. No swallowed failures.

## Verdict

PASS — 1 non-blocking follow-up (footer extraction), with its active divergence fixed in this change. Nothing blocks the PR.
