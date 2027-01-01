# 0016 - Create-organization use-case: validate in the domain, create atomically in the database

- Status: Accepted
- Date: 2027-01-01
- Deciders: Mission Scout owner (mdenner), this build session
- Implements (requirements): the "Create an organization" use case UC29 (Org Setup epic,
  "Set Up Multiple Orgs per User"); requirements ADR-0024 "Security: database-enforced tenant
  isolation" and requirements ADR-0005 "Organization ontology" (an organization is the root a
  profile and business rules later hang from).
- Relates to: repo ADR-0013 (tenancy backbone; this reuses its `create_organization` RPC),
  repo ADR-0004 (BFF: route handler -> service -> gateway port -> Supabase adapter), repo
  ADR-0002 (layered dependency rule), requirements ADR-0042 (the two flat roles: the creator
  becomes `admin`).

## Context and problem statement

ADR-0013 built the tenancy backbone: the `organizations` and `memberships` tables, RLS, and a
`SECURITY DEFINER` `create_organization(p_name)` function that inserts the organization and the
caller's `admin` membership in one transaction. Nothing in the application calls it yet. This
slice adds the create-organization use-case: the server path a signed-in person takes to name a
new organization and become its admin. It is the first Org Setup feature and the foundation the
organization profile and business-rules ontology later build on.

Two questions are architecturally significant: where the org name is validated (it is untrusted
input that becomes stored, displayed data), and whether the application makes the organization
and the admin membership in two writes or one. The screen itself is being designed separately in
Figma (clone-the-frame rule); this ADR is the use-case behind it.

## Decision drivers

- The name is untrusted input. It must be validated by a rule that is testable in isolation and
  reused wherever an organization is named, not re-checked ad hoc in a handler.
- Creating the organization and granting the creator `admin` must be atomic: a partial result (an
  organization with no admin, or an admin row for no organization) is a broken tenant.
- The dependency rule (repo ADR-0002): the decision (validation) is pure domain; HTTP, cookies,
  and Supabase stay at the edge; the use-case depends only on the domain and a port, so it is
  unit-tested with a fake to 100%.
- Fail closed and surface failures: a validation failure and a store failure are returned as
  values the handler turns into a redirect with an error code, never a swallowed error or a 500.
- Reuse, not a second way: the privileged insert already exists as `create_organization`
  (ADR-0013). The application calls it; it does not open a second write path into the tables.

## Considered options (where the name is validated and the organization created)

1. **Pure domain validation, then one atomic RPC (chosen).** `validateOrganizationName` in
   `src/domain/tenancy` trims and length-checks the name and returns a `Result`. An
   `OrganizationService` (application) validates, then calls a `TenancyGateway` port; the
   Supabase adapter calls `create_organization`, which does the insert and the admin grant in
   one transaction. Validation is 100% unit-tested; the atomic create + admin grant is proven by
   the integration test against real Postgres.
2. **Validate and write in the route handler (rejected).** The handler reads the form, checks the
   name, and calls Supabase directly. Fewer files, but it puts a business rule and data access in
   the transport layer (violates repo ADR-0002), cannot be unit-tested without faking a request,
   and the next caller (a future API, an import flow) would copy the validation.
3. **Two application-layer writes: insert the organization, then insert the membership
   (rejected).** No RPC. The service does two Supabase writes. This re-opens the chicken-and-egg
   problem ADR-0013 solved (you cannot insert a membership for an organization you are not yet a
   member of without a broad insert policy), and a failure between the two writes leaves an
   organization with no admin. Atomicity would have to be re-invented in application code.

## Decision outcome

**Chosen: option 1.**

- **Domain.** `validateOrganizationName(raw)` (`src/domain/tenancy/organization.ts`) trims
  surrounding whitespace, then requires a non-empty name no longer than 100 characters, returning
  a branded `OrganizationName` or an `OrgNameError` (`"empty"` | `"too-long"`). Pure, no I/O.
  Output safety is handled at render time (requirements ADR-0043, stored values render as plain
  text), so the rule does not try to sanitize for display.
- **Application.** A `TenancyGateway` port with `createOrganization(name)` and an
  `OrganizationService.createOrganization(rawName)` that validates, short-circuits on a
  validation error, then calls the gateway. Depends only on the domain and the port.
- **Infrastructure.** `SupabaseTenancyGateway` calls the `create_organization` RPC (parameterized,
  not raw SQL) bound to the request's cookies, so it runs as the signed-in user and RLS applies.
  It maps the two SQLSTATEs that mean "not an authenticated caller" to `"not-authenticated"`
  and any other failure to `"create-failed"`. Those two are `28000` (raised in the function body
  when `auth.uid()` is null) and `42501` (permission denied) — the one an ordinary signed-out
  `anon` caller actually hits first, because EXECUTE on the function is granted to `authenticated`
  only, so the refusal happens before the body runs. The function is SECURITY DEFINER, so a
  `42501` at this boundary can only be the missing EXECUTE grant, never an internal permission
  failure.
- **Transport.** `POST /org` (`src/app/org/route.ts`) reads the form, calls the service, and
  redirects: home on success, back to the create-org screen with the error code on failure. The
  proxy already CSRF-checks every state-changing request, so the mutation is same-origin-gated.
- **Name bounds.** 1 to 100 characters after trimming — deliberately stricter than the
  database's own `check (length(btrim(name)) between 1 and 200)` constraint, so the two never
  conflict and the domain rule is the binding one. It can be widened up to that 200-character
  database limit without a data change; widening past 200 would also require a migration.

## Consequences

- Good: the one decision (the name rule) is pure and 100% unit-tested; the atomic create + admin
  grant is proven by the integration test, not asserted. The use-case is reusable by any future
  caller (an API, a bulk import) without copying validation or re-opening a write path.
- Good: fail-closed end to end. Empty and over-long names are refused before any write; a store
  failure and a signed-out caller are surfaced as error codes, never a 500 or a swallowed error.
- Honest limit / deferred: `POST /org` redirects a validation or gateway error to `/org/new`, the
  create-org screen path, which does not exist yet (it is being designed in Figma). Until that
  page lands an error redirect is a transient 404; success redirects to `/`, which exists. The
  page ships with the cloned frame in a following slice. There is no active-organization switch
  yet (UC30); a person with more than one organization, and choosing which is active, is a later
  slice.
- Cost: this adds the `application/tenancy` and `infrastructure/tenancy` layers. They mirror the
  existing `auth` layers exactly, so the shape is familiar, but it is more files than putting the
  logic in the handler. The cost buys testability and reuse (option 2's hidden cost).

## Confirmation

- `test/unit/tenancy/organization.test.ts` and `test/unit/tenancy/service.test.ts` cover the name
  rule and the use-case to 100% (empty, over-long, trimming, the gateway-failure propagation, and
  that validation short-circuits before the gateway is touched). Reverting the length check or the
  short-circuit turns a test red.
- `test/integration/tenancy-rls.test.ts` proves, against real Postgres, that `create_organization`
  makes the caller the new org's `admin`, and that a signed-out (anon) caller is refused
  (permission denied) and no organization is inserted.
- `test/unit/tenancy/supabase-gateway.test.ts` proves the adapter's error mapping itself: a
  `42501` (the real signed-out code) and a `28000` both map to `"not-authenticated"`, every other
  error and a missing row map to `"create-failed"`, and the row is returned on success. This backs
  the `@security` signed-out classification with the adapter's own code, not only the
  service-layer fake.
- A `@security`/behavioral Gherkin feature (`features/tenancy/create-organization.feature`, 6
  scenarios: happy, trim, empty, too-long, store-failure, signed-out) is in the shared index and
  runs strict in CI.
- The architecture gate (`npm run check:architecture`) keeps the domain pure and the dependency
  direction inward; judge-arch reviewed this change in fresh context.
