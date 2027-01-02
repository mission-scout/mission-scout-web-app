# 0011 - Enforce the Google-only authentication decision as a drift gate

- Status: Accepted
- Date: 2026-12-31
- Deciders: Mission Scout owner (mdenner), this build session
- Relates to: ADR-0004 (authentication and session architecture, which MADE the
  Google-only decision), ADR-0002 (the Dependency Rule, the other ADR decision that
  is mechanically gated), ADR-0007 (how ADR decisions become drift gates); UC21; the
  arch-encode and verifiable-quality-gates skills.

## Context and problem statement

ADR-0004 decided that v1 authentication is "Google-only sign-in through Supabase Auth
(OIDC), no app passwords and no MFA." That is a security-relevant constraint: no app
passwords means no password store, no credential-stuffing surface, and no password-reset
flow to attack. But a DECISION written in an ADR does not hold the code to itself. A
later change could add `signInWithPassword`, an OTP / magic-link flow, SSO, or a second
OAuth provider, and nothing would fail — the constraint would erode silently. The owner's
Q1 for this work was exactly this: will the ADRs actually gate against drift in CI, or
only describe intent? ADR-0007 answered that drift-gating comes from encoding each ADR's
checkable decision as a gate; the Dependency Rule (ADR-0002) already is one. This ADR
adds the second concrete instance so the mechanism is demonstrated, not just asserted.

## Decision drivers

- The Google-only constraint is checkable by static inspection (a small, known set of
  Supabase non-Google auth methods, plus the OAuth provider value).
- The enforcement must fail closed and be proven to detect (verifiable-quality-gates).
- It should follow the repo's established pattern (one focused gate + discrimination
  test + mutation-gate registration + CI step), not overload an unrelated gate.

## Considered options

1. **A focused gate, `check-auth-provider.mjs`, run on `src`.** Forbids the Supabase
   non-Google auth method calls (`signInWithPassword`, `signInWithOtp`, `verifyOtp`,
   `resetPasswordForEmail`, `signInWithSSO`, `signUp`, `reauthenticate`) and any
   `provider:` value other than `"google"`. Its own discrimination test, registered in
   the mutation gate, wired as a blocking CI step.
2. **Add a forbidden-API rule to `check-architecture.mjs`.** Rejected: that gate owns the
   layered Dependency Rule; mixing an API-ban into it muddies its single responsibility
   and its evidence (a layering pass would no longer mean only "layers are clean").
3. **Leave it to code review / the OWASP skill.** Rejected: that is the silent-erosion
   path this work exists to close; review is not mechanical and does not fail the build.

## Decision outcome

**Chosen: option 1.** `scripts/check-auth-provider.mjs` enforces ADR-0004's Google-only
decision as a blocking gate. Method names are matched as CALLS (`.signUp(`), so a
component or handler merely named `SignUp` is not a false hit; the provider check flags
any quoted `provider:` value that is not `"google"`. Adding another auth method is a
deliberate act: write an ADR that supersedes or amends ADR-0004, then update this gate in
the same change.

## Consequences

- Password, OTP / magic-link, SSO, password-signup, and non-Google OAuth cannot reach
  `main` while ADR-0004 stands (observed: gate exit 0 on current `src`, 27 files; the
  only auth call is `signInWithOAuth({ provider: "google" })`).
- This is the second ADR decision gated against drift (with ADR-0002), making the Q1
  mechanism concrete: an ADR decision → a checkable rule → a blocking CI gate.
- Limitation (conformance vs adequacy): the gate proves the code contains no forbidden
  method token or non-Google provider string. It cannot catch a fully hand-rolled auth
  path that avoids those Supabase names, and its `provider:` check reads any such key
  (today only the OAuth one). It fails safe — it over-flags rather than under-flags — and
  a non-auth `provider:` field added later is tuned here with its reason. Judgment about
  whether the auth design as a whole honors ADR-0004 stays with a judge-arch review.

## Confirmation

- `test/unit/check-auth-provider.test.ts` runs the real gate against fixtures and
  discriminates: PASS Google OAuth, FAIL password / OTP / signup / non-Google provider,
  no false hit on a non-call identifier, FAIL CLOSED on a missing or empty src tree
  (observed: 8/8 passing).
- Registered in `scripts/verify-check-discrimination.mjs`, so no-opping the gate turns
  its test red (the mutation gate blocks a vacuous version).
- Wired as a blocking CI step (`npm run check:auth-provider`).
