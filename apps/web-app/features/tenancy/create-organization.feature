Feature: Create an organization
  A signed-in person names a new organization and becomes its admin (UC29; repo
  ADR-0016, requirements ADR-0024 and ADR-0005). Naming is the one pure decision
  and is validated before any write. The privileged insert and the admin grant
  happen atomically inside the create_organization database function, which is
  proven against a real Postgres by test/integration/tenancy-rls.test.ts (the
  caller becomes the org's admin, and a signed-out caller is refused). These
  scenarios bind the application use-case: what it accepts, what it refuses before
  it touches the store, and that a store failure is surfaced, never swallowed.

  @audience:user @usecase:org-create @category:happy @quality:functional @severity:high @adr:0016
  Scenario: A signed-in person creates an organization
    Given a signed-in person and a working organization store
    When they create an organization named "Helping Hands"
    Then the organization "Helping Hands" is created

  @audience:user @usecase:org-create @category:edge @quality:functional @severity:medium @adr:0016
  Scenario: Surrounding whitespace in the name is trimmed before it is stored
    Given a signed-in person and a working organization store
    When they create an organization named "  Helping Hands  "
    Then the organization "Helping Hands" is created

  @audience:user @usecase:org-create @category:empty-overflow @quality:functional @severity:high @adr:0016
  Scenario: An empty organization name is refused before any write
    Given a signed-in person and a working organization store
    When they create an organization named ""
    Then creating is refused as "empty"
    And the organization store is not called

  @audience:user @usecase:org-create @category:boundary @quality:functional @severity:medium @adr:0016
  Scenario: An organization name past the maximum length is refused
    Given a signed-in person and a working organization store
    When they create an organization whose name is 101 characters long
    Then creating is refused as "too-long"
    And the organization store is not called

  @audience:user @usecase:org-create @category:error @quality:reliability @severity:high @adr:0016
  Scenario: A failure in the organization store is surfaced, not hidden
    Given a signed-in person and a failing organization store
    When they create an organization named "Helping Hands"
    Then creating is refused as "create-failed"

  @audience:anonymous @usecase:org-create @category:permission @quality:security @severity:critical @adr:0016 @owasp:Authorization
  Scenario: A signed-out caller cannot create an organization
    Given a signed-out caller
    When they create an organization named "Helping Hands"
    Then creating is refused as "not-authenticated"
    And no organization is created

  # ── Profile facts (UC29 rich flow; repo ADR-0021) ───────────────────────────
  # The optional, recommended facts the create-org screen collects: website, legal
  # entity, country, region. A blank one is accepted (optional); a non-blank one is
  # validated and normalized before any write.

  @audience:user @usecase:org-profile @category:happy @quality:functional @severity:high @adr:0021
  Scenario: A person creates an organization with a full profile, normalized before storage
    Given a signed-in person and a working organization store
    When they create an organization with these details:
      | name         | Helping Hands              |
      | website      |   https://helpinghands.org |
      | legal entity | 501(c)(3)                  |
      | country      | us                         |
      | region       | California                 |
    Then the organization "Helping Hands" is created
    And the stored organization website is "https://helpinghands.org"
    And the stored organization country is "US"

  @audience:user @usecase:org-profile @category:negative @quality:security @severity:critical @adr:0021 @owasp:Cross_Site_Scripting_Prevention
  Scenario: A javascript: website is refused so no dangerous scheme is ever stored
    Given a signed-in person and a working organization store
    When they create an organization named "Helping Hands" with website "javascript:alert(1)"
    Then creating is refused as "website-invalid"
    And the organization store is not called

  @audience:user @usecase:org-profile @category:negative @quality:functional @severity:medium @adr:0021
  Scenario: A website that is not a web address is refused
    Given a signed-in person and a working organization store
    When they create an organization named "Helping Hands" with website "helpinghands.org"
    Then creating is refused as "website-invalid"
    And the organization store is not called

  @audience:user @usecase:org-profile @category:negative @quality:functional @severity:medium @adr:0021
  Scenario: A malformed country code is refused
    Given a signed-in person and a working organization store
    When they create an organization named "Helping Hands" in country "usa"
    Then creating is refused as "country-invalid"
    And the organization store is not called

  @audience:user @usecase:org-profile @category:boundary @quality:functional @severity:low @adr:0021
  Scenario: An organization with only the required name is created, leaving the profile empty
    Given a signed-in person and a working organization store
    When they create an organization with these details:
      | name | Helping Hands |
    Then the organization "Helping Hands" is created
    And the stored organization has no website
