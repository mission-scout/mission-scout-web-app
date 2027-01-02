# UC-88 — the "Join the Waitlist" popup (repo ADR-0039).
# These behavioral scenarios are the spec. They are ENFORCED on every CI run by the checks
# noted on each scenario, each with its own discriminating test (verifiable-quality-gates),
# so the behavior cannot regress silently.
#
#   Enforced by: apps/site/scripts/check-aeo.mjs        (discriminating test: test/check-aeo.test.mjs)
#                apps/site/e2e/waitlist-popup.spec.ts   (runs in chromium + firefox + webkit)

@audience:visitor @usecase:join-waitlist @quality:functional
Feature: Join the waitlist from the public home page
  A visitor who wants early access can open the Mission Scout waitlist form in a popup from
  any "Join the Waitlist" button, without the page shipping third-party JavaScript to everyone
  or losing its answer-engine readability.

  @category:happy @severity:high
  Scenario: Clicking a waitlist button opens the waitlist form in-page
    # Enforced by waitlist-popup.spec.ts: the popup opens and the page does not navigate away.
    Given a visitor opens the home page
    When they activate a "Join the Waitlist" call to action
    Then the Mission Scout waitlist form opens in a popup over the page
    And they are not taken away from the home page

  @category:happy @severity:medium
  Scenario: Every waitlist call to action opens the same form
    # Enforced by waitlist-popup.spec.ts: all seven CTAs carry the popup trigger attributes.
    Given a visitor opens the home page
    Then each of the seven "Join the Waitlist" controls — in the nav, the hero, the early-access
      band, their mobile equivalents, and the footer — opens the waitlist form

  @category:error @severity:high @quality:security
  Scenario: No third-party script reaches a visitor who never clicks
    # Enforced by check-aeo (no <script src> in the built HTML; one allow-listed inline loader)
    # and waitlist-popup.spec.ts (zero fillout.com requests before any click).
    Given a visitor opens the home page
    Then the initial HTTP response contains no third-party script
    And the only client script is the one reviewed inline waitlist loader

  @category:boundary @severity:high @quality:security
  Scenario: The third-party form script loads only on interaction, only from the pinned origin
    # Enforced by waitlist-popup.spec.ts: the request fires only after the click, and its URL is
    # exactly https://server.fillout.com/embed/v1/.
    Given a visitor opens the home page
    When they activate a "Join the Waitlist" call to action for the first time
    Then the Fillout embed script is fetched once, from https://server.fillout.com/embed/v1/
    And nothing is fetched from that origin until that click

  @category:boundary @severity:medium @quality:accessibility
  Scenario: The waitlist control works without JavaScript
    # Enforced by waitlist-popup.spec.ts (javaScriptEnabled:false): the control is a plain link
    # to the hosted form, so the waitlist is still reachable.
    Given a visitor whose browser has JavaScript disabled
    When they activate a "Join the Waitlist" call to action
    Then they are taken to the hosted waitlist form at https://forms.fillout.com/t/w2gwd5KSBGus
