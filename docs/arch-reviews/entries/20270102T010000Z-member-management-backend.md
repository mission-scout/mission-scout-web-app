# Arch review — feat/member-management-backend

- Date: 2027-01-02
- Change ref (branch): feat/member-management-backend
- Reviewer: judge-arch, fresh-context subagent (general-purpose)
- Scope: the member-management backend — migration 20270102000001_invitations.sql;
  src/domain/tenancy/member-management.ts; src/application/tenancy/{member-management-gateway,
  email-gateway,invite-token,member-management-service}.ts; src/infrastructure/tenancy/
  {member-management-gateway,resend-email-gateway,invite-token-codec,member-management-factory}.ts;
  the unit + integration tests; features/tenancy/member-management.feature + steps; the harness additions.

## Grep battery (dependency direction) — run

`rg -n -i '\b(request|response|session|cookie|fetch|supabase|resend|next/)\b'` over src/domain and the
application member-mgmt files: hits are only comments and port type-names; real IO (SupabaseClient,
fetch, node:crypto) appears only under src/infrastructure. Domain and application stay pure. CLEARED.

## Matrix — every changed code file × the four questions

All cells cleared with evidence EXCEPT the findings below. Strongly cleared: dependency direction
(grep above); the F1 concurrency proof genuinely binds the advisory lock (remove the lock and the test
goes red); redeem_invitation reads identity from auth.uid() only, looks up strictly by token hash, is
single-use under FOR UPDATE and idempotent on the memberships unique constraint; the token is 256-bit
CSPRNG + SHA-256 with only the hash stored; the Resend catch reports (never swallows) with a timeout
and finally.

## Findings and resolution

| # | Q | Sev | Finding | Resolution |
|---|---|---|---|---|
| F-A | boundary | high | The last-admin trigger fired on cascade-deletes, so deleting an org (the sole-admin escape hatch) was blocked and rolled back — a regression on the existing admin org-delete path. | FIXED: the trigger exempts a membership whose org is already gone (teardown). Integration test added (sole admin deletes org succeeds). The account-deletion half of the escape hatch is deferred to its own slice (recorded in ADR-0024). |
| F-B | ownership | med | The superseded email-match `matchInvitation` is still exercised by tests + one auth BDD scenario; the ADR wrongly said "never wired". | FIXED the ADR claim to be accurate; `matchInvitation` + its sign-in invite-gating are tracked for removal with the ADR-0026 routing slice (which decides the un-invited sign-in landing). |
| F-C | error-handling | med | revoke of a non-pending invite returned NULL → adapter reported "failed"; not idempotent. | FIXED: already-decided → returns the row (idempotent). Integration test added. |
| F-D | boundary | low | revoke checked existence before authorization (small oracle). | FIXED: authorize-and-exist in one query; uniform not-authorized error. Integration test added. |
| F-E | boundary | low | Trigger did not guard an admin row's org_id re-home (theoretical, no path today). | FIXED: trigger also fires when an admin row changes org_id. |
| F-F | boundary | low | `canRemoveOrDemoteAdmin` / `isInviteRedeemable` have no service consumer yet. | Accepted: they are the tested edge guards for the UC33 remove/demote + accept-route redeem pre-check, which land in the ADR-0026 routing slice (certain and imminent); bound now by @security BDD. |

## Out of scope (flagged forward, not findings)

- F2 "no authorization caching" (immediate revocation) lives in the BFF/session layer this branch does
  not touch; verify before relying on "access ends immediately."
- The /invite/[token] accept route and its rate-limiting (F5) are the separate ADR-0026 routing slice.

## Verdict

Initial: 6 findings (1 high, 2 med, 3 low) — NOT a pass. After fixes: the high and both mediums are
resolved with tests; F-D/E fixed; F-F accepted as the next slice's consumer. Mechanical gates green
(check:architecture 0 violations, check:adr, check:bdd, typecheck, 315 unit tests at 100%). The
migration/integration fixes run in CI (no local Docker).
