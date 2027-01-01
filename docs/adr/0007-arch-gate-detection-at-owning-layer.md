# 0007 - Prove arch-gate detection at its owning layer (no separate rules-discriminate gate)

- Status: Accepted
- Date: 2026-12-31
- Deciders: Mission Scout owner (mdenner), this build session
- Relates to: ADR-0002 (layered dependency rule), ADR-0003 (tests & verifiable
  quality gates), ADR-0006 (hand-ported skill gates); the skills judge-arch
  (check-arch-rules-discriminate) and verifiable-quality-gates.

## Context and problem statement

judge-arch ships `check-arch-rules-discriminate`: a "mutation-test the reviewer"
gate that plants one violation per review question (boundary placement, data
ownership, dependency direction, error handling) and requires the mechanical arch
layer to flag every one, so the detection floor cannot silently rot.

This repo's mechanical arch layer is `scripts/check-architecture.mjs` (ADR-0002),
which enforces exactly one of the four questions mechanically: **dependency
direction** (the layer-import rule — domain pure, application inward-only,
infrastructure not importing react/app/components/lib). Its detection is **already
proven** by `test/unit/check-architecture.test.ts`, which plants real violations
(a domain file importing `next/headers`, an application file importing
`@/components`, a domain file importing `@/lib`) and asserts the gate exits non-zero,
plus a fail-closed case — and that test is registered in the check-discrimination
mutation gate (`npm run check:gates`), so no-oping the arch gate turns it red.

The other three questions (boundary placement, data ownership, error handling) have
**no greppable rule** in this repo today; they are caught by the fresh-context
judge-arch review (judgment), not a mechanical gate. There is therefore nothing
mechanical for a rules-discriminate gate to flag for them yet.

The question: port `check-arch-rules-discriminate` as a separate gate, or prove
detection another way?

## Decision drivers

- verifiable-quality-gates #4: prove each invariant at the layer that **owns** it,
  and do not stack a second, weaker monitor of a guarantee something else already
  proves ("two owners of one guarantee" is a smell, and an unwired or vacuous
  monitor gives confidence without protection).
- No theater: a gate that re-checks what an existing test already proves, or that
  checks nothing (no mechanical rule for three of the four questions), adds no
  detection.
- The ratchet (judge-arch #11, arch-encode): a greppable finding becomes a mechanical
  rule, and that rule ships its own discrimination case at that moment — detection is
  proven rule-by-rule as rules are added, not speculatively up front.

## Considered options

1. **Prove arch-gate detection at its owning layer.** Keep
   `check-architecture.test.ts` as the discrimination test for the one mechanically
   enforced question (dependency direction); when any new greppable arch rule is
   encoded (via arch-encode), add its planted-violation case to that same test. No
   separate rules-discriminate gate.
2. **Port `check-arch-rules-discriminate` as its own gate.** Rejected: for the
   dependency question it duplicates `check-architecture.test.ts` (a redundant monitor
   of a guarantee already proven at its owning layer); for the other three questions it
   has no mechanical rule to flag, so it would assert nothing or need fabricated
   fixtures — theater, not detection.
3. **Encode speculative greppable rules for the other three questions now**, just so a
   rules-discriminate gate has something to flag. Rejected: YAGNI / over-engineering —
   a rule is encoded when a real finding calls for it, not to feed a gate.

## Decision outcome

**Chosen: option 1.** The dependency-direction arch gate's detection is proven by its
owning-layer discrimination test, already in the required mutation gate. The three
judgment questions are owned by the fresh-context judge-arch review, whose receipts
are committed to the review log (`docs/arch-reviews/`, see its README). Each future
greppable arch rule ships its own planted-violation case in
`test/unit/check-architecture.test.ts` as it is encoded.

## Consequences

- No redundant monitor is added; the detection claim for the arch gate stays `proven`
  via one owning-layer test, not split across two.
- Stated limit (conformance vs adequacy): only **one** of judge-arch's four questions
  is mechanically gated here. Boundary placement, data ownership, and error handling
  rest on the judge-arch review (judgment), logged in `docs/arch-reviews/`, not on a
  gate. This is the honest reach of the mechanical layer; it shrinks as real findings
  are encoded into rules (the ratchet), each with its own discrimination case.
- If this repo later adopts the full upstream skills repo and `esk-genesis` (ADR-0006),
  the upstream `check-arch-rules-discriminate` + its fixtures can be installed then; at
  that point it would carry its own fixtures and this ADR is superseded for that gate.

## Confirmation

- `test/unit/check-architecture.test.ts` plants per-rule dependency violations and
  asserts non-zero exit (observed), and is in `verify-check-discrimination`'s registry
  so no-oping `check-architecture.mjs` turns it red (observed: 9 checks discriminate).
- The judge-arch review receipts live in `docs/arch-reviews/` (see its README); the
  CI-hardening branch's own review is the first full entry.
