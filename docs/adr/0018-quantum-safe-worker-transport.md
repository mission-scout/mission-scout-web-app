# 0018 - Quantum-safe transport on the self-hosted worker links

- Status: Accepted
- Date: 2027-01-01
- Deciders: Mission Scout owner (mdenner), this post-quantum session
- Implements (requirements): requirements ADR-0014 (self-hosted Firecrawl reached over HTTP), ADR-0015 (VPS hosting), ADR-0024 (security, zero-trust network), and the Post-Quantum Cryptography Readiness spec (requirements folder, file 44).
- Relates to: repo ADR-0017 (data at rest) and repo ADRs 0019-0020 (the other post-quantum routes); requirements ADR-0014 / ADR-0015 (the worker, Firecrawl, and Redis topology).

## Context and problem statement

The self-hosted worker talks to Firecrawl and Redis over plaintext HTTP today (requirements ADR-0014). Plaintext is a present exposure on any link that leaves a host. It is also a future quantum exposure: classical TLS key exchange on a cross-host link is vulnerable to harvest-now-decrypt-later. This concerns infrastructure on the IONOS and Hetzner VPS boxes, not application code in this repository.

## Decision drivers

- Close the present plaintext exposure on any exposed link.
- Add post-quantum key exchange where traffic actually crosses a host boundary.
- Do not add certificate and rotation overhead to traffic that never leaves a box.

## Considered options

1. **Loopback-bind and firewall same-host services, and PQ-hybrid TLS cross-host (chosen).** Bind co-located services to loopback and block their ports at the firewall; for any hop that leaves a box, use TLS through OpenSSL 3.5, which negotiates the hybrid X25519MLKEM768 key exchange.
2. **PQ-hybrid TLS on every link, same-host included (rejected).** Uniform and simple to reason about, but adds certificate and rotation overhead for traffic that never leaves the box.
3. **Leave plaintext, or classical TLS only (rejected).** A present plaintext exposure, and a harvest-now exposure on any cross-host link.

## Decision outcome

Chosen: option 1. Bind same-host services (for example a co-located Redis) to loopback and block their ports at the firewall so nothing off-host can reach them. For any hop that leaves a box (a Hetzner burst worker talking to the IONOS Firecrawl or Redis), use TLS through OpenSSL 3.5 negotiating the hybrid X25519MLKEM768 key exchange. The VPS images must run OpenSSL 3.5 or later.

## Consequences

- Good: the plaintext exposure is closed, and post-quantum key exchange is added exactly where traffic is exposed, at low cost.
- Cost: the VPS images must run OpenSSL 3.5 or later, and same-host services must be bound to loopback and firewalled.
- Honest limit: this is infrastructure, not code in this repository, so there is no CI gate for it here. It is verified operationally on each box, not by this repo's CI.

## Confirmation

- No repository gate: this decision governs VPS infrastructure, not application code. It is confirmed by an operational check on each box (no service reachable off-host except over PQ-hybrid TLS) and by the OpenSSL version on the image. It is recorded here and in the Post-Quantum Cryptography Readiness spec (requirements file 44), and enforced operationally, which is the honest limit.
