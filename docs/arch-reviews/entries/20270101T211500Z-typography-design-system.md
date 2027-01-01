# Arch review — responsive typography design system

- Date: 2027-01-01
- Change ref: branch `feat/design-system-typography` (ADR-0012)
- Reviewer: fresh-context subagent (general-purpose), did not write the change
- Method: source read + static grep + two observed read-only runs
  (`check-architecture`, the vitest contract test). No browser render, so
  per-viewport rendered pixels are inferred from the tokens, not observed.
- Scope (4 files): `src/app/layout.tsx`, `src/app/globals.css`,
  `test/unit/design-system/typography.test.ts`, `docs/adr/0012-...md`

## Verdict

Architecture gate: **PASS** (after fixes). The four-question matrix is CLEAR
across every file; the change sits in the design-system layer, respects the
Dependency Rule (ADR-0002), handles font-load failure gracefully, and the
arithmetic matches the owner's spec exactly.

## Matrix (file × question)

| File | Boundary | Data ownership | Dependency direction | Error handling |
|---|---|---|---|---|
| layout.tsx | CLEAR (outer edge owns font loading) | N/A | CLEAR — observed | CLEAR (swap + fallback) |
| globals.css | CLEAR (design tokens + base styling) | CLEAR (single owner per token) | CLEAR (edge @imports only) | CLEAR |
| typography.test.ts | CLEAR | N/A | CLEAR (reads CSS as data) | CLEAR (fails closed) |
| 0012 ADR | CLEAR (MADR, docs/adr) | N/A | N/A | N/A |

Q3 observed, not just inferred: `node scripts/check-architecture.mjs` →
`OK — 0 violations across 17 governed file(s)`, exit 0. Grep confirms `next/font`
and `./globals.css` appear only in `src/app/layout.tsx`; no `src/domain`,
`src/application`, or `src/infrastructure` file imports fonts or CSS.

Verified arithmetic (proven): 16px × 125% = 20px = 1rem; `--text-body`
0.8/1/1.2rem = 16/20/24px; media-query `rem` resolves against the browser
default, so 48rem/64rem = 768/1024px.

## Findings and dispositions

- **F1 (medium) — contract test weaker than the ADR claimed.** The substring
  test did not assert heading values or catch a mobile/lg transposition.
  FIXED: the test now parses each breakpoint `:root` block and asserts the exact
  value of every paragraph and heading token within its own block; ADR-0012's
  Consequences and Confirmation were softened to match what is actually pinned
  (rendered pixels are not measured under jsdom).
- **F2 (low) — `--font-heading: var(--font-heading)` reproduced the
  self-reference shape the ADR says it fixed.** FIXED: the next/font heading
  variable is renamed to `--font-display`; the theme maps
  `--font-heading: var(--font-display)` and headings use `var(--font-display)`,
  mirroring the body pattern. No self-reference remains (the test now asserts
  its absence).
- **F3 (low) — rem-for-em deviation documented but lacked owner sign-off.**
  OPEN, raised with the owner. The scale numbers were approved; the em→rem
  substitution (chosen because literal `em` compounds when a heading nests in
  smaller text and would miss 16/20/24px) is being confirmed explicitly rather
  than assumed, per the "ask before design decisions" rule. ADR updated to say
  so. Reversible with no change to rendered sizes on un-nested elements.
- **F4 (low) — `rem` has two meanings in the file (20px in declarations, 16px
  in media queries), undocumented.** FIXED: a comment by the scale explains the
  two rem contexts so a maintainer does not "correct" 48rem/64rem into a bug.

Non-issues the reviewer cleared with evidence: the 1.25× spacing scale is
honestly disclosed in ADR-0012 (accepted trade, not a hidden defect);
`--font-mono` is not dangling (grep: Geist appears only in ADR prose);
`@theme inline` does not create a CSS cycle.

## Mechanical gate (observed, post-fix)

typecheck 0 · lint 0 · check:architecture 0 (0 violations) · check:adr 0 ·
test:coverage 0 (182 tests, 100%) · check:shape 0 · check:gates 0 (11/11) ·
build 0.
