---
date: 2027-01-02
change: feat/org-profile-facts-review (repo ADR-0040, UC79 review and confirm proposed facts)
event: added
gate: check-gherkin-valid OK (10 features); check-bdd-tags OK (86 scenarios); gen-bdd-index --check OK; check-bdd-coverage OK (86 scenarios, datastore in sync); check:architecture OK (0 violations, domain stays pure); check:security-coverage OK (6 surfaces covered); check:adr OK (ADR-0040 added); typecheck OK; lint OK; unit tests OK (reviewedStatus/isFactReviewDecision domain; OrganizationProfileService.reviewFact confirm/reject/once-only/tenant/propagation; buildReviewView grouping; CompanyReview component incl. axe; CompanyProfileCard navigation). Integration (test/integration/organization-profile-rls.test.ts, the review UPDATE policy + trigger) runs in the CI Docker Postgres job; not runnable locally (no container runtime). judge-arch fresh-context review: see docs/arch-reviews/entries/ for this change.
---

# Review and confirm proposed facts (repo ADR-0040, UC79)

This change adds the "What I found" review screen (Figma frame 186:119) and the review write
path the facts migration deferred: a member confirms or rejects each draft fact the agent
proposed (UC78), and nothing becomes a trusted fact until they do.

## Scenarios added

A new feature, `features/org-profile/review-facts.feature` (`@usecase:review-org-facts`), with
four scenarios covering the member audience:

- `@category:happy @quality:functional @severity:high` — a member confirms a proposed draft
  fact (it becomes confirmed).
- `@category:happy @quality:functional @severity:high` — a member rejects a proposed draft
  fact (it becomes rejected / discarded).
- `@category:negative @quality:security @severity:critical` — a fact can be reviewed only
  once: a confirmed fact cannot be reviewed again (the review is draft-only; the decision
  stands).
- `@category:permission @quality:security @severity:critical` — a member of another
  organization cannot review the fact (tenant isolation); it stays a draft.

These run against the real application service and the pure domain rule with an in-memory fake
of the facts store, so the behaviour runs end to end without a database.

## Where the DB-owned invariant is proven

The load-bearing review invariant (only a draft reviews, once only, content immutable, reviewer
stamped, no cross-tenant review) is owned by the database (the UPDATE RLS policy + the
`BEFORE UPDATE` trigger, repo ADR-0040) and proven at the integration layer —
`test/integration/organization-profile-rls.test.ts` adds cases for confirm/reject + stamp, the
once-only conditional update, the trigger freezing a reviewed fact off the RLS path, the
content-immutability and non-terminal-status rejections, and outsider denial. That is the
lowest layer that can exercise the policy and trigger; it runs in CI's Docker Postgres job, not
locally (no container runtime) — a stated limitation. The review screen's accessibility and
confirm interaction are proven at the component layer
(`test/unit/organization-profile/company-review.test.tsx`, incl. axe); the authed page cannot be
driven through Playwright without a seeded session, so the in-browser axe run is deferred until
a test-auth seam exists.
