---
date: 2027-01-02
change: feat/org-profile-company-screen (repo ADR-0039, UC78 Company screen + active-org guard implementation)
event: verified
gate: check-gherkin-valid OK; check-bdd-tags OK; gen-bdd-index --check OK; check-bdd-coverage OK; check:architecture OK (domain stays pure); check:security-coverage OK (6 surfaces covered, authorization already covered by features/tenancy/data-isolation.feature); check:adr OK (ADR-0037/0038 renumbered for the cross-session 0035/0036 collision, ADR-0039 added, 38 unique); typecheck OK; lint OK; unit tests OK (tenancy service activeOrg 4 cases; CompanyProfileCard 6 cases incl. axe). Integration (test/integration/tenancy-rls.test.ts, the membership reader under RLS) runs in the CI Docker Postgres job; not runnable locally (no container runtime). judge-arch fresh-context review: see docs/arch-reviews/entries/ for this change.
---

# Company screen, build endpoint, and active-org guard (repo ADR-0039, UC78)

This change builds the member-facing Company screen (Figma frame 176:61): a member enters
their organization's website and/or attaches files and the build runs behind the stub
extraction port, storing proposed facts as review-gated drafts (ADR-0037). It adds the
server-side memberships reader (`TenancyGateway.membershipsForCurrentUser` +
`OrganizationService.activeOrg`) that completes ADR-0026's active-org guard, gating both the
org-scoped page render and the build endpoint to members of that organization.

## Why no new Gherkin scenarios

The behavioral contract this change touches is already covered in the permanent feature
index; the new code is the wiring and presentation for contracts proven elsewhere:

- The active-org authorization guard (a member may act only in an organization they belong
  to; a non-member and a no-membership user are refused) is covered by
  `features/tenancy/data-isolation.feature` (`@usecase:tenant-active-org`, `@owasp:Authorization`,
  `@severity:critical`). `OrganizationService.activeOrg` wraps that same pure
  `resolveActiveOrg` rule; its wiring is unit-tested (`test/unit/tenancy/service.test.ts`).
- The build use-case (source gate refuses login-gated/private/banned URLs, files validated,
  nothing stored as confirmed without review) is covered by
  `features/org-profile/build-profile.feature`.
- The new membership reader's behavior under real RLS (returns only the caller's own
  membership with the correct role; empty for a non-member) is proven at the integration
  layer (`test/integration/tenancy-rls.test.ts`), the lowest layer that can exercise the
  policy — not re-asserted as a UI scenario.
- The Company card's accessibility and interaction (accessible field name, submit →
  acknowledgement, non-leaking error, the deferred no-website note) is proven at the
  component layer (`test/unit/organization-profile/company-profile-card.test.tsx`); the
  authed page cannot be driven through Playwright without a seeded session, so the real
  browser axe run is deferred until a test-auth seam exists (stated limitation).

No audience × use-case cell in the touched features is left uncovered, so no scenario was
added or changed; this entry records the verification and the gate results above.
