# 0012 - Responsive typography design system (Hanken Grotesk + Lexend, 20px base)

- Status: Accepted
- Date: 2026-12-31
- Deciders: Mission Scout owner (mdenner), this build session
- Relates to: ADR-0001 (stack and app-tier baseline: Tailwind v4 + shadcn), ADR-0009
  (accessibility and cross-browser gates); the universal-browser-device-support,
  universal-accessibility-wcag, and pattern-selector skills; the "Meet Accessibility and
  Cross-Device Standards" backlog card (the In Progress ticket for this work).

## Context and problem statement

The app had no typography system. Geist was loaded but mis-wired (the theme read
`--font-sans: var(--font-sans)`, a self-reference, so body text fell back to the default
stack), and type sizes were set ad hoc per element through Tailwind utilities. The owner
specified the foundation directly: Hanken Grotesk Bold for headings, Lexend Regular for
body, a base of 1em = 20px, sizes in relative units rather than px, and a responsive scale
where the paragraph size is 16px on mobile, 20px on desktop, and 24px on large desktop,
with the heading scale built around that. This ADR records how that foundation is realized
so every screen inherits one consistent, accessible type system instead of re-deciding
sizes per component.

## Decision drivers

- The owner's explicit spec: the two fonts, the 20px base, the paragraph anchors
  (16 / 20 / 24px), relative units, and a different size set per breakpoint.
- Accessibility (WCAG 1.4.4 resize): the base and tokens must scale with the user's own
  browser font-size setting, so a px-locked root is out.
- The requested px targets must hold exactly and predictably, independent of where a
  heading is nested.
- Fast load with no layout shift (next/font self-hosting), with a readable fallback if a
  font fails (graceful degradation across the browser matrix).

## Considered options

1. **Fixed 20px root (`html { font-size: 125% }`) + a responsive scale in `rem`, with
   per-breakpoint token overrides.** `1rem = 20px` at every breakpoint, so "1em = 20px"
   holds literally; paragraph is `0.8 / 1 / 1.2rem` = 16 / 20 / 24px; headings are `rem`
   multiples overridden at md (48rem) and lg (64rem). `rem` is root-relative, so every
   size is exact and never compounds.
2. **Responsive root shift (`html` 100% / 125% / 150% = 16 / 20 / 24px per breakpoint),
   paragraph fixed at `1rem`.** One set of multipliers; everything scales together; a
   pure-`em` feel. Rejected: it also scales all Tailwind/shadcn `rem`-based spacing
   1 → 1.25 → 1.5x per breakpoint, so the whole UI balloons on large screens — growth the
   owner did not ask for and that is hard to control per component.
3. **Literal parent-relative `em` tokens (not `rem`), fixed 20px root.** Honors the word
   "em" exactly. Rejected: `em` is relative to the parent, so a heading inside smaller text
   (for example a card at `text-sm`) compounds and misses the 16 / 20 / 24px targets; the
   rendered size would depend on nesting, which is fragile and non-deterministic.

## Decision outcome

**Chosen: option 1.** `html { font-size: 125% }` sets `1rem = 20px`, expressed as a
percentage of the 16px browser default so the user's font-size preference and page zoom
still scale the whole system. A responsive scale of CSS custom properties
(`--text-h1`…`--text-h6`, `--text-body`, `--text-small`) is defined in `rem` and stepped up
at 48rem (768px) and 64rem (1024px), then applied to the base `h1`–`h6` / `p` / `small`
elements. Headings use Hanken Grotesk at weight 700; body uses Lexend at 400. Both load
through next/font (self-hosted, `display: swap`, system fallback). Per-instance Tailwind
utilities still override the base where a specific screen needs it.

## Consequences

- The paragraph tokens resolve to 16 / 20 / 24px across mobile / md / lg (1rem = 20px), and
  the per-breakpoint value of every paragraph and heading token is asserted by
  `test/unit/design-system/typography.test.ts`. Rendered pixels are not measured (jsdom has
  no layout engine); the tokens, not a render, are what the test pins.
- Because the root is 20px (125%), all Tailwind/shadcn `rem`-based spacing scales uniformly
  1.25x once — a roomier base, not a per-breakpoint jump. This is the trade for honoring
  "1em = 20px". If pixel-identical shadcn spacing is wanted later, the 20px base can be
  scoped to a content wrapper instead of `html`; that is a one-line change recorded here,
  not a silent default.
- "em" is realized as `rem` (root-em): still relative, never px, and exact regardless of
  nesting. Literal parent-relative `em` was rejected for the compounding reason above. This
  is the one deviation from the wording of the request. The owner approved the scale numbers
  (20px base, 16 / 20 / 24px paragraph) and, asked explicitly whether to keep `rem` or switch
  to literal `em`, chose to keep `rem` (2026-12-31). The substitution is a recorded, confirmed
  decision, not an assumption; switching to literal `em` later would change no rendered size on
  un-nested elements.
- Accessibility: the `%` root plus `rem` tokens scale with the user's browser font-size
  (WCAG 1.4.4); headings carry a system fallback for graceful degradation.
- The scale governs default headings and paragraphs. Current placeholder pages use Tailwind
  size utilities that override the base; the real screens, cloned from the Figma frames,
  inherit the scale.

## Confirmation

- `test/unit/design-system/typography.test.ts` reads the committed `globals.css` and
  asserts the 20px base, the font mapping (Lexend body, Hanken headings at weight 700), and
  the exact value of every paragraph and heading token WITHIN its own breakpoint block
  (the mobile `:root`, the 48rem media query, the 64rem media query). Drift in any asserted
  token value — including a mobile/lg transposition — fails the build. Rendered pixels are
  not asserted (jsdom has no layout).
- The axe e2e (`test/e2e/accessibility.spec.ts`, ADR-0009) confirms the rendered page has
  zero detectable WCAG 2.2 A/AA violations under the new fonts, across Chromium, Firefox,
  and WebKit.
- Limitation (conformance vs adequacy): the unit test proves the token contract is present
  and correct; jsdom does not run layout, so it does not measure rendered pixels. The
  per-viewport sizes are determined by the tokens (`1rem = 20px`) and confirmed
  structurally; a rendered per-viewport assertion was not added because the only current
  pages override the base with utilities. Typographic quality across real screens stays a
  matter for a judge-arch and manual review.
