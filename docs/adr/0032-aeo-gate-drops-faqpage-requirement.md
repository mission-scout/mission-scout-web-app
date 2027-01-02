# 0032 - The AEO gate no longer requires FAQPage schema

- Status: Accepted
- Date: 2027-01-02
- Deciders: Mission Scout owner (mdenner), this build session
- Relates to: repo ADR-0028 (the Astro marketing site and its AEO/SEO drift gate, which set the
  required JSON-LD @graph types). This ADR refines that gate; ADR-0028 otherwise stands.

## Context and problem statement

ADR-0028 added `apps/site/scripts/check-aeo.mjs`, a CI drift gate that fails the build unless the
marketing site's built HTML carries a JSON-LD `@graph` with every type in `REQUIRED_GRAPH_TYPES`:
Organization, WebSite, SoftwareApplication, HowTo, and FAQPage. The first landing page (since
replaced) carried a FAQ section, so FAQPage was real, visible content.

The approved pixel-perfect landing design (Figma node 62:99) has **no FAQ**. The owner explicitly
removed the earlier, invented FAQ. So the page the marketing site now ships has a "How it works"
section (which backs the HowTo schema) but no FAQ, and therefore no place for genuine FAQPage
structured data.

That left a direct conflict: the AEO gate demanded FAQPage, the approved design cannot provide it
honestly, and the pixel-perfect rewrite would fail the `marketing-site` CI job on the missing
FAQPage. The only ways to satisfy the old gate were to put back a FAQ the design rejects, or to
emit FAQPage markup with no visible FAQ behind it.

## Decision drivers

- Structured data must describe content that is actually on the page. Google's structured-data
  policy treats FAQPage markup with no visible, matching FAQ as a violation that can draw a manual
  action, so faking the schema to satisfy the gate would hurt, not help, discoverability.
- The gate should enforce the approved design, not force content the design deliberately excludes.
- Keep the gate strong: it must still require the schema the page genuinely has and still detect a
  missing required type (the verifiable-quality-gates discrimination property).

## Considered options

1. **Drop FAQPage from the gate's required types (chosen).** Require Organization, WebSite,
   SoftwareApplication, and HowTo. The "How it works" steps still back HowTo. The gate's
   discriminating test is repointed from the (now-removed) FAQPage case to HowTo, so it still
   proves the gate fails when a required type is missing. Honest: the required set now matches the
   content the approved design actually ships.
2. **Keep FAQPage and add a FAQ section (rejected).** Re-introduces the FAQ the owner removed from
   the approved design, to serve a gate rather than a user need.
3. **Keep FAQPage and emit invisible FAQ schema (rejected).** Satisfies the gate mechanically but
   ships structured data with no visible backing, against Google's policy and at risk of a manual
   action. The worst option for the AEO goal the gate exists to serve.

## Decision outcome

- `apps/site/scripts/check-aeo.mjs`: `REQUIRED_GRAPH_TYPES` is now
  `[Organization, WebSite, SoftwareApplication, HowTo]`; the header comment is updated to match.
- `apps/site/test/check-aeo.test.mjs`: the fixture `GRAPH` drops the FAQPage node, and the
  "fails when a JSON-LD @graph node is missing" discrimination case now removes HowTo (a still-required
  type) instead of FAQPage, so it still proves the gate detects a missing required type.
- Page-level structured-data enrichment (for example Organization `sameAs` and `foundingDate`) is
  deferred by the owner ("we will add schema to the site page for crawlers later"); it is not part
  of this change.

## Consequences

- Good: the AEO gate matches the approved design, so the pixel-perfect landing rewrite can pass CI
  without inventing a FAQ or emitting policy-violating schema.
- Good: the gate stays non-vacuous; its discrimination test still fails closed on a missing required
  type (now HowTo).
- Cost / accepted: the site loses FAQPage rich-result eligibility. That is the correct trade, because
  there is no visible FAQ to earn it, and faking it risks a manual action. If a real FAQ is added
  later, a follow-up ADR can restore FAQPage to the required set.
- Neutral: the current (pre-rewrite) page still carries FAQPage; the gate checks that required types
  are present, so an extra type is fine and the current page keeps passing.

## Confirmation

- `npm run verify` in `apps/site` (build + check:aeo + check:tokens + node --test) passes with the
  new required set.
- The discrimination test (`test/check-aeo.test.mjs`) still goes red when a required type is removed
  (now HowTo), proving the gate detects a missing required type.
