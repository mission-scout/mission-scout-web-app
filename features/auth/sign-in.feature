@security @quality:security
Feature: Sign in securely and reach only what the role permits
  UC21. Google-only sign-in behind a backend-for-frontend: the app holds the
  session server-side, proves every state-changing request is same-origin,
  enforces the flat role model on the server, links a federated identity by
  issuer and subject, activates membership only on an invited and verified email,
  and never bounces a freshly signed-in user off-site. These scenarios bind the
  security DECISIONS to the pure domain rules that own them (requirements
  ADR-0041 / ADR-0048 / ADR-0042); the HTTP, cookie, and Supabase wiring that
  carries them is covered by the route and integration tests in a later slice.

  # --- Session lifetime (requirements ADR-0048, server-side expiry) -----------

  @audience:user @usecase:auth-session @category:happy @severity:high @adr:0048 @owasp:Session_Management
  Scenario: A session within both limits stays valid
    Given a session issued 10 minutes ago and last active 1 minute ago
    When the session is evaluated
    Then the session is valid

  @audience:user @usecase:auth-session @category:timeout @severity:high @adr:0048 @owasp:Session_Management
  Scenario: A session idle past the limit is denied and needs a fresh sign-in
    Given a session issued 90 minutes ago and last active 61 minutes ago
    When the session is evaluated
    Then the session is rejected as "idle"

  @audience:user @usecase:auth-session @category:timeout @severity:high @adr:0048 @owasp:Session_Management
  Scenario: A session past the absolute cap is denied even when recently active
    Given a session issued 25 hours ago and last active 1 minute ago
    When the session is evaluated
    Then the session is rejected as "absolute"

  @audience:user @usecase:auth-session @category:negative @severity:critical @adr:0041 @owasp:Session_Management
  Scenario: A tampered session clock is rejected, not trusted
    Given a session whose last activity precedes its issuance
    When the session is evaluated
    Then the session is rejected as "malformed"

  # --- CSRF on state-changing requests (requirements ADR-0041 decision 6/11/12) -

  @audience:user @usecase:auth-csrf @category:happy @severity:high @adr:0041 @owasp:Cross-Site_Request_Forgery_Prevention
  Scenario: A same-origin state-changing request is allowed
    Given a "POST" request with Sec-Fetch-Site "same-origin"
    When the request's origin is checked
    Then the request is allowed

  @audience:user @usecase:auth-csrf @category:negative @severity:critical @adr:0041 @owasp:Cross-Site_Request_Forgery_Prevention
  Scenario: A cross-site state-changing request is refused
    Given a "POST" request with Sec-Fetch-Site "cross-site"
    When the request's origin is checked
    Then the request is refused as "cross-site"

  @audience:user @usecase:auth-csrf @category:adverse @severity:critical @adr:0041 @owasp:Cross-Site_Request_Forgery_Prevention
  Scenario: A request with no Fetch-Metadata and no trustworthy origin fails closed
    Given a "POST" request with no Fetch-Metadata and a null origin
    When the request's origin is checked
    Then the request is refused as "untrusted-origin"

  @audience:user @usecase:auth-csrf @category:boundary @severity:medium @adr:0041 @owasp:Cross-Site_Request_Forgery_Prevention
  Scenario: A lookalike origin is rejected by exact comparison
    Given a "POST" request with no Fetch-Metadata from origin "https://app.missionscout.example.attacker.com"
    When the request's origin is checked
    Then the request is refused as "untrusted-origin"

  @audience:user @usecase:auth-csrf @category:boundary @severity:low @adr:0041 @owasp:Cross-Site_Request_Forgery_Prevention
  Scenario: A safe method needs no forgery proof
    Given a "GET" request with Sec-Fetch-Site "cross-site"
    When the request's origin is checked
    Then the request is allowed

  # --- Flat role model (requirements ADR-0042, "fully flat") ------------------

  @audience:member @usecase:auth-rbac @category:permission @severity:critical @adr:0042 @owasp:Authorization
  Scenario: A member is denied a membership-management action
    Given a signed-in "member"
    When they attempt to "invite-member"
    Then the action is denied

  @audience:member @usecase:auth-rbac @category:happy @severity:high @adr:0042 @owasp:Authorization
  Scenario: A member may perform a general action
    Given a signed-in "member"
    When they attempt to "view-leads"
    Then the action is allowed

  @audience:admin @usecase:auth-rbac @category:happy @severity:high @adr:0042 @owasp:Authorization
  Scenario: An admin may manage membership
    Given a signed-in "admin"
    When they attempt to "remove-member"
    Then the action is allowed

  # --- Federated identity (requirements ADR-0041 decision 19/28/73) -----------

  @audience:user @usecase:auth-google @category:happy @severity:critical @adr:0041 @owasp:OAuth2
  Scenario: A verified Google identity is accepted and linked by issuer and subject
    Given a verified Google identity for our app
    When the identity is validated
    Then the identity is accepted
    And it is linked by issuer and subject

  @audience:user @usecase:auth-google @category:negative @severity:critical @adr:0041 @owasp:Email_Validation_and_Verification
  Scenario: A Google identity with an unverified email is refused
    Given a Google identity whose email is unverified
    When the identity is validated
    Then the identity is refused as "email-unverified"

  @audience:user @usecase:auth-google @category:adverse @severity:critical @adr:0041 @owasp:OAuth2
  Scenario: A token from an unexpected issuer is refused as a mix-up defence
    Given a Google identity from an unexpected issuer
    When the identity is validated
    Then the identity is refused as "issuer-mismatch"

  @audience:user @usecase:auth-google @category:boundary @severity:high @adr:0041 @owasp:OAuth2
  Scenario: A token minted for another audience is refused
    Given a Google identity for a different audience
    When the identity is validated
    Then the identity is refused as "audience-mismatch"

  @audience:user @usecase:auth-google @category:timeout @severity:high @adr:0041 @owasp:OAuth2
  Scenario: An expired token is refused
    Given a Google identity whose token has expired
    When the identity is validated
    Then the identity is refused as "expired"

  # --- Invite-gated activation (requirements ADR-0041 decision 19) ------------

  @audience:user @usecase:auth-invite @category:happy @severity:high @adr:0041 @owasp:Email_Validation_and_Verification
  Scenario: A verified email matching a pending invitation activates membership
    Given a pending invitation for "person@example.org"
    When "PERSON@example.org" signs in with a verified Google email
    Then membership is activated

  @audience:user @usecase:auth-invite @category:negative @severity:high @adr:0041 @owasp:Email_Validation_and_Verification
  Scenario: A verified email matching no invitation gets no access
    Given no invitations
    When "stranger@example.org" signs in with a verified Google email
    Then access is refused as "no-matching-invite"

  @audience:user @usecase:auth-invite @category:adverse @severity:high @adr:0041 @owasp:Email_Validation_and_Verification
  Scenario: An already-redeemed invitation cannot be reused
    Given an "accepted" invitation for "person@example.org"
    When "person@example.org" signs in with a verified Google email
    Then access is refused as "invite-not-pending"

  # --- Safe post-sign-in redirect (open-redirect defence) ---------------------

  @audience:user @usecase:auth-redirect @category:happy @severity:medium @owasp:Unvalidated_Redirects_and_Forwards
  Scenario: A local destination is kept after sign-in
    Given a requested destination "/leads"
    When the destination is made safe
    Then the destination is "/leads"

  @audience:user @usecase:auth-redirect @category:negative @severity:high @owasp:Unvalidated_Redirects_and_Forwards
  Scenario: An external destination is replaced with the app root
    Given a requested destination "https://evil.example/leads"
    When the destination is made safe
    Then the destination is "/"

  @audience:user @usecase:auth-redirect @category:boundary @severity:medium @owasp:Unvalidated_Redirects_and_Forwards
  Scenario: A protocol-relative destination is rejected
    Given a requested destination "//evil.example"
    When the destination is made safe
    Then the destination is "/"

  # --- Brokered identity verification (ADR-0005, Supabase-brokered Google) -----
  # Supabase, as the OIDC relying party, verifies the ID token's signature,
  # audience, issuer, and expiry during the code exchange and does not re-expose
  # the raw aud/exp. Our application policy re-checks the fields Supabase exposes:
  # the issuer we expect, a provider-verified email, and linking by issuer+subject.

  @audience:user @usecase:auth-brokered @category:happy @severity:critical @adr:0005 @owasp:OAuth2
  Scenario: A Supabase-brokered verified identity is accepted and linked by issuer and subject
    Given a brokered Google identity Supabase has verified
    When the brokered identity is verified
    Then the brokered identity is accepted
    And the brokered identity is linked by issuer and subject

  @audience:user @usecase:auth-brokered @category:negative @severity:critical @adr:0005 @owasp:Email_Validation_and_Verification
  Scenario: A brokered identity whose email is not provider-verified is refused
    Given a brokered Google identity whose email is not provider-verified
    When the brokered identity is verified
    Then the brokered identity is refused as "email-unverified"

  @audience:user @usecase:auth-brokered @category:adverse @severity:critical @adr:0005 @owasp:OAuth2
  Scenario: A brokered identity from an unexpected issuer is refused as a mix-up defence
    Given a brokered identity from an unexpected issuer
    When the brokered identity is verified
    Then the brokered identity is refused as "issuer-mismatch"

  @audience:user @usecase:auth-brokered @category:boundary @severity:high @adr:0005 @owasp:OAuth2
  Scenario: A brokered identity missing its subject fails closed
    Given a brokered Google identity with no subject
    When the brokered identity is verified
    Then the brokered identity is refused as "malformed"
