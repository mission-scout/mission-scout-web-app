---
date: 2027-01-01
change: feat/create-org (create-organization use-case, UC29)
event: added
gate: check-gherkin-valid OK; check-bdd-tags OK; gen-bdd-index --check OK; check-bdd-coverage OK; check:adr OK (ADR-0016); test:bdd passed; check-bdd-executed OK; unit coverage 100%; integration (create_organization admin grant + anon refused) OK
---

# Create an organization (UC29)

First Org Setup feature. A signed-in person names a new organization and becomes
its admin (repo ADR-0016; requirements ADR-0024 and ADR-0005). Naming is validated
as a pure domain rule; the privileged insert and the admin grant happen atomically
in the `create_organization` RPC built in ADR-0013. This slice is the use-case
behind the create-org screen (designed separately in Figma).

## Scenarios added (6, all `@usecase:org-create @adr:0016`)

Bound to the application use-case (`OrganizationService`) with a fake
`TenancyGateway`, in `features/steps/create-organization.steps.ts`:

- **A signed-in person creates an organization** — `@audience:user @category:happy @quality:functional @severity:high`
- **Surrounding whitespace in the name is trimmed before it is stored** — `@audience:user @category:edge @quality:functional @severity:medium`
- **An empty organization name is refused before any write** — `@audience:user @category:empty-overflow @quality:functional @severity:high`
- **An organization name past the maximum length is refused** — `@audience:user @category:boundary @quality:functional @severity:medium`
- **A failure in the organization store is surfaced, not hidden** — `@audience:user @category:error @quality:reliability @severity:high`
- **A signed-out caller cannot create an organization** — `@audience:anonymous @category:permission @quality:security @severity:critical @owasp:Authorization`

## Where each behavior is proven (lowest owning layer)

- **Name rule** (empty, over-long, trimming, short-circuit before any write): pure
  unit tests, `test/unit/tenancy/organization.test.ts` and `.../service.test.ts`, 100%.
- **Atomic create + admin grant**, and **a signed-out caller is refused with no row
  inserted**: the database owns these, proven against real Postgres by
  `test/integration/tenancy-rls.test.ts` (two assertions: caller becomes `admin`;
  anon `create_organization` throws and inserts nothing). The Gherkin `@anonymous`
  scenario binds the same refusal at the application boundary (the adapter maps the
  DB gate to `"not-authenticated"`).

## Audience matrix

Two audiences reach create-org: `user` (authenticated; happy + every non-happy path)
and `anonymous` (signed-out; denied). The org-scoped roles `member`/`admin` are N/A
as actors here — creating the first organization happens before the actor holds any
role, and the creator is granted `admin` by the RPC.

## Notes / deferred (tracked, not dropped)

- The create-org **screen** (`/org/new`) is being designed in Figma and ships in a
  following slice (cloned from the approved frame). Until then a validation/gateway
  error redirects to a path that 404s transiently; success redirects to `/`.
- **Switching** the active organization for a person who has more than one (UC30) is
  a later slice; this slice only creates.
