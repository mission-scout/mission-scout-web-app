@quality:reliability
Feature: System health summary
  The platform reports a single health status from its dependency checks so
  operators can tell at a glance whether the service is fully up.

  @audience:internal @usecase:health-summary @category:happy @quality:reliability @severity:high
  Scenario: All dependencies up reports ok
    Given the dependency checks:
      | name  | up   |
      | db    | true |
      | redis | true |
    When the health is summarized
    Then the status is "ok"

  @audience:internal @usecase:health-summary @category:error @quality:reliability @severity:high
  Scenario: A dependency that is down reports degraded
    Given the dependency checks:
      | name  | up    |
      | db    | true  |
      | redis | false |
    When the health is summarized
    Then the status is "degraded"
    And the down dependencies include "redis"

  @audience:internal @usecase:health-summary @category:empty-overflow @quality:reliability @severity:low
  Scenario: No dependency checks reports ok
    Given there are no dependency checks
    When the health is summarized
    Then the status is "ok"
