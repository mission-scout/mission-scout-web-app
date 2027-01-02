# 0040 - Reviewing proposed facts: the confirm flow and the database-owned review invariant

- Status: Accepted
- Date: 2027-01-02
- Deciders: Mission Scout owner (mdenner), this build session
- Implements (requirements): UC79 "Allow a member to review and confirm each proposed fact
  before it is saved"; the approved Figma frame 186:119 ("Org setup / 3 What I found", file
  5pNNI7XMq7pVjrSVenl2IC).
- Relates to: repo ADR-0037 (organization profile facts + the draft lifecycle this completes;
  the facts migration explicitly deferred the UPDATE policy to UC79), ADR-0039 (the Company
  screen this flows out of), ADR-0026 (the active-org guard both new surfaces reuse), ADR-0013
  (multi-tenant RLS), ADR-0035 (BotID on the mutation endpoint), ADR-0012 (responsive
  typography), ADR-0014 (nonce CSP / blocking routes), ADR-0009 (cross-browser a11y).

## Context and problem statement

After UC78 reads an organization's website and files and stores the facts it proposes as
**drafts** (ADR-0037), a member must review them: keep the right ones (confirm) and discard the
wrong ones (reject). Nothing may become a trusted fact — part of the scan baseline — without that
review. The facts migration (`20270102000002_organization_profile_facts.sql`) deliberately shipped
only SELECT and a draft-only INSERT policy and left the review write path to this decision.

This ADR covers three things: (1) **where the review invariant lives** — that only a draft can be
reviewed, exactly once, and that a review can never change the fact's content; (2) **how the
review is recorded** for audit; and (3) the **review screen** (frame 186:119) and what this slice
wires.

## Decision drivers

- A confirmed or rejected fact must be tamper-evident and final: review cannot be a back door to
  editing what was proposed and sourced, and two concurrent reviews must not race.
- The invariant must hold against every write path, not just the application's, per
  `verifiable-quality-gates` ("prove each invariant at the layer that owns it").
- Clone the owner's approved frame; reuse the established design system and shared shell.
- Ship a testable review + confirm loop now; do not build the conversational gap-filling that
  needs the (still stubbed) LLM extractor and overlaps a separate backlog card.

## Decision 1 - The review invariant is owned by the database (conditional update + trigger)

The move "confirm/reject a draft" is a single conditional `UPDATE … SET status = $ WHERE id = $
AND org_id = $ AND status = 'draft'`, plus a `BEFORE UPDATE` trigger and an UPDATE RLS policy.

- **Considered: enforce it in the application** (read the fact, check it is a draft in the
  service, then write). Rejected: a read-then-write is racy (two concurrent confirms could both
  pass the check), and it only guards the application's own path — a direct SQL update, a future
  job, or an admin tool could still flip a confirmed fact or edit its value. The invariant would
  live in the weakest, most bypassable layer.
- **Chosen: the database owns it.** The conditional `WHERE … status = 'draft'` makes the
  transition atomic and **once-only** (the second of two concurrent reviews matches zero rows).
  The UPDATE RLS policy (`using status='draft' … with check status in ('confirmed','rejected')`)
  makes "promote a draft to a terminal status" the only update a member can do, and only on their
  org's drafts. The trigger is the part RLS cannot express: it rejects any update that changes the
  fact's content (value, facet, source, confidence, tenant, id, creation time) or re-reviews a
  non-draft, so a reviewed fact is frozen against every write path. The application maps the
  decision to a status (the pure `reviewedStatus`) and surfaces a zero-row result as
  `not-reviewable`; it does not re-implement the rule.

Consequences: the guarantee holds for direct SQL and future callers, not just this service
(good). The rule is split across a migration and a trigger rather than one function (more places
to read), and the integration suite, not a unit test, is what proves it (ADR-0003) — so the
invariant's proof runs only in CI's Docker job, which is accepted and matches ADR-0037.

## Decision 2 - The review record is the fact row itself (reviewed_by / reviewed_at), not a log table

The migration adds nullable `reviewed_at` and `reviewed_by` columns, stamped by the trigger.

- **Considered: a separate append-only `fact_reviews` audit table.** Rejected for this slice as
  redundant: because a review is once-only (a confirmed/rejected fact can never transition again,
  Decision 1), there is never a second review of the same fact to log. The single stamp on the row
  **is** the complete, tamper-evident history — the row's own immutable-after-review state is the
  audit trail. A second table would duplicate the one fact there is to record and add its own RLS
  and retention surface for no added history.
- **Chosen: stamp the row.** `reviewed_by` references the auth user `on delete set null`, so
  deleting a reviewer's account nulls the stamp without deleting the fact (the fact's retention is
  independent of the account, per `compliance-data-lifecycle`).

Consequence: if the product later allows re-opening a reviewed fact, that introduces a second
review and this decision must be revisited (a `fact_reviews` table then earns its place); recorded
here so the limit is explicit.

## Decision 3 - The screen: confirm + finish now; conversational gap-filling deferred

Frame 186:119 shows the found facts as cards (a confirmed one carries a checkmark), the not-found
foundation facets as dashed "Not found yet" cards, an "Also noticed" list, a "Still missing…"
summary, and a chat/voice composer with "I'll provide them" / "Finish without these".

- **Foundations set.** The frame's "Foundations" grid is a fixed headline set. It is recorded as
  `FOUNDATION_FACETS` (legal_name→"Name", locations_and_service_area→"Location",
  business_entity_type→"Business Entity", mission_statement→"Mission Statement",
  vision_statement→"Vision Statement"), matching the frame's cards and short labels. Everything
  else the agent found is "Also noticed" (catalog labels). This is a documented presentation
  choice, not invented per render.
- **Confirm interaction.** A found **draft** card leads with the frame's circled-checkmark slot as
  a **confirm** control (an outline circle that becomes the filled checkmark on confirm); a
  **confirmed** card shows the static checkmark and is no longer reviewable (once-only). This is
  the faithful reading of the frame, whose only per-card state is the checkmark.
- **Considered: surface per-card reject too.** The frame shows no reject control, so adding one
  would invent UI. Chosen: the backend supports reject (built and tested), but the screen does not
  show a reject control it was not designed with; a discard affordance is a later design.
- **Considered: wire the chat/voice composer now** (the owner's explicit scope choice). Rejected
  for this slice: live gap-filling needs the LLM extractor (still a stub) and overlaps the "describe
  rules by talking to an agent" card. Chosen: the composer and "I'll provide them" render exactly
  as designed but are disabled (not dead controls that pretend to work); "Finish without these"
  saves and shows the saved confirmation (frame 186:598, rendered as an on-brand confirmation this
  slice; its full pixel build is a fast follow).

## How the decision is confirmed

- Unit: `reviewedStatus` / `isFactReviewDecision` (domain), `OrganizationProfileService.reviewFact`
  (confirm/reject/once-only/tenant/propagation), `buildReviewView` (grouping), and the
  `CompanyReview` component (axe, accessible confirm names, the confirm POST, non-leaking errors,
  finish). 100% coverage on the governed layers.
- Integration (the owning layer, CI Docker): a member confirms/rejects a draft and it is stamped;
  a reviewed fact is once-only (0 further rows); the trigger freezes a reviewed fact off the RLS
  path; a review cannot change content or set a non-terminal status; an outsider cannot review
  another org's draft.
- `@security` BDD scenario in the org-profile feature (review is draft-only and member-scoped).
- `check:architecture`, `check:adr`, `check:bdd`, `check:security-coverage`, lint, typecheck green;
  a fresh-context `judge-arch` review.

## Consequences

- A confirmed fact is a trusted, frozen, once-reviewed record with who/when stamped — structurally,
  not by convention. Nothing is confirmed without the member's review.
- The review flow is reachable end to end: Company screen → build → review → confirm → saved.
- Not yet done (stated, not hidden): the conversational gap-filling and the full frame-598 saved
  screen are follow-ups; a per-card reject control awaits its design; the trigger/RLS proof runs
  only in CI's integration job, not locally.
