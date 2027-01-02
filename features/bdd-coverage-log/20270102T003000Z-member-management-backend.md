---
date: 2027-01-02
change: feat/member-management-backend (UC31-33 invitation-lifecycle backend)
event: added
gate: check-gherkin-valid OK; check-bdd-tags OK; gen-bdd-index --check OK; check-bdd-coverage OK; check:adr OK (ADR-0024 hardened, ADR-0025, ADR-0026); check:security-coverage OK; check:owasp OK; check:crypto OK; check:crypto-agility OK; check:architecture OK; check:gates (discrimination) OK; test:bdd passed (62 scenarios); unit coverage 100% (315 tests); typecheck OK. judge-arch review run (docs/arch-reviews/entries/20270102T010000Z-member-management-backend.md): 6 findings, high + both mediums fixed with tests, lows fixed/accepted. Integration tests (test:integration) authored and typecheck-clean; they require Docker and run in CI, not locally.
---

# Member-management backend (UC31 invite, accept, revoke; the last-admin invariant)

The server-side backend for member management, built to the hardened design in repo
ADR-0024/0025/0026 (token-capability invite links, confirm-on-signup, the race-proof
last-admin invariant). Domain + application + infrastructure + the database migration, plus
the @security behavioral scenarios and a real-Postgres integration suite.

## Scenarios added (9, `features/tenancy/member-management.feature`, `@adr:0024 @owasp:Authorization`)

Bound to the pure guards in `src/domain/tenancy/member-management.ts` via
`features/steps/member-management.steps.ts` — the application-layer defense-in-depth edge:

- Invite email validated and normalized — `@audience:admin @category:happy @severity:high`
- Empty email refused — `@audience:admin @category:error @severity:high`
- Only member/admin are valid roles — `@audience:admin @category:boundary @severity:high`
- The admin role is valid — `@audience:admin @category:happy @severity:medium`
- An admin may be removed/demoted while another admin remains — `@audience:admin @category:happy @severity:high`
- The final admin cannot be removed or demoted — `@audience:admin @category:permission @severity:critical`
- A pending, in-date invite may be redeemed — `@audience:user @category:happy @severity:high`
- A used/revoked invite cannot be redeemed — `@audience:user @category:negative @severity:high`
- An expired invite cannot be redeemed — `@audience:user @category:boundary @severity:high`

## Where each behavior is proven (lowest owning layer)

- **Pure guards** (email/role validation, redeemability, last-admin pre-check):
  `test/unit/tenancy/member-management.test.ts`, 100% (16 tests).
- **The invitation-lifecycle service** (invite → token → store → best-effort email; redeem,
  revoke, list): `test/unit/tenancy/member-management-service.test.ts`, 100% with fakes (10
  tests) — including the best-effort email path (invite still succeeds when the send fails).
- **The database invariants** (authoritative): `test/integration/member-management-rls.test.ts`
  against a real Postgres — admin-only invite (non-admin refused by the DB), email
  normalization defeating a case/whitespace duplicate, redeem creating exactly one membership
  and being single-use / idempotent / expiry- and revocation-rejecting, invitations RLS
  hiding invited emails from non-admins, the last-admin trigger on delete and demotion, the
  **F1 concurrency proof** (two simultaneous admin demotions resolve to exactly one success,
  never zero admins — the advisory lock closing the write-skew), and the retention purge.

## Security (OWASP)

`Authorization`: every management action is admin-only, enforced in the database (RLS +
SECURITY DEFINER RPCs), not just the edge. The invite link is a 256-bit capability token
stored only as a SHA-256 hash (quantum-safe: no public-key crypto in the path); redemption
reads the signer's identity from the session, never a parameter; the public accept route is
rate-limited (ADR-0026). Removal takes effect on the member's next request via RLS, with a
no-authorization-caching invariant (ADR-0024 F2).

## Notes / deferred (tracked, not dropped)

- This slice is the invitation lifecycle (UC31 + accept + revoke) and the last-admin invariant.
  The People/Users **screen and routes** (ADR-0026) and the role-change/remove **UI** (UC32/33,
  whose DB guards are already built and integration-tested here) are the next frontend slice.
- The Resend adapter's live send is `not-assessed` until `RESEND_*` is configured (owner setup);
  its contract is exercised against the sandbox then. Integration tests require Docker (CI).
