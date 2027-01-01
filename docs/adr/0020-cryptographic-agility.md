# 0020 - Cryptographic agility as a standing requirement

- Status: Accepted
- Date: 2027-01-01
- Deciders: Mission Scout owner (mdenner), this post-quantum session
- Implements (requirements): the Post-Quantum Cryptography Readiness spec (requirements folder, file 44), following NIST IR 8547.
- Relates to: repo ADR-0017 (data at rest, whose cipher swap this enables), repo ADR-0019 (JWT signing, whose ML-DSA migration this enables), and repo ADR-0006 / ADR-0007 (the CI gate and arch-gate machinery this reuses).

## Context and problem statement

No one can predict which algorithm falls, or when. NIST IR 8547 requires "building long-term cryptographic agility into organizational infrastructure", and states that NIST will "deprecate quantum-vulnerable public-key cryptography after 2030 and disallow its use under NIST standards and guidelines after 2035". Without agility, a forced migration (off AES if it were ever broken, or to ML-DSA for signatures) is a rewrite. With it, it is a configuration change.

## Decision drivers

- A forced algorithm migration must be a configuration change, not a rewrite.
- The organization must know where cryptography is used, through an inventory.
- Provider post-quantum status must be watched, since transit and at-rest rest partly on the providers.

## Considered options

1. **Adopt agility now (chosen).** Tag every ciphertext and token with an algorithm id and a key id; maintain a living cryptographic inventory; watch provider post-quantum status.
2. **Defer until a trigger (rejected).** A later swap is harder, and the inventory has to be reconstructed under time pressure.

## Decision outcome

Chosen: option 1. Every ciphertext and token the application produces carries an algorithm id and a key id, so the producer can change the algorithm while old data stays readable under its tagged key. A cryptographic inventory is maintained (the Post-Quantum Cryptography Readiness spec, file 44, is its first form), and provider post-quantum status is watched. This is the spine that makes the cipher swap in repo ADR-0017 and the ML-DSA migration in repo ADR-0019 configuration changes rather than rewrites.

## Consequences

- Good: any forced migration becomes a configuration change; this is NIST's core transition practice and OWASP post-quantum stage one.
- Cost: a small upfront tagging discipline on every cryptographic output.
- Honest limit: the gate can only check outputs that exist. Until the crypto module lands it has nothing to tag, so the gate's value is proven by a discriminating test that plants an untagged output.

## Confirmation

- `scripts/check-crypto-agility.mjs` (added in this change) requires that the application's cryptographic envelope and token format carry an algorithm id and a key id; it fails when a crypto module exists without them, and it fails closed. A discriminating test (`test/unit/check-crypto-agility.test.ts`) removes the key id from a fixture and requires the gate to fail; it is registered with `scripts/verify-check-discrimination.mjs` (`check:gates`).
- The cryptographic inventory is the Post-Quantum Cryptography Readiness spec (requirements file 44) together with this ADR series, reviewed whenever cryptography changes.
