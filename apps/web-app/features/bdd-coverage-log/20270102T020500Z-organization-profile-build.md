---
date: 2027-01-02
change: feat/org-profile-foundation (repo ADR-0035, UC78 build organization profile)
event: added
gate: check-gherkin-valid OK (9 features); check-bdd-tags OK (81 scenarios); gen-bdd-index --check OK; check-bdd-coverage OK; check:architecture OK (0 violations, domain stays pure); check:security-coverage OK (6 surfaces covered); check:adr OK (ADR-0035); typecheck OK; lint OK; test:bdd passed (81 scenarios); unit coverage 100% (org-profile domain + service). Integration RLS (test/integration/organization-profile-rls.test.ts) runs in the CI integration job (Docker Postgres); not runnable locally (no container runtime), observed in CI. judge-arch fresh-context review: see docs/arch-reviews/entries/ for this change.
---

# Build the organization profile from a website and files (repo ADR-0035, UC78)

A member gives their organization's website and files; the agent proposes facts mapped to
the fixed profile template, each a draft with its source and a confidence level, and
recommends what is still worth adding, grouped by the four readiness areas. Nothing is a
confirmed fact until the member reviews it (review is UC79, a later slice). The real
web-scrape + LLM extractor is not stood up yet, so extraction sits behind an
`ExtractionPort` with a stub adapter; the owner chose "build the core now, extraction
behind a port."

## Scenarios added (9, `features/org-profile/build-profile.feature`, `@usecase:build-org-profile`)

Bound to the real application service `OrganizationProfileService` and the pure domain
rules via `features/steps/org-profile.steps.ts`, with in-memory fakes of the two ports:

- A website and files yield proposed facts mapped to the template — `@audience:member @category:happy @quality:functional @severity:high`
- Each proposed fact points to its source and a confidence level — `@audience:member @category:happy @quality:compliance @severity:high`
- The agent recommends facts to add, grouped by the readiness areas — `@audience:member @category:happy @quality:functional @severity:medium`
- A missing fact is explained by the funding it helps unlock — `@audience:member @category:edge @quality:functional @severity:medium`
- A login-gated or banned URL is refused by the source gate — `@audience:member @category:adverse @quality:security @severity:critical`
- A private or internal URL is refused by the source gate (SSRF) — `@audience:member @category:adverse @quality:security @severity:critical`
- An unreadable or unsupported file is rejected — `@audience:member @category:error @quality:functional @severity:medium`
- A very large but valid document is handled without blocking — `@audience:member @category:boundary @quality:performance @severity:medium`
- No fact is saved as confirmed without the member's review — `@audience:member @category:negative @quality:security @severity:high`

## Where each behavior is proven (lowest owning layer)

- **The pure rules** (source gate SSRF + login-gated, upload validation, fact validation,
  readiness gaps, facet catalog): `test/unit/organization-profile/*.test.ts`, 100%
  line/branch, including the private-IP ranges, IPv6 unique-local/link-local, and public
  IP/host allow cases.
- **The build pipeline** (source-gate → validate uploads → require a source → extract →
  drop invalid facts → store drafts → compute gaps, and every failure branch):
  `test/unit/application/organization-profile/service.test.ts`, 100% with fake ports.
- **Tenant isolation** (a member reads/proposes only their own org's facts; an outsider
  and an anonymous visitor can do neither): `test/integration/organization-profile-rls.test.ts`
  against the real migration on a throwaway Postgres, in the CI integration job.

## Honest limits (stated, not hidden)

- The stub extractor proposes no facts, so end-to-end value is partial until the real
  Firecrawl + DeepSeek adapter is wired in (owner's chosen sequencing, ADR-0035).
- `evaluateSource` gates the URL string; it does not defend DNS rebinding (a public name
  that resolves to a private IP at fetch time). That residual is owned by the future
  extraction adapter (IP pinning at fetch time), noted in `source-gate.ts` and ADR-0035.
- The integration RLS test is not runnable locally (no container runtime); it is observed
  only in the CI integration job.
