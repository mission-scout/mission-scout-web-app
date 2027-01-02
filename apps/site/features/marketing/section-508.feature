# Section 508 / WCAG 2.0 A+AA conformance for the marketing site (repo ADR-0040, ADR-0028).
# These behavioral scenarios are the spec for accessibility. They are ENFORCED on every CI run by
# the drift checks named on each scenario, each with its own discriminating test
# (verifiable-quality-gates), so a 508 barrier cannot regress silently on any page.
#
#   Enforced by: apps/site/scripts/check-perf-budget.mjs  (discriminating tests: test/check-perf-budget.test.mjs)
#                apps/site/e2e/a11y.spec.ts               (axe WCAG 2.2 A/AA, Chromium + Firefox + WebKit)
#   Criterion-by-criterion map: apps/site/docs/section-508-conformance.md

@audience:assistive-tech @usecase:section-508-conformance @quality:accessibility
Feature: Section 508 accessibility holds on every built page
  A screen-reader, keyboard, magnifier, or voice user can perceive, navigate, and operate every
  marketing page, and every mechanically-decidable Section 508 criterion is proven on every build.

  @category:happy @severity:critical
  Scenario: The page exposes a complete, named landmark structure
    # Enforced by check-perf-budget.mjs: exactly one <main>, a <header> and <footer>, and an
    # accessible name on every <nav> and <section>.
    Given any built marketing page
    When a screen-reader user lists the page's landmarks
    Then they find one main region, a banner, a contentinfo, and named navigation and regions

  @category:happy @severity:critical
  Scenario: Headings form a real, unskipped outline
    # Enforced by check-perf-budget.mjs (WCAG 1.3.1 / 2.4.6): at least one <h1>, no skipped levels,
    # and no "paragraph styled as a heading" (aria-labelledby must resolve to a heading).
    Given any built marketing page
    When a screen-reader user navigates by heading
    Then there is a top-level heading and every prominent title is a real heading in order

  @category:error @severity:critical
  Scenario: A headline marked up as a styled paragraph fails the build
    # Discriminating test: a section whose aria-labelledby points to a <p> makes the gate exit non-zero.
    Given a page whose most prominent text is a <p> styled to look like a heading
    When the accessibility gate runs
    Then the build fails and names WCAG 1.3.1

  @category:happy @severity:high
  Scenario: Every page is zoomable, titled, and language-tagged
    # Enforced by check-perf-budget.mjs: <html lang>, a non-empty <title>, and a viewport that does
    # not disable zoom (WCAG 3.1.1, 2.4.2, 1.4.4).
    Given any built marketing page
    When a low-vision user zooms to 200% and a screen reader announces the page
    Then the content reflows without loss and the page's language and title are announced

  @category:happy @severity:high
  Scenario: Keyboard users can bypass repeated blocks and follow a logical focus order
    # Enforced by check-perf-budget.mjs: a skip link targets the main landmark, and no positive
    # tabindex distorts the order (WCAG 2.4.1, 2.4.3).
    Given a keyboard user on any built marketing page
    When they press Tab from the top of the page
    Then a "skip to content" link is offered first and focus then follows the source order

  @category:happy @severity:high
  Scenario: Every image has a text alternative and links describe their purpose
    # Enforced by check-perf-budget.mjs (WCAG 1.1.1, 2.4.4) and axe (image-alt, link-name).
    Given any built marketing page
    When a screen-reader user encounters the images and links
    Then every image has an alt attribute and no link's accessible name is a vague phrase

  @category:error @severity:high
  Scenario: A vague link name or an alt-less image fails the build
    # Discriminating tests: a bare "Source"/"read more" link, or an <img> with no alt, exits non-zero.
    Given a page with a link named only "Source" or an image with no alt attribute
    When the accessibility gate runs
    Then the build fails and names WCAG 2.4.4 or 1.1.1

  @category:boundary @severity:medium
  Scenario: IDs are unique and no auto-moving or autoplaying content is present
    # Enforced by check-perf-budget.mjs (WCAG 4.1.1, 2.2.2, 2.3.1): duplicate ids, <marquee>/<blink>,
    # or autoplaying media without controls fail the build.
    Given any built marketing page
    When the markup is parsed
    Then all ids are unique and there is no marquee, blink, or uncontrolled autoplaying media

  @category:happy @severity:medium
  Scenario: Contrast and name/role/value hold in every browser engine
    # Enforced by axe in e2e/a11y.spec.ts across Chromium, Firefox, and WebKit (WCAG 1.4.3, 4.1.2).
    Given any built marketing page rendered in a supported browser engine
    When axe evaluates the page
    Then text meets the minimum contrast ratio and every control exposes a name, role, and value
