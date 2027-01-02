@security @quality:security
Feature: Protect every screen with security headers and a strict content policy

  Every response carries a strict, nonce-based Content Security Policy plus the
  framing, referrer, transport, and sniffing headers that limit what a script
  injection, a framing attack, or a referrer leak can do (requirements ADR-0044).
  These scenarios bind the decisions to the pure policy module that owns them
  (src/domain/security/headers.ts); that the browser then enforces the policy, and
  that the app's own scripts still run under it, is proven by the end-to-end header
  test (test/e2e/security-headers.spec.ts).

  @audience:user @usecase:security-headers @category:happy @severity:critical @adr:0044 @owasp:Content_Security_Policy
  Scenario: Every screen carries a strict nonce-based content security policy
    Given the security policy is built for a production response
    Then script trust is rooted in the per-request nonce
    And the policy allows no inline or eval script

  @audience:user @usecase:security-headers @category:negative @severity:critical @adr:0044 @owasp:Content_Security_Policy
  Scenario: An inline script without the nonce is not allowed to run
    Given the security policy is built for a production response
    Then an inline script without the nonce is forbidden by the script policy

  @audience:user @usecase:security-headers @category:boundary @severity:high @adr:0044 @owasp:Clickjacking_Defense
  Scenario: Framing the app is denied on every screen
    Given the security policy is built for a production response
    Then framing is denied by both frame-ancestors and X-Frame-Options

  @audience:user @usecase:security-headers @category:boundary @severity:medium @adr:0044 @owasp:HTTP_Headers
  Scenario: No referrer is leaked to an outside site
    Given the security policy is built for a production response
    Then the response tells the browser to send no referrer

  @audience:user @usecase:security-headers @category:happy @severity:high @adr:0044 @owasp:HTTP_Strict_Transport_Security
  Scenario: Transport is pinned to HTTPS at preload strength and MIME sniffing is refused
    Given the security policy is built for a production response
    Then strict transport security is sent at preload strength
    And content type sniffing is refused

  @audience:user @usecase:security-headers @category:boundary @severity:medium @adr:0034 @owasp:HTTP_Headers
  Scenario: Powerful device features are denied and the legacy XSS auditor is off
    Given the security policy is built for a production response
    Then the powerful browser features the app never uses are denied
    And the legacy browser XSS auditor is disabled in favour of the content policy

  @audience:user @usecase:security-headers @category:happy @severity:high @adr:0023 @owasp:Content_Security_Policy
  Scenario: A secure origin force-upgrades any insecure subresource request
    Given the security policy is built for a production response
    Then insecure requests are force-upgraded to HTTPS

  @audience:user @usecase:security-headers @category:edge @severity:high @adr:0023 @owasp:Content_Security_Policy
  Scenario: An HTTP origin does not force-upgrade its subresources
    Given the security policy is built for an insecure HTTP response
    Then insecure requests are not force-upgraded
    And every other protection is still present

  @audience:user @usecase:security-headers @category:edge @severity:low @adr:0044 @owasp:Content_Security_Policy
  Scenario: Development relaxes only what the local tooling needs
    Given the security policy is built for local development
    Then eval is permitted for the development error overlay
    But the production policy still allows no inline or eval script
