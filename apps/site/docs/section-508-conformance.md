# Section 508 conformance — marketing site (apps/site)

How the Mission Scout marketing site conforms to **Section 508** (E205.4: WCAG 2.0 Level A
and AA), criterion by criterion, using the exact reference numbers and severities from the
VA Section 508 Web Content Accessibility Guidelines checklist. This is the single source of
truth the skeptical-audit discipline requires: for each criterion, **what proves it**, and
whether that proof is a machine gate, a browser test, a documented N/A, or a standing manual
review.

The WCAG 2.2 superset map (for the AA criteria added after 2.0) lives in
[`wcag-checklist-coverage.md`](./wcag-checklist-coverage.md); this file is the 508-specific view.

## How each criterion is proven

- **[gate]** — enforced on the built HTML by `scripts/check-perf-budget.mjs` on every build and
  in CI (`npm run verify`). It fails the build, on every page, if the criterion regresses. Each
  rule has a discriminating test in `test/check-perf-budget.test.mjs` (verifiable-quality-gates).
- **[axe]** — enforced by the axe-core run in `e2e/a11y.spec.ts` across Chromium, Firefox, and
  WebKit, plus explicit structural assertions there.
- **[n/a]** — not applicable to this static page, with the reason stated. The marketing site has
  no audio/video, no forms that submit (the waitlist opens a third-party form in a new context),
  no auth, no time limits, and no auto-updating or moving content.
- **[manual]** — not mechanically decidable; a standing human review obligation, re-checked when
  the page changes.

An automated pass is **necessary, not sufficient**: axe and the gate cover only part of WCAG, so
the [manual] rows are a real, standing obligation.

## The checklist

| Ref | Severity | Criterion | Proven by |
|-----|----------|-----------|-----------|
| 1.1.1 | Critical | Non-text Content | **[gate]** every `<img>` has an `alt` attribute; decorative images use empty `alt`. **[axe]** image-alt. |
| 1.2.1 | Critical | Audio-only / Video-only (pre-recorded) | **[n/a]** no audio or video on the site. |
| 1.2.2 | Critical | Captions (pre-recorded) | **[n/a]** no synchronized media. |
| 1.2.3 | High | Audio Description or Media Alternative | **[n/a]** no synchronized media. |
| 1.2.4 | Critical | Captions (live) | **[n/a]** no live media. |
| 1.2.5 | High | Audio Description (pre-recorded) | **[n/a]** no video. |
| 1.3.1 | Critical | Info and Relationships | **[gate]** one `<h1>`, exactly one `<main>`, `<header>`/`<footer>` landmarks, every `<section>`/`<nav>` named, no skipped heading levels, `aria-labelledby` resolves to a heading (no "paragraph styled as a heading"). **[axe]** + structural. |
| 1.3.2 | High | Meaningful Sequence | **[manual]** DOM order matches visual order; each breakpoint tree is a single logical column. |
| 1.3.3 | Critical | Sensory Characteristics | **[manual]** no instruction relies on shape/size/location alone. |
| 1.4.1 | Critical | Use of Color | **[manual]** color is never the only signal (links carry text; no color-coded meaning). **[axe]** (partial). |
| 1.4.2 | High | Audio Control | **[gate]** no autoplaying `<audio>`/`<video>` without controls. **[n/a]** no audio present today. |
| 1.4.3 | Medium | Contrast (Minimum) | **[axe]** computes text contrast in each engine. |
| 1.4.4 | Medium | Resize Text | **[gate]** the viewport meta does not disable zoom (`user-scalable=no`) or cap `maximum-scale` below 2; type is set in rem. |
| 1.4.5 | Critical | Images of Text | **[manual]** real text is used throughout; no images of text. |
| 2.1.1 | Critical | Keyboard | **[manual]** every control is a native link/button; reachable and operable by keyboard (zero custom-JS widgets). |
| 2.1.2 | Critical | No Keyboard Trap | **[manual]** no scripted focus traps; the waitlist modal (if present) returns focus and closes on Escape — see `e2e/waitlist-popup.spec.ts`. |
| 2.2.1 | Medium | Timing Adjustable | **[n/a]** no time limits. |
| 2.2.2 | Critical | Pause, Stop, Hide | **[gate]** no `<marquee>`/`<blink>` and no autoplaying media; **[n/a]** no moving or auto-updating content. |
| 2.3.1 | Critical | Three Flashes or Below Threshold | **[gate]** no `<marquee>`/`<blink>`. **[manual]** no flashing content. |
| 2.4.1 | High | Bypass Blocks | **[gate]** a "skip to content" link targets the main landmark. **[axe]**/structural. |
| 2.4.2 | Low | Page Titled | **[gate]** a non-empty, descriptive `<title>` on every page. **[axe]**/structural. |
| 2.4.3 | High | Focus Order | **[gate]** no positive `tabindex` (focus follows source order). **[manual]** source order is logical. |
| 2.4.4 | High | Link Purpose (In Context) | **[gate]** no link whose accessible name is a vague phrase (the WAVE "suspicious text" list + "source"). **[axe]** link-name. |
| 2.4.5 | Low | Multiple Ways | **[axe]**/structural more than one navigation region (header + footer) and an XML sitemap. |
| 2.4.6 | Medium | Headings and Labels | **[gate]** heading outline present and unskipped; `aria-labelledby` resolves to a heading. **[manual]** headings are descriptive. |
| 2.4.7 | Critical | Focus Visible | **[axe]**/structural a visible `:focus-visible` indicator. |
| 3.1.1 | Medium | Language of Page | **[gate]** `<html lang>` is set. **[axe]**/structural. |
| 3.1.2 | Low | Language of Parts | **[manual]** the page is single-language (English); no foreign-language passages. |
| 3.2.1 | Critical | On Focus | **[manual]** focus never changes context (no focus-triggered navigation or popups). |
| 3.2.2 | High | On Input | **[n/a]** no form inputs that change context on the page. |
| 3.2.3 | High | Consistent Navigation | **[manual]** header/footer navigation is identical across pages (shared layout). |
| 3.2.4 | Medium | Consistent Identification | **[manual]** repeated components (logo, nav, "Join the Waitlist") are labelled consistently. |
| 3.3.1 | Critical | Error Identification | **[n/a]** the page has no form that validates input (the waitlist form is hosted by the provider). |
| 3.3.2 | Critical | Labels or Instructions | **[n/a]** no on-page input fields. |
| 3.3.3 | Low | Error Suggestion | **[n/a]** no on-page input validation. |
| 3.3.4 | Critical | Error Prevention (Legal, Financial, Data) | **[n/a]** the page causes no legal/financial transaction or data change. |
| 4.1.1 | High | Parsing | **[gate]** IDs are unique within each page; Astro emits well-formed HTML. |
| 4.1.2 | Critical | Name, Role, Value | **[axe]** name/role/value for every interactive component; native links/buttons carry their role. |

## Drift prevention (the guarantee)

Every **[gate]** row is enforced by `scripts/check-perf-budget.mjs` (run in `npm run verify`, which
the `marketing-site` CI job runs on every PR and push), and each rule is backed by a discriminating
test in `test/check-perf-budget.test.mjs` that fails if the rule is neutralized. Every **[axe]** row
is enforced by `e2e/a11y.spec.ts` in three browser engines (the `marketing-a11y` CI job). So a change
that reintroduces any mechanically-decidable 508 barrier fails CI universally, on every page — it is
not left to a reviewer to notice. The **[manual]** and **[n/a]** rows are the honest residual:
re-verified by hand when the page gains media, forms, or interactive widgets. See ADR-0040.
