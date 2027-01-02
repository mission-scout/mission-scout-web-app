# WCAG 2 checklist coverage — marketing home page

How each item of the [WebAIM WCAG 2 Checklist](https://webaim.org/standards/wcag/checklist)
(retrieved 2026-06-20 revision; it condenses WCAG 2.2) is verified for the Astro marketing
site. The target is **Level A + AA**. This is the honest map the skeptical-audit discipline
asks for: what a machine gate proves, what a structural assertion proves, what still needs a
human, and what does not apply to this static page.

Verification legend:
- **[axe]** — enforced by the axe-core run in `e2e/a11y.spec.ts`, across Chromium, Firefox, WebKit.
- **[structural]** — enforced by an explicit assertion in `e2e/a11y.spec.ts`.
- **[manual]** — needs human judgment; not mechanically decidable. Reviewed by hand.
- **[n/a]** — not applicable to this page (no media, forms, auth, timing, or gestures here).
- **[AAA]** — above the AA target; not gated. Noted for completeness.

An automated pass is **necessary, not sufficient**: axe reliably covers only part of WCAG, so
the [manual] rows are a real, standing obligation, re-checked when the page changes.

## Perceivable

| SC | Name | Level | Verified by |
|----|------|-------|-------------|
| 1.1.1 | Non-text Content | A | [axe] + [structural] every `<img>` has `alt`; decorative images use `alt=""` |
| 1.2.1–1.2.9 | Time-based media | A/AA/AAA | [n/a] the page has no audio or video |
| 1.3.1 | Info and Relationships | A | [axe] + [structural] one `<h1>`, `<main>` landmark, semantic sections/lists |
| 1.3.2 | Meaningful Sequence | A | [manual] DOM order matches visual order (single-column source, no positioning reorder) |
| 1.3.3 | Sensory Characteristics | A | [manual] no instructions rely on shape/size/location |
| 1.3.4 | Orientation | AA | [manual] responsive layout is not orientation-locked |
| 1.3.5 | Identify Input Purpose | AA | [n/a] no form inputs on this page |
| 1.4.1 | Use of Color | A | [manual] color is not the only signal (links carry text; no color-coded meaning) |
| 1.4.2 | Audio Control | A | [n/a] no auto-playing audio |
| 1.4.3 | Contrast (Minimum) | AA | [axe] computes text contrast in each engine |
| 1.4.4 | Resize Text | AA | [manual] em/rem units; readable at 200% zoom (spot-checked) |
| 1.4.5 | Images of Text | AA | [manual] real text is used; no images of text |
| 1.4.10 | Reflow | AA | [structural] no horizontal scroll at 320px width |
| 1.4.11 | Non-text Contrast | AA | [axe] (partial) + [manual] UI boundaries and focus ring ≥ 3:1 |
| 1.4.12 | Text Spacing | AA | [manual] no clipping when user spacing overrides are applied |
| 1.4.13 | Content on Hover or Focus | AA | [n/a] no hover/focus popovers |

## Operable

| SC | Name | Level | Verified by |
|----|------|-------|-------------|
| 2.1.1 | Keyboard | A | [manual] all controls are native links; reachable and operable by keyboard |
| 2.1.2 | No Keyboard Trap | A | [manual] no scripted focus traps (zero client JS) |
| 2.1.4 | Character Key Shortcuts | A | [n/a] no single-key shortcuts |
| 2.2.1–2.2.2 | Timing / moving content | A | [n/a] no time limits, no moving or auto-updating content |
| 2.3.1 | Three Flashes or Below Threshold | A | [manual] no flashing content |
| 2.4.1 | Bypass Blocks | A | [structural] skip link targets `#main` |
| 2.4.2 | Page Titled | A | [structural] a descriptive `<title>` is present |
| 2.4.3 | Focus Order | A | [manual] focus order follows the source order |
| 2.4.4 | Link Purpose (In Context) | A | [axe] (link-name) + [manual] link text is meaningful |
| 2.4.5 | Multiple Ways | AA | [structural] more than one navigation region (header + footer); plus the sitemap |
| 2.4.6 | Headings and Labels | AA | [axe] (heading presence) + [manual] headings are descriptive |
| 2.4.7 | Focus Visible | AA | [structural] a visible focus indicator (and the global `:focus-visible` ring) |
| 2.4.11 | Focus Not Obscured (Minimum) | AA | [manual] sticky header does not hide a focused element |
| 2.5.1–2.5.4 | Pointer gestures / motion | A | [n/a] no gestures or motion actuation |
| 2.5.3 | Label in Name | A | [axe] (label-in-name) |
| 2.5.7 | Dragging Movements | AA | [n/a] no dragging |
| 2.5.8 | Target Size (Minimum) | AA | [manual] interactive targets meet 24×24 CSS px |

## Understandable

| SC | Name | Level | Verified by |
|----|------|-------|-------------|
| 3.1.1 | Language of Page | A | [structural] `<html lang="en">` |
| 3.1.2 | Language of Parts | AA | [manual] no foreign-language passages |
| 3.2.1 | On Focus | A | [manual] focus causes no context change (zero client JS) |
| 3.2.2 | On Input | A | [n/a] no inputs |
| 3.2.3 | Consistent Navigation | AA | [manual] a multi-page concern; nav is consistent by shared layout |
| 3.2.4 | Consistent Identification | AA | [manual] components are named consistently |
| 3.2.6 | Consistent Help | A | [manual] no help mechanism yet; revisit when added |
| 3.3.1–3.3.4 | Input assistance / error prevention | A/AA | [n/a] no forms on this page |
| 3.3.7 | Redundant Entry | A | [n/a] no multi-step entry |
| 3.3.8 | Accessible Authentication (Minimum) | AA | [n/a] sign-in lives in the Next app, not here |

## Robust

| SC | Name | Level | Verified by |
|----|------|-------|-------------|
| 4.1.1 | Parsing | A | obsolete/removed from WCAG (2023); HTML validity still kept |
| 4.1.2 | Name, Role, Value | A | [axe] (ARIA/name/role rules) + [manual] |
| 4.1.3 | Status Messages | AA | [n/a] no dynamic status messages (zero client JS) |

## AAA

All AAA criteria are above the AA target and are not gated. Several are met incidentally
(real text over images of text, section headings, link purpose from text alone); none is
claimed as conformant without review.

## How it runs

`npm run test:a11y` (Playwright) builds the site, serves the static output, and runs
`e2e/a11y.spec.ts` in all three engines. In CI this is the `marketing-a11y` job, part of the
aggregate `ci` required check. A regression in any [axe] or [structural] row fails the build.
