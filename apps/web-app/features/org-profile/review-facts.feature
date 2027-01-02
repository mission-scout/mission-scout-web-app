Feature: Review and confirm proposed facts
  After the agent proposes facts from an organization's website and files (UC78), a member
  reviews each one: confirm keeps it as a trusted fact, reject discards it. Nothing is a
  trusted fact until the member confirms it, a fact can be reviewed only once, and only a
  member of the organization can review its facts (UC79; repo ADR-0040).

  @audience:member @usecase:review-org-facts @category:happy @quality:functional @severity:high
  Scenario: A member confirms a proposed draft fact
    Given a member with a proposed draft fact awaiting review
    When the member confirms the fact
    Then the fact is confirmed

  @audience:member @usecase:review-org-facts @category:happy @quality:functional @severity:high
  Scenario: A member rejects a proposed draft fact
    Given a member with a proposed draft fact awaiting review
    When the member rejects the fact
    Then the fact is rejected

  @audience:member @usecase:review-org-facts @category:negative @quality:security @severity:critical
  Scenario: A fact can be reviewed only once
    Given a member with a proposed draft fact awaiting review
    When the member confirms the fact
    And the member reviews the fact again
    Then the review is refused because the fact is not reviewable
    And the fact stays confirmed

  @audience:member @usecase:review-org-facts @category:permission @quality:security @severity:critical
  Scenario: A member of another organization cannot review the fact
    Given a member with a proposed draft fact awaiting review
    When a member of another organization tries to confirm the fact
    Then the review is refused because the fact is not reviewable
    And the fact is still a draft
