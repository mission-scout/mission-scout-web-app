# 0025 - Transactional email through a Resend EmailGateway adapter

- Status: Accepted — 2027-01-02
- Deciders: Mission Scout owner (mdenner), this build session
- Implements (requirements): use case UC31 "Invite people to an organization by email" (the
  notification half); the owner's decision to use Resend for system email.
- Relates to: repo ADR-0024 (member management; the invite link this email carries), ADR-0002
  (layered dependency rule), ADR-0014 (server-side secrets), ADR-0026 (the route the link targets).
- Method: Week 4 nine-step — this ADR records step 4 (pattern: Adapter for an outside service) and
  step 8 (network: server-side secret, timeout, failure behavior) for email.

## Context

Inviting a teammate (UC31) sends them an email carrying the **invite link** (the capability token
from ADR-0024); clicking it takes them to sign up with Google and join. Sending email means
**talking to an outside service**, which Week 4 names directly: "Talking to an outside service →
Adapter." The owner has chosen Resend as the provider. Two Week 4 network rules bind this: "Keep
secret keys on the server. Never send them to the browser," and "Decide how long to wait for an
answer, and what to do when a call fails."

Two load-bearing facts from ADR-0024 shape the failure behavior. First, the **invitation record in
the database is the source of truth**; the email is the delivery of the link, not the record itself,
so a failed send never rolls back a committed invite. Second — and this is the change from a pure
notification — the link is now the **turnkey join path**, so a failed send must stay *recoverable*:
the raw token is shown to the admin once at creation (the link is displayed in the UI) and "resend"
regenerates a fresh link. An email outage therefore degrades to "admin copies or resends the link,"
never "the teammate can't join." The token is hashed at rest (ADR-0024), so the link cannot be
re-read from storage later; it is available at creation and via resend only.

## Considered options

1. **An `EmailGateway` port with a `ResendEmailGateway` adapter (chosen).** The application layer
   declares a small port (`sendInvitationEmail(...)`); infrastructure implements it against the
   Resend API; the membership service depends on the port, not on Resend. Good: the domain and
   service never know the vendor, so email can be faked in tests and the provider swapped by a new
   adapter; the Resend key stays server-side in the adapter. Matches Week 4's Adapter hint and the
   repo's existing port/adapter shape (the Supabase gateways). Bad: one more port + adapter to
   maintain.
2. **Call the Resend SDK directly from the route handler or service (rejected).** Fewer files.
   Rejected: it couples application code to a vendor, makes the service untestable without network,
   and scatters the secret and the HTTP concern into a layer that should stay provider-agnostic —
   against ADR-0002 and Week 4's "protect the business rules; code you can only run by faking a web
   request is code you cannot trust."
3. **Supabase's built-in auth emails (rejected for this use).** Supabase can send some auth emails.
   Rejected: invite-to-org is an application transactional message with our own copy and link, not
   a Supabase auth template, and we want one consistent provider (Resend) and full control of
   content and deliverability.

## Decision

We will define an `EmailGateway` port in the application layer and a `ResendEmailGateway` adapter
in infrastructure. The membership-management service depends on the port; only the adapter imports
the Resend client. The Resend API key and From address live in server-side environment variables
(`RESEND_API_KEY`, `RESEND_FROM`), read in the adapter, and are never exposed to the browser.

We will treat the email send as a **best-effort delivery after the invite is committed**, not part
of the invite's transaction. The flow is: the `invite_member` RPC commits the pending invitation and
returns the raw token once (authoritative), the UI shows the admin the resulting link, then the
service calls the EmailGateway to deliver it. A send failure is caught and reported (logged with the
invite id), and the invite still stands — the admin already has the link on screen and can copy it or
"resend" (which regenerates a fresh token and emails again). We will set a bounded timeout on the
Resend call and, on timeout or error, return success for the invite with the email marked
not-yet-sent and the link shown, never a 500 that hides the committed invite.

## Consequences

- Easier: the service is unit-testable with a fake EmailGateway; the provider can be swapped by one
  new adapter; the secret stays on the server by construction; an email outage degrades gracefully
  (the admin copies or resends the shown link) instead of stranding the teammate.
- Harder / accepted: email deliverability is an external concern (domain verification, SPF/DKIM) the
  owner sets up in Resend; the copy-link and resend affordances are part of this feature, not
  deferred, because the link is the only turnkey join path. The invite and the email are deliberately
  **not** atomic — accepted because the invite, not the email, is the source of truth, so "send
  succeeded but invite rolled back" is impossible and "invite committed but email failed" is a
  recoverable, non-blocking state (the link is on screen).
- New risk: a missing/invalid `RESEND_*` env in an environment would make every send fail; mitigated
  by surfacing the not-sent state (not a crash) and by an env presence check at adapter construction.

## Confirmation

- Unit: the membership service is tested against a fake `EmailGateway` — an invite succeeds and the
  gateway is called; a gateway failure still yields a committed invite (best-effort semantics).
- The `ResendEmailGateway` adapter is covered by an integration/contract test against the real Resend
  sandbox once `RESEND_API_KEY` is configured (owner setup step), verifying a send and the
  timeout/failure path; until then its behavior is `not-assessed` and stated as such.
- Gates: `check:architecture` (no vendor import outside infrastructure; the service imports only the
  port), and the OWASP secrets-management lint (no key in client code).
