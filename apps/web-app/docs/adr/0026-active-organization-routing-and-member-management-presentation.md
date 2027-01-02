# 0026 - Active-organization routing and member-management presentation

- Status: Accepted — 2027-01-02
- Deciders: Mission Scout owner (mdenner), this build session
- Implements (requirements): use cases UC31-33 (the People/Users screen and its actions), and
  UC30 "Switch between the organizations they belong to" (the routing this establishes).
- Relates to: repo ADR-0024 (member-management service + invariants), ADR-0002 (layered dependency
  rule), ADR-0013 (multi-tenant RLS), ADR-0022 (the app shell cloned from Figma), ADR-0014 (the
  nonce CSP / blocking routes).
- Method: Week 4 nine-step — this ADR records step 5 (where authorization lives), step 7
  (presentation), and step 8 (network / three-tier) for this feature.

## Context

The member-management screen (the Figma "People"/Users frame: a Members tab with roles and Remove,
a Pending invitations tab with Cancel, and an Invite member action) lives **inside an organization**
and is for **admins**. Two things the app does not have yet are needed to reach it: a way to resolve
"which organization am I acting in" and a server-side admin gate in front of the screen and its
actions. Week 4 is prescriptive here: "Keep business rules out of the screens," "Never let the
screen talk to the database directly," and the Service Layer is "one place to check that a person is
allowed to do an action." The network is three-tier: "only the web server talks to the database
server" — browser (Vercel-served screens) → server (Vercel) → Supabase.

The pure guard `resolveActiveOrg(memberships, requestedOrgId)` already exists (ADR-0013) and returns
the membership (with role) or "not-a-member"; it is the deny-by-default resolver this builds on.

A second route is needed: the **invite accept route** the emailed link targets (ADR-0024/0025). It is
public (the invited person may have no session yet), carries the capability token, sends the person
through Google sign-in if needed, and on return calls `redeem_invitation(token)` to create the
membership (the "confirmed" transition). It holds no authorization of its own beyond the token: the
token *is* the authority, and the RPC enforces single-use, expiry, and revocation server-side.

## Considered options

**How the active organization is identified.**

1. **Organization id in the URL path, resolved server-side (chosen):** routes live under
   `/org/[orgId]/...` (e.g. `/org/[orgId]/users`). The server reads the signed-in user, loads their
   memberships, and calls `resolveActiveOrg(orgId)`; a non-member gets 404/redirect, a non-admin is
   denied the admin actions. Good: explicit, shareable, bookmarkable, correct across multiple tabs,
   and it is exactly the shape UC30 (org switching) needs — switching is just navigating to another
   org's path. Matches REST and the three-tier flow. Bad: every org-scoped page must resolve and
   authorize (handled once in a shared layout/guard).
2. **Active org in a cookie or the session (rejected).** Hidden, implicit state. Rejected: it is
   ambiguous across tabs (two orgs open at once fight over one cookie), is not shareable, and hides
   the tenant context that should be explicit in the URL.
3. **A single "current organization" column per user in the database (rejected).** Global mutable
   state. Rejected: same multi-tab ambiguity, an extra write on every switch, and it makes a
   shareable link meaningless.

**Where the admin check runs.** In the **Service Layer / server route**, not the screen (Week 4).
The screen may hide admin-only controls for usability, but the server authorizes every mutation, and
RLS is the second lock. A member who calls a mutation directly is denied by the service and again by
RLS.

## Decision

We will route all member management under the organization path `/org/[orgId]/...`, with the active
organization resolved **on the server** from the signed-in user's memberships via `resolveActiveOrg`
— deny by default (a non-member cannot see the page). The People/Users screen will be a presentation
layer that holds no business rule and never queries Supabase directly: it renders data the server
resolved and posts actions (invite, change role, remove, cancel invite) to server routes that call
the membership-management service (ADR-0024).

We will enforce the admin gate in the service layer as the first lock, with RLS as the second, so a
disallowed direct call is denied by the server even if the UI is bypassed (UC32/33 "the server still
denies it"). The signed-in user and the resolved org/role are passed to the screen **from the
server**, never fetched by the browser. Org-scoped pages remain blocking per-request routes
(`instant = false` + `connection()`) so the nonce CSP applies (ADR-0014).

We will add the public **invite accept route** `/invite/[token]`. It does not resolve an active org
(the person may not be a member yet); it reads the token from the path, ensures a Google session
(redirecting to sign-in and back with the token preserved), then calls `redeem_invitation(token)`
server-side. On success it lands the now-confirmed member inside their new org; on a used, expired,
revoked, or unknown token it shows a generic "this invite link is no longer valid" message (no
enumeration of which). The raw token is never logged; only its outcome is. Because the route is
public, it is **rate-limited** (per IP and per token) to bound token hammering and abuse (ADR-0024
F5); the 256-bit token already makes brute force infeasible, so the limit is a cost/DoS guard.

Switching organizations (UC30) is navigation between `/org/[orgId]/...` paths; this ADR establishes
that routing shape, and the switcher UI is a later slice.

## Consequences

- Easier: tenant context is explicit and shareable; the same resolve-and-authorize guard serves
  every org-scoped page; UC30 org switching falls out of the routing for free; the screen stays thin
  and testable, and a phone app could reuse the same server routes unchanged (the Week 4 "different
  screen" test for misplaced logic).
- Harder / accepted: this introduces the first authenticated, org-scoped route, so it adds a shared
  server-side guard (resolve membership → authorize) that every such page must use; forgetting it on
  a future page would be a hole, so the guard is a single shared helper, not copy-pasted per page.
- New risk: an org-scoped page that reads data without going through the guard could leak across
  tenants; mitigated because RLS (ADR-0013) independently denies cross-tenant reads, so the guard is
  defense-in-depth over an already-safe database, and a `judge-arch` review checks each new page.

## Confirmation

- E2e on Chromium, Firefox, and WebKit: the People screen renders for an admin with its Members and
  Pending-invitations tabs; the axe WCAG 2.2 A/AA scan is clean (ADR-0009).
- The server-side resolve-and-authorize is proven by unit tests on `resolveActiveOrg` (already 100%)
  and by BDD scenarios for the permission paths (a member is denied the admin actions; a disallowed
  direct call is denied).
- The `/invite/[token]` accept route is covered by BDD + e2e: a valid token lands the signed-in
  Google user as a confirmed member of only the inviting org; a used, expired, revoked, or unknown
  token shows the same generic invalid-link message; the raw token never appears in logs.
- Gates: `check:architecture` (the screen imports no data-source code; authorization lives in the
  service), `check:csp-dynamic-pages` (the new route is a blocking route), and a `judge-arch` review.
