# Arch review — browser security headers + strict nonce-based CSP

- Date: 2027-01-01
- Change ref: branch `feat/security-headers-csp` (ADR-0014)
- Reviewer: fresh-context subagent (general-purpose), did not write the change
- Method: full read of the policy module, proxy, the changed update-session and
  pages, the unit/BDD/e2e tests, the security-coverage config, and ADR-0014; grep
  battery over `src/`; verified against ADR-0002 (dependency rule) and csrf.ts.
- Scope (reviewed in full): `src/domain/security/headers.ts`, `src/proxy.ts`,
  `src/infrastructure/auth/update-session.ts`, `src/app/page.tsx`,
  `src/app/sign-in/page.tsx`, `test/unit/security/headers.test.ts`,
  `features/security/headers.feature`, `features/steps/security.steps.ts`,
  `test/e2e/security-headers.spec.ts`, `scripts/security-coverage.config.json`,
  `docs/adr/0014-...md`.

## Verdict

Architecture gate: **PASS** — the four-question matrix is clean across every changed
file, 0 blocking findings. The reviewer verified with evidence: the production CSP is
strict (nonce + strict-dynamic, no `unsafe-inline`/`unsafe-eval`), the CSP string has
a single owner (computed once in the proxy, reused for request and response), the
policy module is pure (zero imports), CSRF still fails closed before any header work,
`connect-src 'self'` is correct (no browser Supabase client or client fetch in `src/`),
and the `updateSession` nonce-threading preserves the Supabase cookie refresh.

## Findings and dispositions

- **A (medium) — the per-page `instant = false` + `connection()` opt-in was not
  mechanically guarded.** A future page that forgets it ships a static shell whose
  scripts the strict CSP blocks at runtime, while `next build`, `tsc`, lint, and the
  architecture gate stay green; the e2e only covers the two existing pages. FIXED:
  added `scripts/check-csp-dynamic-pages.mjs` (fails CI if any `src/app/**/page.tsx`
  omits the marker), its discrimination test, and CI wiring; registered in the
  mutation gate (now 12 checks, all discriminating). ADR-0014 updated to record the
  gate rather than a deferred lint.
- **B (low) — `x-nonce` request header is set but has no consumer yet.** It is the
  documented Next convention for app-authored nonced tags (Next derives the nonce
  from the CSP header, not this). DOCUMENTED: a comment in `src/proxy.ts` marks it as
  a forward-looking passthrough, so it reads as intent, not dead code.
- **C (low, conditional) — broad prefetch detection leaves a future gap for
  document-level speculative prefetch.** Not a current risk (the app uses only
  `next/link` RSC prefetch; no speculation rules). NOTED: a comment in `isPrefetch`
  flags the revisit-if-adopted condition.

## Mechanical gate (observed, post-fix)

typecheck 0 · lint 0 · check:architecture 0 · check:adr 0 (14) · check:bdd 0 (40) ·
test:bdd:verify 0 · check:security-coverage 0 (security-headers surface) · check:owasp
0 · check:shape 0 · check:gates 0 (12/12 discriminate) · check:csp-pages 0 · unit
coverage 100% (200/200) · build 0 · e2e 12/12 on Chromium, Firefox, WebKit.
