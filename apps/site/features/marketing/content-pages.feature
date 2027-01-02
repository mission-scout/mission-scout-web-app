# UC-86 — the marketing site's footer content pages (repo ADR-0028).
# Accessibility, Privacy, and Terms pages, so the footer has no broken links at launch.
# These behavioral scenarios are ENFORCED on every CI run by the accessibility gate.
#
#   Enforced by: apps/site/e2e/a11y.spec.ts (axe WCAG 2.2 A/AA + structural, over every route,
#   in Chromium, Firefox, and WebKit). The ROUTES list there includes /accessibility, /privacy,
#   and /terms, so a regression on any of them fails the build.
#   Also exercised: the Astro build must succeed (npm run build) for the pages to exist.

@audience:visitor @usecase:footer-content-pages @quality:functional
Feature: Footer content pages
  A visitor can open the Accessibility, Privacy, and Terms pages from the footer, read them on
  any device, and use them with a keyboard or screen reader.

  @category:happy @severity:medium
  Scenario Outline: A footer link opens a real, readable page
    # Enforced by the Astro build producing <route>/index.html, and by a11y.spec.ts covering <route>.
    Given a visitor on any page of the marketing site
    When they follow the "<link>" link in the footer
    Then they reach the "<route>" page with a clear heading and readable content
    And the page is not a broken link

    Examples:
      | link          | route          |
      | Accessibility | /accessibility |
      | Privacy       | /privacy       |
      | Terms         | /terms         |

  @category:error @quality:accessibility @severity:high
  Scenario Outline: Each content page is accessible
    # Enforced by a11y.spec.ts: axe WCAG 2.2 A/AA + one <h1>, <main> landmark, skip link,
    # visible focus, and no horizontal scroll at 320px, run on <route> in three browser engines.
    Given a visitor using a keyboard or screen reader
    When they open the "<route>" page
    Then it passes the automated WCAG 2.2 AA checks with no violations
    And it has one main heading, a main landmark, and a working skip link
    And it does not scroll horizontally at a 320px width

    Examples:
      | route          |
      | /accessibility |
      | /privacy       |
      | /terms         |

  @category:boundary @severity:low
  Scenario: The legal pages are clearly marked as not yet final
    # Privacy and Terms are honest working summaries pending legal review before public launch.
    Given a visitor opens the Privacy or Terms page
    Then a clear notice says the content is a working summary, not the final policy
