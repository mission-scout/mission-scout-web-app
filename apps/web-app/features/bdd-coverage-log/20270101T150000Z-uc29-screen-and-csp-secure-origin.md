---
date: 2027-01-01
change: feat/create-org-screen (UC29 Step-1 screen + CSP secure-origin fix)
event: added
gate: check-gherkin-valid OK; check-bdd-tags OK; gen-bdd-index --check OK; check-bdd-coverage OK; check:adr OK (ADR-0022, ADR-0023); check:security-coverage OK; test:bdd passed (53 scenarios); unit coverage 100% (258 tests); e2e 27 passed on Chromium/Firefox/WebKit; typecheck OK
---

# Create-org screen (UC29 Step 1) and the CSP secure-origin directive fix

Two things land together. The **create-org Step-1 screen** (`/org/new`, repo ADR-0022),
cloned from the approved Figma frame — the app shell, the stepper, and the profile form
that posts to `POST /org`. And a **Content Security Policy fix** (repo ADR-0023) that the
screen's cross-browser a11y scan surfaced.

## Scenarios added (2, `@usecase:security-headers @adr:0023`)

In `features/security/headers.feature`, bound to the pure policy module
(`src/domain/security/headers.ts`) in `features/steps/security.steps.ts`:

- **A secure origin force-upgrades any insecure subresource request** — `@audience:user @category:happy @quality:security @severity:high @owasp:Content_Security_Policy`
- **An HTTP origin does not force-upgrade its subresources** — `@audience:user @category:edge @quality:security @severity:high @owasp:Content_Security_Policy` (also asserts every other protection stays present)

## Why the CSP change (ADR-0023)

`upgrade-insecure-requests` is a secure-origin directive. The create-org screen is the
first **styled** page run through the cross-browser accessibility scan (ADR-0009), and its
WebKit run failed WCAG 2.2 `target-size`. Root cause (observed via a Playwright probe
against a fresh production build): WebKit upgrades every `/_next/static/*` request to HTTPS
even on HTTP localhost (Chromium/Firefox exempt localhost), so over HTTP every asset failed
with `SSL connect error` and the page rendered unstyled — the Cancel link then measured
17px and failed `target-size`. The fix emits `upgrade-insecure-requests` only on an HTTPS
origin (production always is; local/CI HTTP is not). Every other protection is unchanged.

## Where each behavior is proven (lowest owning layer)

- **CSP directive gating**: pure unit tests, `test/unit/security/headers.test.ts` (present
  when `secure: true`, absent when `secure: false`, all other protections still present).
- **Screen render + accessibility**: `test/e2e/create-org.spec.ts` on Chromium, Firefox, and
  WebKit — the shell/stepper/fields render, curated country options are present, `?error`
  shows a friendly message and marks the field `aria-invalid`, a gateway error maps to a
  generic message, and the axe WCAG 2.2 A/AA scan is clean on all three engines.
- **Curated option lists vs the domain contract**: `test/unit/lib/org-options.test.ts` proves
  every country value passes `validateCountry` and every label fits the domain's length bounds,
  so the dropdowns can never offer a choice the server would reject.

## Audience matrix

The screen and the CSP both serve every visitor of a page. The CSP scenarios are tagged
`@audience:user`; the directive applies to all responses regardless of role. The screen's
interactive create path is `user` (authenticated); the GET page renders publicly and
`POST /org` is the fail-closed auth gate (ADR-0016).

## Security (OWASP)

`Content_Security_Policy`: the change keeps the strict nonce-based policy intact and only
conditions the one transport-upgrade directive on the request actually being HTTPS, where it
is meaningful. On HTTP it has no security value (the main document is already insecure) and
it broke asset loading in WebKit. No protection is weakened on any origin.

## Notes / deferred (tracked, not dropped)

- Mobile nav drawer, session-gating the GET `/org/new` route, wiring the real signed-in user
  into the shell's account control, and a searchable combobox for the dropdowns are tracked
  follow-ups (ADR-0022), not gaps this slice introduces.
- HSTS over HTTP is left as-is (browsers ignore it per RFC 6797); ADR-0023 keeps the fix
  surgical to the one directive that caused the failure.
