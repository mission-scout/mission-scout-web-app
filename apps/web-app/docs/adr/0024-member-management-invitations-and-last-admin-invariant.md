# 0024 - Member management: invite links, confirm-on-signup, and the last-admin invariant

- Status: Accepted — 2027-01-02
- Deciders: Mission Scout owner (mdenner), this build session
- Implements (requirements): use cases UC31 "Invite people to an organization by email",
  UC32 "Give each person a role of admin or member", UC33 "Change a person's role or remove
  them from the organization"; requirements ADR-0009 (multi-tenancy, roles, identity).
- Relates to: repo ADR-0002 (layered dependency rule), ADR-0013 (multi-tenant RLS), ADR-0004
  (the BFF session), ADR-0016 (create-org RPC), ADR-0025 (the Resend email adapter that delivers
  the link), ADR-0026 (the routing that redeems it).
- Supersedes (in part): the email-match activation in `src/domain/auth/invitation.ts`
  (`matchInvitation`). It is not called by any application code, but it is still exercised by its own
  unit tests and one auth sign-in BDD scenario, so it is live in the test suite, not dead. The owner
  has directed that joining an organization is by an invite link (a capability), not by matching the
  invited email to the Google account, so a person may sign up with any Google account via the link.
  Token redemption here replaces the email-match rule; `matchInvitation` and its sign-in invite-gating
  are removed together with the sign-in-flow rework (the ADR-0026 routing slice, which decides what an
  un-invited Google sign-in lands on), not in this slice. `normalizeEmail` is reused, not duplicated.
- Method: Week 4 nine-step architecture method — this ADR records step 4 (pattern), step 5
  (domain), step 6 (data source), and step 9 (plan for real use) for this feature.

## Context

Facts, per the Week 4 rule, framed as the Language of Change.

**Step 1 — the problems as scenarios.** A nonprofit works as a team, so an admin brings teammates
into one organization. The teammate may have no account yet, so the admin invites an email address.
The invited person receives an email with a link; clicking it takes them to sign up with Google, and
they may use **any** Google account, whatever address received the invite. They are tracked as a
member of that organization the moment they are invited, but their status is **confirmed only once
they finish signing up**. An admin assigns each person a role of admin or member, changes a role, or
removes someone. Two rules must always hold: an organization is never left with zero admins, and a
removed person loses access at once, even on an open session. A non-admin must not invite, set roles,
or remove — not from the screen and not by calling the server directly.

**Step 2 — goals and needs.** Goal: admins manage their roster safely and a teammate can join in one
click plus a Google sign-up. Needs that drive the architecture: tenant privacy (a person touches only
organizations they belong to); integrity (no duplicate membership, no org left admin-less, an invite
that cannot be redeemed twice or after expiry); authorization (admin-only management, enforced not
advisory); and a join link that is safe to send by email — unguessable, single-use, expiring,
revocable. All of this must hold at scale and against direct API calls, not only through the UI.

**Step 3 — success measures.** The UC31-33 BDD scenarios pass as executable `@security` tests; and
the invariants (admin-only, one-pending-per-email, never-zero-admins, single-use-and-expiring token,
confirm-only-after-Google-signup) hold when exercised directly against the database in the
integration harness, not only through the application. "Structurally impossible to fail" here means
the database refuses the bad state even if application code has a bug or is bypassed, and the token
in the email is worthless to anyone who should not have it (hashed at rest, single-use, short-lived).

The tenancy backbone (ADR-0013) already gives `organizations`, `memberships(role)`, admin-only RLS
on memberships, the `is_org_admin`/`is_org_member` SECURITY DEFINER helpers, and `create_organization`.
A pending invite has no `user_id` (no account yet), so it cannot live in `memberships`; and because
the join is by link, the binding is a **token**, not the invited email (the email is for display and
audit only).

## Considered options

**The invite/member model and how the invariants are enforced.**

1. **A dedicated `invitations` table carrying a hashed capability token, with the invariants
   enforced in the database (chosen).** A pending invite is a row: org, the invited email (display
   and audit), role, a **hash** of a high-entropy token, status, inviter, created/expires/decided
   timestamps. The raw token travels only in the emailed link and is shown to the admin once at
   creation; only its hash is stored, so a database leak exposes no usable link (OWASP
   Forgot_Password / Secrets pattern). Admin-only access is RLS (the second lock); one-pending-per-
   email is a partial unique index; never-zero-admins is a `BEFORE` trigger on `memberships`;
   redemption is a SECURITY DEFINER RPC that takes the token, verifies pending-and-unexpired, reads
   the signer's `auth.uid()` from the session, and creates the membership (which is the "confirmed"
   state). Good: every invariant holds regardless of code path; the link is a safe bearer credential.
   Bad: more SQL, and token hashing + single-use semantics must be exactly right.
2. **Enforce the invariants only in the application service (rejected).** Simpler SQL. Rejected: a
   direct database call or a bug bypasses it, so an org could be left admin-less or a token reused —
   it fails the step-3 success measure and the owner's "structurally impossible to fail" bar.
3. **Model an invite as a membership row with a null `user_id` (rejected).** Reuses one table.
   Rejected: it conflates the pending-invite fact with the confirmed-member fact, breaks the
   memberships `user_id` FK and unique constraint, and violates single-source-of-truth (Week 4:
   "every fact has one home"). The "confirmed" status is better expressed as *a membership exists*
   (confirmed) versus *an open invitation* (pending), which is exactly the Figma two-tab design
   (Members vs Pending invitations).
4. **Bind redemption to the invited email via Supabase magic-link / email match (rejected).** This
   is the superseded approach. Rejected on the owner's direction (join by link, any Google account)
   and because a magic link is a second auth path that conflicts with Google-only sign-in (ADR-0011).

**Pattern (step 4).** Two patterns, named on purpose (pattern-selector):
- **Secure capability token** for the invite link — a 256-bit random token, hashed at rest,
  single-use, expiring, revocable. The link *is* the authority to join; possession is the capability.
- **State Machine** for the invitation lifecycle — `pending → accepted`, or `pending → revoked`, plus
  expiry — with transitions allowed only through the RPCs and the `status` CHECK, never ad-hoc writes.

**Domain organization (step 5).** The rules are role-conditional and a few will grow (who may invite,
who may change a role, the last-admin guard, token validity, email/role validation), past a flat
Transaction Script. We keep the repo's shape: **pure domain functions** (framework-free per ADR-0002)
plus a **thin Service Layer** that checks "who is asking and may they" and runs multi-step actions
atomically (Week 4 step 5).

**Data source (step 6).** Access is through **gateway ports with a Supabase adapter** (Data-Mapper
boundary, ADR-0002); the invariant-bearing writes (`invite_member`, `redeem_invitation`, revoke,
role-change, remove) go through SECURITY DEFINER RPCs so they are atomic and cannot half-apply
(Week 4: "if any step fails, it undoes the steps that already ran").

**Concurrency (step 9).** Two admins may demote or remove each other at once, and a token could be
clicked twice. A row lock on the edited membership is **not** enough: two concurrent demotions of
*different* admin rows each count two admins under READ COMMITTED (neither sees the other's
uncommitted change) and both commit, leaving zero admins — write-skew. We therefore **serialize
admin-count changes per organization** with a transaction-scoped advisory lock
(`pg_advisory_xact_lock` keyed on the org id) taken at the very start of the remove/demote and
account-delete RPCs, so the second transaction blocks, then re-counts against the committed result
and is correctly rejected. `redeem_invitation` flips `pending → accepted` under the invitation row's
lock, so a double-click redeems once. The advisory lock is cheap because admin changes are rare; the
invariant, not the ordering, is what must hold. (This corrects an earlier draft of this ADR that
claimed a per-row lock made zero-admins "impossible under any interleaving," which is false under
READ COMMITTED — see the hardening section.)

## Decision

We will store pending invitations in a dedicated `public.invitations` table (org, invited email for
display/audit, role, **token hash**, status, inviter, created/expires/decided timestamps), separate
from `memberships`.

We will make the invite link a **secure capability token**: a 256-bit cryptographically random value,
stored only as a SHA-256 hash, carried in the emailed link and shown to the admin once at creation,
with a short expiry (14 days) and single-use semantics (redeeming sets `accepted`). "Resend"
regenerates a fresh token and invalidates the old one; revoke sets `revoked`. The invited email does
not gate redemption — any Google account may redeem via the link — so the email column is display and
audit only.

We will represent the member's **confirmed** status as the existence of a `memberships` row: an open
`pending` invitation is a not-yet-confirmed member (shown under "Pending invitations"); a membership
is a confirmed member (shown under "Members"). Redemption is the transition that creates the
membership.

We will allow admins to remove or demote each other, but **protect the last admin**: the system
refuses any remove or demotion that would leave an organization with zero admins. A sole admin's only
exit is deleting their own account, which deletes the organization with it. This is enforced by a
`BEFORE UPDATE OR DELETE` trigger on `memberships` that counts remaining admins, made race-proof by
the per-org advisory lock (above) taken at the start of every remove/demote/account-delete RPC, so
concurrent demotions cannot both pass.

We will enforce every other invariant in the database too: admin-only management via RLS reusing
`is_org_admin`; at-most-one-pending-invite per (organization, **normalized** email) via a partial
unique index, with the email stored normalized (`lower(btrim(email))`) so the index cannot be
bypassed by case or whitespace; and single-use, unexpired redemption inside a SECURITY DEFINER
`redeem_invitation(token)` RPC that reads the caller's `auth.uid()` from the session (never an
argument), looks the invite up strictly by token **hash**, creates the membership, and marks the
invite accepted — treating a `unique(org_id, user_id)` violation as "already a member" (success, not
an error) so redeeming a second link for an org you already joined is idempotent.
`invite_member(org, email, role)` is a SECURITY DEFINER RPC that checks admin, short-circuits
"already a member" (no duplicate), and upserts the pending invite with a new token hash.

We will keep the guard rules as pure domain functions (token validity/expiry, a last-admin guard,
email/role validation) with a thin membership-management service that owns authorization and atomic
orchestration, so the screen holds no business rule and the rules are testable without a web request.

## Consequences

- Easier: the invariants hold no matter how the data is reached; the emailed link is a safe bearer
  credential (hashed at rest, single-use, expiring, revocable); a teammate joins in one click plus a
  Google sign-up with any account; "confirmed only after sign-up" and the Members/Pending two-tab UI
  both fall out of membership-existence, with one home per fact. A removed member's next database
  action fails RLS at once (no membership row), which is how "access ends immediately" is realized on
  the existing BFF session without waiting for a token to expire — **provided** no role or membership
  is cached in the session, the JWT, or an edge cache (the no-cache-of-authorization invariant in the
  hardening section); this is a drift risk to guard, since adding such a cache for speed would silently
  break immediacy.
- Harder / accepted: the rules live in SQL and (mirrored, for friendly messages) in the pure domain,
  so a change touches both — accepted because the DB copy is authoritative and the domain copy is
  covered by the same BDD. The auth callback must call `redeem_invitation(token)` after Google
  sign-in when a token is present (ADR-0026). Because the link is a **bearer** capability, whoever
  holds it can join as the invited role — accepted trade-off of "any Google account," mitigated by:
  sending it only to the intended email, 256-bit entropy, single-use, 14-day expiry, revocation, and
  HTTPS-only (ADR-0023). Email delivery now carries the only turnkey join path, so a failed send must
  be recoverable — handled in ADR-0025 (show the link once at creation; "resend" regenerates).
- New risk: a SECURITY DEFINER function with a wrong `search_path` or owner is a privilege bug;
  mitigated by pinning `search_path = public` and documenting the owner requirement, as the tenancy
  helpers already do. A token compared in non-constant time or looked up by raw value would leak;
  mitigated by looking up strictly by stored hash.

## Enterprise hardening (scale to 1M, no break / slow / hack / drift)

A skeptical audit of this design against one million users found a correctness hole and several scale,
security, and drift gaps. They are resolved here, each tied to its finding, so the design meets the
"structurally impossible to fail" bar before code.

- **F1 — zero-admin write-skew (correctness, was the blocker).** Fixed by the per-org advisory lock
  (Concurrency, above) plus the revised "protect only the last admin" rule. An earlier draft of this
  ADR claimed a per-row lock made zero-admins impossible under any interleaving; that was false under
  READ COMMITTED and is corrected. Proven by an integration test that interleaves two concurrent
  demotions and asserts exactly one succeeds.
- **F2 — "immediate" revocation depends on no authorization caching (security).** We adopt a
  **no-cache-of-authorization invariant**: membership and role are never cached in the session, the
  JWT claims, or an edge/CDN layer; every protected read re-evaluates RLS against the live
  `memberships` table. So a removed member is denied on their very next request. Adding such a cache
  later is a forbidden change (a candidate `arch-gate` rule).
- **F3 — invited emails are PII held over time (compliance).** `invitations` rows carry an invited
  email (an indirect identifier). Retention: expired/unaccepted pending invites are purged after a
  30-day grace; accepted/revoked rows are kept as an audit trail for 1 year, then purged. Enforced by
  a scheduled cleanup function. RLS keeps every invite row readable only by its org's admins. (These
  windows are adjustable; they follow the org's minimize-PII posture.)
- **F4 — indexes and RLS evaluation (performance at scale).** A **unique** index on `token_hash`
  (O(1) redemption, no duplicate hash); an index on `memberships(org_id, role)` for the admin count;
  an index on `invitations(org_id, status)` for the Pending tab; `memberships(user_id)` and
  `(org_id)` for tenant resolution. RLS helper calls are wrapped (`(select auth.uid())`) so the check
  is evaluated once per query, not once per row — the Supabase RLS-performance pattern — keeping
  member-list reads fast at 1M.
- **F5 — abuse and cost (security / operability).** Invite issuance is rate-limited per organization,
  and the public `/invite/[token]` accept route is rate-limited, to bound email-bombing, Resend cost,
  and token hammering. (Thresholds are tunable; the 256-bit token already makes brute force
  infeasible.)
- **F6 — email-normalization bypass (correctness).** The invited email is stored normalized
  (`lower(btrim(email))`) and validated, so the partial unique index truly enforces one pending invite
  per address.
- **F7 — redeem idempotency (correctness).** `redeem_invitation` treats a `unique(org_id, user_id)`
  violation as "already a member" (success), so a second redeem by an account already in the org does
  not error.
- **Quantum-safe by construction (security).** The invite link uses only symmetric/hash primitives —
  a 256-bit CSPRNG token hashed with SHA-256 — which quantum attacks (Grover) weaken by at most half,
  leaving 128-bit effective security, still infeasible. There is no RSA/ECDSA/ECDH (Shor-vulnerable
  public-key crypto) anywhere in the token path, so the invite mechanism is post-quantum-secure on its
  own. The raw token is hashed in the application; only its hash ever reaches the database. The
  quantum-vulnerable surfaces it *depends on* — the session JWT signature and transport TLS — are owned
  by the crypto ADRs (repo ADR-0017 AES-256 at rest, ADR-0019 JWT, ADR-0020 crypto-agility) and the
  platform, and the token-hash algorithm sits behind that same swappable posture.
- **Sole-admin escape hatch (partly in this slice).** The last-admin guard must not block the exits
  the owner specified. Deleting the **organization** works: the trigger exempts a membership whose org
  is already gone (the org-teardown case), so an admin deleting their org (tenancy RLS) succeeds even
  when they are the sole admin — proven by an integration test. The other half, a sole admin **deleting
  their account**, is deferred: it needs to tear down their sole-owned organizations first (a
  delete-account flow that touches Supabase auth), which is its own slice. Until then, a sole admin
  exits by deleting the organization.
- **Platform scale (flagged, not in this ADR).** One million users also needs connection pooling
  (Supavisor), read replicas for member-list reads, and partitioning/archival of the growing
  `invitations` audit rows. These are platform-level decisions recorded separately, not in this
  feature's slice.

## Confirmation

- Executable `@security` BDD (UC31-33): admin invites and a link is issued; an invitee redeems the
  link by signing up with Google and becomes a confirmed member of only the inviting org; a
  redeemed, expired, or revoked token is rejected; a reused token is rejected; a non-admin is denied
  invite/role/remove; inviting an existing member creates no duplicate; an admin CAN remove or demote
  another admin while others remain, but the **last** admin cannot be removed or demoted; a removed
  member is denied their next action; the server denies a disallowed direct call.
- Integration tests against real Postgres (the RLS harness): admin-only access to `invitations`; the
  partial unique index on normalized email (case/whitespace variant rejected, F6); the last-admin
  trigger on both delete and demotion; **two concurrent demotions of different admins interleave to
  exactly one success, never zero admins (F1)**; `redeem_invitation` single-use under a double-click,
  rejecting expired/revoked, and idempotent for an account already in the org (F7); redemption binding
  the membership to the caller's `auth.uid()`; the retention cleanup purges expired pending and aged
  audit rows (F3).
- Unit tests at 100% on the pure guards (token validity/expiry, last-admin, email normalization/role
  rules) and on token generation/hashing (length, hash-at-rest, no raw token persisted).
- Gates: `check:architecture` (domain stays framework-free), `check:security-coverage` (the
  member-management surface is covered by `@owasp:Authorization` and token-handling scenarios), and a
  `judge-arch` review before the PR.
