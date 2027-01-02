# UC-86 — the public marketing home page (repo ADR-0028).
# These behavioral scenarios are the spec. They are ENFORCED on every CI run by the drift
# checks noted on each scenario, each of which has its own discriminating test
# (verifiable-quality-gates), so the behavior cannot regress silently.
#
#   Enforced by: apps/site/scripts/check-aeo.mjs  (discriminating test: test/check-aeo.test.mjs)
#   Also exercised: the Astro build must succeed (npm run build) for the artifacts to exist.

@audience:visitor @usecase:public-home-page @quality:functional
Feature: Public marketing home page
  A visitor who has never heard of Mission Scout can understand what it does from a fast,
  accessible page whose content is present in the first HTTP response.

  @category:happy @severity:high
  Scenario: A visitor sees what Mission Scout does in the first response
    # Enforced by check-aeo: zero client scripts + exactly one <h1> + answer-first content in the built HTML.
    Given a visitor opens the home page
    Then the page arrives as fully rendered HTML that needs no JavaScript to read
    And it shows exactly one main heading describing the product
    And a clear primary call to action to join the waitlist

  @category:happy @severity:medium
  Scenario: The primary call to action opens the waitlist form
    # The "Join the Waitlist" controls open the Fillout waitlist popup in-page (ADR-0039);
    # with JavaScript disabled they fall back to the hosted form. Full behaviour and its
    # security invariants are specified in waitlist-popup.feature.
    Given a visitor opens the home page
    When they activate a "Join the Waitlist" call to action
    Then the Mission Scout waitlist form opens for them to fill in

  @category:boundary @severity:medium
  Scenario: The page is usable on a small screen
    # Pixel-built from the approved Figma frames: the mobile frame (390px) drives layout below the
    # Bootstrap lg breakpoint (992px); the desktop frame (1440px) drives it at and above.
    Given a visitor on a small screen below the large breakpoint
    When the home page loads
    Then it shows the mobile layout in a single column with no horizontal scrolling
    And all text and controls remain legible and reachable

  @category:error @quality:accessibility @severity:high
  Scenario: The page is accessible
    # Enforced by check-aeo: the <main id="main"> landmark and single-h1 heading order;
    # remaining a11y (alt text, contrast, skip link) is in the source and the axe pass.
    Given a visitor using a keyboard or screen reader
    Then every section is a labelled landmark with a correct heading order
    And every decorative image is marked so assistive tech skips it
    And a visible skip link jumps to the main content
