# 0039 - The Company screen, its build endpoint, and the active-org guard implementation

- Status: Accepted
- Date: 2027-01-02
- Deciders: Mission Scout owner (mdenner), this build session
- Implements (requirements): UC78 "Build the organization profile from a website and files"
  (the member-facing Company screen); the approved Figma frame 176:61 (file
  5pNNI7XMq7pVjrSVenl2IC).
- Relates to: repo ADR-0037 (organization profile facts + extraction behind a port, the build
  use-case this screen drives), ADR-0026 (active-organization routing under `/org/[orgId]/...`
  and the load-memberships → `resolveActiveOrg` guard this implements), ADR-0013 (multi-tenant
  RLS and the pure tenancy guard), ADR-0022 (the app shell cloned from Figma), ADR-0012
  (responsive typography), ADR-0014 (the nonce CSP / blocking routes), ADR-0035 (BotID on the
  mutation endpoints), ADR-0009 (cross-browser a11y).

## Context and problem statement

UC78 lets a member build their organization's profile by entering its website and/or attaching
files; the backend (ADR-0037) already clears the website through the SSRF source gate, validates
the files, reads them behind the extraction port, and stores proposed facts as review-gated
drafts. This decision covers the **screen** (Figma frame 176:61, the "Company" settings item),
the **build endpoint** it posts to, and the **active-org guard** that makes an org-scoped page
reachable only by its members.

ADR-0026 already chose the routing shape: pages live under `/org/[orgId]/...`, the server reads
the signed-in user, loads their memberships, and calls `resolveActiveOrg(orgId)`; a non-member is
refused. That decision had no server-side memberships reader yet, so this change adds one
(`TenancyGateway.membershipsForCurrentUser` + `OrganizationService.activeOrg`) as the
implementation of ADR-0026's guard, not a new routing decision.

Frame 176:61 shows the card inside the same app shell as the create-org screen (ADR-0022), with
the "Company" nav item highlighted. Two points the frame alone did not settle were brought to the
owner.

## Decision drivers

- Clone the owner's approved frame; do not invent layout or content (the house rule for screens).
- Reuse the established design system (shadcn primitives, the ADR-0012 type scale) and the shared
  `AppShell`, not new one-off styling.
- The org-scoped page must be reachable only by a member of that org (ADR-0013/0026), enforced
  server-side above RLS (defense in depth), and the same guard must protect the build endpoint.
- The real website+LLM extractor (Firecrawl/DeepSeek) is not stood up; the screen must work end
  to end against what exists today (the stub extraction adapter, ADR-0037).
- Accessible on all three engines (ADR-0009): a field needs an accessible name, not a placeholder
  alone; status and errors must be announced.

## Considered options (the active-nav active state)

The shared `AppShell` (ADR-0022) rendered the active nav item as the create-org frame's inverted
black pill. Frame 176:61 shows the active "Company" item as a soft grey highlight (`#eff2f5`) with
foreground-ink text. The two approved frames disagree.

1. **Match frame 176:61 — grey highlight — and update the shared shell (chosen, owner's call).**
   The active item becomes `bg-[#eff2f5]` with foreground text across every screen that uses the
   shell. Cost: it also changes the create-org screen's active item, since they share one shell;
   benefit: one consistent active state, matching the more recent frame.
2. **Keep the black pill (rejected by the owner).** No change to the create-org screen, but the
   Company screen would then not match its approved frame.

## Considered options (the build wiring)

Frame 176:61 shows only the website-entry card, not any post-submit state; the facts-review
screen (UC79) has no frame yet, and the extractor is a stub.

1. **Wire "Go"/"Attach a file" to the build endpoint now, against the stub (chosen, owner's
   call).** A same-origin fetch POST to the bot-checked `/org/[orgId]/company/build` route runs
   the UC78 use-case under the member's RLS session and returns JSON; the card shows a minimal
   "we're building your profile" acknowledgement on success and one friendly, non-leaking message
   on failure. The facts-review UI comes when its frame exists. "I don't have a website yet" is a
   deferred manual-entry path: it reveals an inline note and surfaces the file affordance rather
   than routing to a screen that does not exist.
2. **Build the card UI only, not wired (rejected by the owner).** Fastest to a static screen, but
   nothing happens on click and the flow is not testable end to end.

## Decision outcome

Build the Company screen as a clone of frame 176:61 inside the shared `AppShell`, with the shell's
active-nav state changed to the frame's grey highlight. Add `membershipsForCurrentUser` to the
tenancy gateway (reads the caller's own memberships under RLS, scoped by the verified session
user id) and `OrganizationService.activeOrg` (applies the pure `resolveActiveOrg` guard), and use
them to gate both the page render (redirect signed-out callers to sign-in; generic not-found for a
non-member) and the build route (401/403 before any work). The card is a client island that posts
to the build route; text (headings, the card heading, body) uses the ADR-0012 responsive type
tokens rather than the frame's fixed pixels, matching the create-org screen.

## Consequences

- Positive: the sign-in → create-org → build-profile loop is now reachable and testable end to
  end; the membership reader completes ADR-0026's guard for every future org-scoped page; the
  active-nav state is consistent across screens.
- Positive (security): the org-scoped surface is guarded twice — RLS on the facts table and the
  explicit `activeOrg` check — so a non-member's direct POST is refused before the extractor runs.
- Negative / accepted: changing the shared shell's active state also changes the create-org
  screen's active item (the owner accepted this to match the newer frame). The post-submit
  acknowledgement and the "I don't have a website yet" note are UI states the frame does not show;
  they are the minimum needed to make the wired flow honest, and will be revisited when the
  facts-review frame (UC79) and manual-entry path are designed.
- Negative / accepted: the real Google/LLM round-trip is not exercised here (the extractor is a
  stub); the live build is verified when the Firecrawl+DeepSeek adapter lands (ADR-0037).
- Follow-ups: the facts-review screen (UC79), the manual-entry path behind "I don't have a website
  yet", a mobile nav drawer for the shell, and wiring the real signed-in user into the account
  control.

## Confirmation

- `OrganizationService.activeOrg` is unit-tested (member resolves with role; non-member →
  "not-a-member"; signed-out → "not-authenticated"; read failure propagated):
  `test/unit/tenancy/service.test.ts`.
- The membership reader under real Postgres RLS (returns only the caller's own membership with the
  correct role; empty for a non-member) is integration-tested:
  `test/integration/tenancy-rls.test.ts` (CI Docker job).
- The card's accessibility wiring and behavior (axe clean for the rules jsdom evaluates; the
  website field has an accessible name; submit → acknowledgement; non-leaking error; the
  no-website note) is component-tested: `test/unit/organization-profile/company-profile-card.test.tsx`.
- The build endpoint's guard and bot check, and the page's redirect/not-found guard, follow the
  ADR-0026 pattern; the gates `check:architecture`, `check:security-coverage`, `check:adr`, and
  `check:bdd` are green for this change.
