@security @quality:security
Feature: See only your own organization's data after signing in
  The tenant is the organization. Row-level security in Postgres is the
  AUTHORITATIVE isolation control, proven against a real database by
  test/integration/tenancy-rls.test.ts. These scenarios bind the application-layer
  guard that refuses any organization the caller does not belong to — the
  defense-in-depth second layer, so the app never acts outside the caller's
  organizations even before a query reaches the database (repo ADR-0013;
  requirements ADR-0009 and ADR-0024).

  @audience:member @usecase:tenant-active-org @category:happy @severity:high @adr:0013 @owasp:Authorization
  Scenario: A member may act in an organization they belong to
    Given a member of organization "A" with role "admin"
    When they request to act in organization "A"
    Then acting is permitted with role "admin"

  @audience:member @usecase:tenant-active-org @category:permission @severity:critical @adr:0013 @owasp:Authorization
  Scenario: A member cannot act in an organization they do not belong to
    Given a member of only organization "A"
    When they request to act in organization "B"
    Then acting is refused as "not-a-member"

  @audience:user @usecase:tenant-active-org @category:negative @severity:critical @adr:0013 @owasp:Authorization
  Scenario: A user with no membership can act in no organization
    Given a user with no organization membership
    When they request to act in organization "A"
    Then acting is refused as "not-a-member"

  @audience:member @usecase:tenant-active-org @category:boundary @severity:high @adr:0013 @owasp:Authorization
  Scenario: A member acts with the role of the organization they act in
    Given a member of organization "A" with role "member" and organization "B" with role "admin"
    When they request to act in organization "B"
    Then acting is permitted with role "admin"
