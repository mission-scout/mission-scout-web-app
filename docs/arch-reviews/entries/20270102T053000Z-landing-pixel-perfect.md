# Arch review — pixel-perfect public home from the approved Figma frames

- Change ref (branch): `feat/landing-pixel-perfect`
- Date: 2027-01-02
- Reviewer: judge-arch (fresh-context general-purpose subagent), relayed and acted on by the session
- Mechanical gate: `apps/site` — build green; `check-aeo` OK (1 `<h1>`, 0 client scripts, `@graph` [Organization, WebSite, SoftwareApplication, HowTo], robots + sitemap); `check-token-parity` OK; 18 unit tests pass; axe WCAG 2.2 A/AA = 0 violations at 1440px and 390px on Chromium and WebKit, with exactly one `<h1>` in the a11y tree at both widths.

## Scope (changed files, diff vs origin/main)

- `apps/site/src/pages/index.astro` — full rewrite: zero-JS Astro, two content trees (`.home-lg` desktop frame 62:99 + `.home-sm` mobile frame 128:2) toggled by one `@media (min-width:992px)`; one canonical visually-hidden `<h1>`; "Join the Waitlist" CTAs → `https://app.missionscout.org/sign-in`; shadcn/Tailwind design tokens, no React components, no Bootstrap dependency.
- `apps/site/scripts/check-aeo.mjs` — (a) dropped `FAQPage` from `REQUIRED_GRAPH_TYPES` (the approved frames have no FAQ); (b) strip HTML comments before structural counts so a comment that mentions a tag name cannot false-trip the one-`<h1>`/zero-JS checks.
- `apps/site/test/check-aeo.test.mjs` — discriminating test updated: missing-node case now removes `HowTo` (still-required) instead of `FAQPage`; new case proves a comment containing `<h1>`/`<script>` does not count.
- `apps/site/features/marketing/home-page.feature` — scenarios match the approved design (CTA → app sign-in; 992px switch).
- `docs/adr/0030-pixel-perfect-home-from-figma-frames.md` — records the decision; amends ADR-0028's structured-data list.

## Matrix (file × four questions)

Static, presentational, zero-JS marketing page — several cells `n/a` by construction.

| File | Boundary | Data ownership | Dependency direction | Error handling |
|---|---|---|---|---|
| index.astro | cleared — view only, no business rules | cleared — the two trees duplicate presentational hero copy (intentional responsive show/hide of different per-frame content, ADR-0030); CTA URL single-sourced via `SIGNIN`; HowTo JSON-LD derived from the same `dSteps` that renders the visible steps | cleared — imports only Base + astro:assets; no request/response/session/HTTP | n/a — no failure paths |
| check-aeo.mjs | cleared — gate logic in the build-script layer | cleared — frame is the documented source of truth for required graph types | n/a | cleared — fails closed on missing build/robots/sitemap (proven by tests) |
| check-aeo.test.mjs | cleared — keeps the gate discriminating | n/a | n/a | cleared — asserts non-zero exit on the missing-node and fail-closed cases |
| home-page.feature | cleared — BDD/doc, no logic | n/a | n/a | n/a |
| ADR-0030 | cleared — records the why; amends ADR-0028 | n/a | n/a | n/a |

## Findings

1. **Key question — the AEO gate edit is NOT a vacuous weakening.** Removing `FAQPage` is a justified correction: the rewrite deletes the entire FAQ section (the `faqs` array and `<dl class="faq-list">`), so requiring `FAQPage` structured data would force markup with no matching visible content (itself a structured-data violation). The gate still enforces 4 required `@graph` types and still discriminates — proven by running its own test (`node --test test/check-aeo.test.mjs` → all pass, including "fails when a JSON-LD @graph node is missing" now planting a missing `HowTo`).

2. **Accessibility advisory (the reviewer's one non-blocking finding) — FIXED in this change.** As first written, the single `<h1>` lived only in the desktop tree (`display:none` below 992px), so assistive tech at mobile widths saw no top-level heading (WCAG 1.3.1 / 2.4.6). Resolved: a single visually-hidden `<h1>` ("Mission Scout: find nonprofit funders without a fundraising team") now sits at the top of `<main>`, outside both display-toggled trees, so it is announced at every width; both visible hero headlines are styled `<p>` that reproduce each frame exactly. Proven: axe 0 violations + exactly one `<h1>` in the a11y tree at 390px and 1440px on Chromium and WebKit; desktop screenshot re-rendered and pixel-identical after the `<h1>`→`<p>` swap.

No boundary, data-ownership, dependency-direction, or error-handling violations. No swallowed failures. No Bootstrap framework (one plain `@media` query at the 992px pixel value; 0 `bootstrap` deps).

## Verdict

PASS — 0 blocking findings. The one accessibility advisory the review surfaced was fixed and re-verified in the same change. Nothing blocks the PR.
