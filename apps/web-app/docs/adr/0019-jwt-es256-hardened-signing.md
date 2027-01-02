# 0019 - Quantum-aware JWT signing: ES256 with hardened validation

- Status: Accepted
- Date: 2027-01-01
- Deciders: Mission Scout owner (mdenner), this post-quantum session
- Implements (requirements): requirements ADR-0009 (authentication and identity), and the Post-Quantum Cryptography Readiness spec (requirements folder, file 44).
- Relates to: repo ADR-0004 (authentication and session architecture; the merged sign-in and JWT handling), repo ADR-0010 (OWASP lints, including JWT `alg:none`), repo ADR-0013 (row-level security, the backstop), and repo ADR-0020 (crypto-agility).

## Context and problem statement

Sign-in issues Supabase JWTs (repo ADR-0004, merged). The signing choice affects both key management and quantum posture. Shor's algorithm breaks asymmetric signatures, but unlike confidentiality a signature is not a harvest-now risk: a forged signature only has value in real time, and by the time a quantum computer could forge one, the post-quantum signature standard ML-DSA and post-quantum certificates will exist.

## Decision drivers

- Strong key management: the signing key should not be a shared secret spread across every verifier.
- Follow the platform's own recommendation where it is sound.
- The signature is one layer; do not rely on it alone.
- Keep a clear migration path to a post-quantum signature.

## Considered options

1. **ES256 asymmetric (chosen).** Supabase recommends the P-256 elliptic curve. The private key stays in Supabase, the edge verifies with a public key, and a leaked verification key cannot forge a token. It migrates to ML-DSA via crypto-agility.
2. **HS256 HMAC (rejected).** Symmetric, so quantum-safe today with no asymmetric cryptography, which is appealing, but Supabase flags it "Not recommended for production applications" with "almost no benefit", and the shared secret is a present-day risk: a leak anywhere it is verified forges every token.
3. **RS256 (rejected).** Supabase recommends the P-256 curve over RSA.

## Decision outcome

Chosen: ES256, with defense in depth around it.

- A short access-token lifetime with rotated refresh tokens.
- Validate issuer, audience, expiry, and not-before on every request.
- Pin the expected algorithm and reject the "none" algorithm, which also blocks the RS256-to-HS256 confusion attack.
- Keep the signing key in the managed store and rotate it; put no sensitive data in the token, since it is signed, not encrypted.
- Row-level security (repo ADR-0013) is the backstop: even a forged or leaked token cannot cross a tenant boundary.
- Migrate to ML-DSA when standardized; crypto-agility (repo ADR-0020) makes that a configuration change. ES256 is elliptic curve and therefore eventually Shor-breakable, which is accepted because it is not a harvest-now risk.

## Consequences

- Good: stronger key management than a shared secret, aligned with Supabase's recommendation, with a clear post-quantum migration path.
- Cost: ES256 is asymmetric and will need an ML-DSA migration; this is non-urgent because signatures are not harvestable.
- Honest limit: the Supabase signing algorithm is a console configuration, recorded here, not code in this repository.

## Confirmation

This decision is enforced at the layer that owns each part, not by one broad monitor (verifiable-quality-gates: prove the invariant at its owning layer, do not stack a blind re-check). During the build we confirmed the app does not verify the JWT itself; Supabase does, so an app-level "pin the alg" scanner would have nothing real to check and would only duplicate the existing lint.

- Signing algorithm (ES256): a Supabase project configuration set in the console, not repository code. Verified operationally in staging by reading the issued token header, recorded here. Honest limit: not a repository CI gate.
- Claim validation (issuer, audience, expiry, verified email, and linking by issuer+subject): already owned by `src/domain/auth/identity.ts` (`validateIdentity`) and `src/application/auth/identity-policy.ts`, each with unit tests. No new gate duplicates them.
- The `alg:none` footgun and insecure cookie flags: already owned by `scripts/check-owasp-lints.mjs` (repo ADR-0010). Not duplicated.
- New, non-redundant defense in depth: `scripts/check-session-verification.mjs` (added in this change) forbids the unverified `getSession()` for server-side trust, requiring the verified `getUser()`/`getClaims()` the token relies on. It passes on the current code (the middleware uses `getUser()`; observed this session: zero `getSession()` in `src/`) and fails on a regression; it fails closed, and honors an attributed `// auth-verify:ignore=<reason>` escape. A discriminating test (`test/unit/check-session-verification.test.ts`) plants a `getSession()` trust read and requires the gate to fail; it is registered with `scripts/verify-check-discrimination.mjs` (`check:gates`).
