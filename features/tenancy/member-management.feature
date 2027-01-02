@security @quality:security
Feature: Manage an organization's members safely
  Member management is admin-only, an organization can never be left with no
  admin, and an invite is validated before it is stored. The DATABASE enforces all
  of this authoritatively — admin-only row-level security, a race-proof last-admin
  trigger, normalized-email uniqueness, and single-use token redemption — proven
  against a real Postgres by test/integration/member-management-rls.test.ts. These
  scenarios bind the application-layer guards that validate input and refuse an
  orphaning change at the edge, before a call reaches the database, so the app
  never acts outside the rules even as a second layer (repo ADR-0024; requirements
  ADR-0009; use cases UC31-33).

  @audience:admin @usecase:invite-validate-email @category:happy @severity:high @adr:0024 @owasp:Authorization
  Scenario: An admin invites a valid email, which is normalized
    Given a member-management edge
    When an admin invites the email "  Dana@Example.ORG "
    Then the invite email is accepted as "dana@example.org"

  @audience:admin @usecase:invite-validate-email @category:error @severity:high @adr:0024 @owasp:Authorization
  Scenario: An empty email is refused at the edge
    Given a member-management edge
    When an admin invites the email "   "
    Then the invite email is refused as "empty"

  @audience:admin @usecase:invite-validate-role @category:boundary @severity:high @adr:0024 @owasp:Authorization
  Scenario: Only member and admin are valid roles
    Given a member-management edge
    When an admin assigns the role "owner"
    Then the role is refused as "invalid-role"

  @audience:admin @usecase:invite-validate-role @category:happy @severity:medium @adr:0024 @owasp:Authorization
  Scenario: The admin role is valid
    Given a member-management edge
    When an admin assigns the role "admin"
    Then the role is accepted as "admin"

  @audience:admin @usecase:last-admin @category:happy @severity:high @adr:0024 @owasp:Authorization
  Scenario: An admin may be removed or demoted while another admin remains
    Given a member-management edge
    When an admin change would leave 1 other admin
    Then the change is permitted

  @audience:admin @usecase:last-admin @category:permission @severity:critical @adr:0024 @owasp:Authorization
  Scenario: The final admin cannot be removed or demoted
    Given a member-management edge
    When an admin change would leave 0 other admins
    Then the change is refused as "would-orphan-organization"

  @audience:user @usecase:redeem-invite @category:happy @severity:high @adr:0024 @owasp:Authorization
  Scenario: A pending, unexpired invite may be redeemed
    Given a member-management edge
    When a pending invite that is still in date is opened
    Then redemption is permitted

  @audience:user @usecase:redeem-invite @category:negative @severity:high @adr:0024 @owasp:Authorization
  Scenario: A used or revoked invite cannot be redeemed
    Given a member-management edge
    When an accepted invite is opened
    Then redemption is refused as "not-pending"

  @audience:user @usecase:redeem-invite @category:boundary @severity:high @adr:0024 @owasp:Authorization
  Scenario: An expired invite cannot be redeemed
    Given a member-management edge
    When a pending invite that has expired is opened
    Then redemption is refused as "expired"
