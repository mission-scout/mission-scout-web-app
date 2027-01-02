# 0009 - Accessibility and cross-browser gates (axe + Playwright multi-engine)

- Status: Accepted
- Date: 2026-12-31
- Deciders: Mission Scout owner (mdenner), this build session
- Relates to: ADR-0003 (test strategy), ADR-0006 (hand-ported skill gates); the
  skills universal-accessibility-wcag and universal-browser-device-support; UC21
  (the sign-in page).

## Context and problem statement

The foundation shipped Playwright e2e on **Chromium only** and had **no automated
accessibility gate**. The always-on skills require both: universal-accessibility-wcag
wants automated a11y testing wired into CI, and universal-browser-device-support wants
a committed browser support matrix with tests across engines, so a break in Firefox or
Safari fails CI instead of shipping. UC21 added the first real UI (the `/sign-in`
page), so both gaps now have a surface to guard.

## Decision drivers

- Test the **real rendered page**, including its Suspense islands, not a jsdom
  approximation — the sign-in page is a Next server component that reads `searchParams`.
- Real browser **engines**, not one: Chromium, Gecko, WebKit each have their own quirks.
- Honest about the limit: an automated scan catches only the machine-detectable subset
  of WCAG; manual keyboard and screen-reader testing is still required.
- Reuse the existing Playwright e2e infra rather than add a parallel setup.

## Considered options

1. **`@axe-core/playwright` scan on the rendered page, run under Playwright projects
   for Chromium + Firefox + WebKit.** The axe scan (WCAG 2.2 A/AA rule tags) runs on the
   live `/sign-in` page in every engine, inside the existing `test:e2e` step.
2. **jsdom + `jest-axe` component test.** Rejected: the sign-in page is a server
   component with async `searchParams` and Suspense; jsdom cannot render it faithfully,
   so the scan would run against an approximation, not what ships.
3. **Stay Chromium-only.** Rejected: it is exactly the gap the audit found; a
   WebKit/Gecko-specific regression would ship green.

## Decision outcome

**Chosen: option 1.**

- `test/e2e/accessibility.spec.ts` navigates to `/sign-in`, waits for the primary
  control, and runs axe with tags `wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa`,
  failing on any violation.
- `playwright.config.ts` declares the **support matrix** as three projects — `chromium`
  (Chrome/Edge), `firefox` (Gecko), `webkit` (Safari), desktop — so every e2e test,
  the axe scan included, runs on all three. CI installs all three engines.

## Consequences

- An engine-specific break or a WCAG A/AA violation on a covered page fails CI.
- Cost: the e2e suite runs ~3× (once per engine); it is small (health smoke + axe), so
  the wall-clock cost is low.
- Conformance vs adequacy: axe detects only the machine-checkable subset of WCAG
  (roughly a third of success criteria). Passing is **necessary, not sufficient** —
  manual keyboard-only and screen-reader testing, and checks of focus order and
  meaningful sequence, are still required and are not claimed by this gate.
- Device/viewport breakpoints (mobile, tablet) are part of the matrix but are added as
  projects when a screen depends on them; the sign-in page is a single responsive
  column, so desktop engines cover it today.

## Confirmation

- `npx playwright test` runs 6 tests — health smoke + the axe scan on each of Chromium,
  Firefox, WebKit — all passing (observed: "6 passed").
- CI installs `chromium firefox webkit` and runs `npm run test:e2e`; the axe scan is a
  blocking part of that step.
