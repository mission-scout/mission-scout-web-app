# BDD scenario index

Generated from the `.feature` files by `scripts/gen-bdd-index.mjs`. Do not edit by hand; run `npm run bdd:index`.

**86** scenario(s) total.

| Domain | Feature | Scenario | Audiences | Use case | Category | Quality | Severity | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| auth | Sign in securely and reach only what the role permits | A brokered identity from an unexpected issuer is refused as a mix-up defence | user | auth-brokered | adverse | security | critical | covered |
| auth | Sign in securely and reach only what the role permits | A brokered identity missing its subject fails closed | user | auth-brokered | boundary | security | high | covered |
| auth | Sign in securely and reach only what the role permits | A brokered identity whose email is not provider-verified is refused | user | auth-brokered | negative | security | critical | covered |
| auth | Sign in securely and reach only what the role permits | A cross-site state-changing request is refused | user | auth-csrf | negative | security | critical | covered |
| auth | Sign in securely and reach only what the role permits | A Google identity with an unverified email is refused | user | auth-google | negative | security | critical | covered |
| auth | Sign in securely and reach only what the role permits | A local destination is kept after sign-in | user | auth-redirect | happy | security | medium | covered |
| auth | Sign in securely and reach only what the role permits | A lookalike origin is rejected by exact comparison | user | auth-csrf | boundary | security | medium | covered |
| auth | Sign in securely and reach only what the role permits | A member is denied a membership-management action | member | auth-rbac | permission | security | critical | covered |
| auth | Sign in securely and reach only what the role permits | A member may perform a general action | member | auth-rbac | happy | security | high | covered |
| auth | Sign in securely and reach only what the role permits | A protocol-relative destination is rejected | user | auth-redirect | boundary | security | medium | covered |
| auth | Sign in securely and reach only what the role permits | A request with no Fetch-Metadata and no trustworthy origin fails closed | user | auth-csrf | adverse | security | critical | covered |
| auth | Sign in securely and reach only what the role permits | A safe method needs no forgery proof | user | auth-csrf | boundary | security | low | covered |
| auth | Sign in securely and reach only what the role permits | A same-origin state-changing request is allowed | user | auth-csrf | happy | security | high | covered |
| auth | Sign in securely and reach only what the role permits | A session idle past the limit is denied and needs a fresh sign-in | user | auth-session | timeout | security | high | covered |
| auth | Sign in securely and reach only what the role permits | A session past the absolute cap is denied even when recently active | user | auth-session | timeout | security | high | covered |
| auth | Sign in securely and reach only what the role permits | A session within both limits stays valid | user | auth-session | happy | security | high | covered |
| auth | Sign in securely and reach only what the role permits | A Supabase-brokered verified identity is accepted and linked by issuer and subject | user | auth-brokered | happy | security | critical | covered |
| auth | Sign in securely and reach only what the role permits | A tampered session clock is rejected, not trusted | user | auth-session | negative | security | critical | covered |
| auth | Sign in securely and reach only what the role permits | A token from an unexpected issuer is refused as a mix-up defence | user | auth-google | adverse | security | critical | covered |
| auth | Sign in securely and reach only what the role permits | A token minted for another audience is refused | user | auth-google | boundary | security | high | covered |
| auth | Sign in securely and reach only what the role permits | A verified email matching a pending invitation activates membership | user | auth-invite | happy | security | high | covered |
| auth | Sign in securely and reach only what the role permits | A verified email matching no invitation gets no access | user | auth-invite | negative | security | high | covered |
| auth | Sign in securely and reach only what the role permits | A verified Google identity is accepted and linked by issuer and subject | user | auth-google | happy | security | critical | covered |
| auth | Sign in securely and reach only what the role permits | An admin may manage membership | admin | auth-rbac | happy | security | high | covered |
| auth | Sign in securely and reach only what the role permits | An already-redeemed invitation cannot be reused | user | auth-invite | adverse | security | high | covered |
| auth | Sign in securely and reach only what the role permits | An expired token is refused | user | auth-google | timeout | security | high | covered |
| auth | Sign in securely and reach only what the role permits | An external destination is replaced with the app root | user | auth-redirect | negative | security | high | covered |
| health | System health summary | A dependency that is down reports degraded | internal | health-summary | error | reliability | high | covered |
| health | System health summary | All dependencies up reports ok | internal | health-summary | happy | reliability | high | covered |
| health | System health summary | No dependency checks reports ok | internal | health-summary | empty-overflow | reliability | low | covered |
| org-profile | Build the organization profile from a website and files | A login-gated or banned URL is refused by the source gate | member | build-org-profile | adverse | security | critical | covered |
| org-profile | Build the organization profile from a website and files | A missing fact is explained by the funding it helps unlock | member | build-org-profile | edge | functional | medium | covered |
| org-profile | Build the organization profile from a website and files | A private or internal URL is refused by the source gate | member | build-org-profile | adverse | security | critical | covered |
| org-profile | Build the organization profile from a website and files | A very large but valid document is handled without blocking | member | build-org-profile | boundary | performance | medium | covered |
| org-profile | Build the organization profile from a website and files | A website and files yield proposed facts mapped to the profile template | member | build-org-profile | happy | functional | high | covered |
| org-profile | Build the organization profile from a website and files | An unreadable or unsupported file is rejected | member | build-org-profile | error | functional | medium | covered |
| org-profile | Build the organization profile from a website and files | Each proposed fact points to its source and a confidence level | member | build-org-profile | happy | compliance | high | covered |
| org-profile | Build the organization profile from a website and files | No fact is saved as confirmed without the member's review | member | build-org-profile | negative | security | high | covered |
| org-profile | Build the organization profile from a website and files | The agent recommends facts to add, grouped by the readiness areas | member | build-org-profile | happy | functional | medium | covered |
| org-profile | Review and confirm proposed facts | A fact can be reviewed only once | member | review-org-facts | negative | security | critical | covered |
| org-profile | Review and confirm proposed facts | A member confirms a proposed draft fact | member | review-org-facts | happy | functional | high | covered |
| org-profile | Review and confirm proposed facts | A member of another organization cannot review the fact | member | review-org-facts | permission | security | critical | covered |
| org-profile | Review and confirm proposed facts | A member rejects a proposed draft fact | member | review-org-facts | happy | functional | high | covered |
| security | Refuse automated traffic on the mutation endpoints | A bot is still refused even when the verdict is also marked bypassed | anonymous | bot-protection | negative | security | high | covered |
| security | Refuse automated traffic on the mutation endpoints | A detected bot is refused at the mutation endpoint | anonymous | bot-protection | permission | security | high | covered |
| security | Refuse automated traffic on the mutation endpoints | A human beginning sign-in is allowed through | anonymous | bot-protection | happy | security | high | covered |
| security | Refuse automated traffic on the mutation endpoints | A verdict BotID could not evaluate does not lock real users out | anonymous | bot-protection | boundary | security | medium | covered |
| security | Refuse automated traffic on the mutation endpoints | Even a verified crawler is refused on a mutation endpoint | user | bot-protection | adverse | security | high | covered |
| security | Protect every screen with security headers and a strict content policy | A secure origin force-upgrades any insecure subresource request | user | security-headers | happy | security | high | covered |
| security | Protect every screen with security headers and a strict content policy | An HTTP origin does not force-upgrade its subresources | user | security-headers | edge | security | high | covered |
| security | Protect every screen with security headers and a strict content policy | An inline script without the nonce is not allowed to run | user | security-headers | negative | security | critical | covered |
| security | Protect every screen with security headers and a strict content policy | Development relaxes only what the local tooling needs | user | security-headers | edge | security | low | covered |
| security | Protect every screen with security headers and a strict content policy | Every screen carries a strict nonce-based content security policy | user | security-headers | happy | security | critical | covered |
| security | Protect every screen with security headers and a strict content policy | Framing the app is denied on every screen | user | security-headers | boundary | security | high | covered |
| security | Protect every screen with security headers and a strict content policy | No referrer is leaked to an outside site | user | security-headers | boundary | security | medium | covered |
| security | Protect every screen with security headers and a strict content policy | Powerful device features are denied and the legacy XSS auditor is off | user | security-headers | boundary | security | medium | covered |
| security | Protect every screen with security headers and a strict content policy | Transport is pinned to HTTPS at preload strength and MIME sniffing is refused | user | security-headers | happy | security | high | covered |
| security | Block known-bad bots by user agent at the edge | A known-bad scraper is blocked at the edge | anonymous | ua-blocklist | happy | security | high | covered |
| security | Block known-bad bots by user agent at the edge | A real browser is allowed through | user | ua-blocklist | negative | security | critical | covered |
| security | Block known-bad bots by user agent at the edge | A request with no user agent is not blocked | anonymous | ua-blocklist | edge | security | medium | covered |
| security | Block known-bad bots by user agent at the edge | A verified AI crawler is allowed so AEO is never broken | anonymous | ua-blocklist | boundary | security | critical | covered |
| security | Block known-bad bots by user agent at the edge | A verified search crawler is allowed so SEO is never broken | anonymous | ua-blocklist | boundary | security | critical | covered |
| tenancy | Create an organization | A failure in the organization store is surfaced, not hidden | user | org-create | error | reliability | high | covered |
| tenancy | Create an organization | A javascript: website is refused so no dangerous scheme is ever stored | user | org-profile | negative | security | critical | covered |
| tenancy | Create an organization | A malformed country code is refused | user | org-profile | negative | functional | medium | covered |
| tenancy | Create an organization | A person creates an organization with a full profile, normalized before storage | user | org-profile | happy | functional | high | covered |
| tenancy | Create an organization | A signed-in person creates an organization | user | org-create | happy | functional | high | covered |
| tenancy | Create an organization | A signed-out caller cannot create an organization | anonymous | org-create | permission | security | critical | covered |
| tenancy | Create an organization | A website that is not a web address is refused | user | org-profile | negative | functional | medium | covered |
| tenancy | Create an organization | An empty organization name is refused before any write | user | org-create | empty-overflow | functional | high | covered |
| tenancy | Create an organization | An organization name past the maximum length is refused | user | org-create | boundary | functional | medium | covered |
| tenancy | Create an organization | An organization with only the required name is created, leaving the profile empty | user | org-profile | boundary | functional | low | covered |
| tenancy | Create an organization | Surrounding whitespace in the name is trimmed before it is stored | user | org-create | edge | functional | medium | covered |
| tenancy | See only your own organization's data after signing in | A member acts with the role of the organization they act in | member | tenant-active-org | boundary | security | high | covered |
| tenancy | See only your own organization's data after signing in | A member cannot act in an organization they do not belong to | member | tenant-active-org | permission | security | critical | covered |
| tenancy | See only your own organization's data after signing in | A member may act in an organization they belong to | member | tenant-active-org | happy | security | high | covered |
| tenancy | See only your own organization's data after signing in | A user with no membership can act in no organization | user | tenant-active-org | negative | security | critical | covered |
| tenancy | Manage an organization's members safely | A pending, unexpired invite may be redeemed | user | redeem-invite | happy | security | high | covered |
| tenancy | Manage an organization's members safely | A used or revoked invite cannot be redeemed | user | redeem-invite | negative | security | high | covered |
| tenancy | Manage an organization's members safely | An admin invites a valid email, which is normalized | admin | invite-validate-email | happy | security | high | covered |
| tenancy | Manage an organization's members safely | An admin may be removed or demoted while another admin remains | admin | last-admin | happy | security | high | covered |
| tenancy | Manage an organization's members safely | An empty email is refused at the edge | admin | invite-validate-email | error | security | high | covered |
| tenancy | Manage an organization's members safely | An expired invite cannot be redeemed | user | redeem-invite | boundary | security | high | covered |
| tenancy | Manage an organization's members safely | Only member and admin are valid roles | admin | invite-validate-role | boundary | security | high | covered |
| tenancy | Manage an organization's members safely | The admin role is valid | admin | invite-validate-role | happy | security | medium | covered |
| tenancy | Manage an organization's members safely | The final admin cannot be removed or demoted | admin | last-admin | permission | security | critical | covered |
