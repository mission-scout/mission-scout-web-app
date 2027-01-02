# UC-87 — discoverable by search and answer engines (AEO/SEO) (repo ADR-0028).
# Behavioral spec, ENFORCED on every CI run by the drift checks noted on each scenario, each
# with its own discriminating test (verifiable-quality-gates). This is the "prevent drift
# with CI checks" guarantee for the marketing site's discoverability.
#
#   Enforced by: apps/site/scripts/check-aeo.mjs  (discriminating test: test/check-aeo.test.mjs)

@audience:crawler @usecase:aeo-seo-discoverability @quality:functional
Feature: Discoverable by search and answer engines
  Search engines and AI answer engines that do not run JavaScript can read, understand, and
  cite Mission Scout from the raw HTML, and only the app routes are kept out.

  @category:happy @severity:critical
  Scenario: Crawlers can read the content without running scripts
    # Enforced by check-aeo: the built page ships zero non-JSON-LD <script> tags.
    Given an AI answer-engine crawler that does not execute JavaScript
    When it fetches the home page
    Then the full content is present in the raw HTML response

  @category:happy @severity:high
  Scenario: Structured data describes the page
    # Enforced by check-aeo: a parseable JSON-LD @graph with all five node types.
    Given the home page HTML
    Then it contains a valid JSON-LD @graph with Organization, WebSite, SoftwareApplication, FAQPage and HowTo
    And a title, meta description, canonical URL, and Open Graph and Twitter tags

  @category:happy @severity:high
  Scenario: robots.txt invites answer engines and protects the app
    # Enforced by check-aeo: required crawlers named, no site-wide block, app routes disallowed, sitemap present, no nosnippet.
    Given the site robots.txt
    Then it names the answer-engine crawlers (Googlebot, Bingbot, GPTBot, OAI-SearchBot, PerplexityBot, ClaudeBot, Google-Extended, Applebot, CCBot and peers)
    And it disallows the app routes (/org, /auth, /api, /sign-in)
    And it lists the sitemap
    And it sets no nosnippet or noarchive directive

  @category:negative @severity:high
  Scenario: The app routes are never exposed to crawlers as marketing content
    # Enforced by check-aeo: each app route carries a Disallow; a site-wide Disallow: / is rejected.
    Given the site robots.txt
    When a crawler reads the rules for any user agent
    Then the authenticated app routes are disallowed
    And no rule blocks the whole site from every crawler
