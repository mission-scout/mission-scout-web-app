# 0005 - Brokered identity verification for the Supabase-brokered Google flow

- Status: Accepted
- Date: 2026-12-31
- Deciders: Mission Scout owner (mdenner), this build session
- Relates to: ADR-0004 (auth/session architecture, BFF, the `AuthGateway` port);
  requirements ADR-0041 (authentication, identity linking by issuer+subject);
  code ADR-0002 (layers), ADR-0003 (tests); owasp-secure-coding-bdd (OAuth2,
  Email Validation and Verification cheat sheets).

## Context and problem statement

ADR-0004 put Supabase Auth behind an `AuthGateway` port and kept a pure domain rule,
`validateIdentity` (`src/domain/auth/identity.ts`), that validates a raw OIDC ID
token: issuer, **audience**, **expiry**, and verified email, then links by
`issuer|subject`. That rule assumed the app would see the raw token claims.

Building the live flow surfaced a mismatch. In the Supabase-brokered authorization-code
flow, Supabase **is** the OIDC relying party: it receives the Google ID token, and
during `exchangeCodeForSession` it verifies the token's signature, audience, issuer,
and expiry itself. It then exposes the resulting user to us as `identity_data`
(issuer, subject, email, `email_verified`) and **does not re-expose the raw `aud` or
`exp`**. So the live callback cannot honestly call `validateIdentity`, which *requires*
`aud` and `exp`: it would have to fabricate those two values to satisfy the signature,
and a check fed invented inputs is vacuous (it always "passes"), which
`skeptical-audit` forbids and `verifiable-quality-gates` would let rot silently.

The question: how does the application verify a Supabase-brokered identity honestly,
given Supabase has already done the token-level checks and hidden `aud`/`exp`?

## Decision drivers

- No vacuous checks: never validate a field against a value we fabricated.
- Keep the checks that remain genuinely ours: the issuer is the one we expect (OAuth
  mix-up defence), the email is provider-verified, and linking is by `issuer+subject`,
  never email alone (requirements ADR-0041 dec. 19/28/73).
- Do not re-implement Supabase's relying-party verification (re-parsing/validating the
  raw token ourselves re-adds the exact attack surface we delegated to Supabase).
- Keep the domain rule pure and still tested, so a future direct-ID-token path (e.g.
  a native client) is already covered.

## Considered options

1. **Add an application-layer `verifyBrokeredIdentity` for the brokered path; freeze
   the domain `validateIdentity` for the raw-claims path.** The new policy checks only
   the fields Supabase faithfully exposes (issuer re-check, provider-verified email,
   `issuer+subject` linking) and reuses the domain's `identityKey`. `validateIdentity`
   is untouched and still unit- and BDD-tested as the canonical raw-claims rule.
2. **Reuse `validateIdentity` in the live path, fabricating `aud`/`exp`.** Rejected: a
   vacuous check — it would "verify" audience and expiry against values we made up,
   giving false confidence and defeating the point of the rule.
3. **Re-parse and re-validate the raw Google ID token in our callback** (decode the
   JWT, re-check signature/aud/exp ourselves) so `validateIdentity` has real inputs.
   Rejected: re-implements the relying-party verification Supabase already performed,
   widening the attack surface (JWKS fetching, signature verification, clock-skew
   handling) for no security gain, and couples us to Google's token internals that
   brokering exists to hide.

## Decision outcome

**Chosen: option 1.**

- New `src/application/auth/identity-policy.ts` exports `verifyBrokeredIdentity(identity,
  expectedIssuer)`, which, in order: fails closed on any empty field (`malformed`),
  rejects an unexpected issuer (`issuer-mismatch`), rejects a non-provider-verified
  email (`email-unverified`), and otherwise returns a `FederatedIdentity` linked by
  the domain's `identityKey(issuer, subject)`. It depends on the domain only.
- `GOOGLE_ISSUER` is defined once in that file and is the single source for both the
  adapter's provider→issuer map (`src/infrastructure/auth/supabase-gateway.ts`) and the
  issuer the `AuthService` expects, so the two cannot drift (data-ownership: one owner).
- The Supabase adapter derives the issuer from the **provider Supabase reports**
  (`google` → `GOOGLE_ISSUER`) and carries `subject`, `email`, and `email_verified`
  from `identity_data` into the `BrokeredIdentity` the policy consumes.
- `src/domain/auth/identity.ts` (`validateIdentity`, raw claims incl. `aud`/`exp`) is
  **unchanged** — the canonical rule for a direct-ID-token path, still unit- and
  BDD-tested (`@usecase:auth-google`).

## Consequences

- Honest verification: every field `verifyBrokeredIdentity` checks is one Supabase
  actually exposes; nothing is fabricated.
- The `issuer-mismatch` branch is, in the live brokered path, defence-in-depth rather
  than the primary guard: the adapter only ever maps a provider it recognizes, so a
  wrong issuer would currently arrive as `malformed` (unknown provider → no identity)
  rather than `issuer-mismatch`. The branch still guards against a future second
  provider and is kept honest by its own unit and BDD tests. Supabase's own
  relying-party check is the primary audience/issuer guard. (Conformance vs adequacy:
  the policy conforms to "re-check the issuer"; its adequacy as the *sole* mix-up guard
  is not claimed — Supabase's RP verification is.)
- Two identity rules now exist (`validateIdentity`, `verifyBrokeredIdentity`). This is
  deliberate: they verify two different inputs (raw token vs brokered attributes), not
  one fact in two places. The shared primitive (`identityKey`) is not duplicated.
- If Supabase ever exposes the raw token (or a direct-token path is added), that path
  uses `validateIdentity` unchanged.

## Security-decision record (owasp-secure-coding-bdd)

- Surface: federated sign-in completion (OAuth2 / OIDC), the identity trust boundary.
- Threats (STRIDE: Spoofing): a token from the wrong issuer (provider mix-up); an
  account taken over via an unverified or reassigned email; identity linked by a
  mutable attribute (email) instead of a stable one.
- Countermeasures (mitigate): expected-issuer check; provider-verified-email
  enforcement; linking by immutable `issuer+subject`. Supabase performs signature,
  audience, and expiry verification as the relying party.
- `@security` scenarios: four under `@usecase:auth-brokered` in
  `features/auth/sign-in.feature` bind `verifyBrokeredIdentity` (accept+link, unverified
  email, issuer mismatch, missing subject). Real guarantee: the policy is a pure
  function returning a `Result`; the unsafe outcome (an unverified or wrong-issuer
  identity becoming a session) is unreachable because the composition root
  (`service-factory`) always routes the exchange through it.

## Confirmation

- `verifyBrokeredIdentity` has 100% line/branch unit coverage
  (`test/unit/application/auth/identity-policy.test.ts`) plus the four `@security`
  scenarios, both in the required CI set (`npm run test:coverage`, `npm run check:bdd`,
  `npm run test:bdd:verify`).
- `npm run check:architecture` holds the dependency direction: the policy imports the
  domain only; the adapter (infrastructure) imports the policy, never the reverse.
- Scope of this slice, and tracked deferrals (not dropped): delivered — the OAuth flow
  (`/auth/signin`, `/auth/callback`, `/auth/signout`), middleware (CSRF via the
  domain `evaluateCsrf` + Supabase session refresh), and the hardened session cookie
  options. Deferred to the next slice — wiring the domain `evaluateSession` to a live
  `__Host-` activity cookie (the 60-min/24-h enforcement), invite-gating against the
  real memberships/invites DB + RLS, and the live Google round-trip (verified in
  staging once the provider is wired). The sign-in page is cloned from the owner's
  Figma frame, not drawn from scratch.
