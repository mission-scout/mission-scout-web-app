# 0040 - Enforce Section 508 / WCAG 2.0 AA on the marketing site with a build gate, axe, and a conformance matrix

- Status: Accepted
- Date: 2027-01-02
- Deciders: Mission Scout owner (mdenner), this build session
- Relates to: ADR-0028 (Astro marketing site in the monorepo), the marketing accessibility
  work in PR #16/#17 (axe across three engines), and the perf-budget gate introduced alongside
  this ADR (`apps/site/scripts/check-perf-budget.mjs`).
- Prompted by: external scans of the live site (PageSpeed, WAVE, accessibilitychecker.org,
  and the VA Section 508 checklist) raising accessibility findings, and the requirement that
  every Section 508 criterion be a fix **and** a drift-proof CI check, not a one-off patch.

## Context and problem statement

Section 508 (E205.4) requires conformance to WCAG 2.0 Level A and AA. The marketing site
already had an axe run across Chromium, Firefox, and WebKit (`e2e/a11y.spec.ts`) and a WCAG 2.2
coverage doc, which together cover the machine-testable criteria well. But several 508 criteria
that a **build-time** check can decide were only verified by the browser suite or by manual
review, and a few real defects had reached the built output (a most-prominent headline marked up
as a `<p>` rather than a heading — WCAG 1.3.1; a footer region labelled by a non-heading `<p>`;
an un-optimized social image). "Fix it once" is not enough: without a gate, the same barrier can
silently return on the next change, and a reviewer cannot be relied on to re-check 38 criteria on
every page on every PR.

We need the 508 criteria that are mechanically decidable to fail the build when they regress, on
every page, with the residual (contrast, keyboard operation, sensory/manual judgments, and the
criteria that do not apply to a static no-media/no-form page) honestly recorded rather than
silently assumed.

## Decision drivers

- Make every mechanically-decidable 508 criterion impossible to regress silently (fail closed in CI).
- Do not duplicate what axe already proves well (contrast, name/role/value); add the build-checkable
  criteria axe does not, and record the rest honestly.
- Keep the proof fast and local (a build-output gate runs in milliseconds in `npm run verify`),
  with a discriminating test per rule so the gate itself cannot rot (verifiable-quality-gates).
- One reviewable source of truth mapping each 508 reference to its proof.

## Considered options

1. **A build-output gate for the decidable criteria + axe for the rest + a conformance matrix**
   (chosen). Extend `check-perf-budget.mjs` to assert, on every built page, the 508 criteria a
   static-HTML check can decide (landmarks, heading outline, `lang`, `title`, zoomable viewport,
   skip link, `img` alt, focus order/positive tabindex, unique ids, link purpose, no
   `<noscript>`/marquee/autoplay, and `aria-labelledby` resolving to a heading). Keep axe in three
   engines for contrast and name/role/value. Record all 38 criteria in
   `docs/section-508-conformance.md` with how each is proven, including the manual and N/A rows.
2. **Rely on the axe browser suite alone.** Simpler (no new gate), but axe does not check several
   508-relevant things at build time (e.g. a heading-vs-styled-paragraph outline, viewport zoom
   suppression, a deploy-wide oversized image), it runs slower (needs browsers), and it would
   leave those criteria to manual review — exactly the drift risk this ADR exists to remove.
3. **A third-party accessibility overlay/widget** (as some scanners advertise). Rejected: overlays
   do not fix the underlying markup, are widely criticized by the accessibility community, add a
   third-party script to a zero-JS page (hurting the AEO/perf posture), and provide no CI drift
   guarantee.

## Decision outcome

Chosen: **option 1**. The build gate enforces the decidable criteria with a discriminating test
each; axe enforces the rest across three engines; and `docs/section-508-conformance.md` is the
criterion-by-criterion matrix. The BDD scenarios in `features/marketing/section-508.feature`
describe the enforced behaviors and name the gate that proves each.

### Confirmation

`npm run verify` (the `marketing-site` CI job) runs the gate and its discriminating tests; the
`marketing-a11y` CI job runs axe in Chromium, Firefox, and WebKit. A regression in any
mechanically-decidable 508 criterion fails one of these required checks.

## Consequences

- Good: the build-checkable 508 criteria cannot silently regress; each is proven on every page on
  every PR, with a test that fails if the check is neutered. The manual/N/A residual is written
  down, not assumed.
- Good: the gate is fast and dependency-free, so it runs in the normal build, not only in the
  slower browser job.
- Cost / limit: a build-output gate cannot decide the judgment criteria (sensory characteristics,
  keyboard operability, meaningful sequence) or the ones that need a rendering engine (contrast),
  so those remain axe-covered or manual — an honest, stated residual, not a claim of total
  automated conformance. When the site gains forms, media, or interactive widgets, the N/A rows
  (1.2.x, 2.2.1, 3.3.x) become live obligations and must be added to the gate or the axe suite.
- Cost: the gate encodes byte budgets and a fixed set of rules; tightening them is welcome, but a
  legitimately larger asset or a new pattern requires updating the gate and its tests deliberately.
