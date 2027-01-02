Feature: Build the organization profile from a website and files
  A member gives their organization's website and files, and the agent proposes facts
  mapped to the profile template — each a draft, with its source and a confidence level —
  then recommends what is still worth adding, grouped by the four readiness areas. Nothing
  is a trusted fact until the member reviews it (UC78; repo ADR-0033).

  @audience:member @usecase:build-org-profile @category:happy @quality:functional @severity:high
  Scenario: A website and files yield proposed facts mapped to the profile template
    Given a member building their organization's profile
    And the agent can read a mission statement and a program from the sources
    When the member builds the profile from the website "https://riverbendarts.org" and files
    Then the proposed facts are mapped to profile template facets
    And every proposed fact is stored as a draft

  @audience:member @usecase:build-org-profile @category:happy @quality:compliance @severity:high
  Scenario: Each proposed fact points to its source and a confidence level
    Given a member building their organization's profile
    And the agent can read a mission statement and a program from the sources
    When the member builds the profile from the website "https://riverbendarts.org" and files
    Then each proposed fact shows the source it came from and a confidence level

  @audience:member @usecase:build-org-profile @category:happy @quality:functional @severity:medium
  Scenario: The agent recommends facts to add, grouped by the readiness areas
    Given a member building their organization's profile
    And the agent can read a mission statement and a program from the sources
    When the member builds the profile from the website "https://riverbendarts.org" and files
    Then the recommendations are grouped by the four readiness areas

  @audience:member @usecase:build-org-profile @category:edge @quality:functional @severity:medium
  Scenario: A missing fact is explained by the funding it helps unlock
    Given a member building their organization's profile
    And the agent can read a mission statement and a program from the sources
    When the member builds the profile from the website "https://riverbendarts.org" and files
    Then a missing fact names the kind of funding it helps win

  @audience:member @usecase:build-org-profile @category:adverse @quality:security @severity:critical
  Scenario: A login-gated or banned URL is refused by the source gate
    Given a member building their organization's profile
    When the member builds the profile from the website "https://riverbendarts.org/login" and files
    Then the build is refused by the source gate

  @audience:member @usecase:build-org-profile @category:adverse @quality:security @severity:critical
  Scenario: A private or internal URL is refused by the source gate
    Given a member building their organization's profile
    When the member builds the profile from the website "http://169.254.169.254/latest/" and files
    Then the build is refused by the source gate

  @audience:member @usecase:build-org-profile @category:error @quality:functional @severity:medium
  Scenario: An unreadable or unsupported file is rejected
    Given a member building their organization's profile
    When the member builds the profile from a file of type "image/png" sized 2000 bytes
    Then the file is rejected with a clear reason

  @audience:member @usecase:build-org-profile @category:boundary @quality:performance @severity:medium
  Scenario: A very large but valid document is handled without blocking
    Given a member building their organization's profile
    And the agent can read a mission statement and a program from the sources
    When the member builds the profile from a file of type "application/pdf" sized 20000000 bytes
    Then the document is accepted and handed to the extractor

  @audience:member @usecase:build-org-profile @category:negative @quality:security @severity:high
  Scenario: No fact is saved as confirmed without the member's review
    Given a member building their organization's profile
    And the agent can read a mission statement and a program from the sources
    When the member builds the profile from the website "https://riverbendarts.org" and files
    Then no proposed fact is confirmed and they all remain drafts
