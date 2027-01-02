# 0032 - Guard the two mutation endpoints with Vercel BotID

- Status: Accepted
- Date: 2027-01-02
- Deciders: Mission Scout owner (mdenner), this build session
- Relates to: repo ADR-0041 (backend-for-frontend auth, proxy CSRF), repo ADR-0044 / docs/adr/0014
  (strict nonce CSP), repo ADR-0029 (edge user-agent blocklist), requirements ADR-0042 (flat role
  model). Complements the network WAF (custom rules, UA blocklist, rate-limit) which operates at the
  edge; this decision adds a behavioural check in code.

## Context and problem statement

Mission Scout's two state-changing entry points that an unauthenticated or lightly-authenticated
scripted client can reach are `POST /auth/signin` (begin Google OIDC) and `POST /org` (create an
organization). The edge defences already in place — the custom WAF, the ~1,600-entry user-agent
blocklist (repo ADR-0029), and a site-wide 100-requests/10s rate-limit — stop known-bad agents and
volumetric floods, but they are all defeated by an attacker that sends a **real browser
user-agent** from a headless/automation browser. A user-agent string is self-reported; a blocklist
cannot catch a spoofed `Chrome`. That residual (credential-stuffing the sign-in start, and
automated fake-org spam on create-org) is exactly what a behavioural bot check is for.

Vercel BotID performs an invisible, per-route client challenge and a server verdict (`checkBotId()`),
judging how a client behaves rather than what string it claims. It has one hard constraint: it only
guards `fetch`/XHR requests, **not** native HTML form posts, and it only evaluates real traffic on
Vercel (off Vercel it returns a bypassed/human verdict). Both of our endpoints were native
`<form method="post">` posts.

## Decision drivers

- Close the spoofed-user-agent gap the UA blocklist and rate-limit cannot (a headless browser with a
  real UA string). This is the one hole those layers structurally cannot cover.
- Keep the existing, deliberate architecture: route handlers behind the proxy's CSRF check
  (repo ADR-0041), the `__Host-` session cookie, and the OIDC hardening — BotID must be additive, not
  a rewrite of the sign-in flow.
- Keep the vendor at the edge: domain and application code must not import `botid` (dependency rule).
- Do not weaken the strict nonce CSP; BotID's challenge traffic must fit `connect-src 'self'`.
- Never self-lock-out: off Vercel (local dev, CI, any other host) BotID cannot evaluate, and that must
  not block real users.

## Considered options

1. **BotID on both endpoints, forms converted to `fetch`, routes return JSON (chosen).** Add
   `initBotId({ protect: [...] })` in `src/instrumentation-client.ts`; convert the sign-in button and
   the create-org form to `fetch`; each route calls `checkBotId()` (via an infrastructure gateway)
   and refuses a detected bot before any work. Routes return JSON so the client navigates (the sign-in
   success URL is Google's cross-origin OIDC URL, which a `fetch` cannot follow into a navigation).
2. **Vercel Bot Protection managed rule only (no code).** A site-wide challenge at the edge, zero code.
   Rejected: it is coarse (not per-endpoint), a headless browser that solves the challenge still
   passes, and it cannot express "block automation specifically on these two mutation endpoints while
   leaving read/crawl traffic fully open for SEO/AEO."
3. **Convert the endpoints to Next Server Actions** (BotID can guard a server action). Rejected:
   it replaces the route-handler + proxy-CSRF BFF pattern the app deliberately adopted (repo ADR-0041)
   and moves the CSRF story into the framework, a larger architectural change than the protection
   warrants.

## Decision outcome

Chosen: **option 1**. The block decision is a pure domain policy, `isBotBlocked(verdict)` in
`src/domain/security/bot-policy.ts`, which returns `verdict.isBot` — any detected bot is refused on
these mutation endpoints, and being a *verified* crawler is deliberately **not** an exemption here
(a crawler never signs a user in or creates an org; the read/crawl paths keep verified crawlers fully
allowed for SEO/AEO). A `bypassed` verdict (BotID could not evaluate) does not block, so non-Vercel
runtimes never self-lock-out. The vendor is imported only in `src/infrastructure/security/bot-detection.ts`,
which maps BotID's result onto the pure `BotVerdict`.

### Confirmation

- `test/unit/security/bot-policy.test.ts` pins the policy (human allowed; detected bot blocked;
  verified crawler still blocked; bypassed allowed; bot-with-bypassed still blocked).
- `features/security/bot-protection.feature` (@security) binds the security decision to the policy and
  runs in the BDD suite.
- `npm run typecheck` and `npm run lint` are green with the converted forms and the JSON route contract.
- `judge-arch` reviews the change against the four questions; the review log records the result.

## Consequences

- **Good:** the spoofed-real-UA automation gap on the two highest-value mutation endpoints is closed by
  a behavioural check; the vendor is isolated at one file; the policy is pure and fully unit-tested; the
  CSRF, `__Host-` cookie and OIDC hardening are untouched (the routes keep the proxy CSRF check and only
  change response shape).
- **Cost / trade-off accepted:** these two endpoints now **require JavaScript** (BotID's hard
  requirement; a no-JS post is treated as a bot). This is acceptable because the app is already a
  client-rendered Next app, the create-org "submitting" UX already assumed JS, and OAuth sign-in
  universally implies JS. Documented here rather than hidden.
- **Runtime boundary:** BotID only evaluates on Vercel. Locally and in CI the verdict is bypassed/human,
  so unit and BDD tests drive the pure policy directly; the real Google/BotID round-trip is verified in
  staging, not CI (the same honest boundary as the OIDC round-trip).
- **CSP (to verify in staging):** BotID's challenge is first-party (Vercel proxies it under this
  origin), so `connect-src 'self'` and `script-src 'self' 'nonce' 'strict-dynamic'` are expected to
  carry it with no vendor allowlist. This is `documented`/`inferred` from Vercel's "BotID routes are
  automatic" behaviour and must be confirmed with a live staging check (no CSP violation, challenge
  fires) before relying on it.
- **Billing:** only `checkBotId()` calls are billed, and only under Deep Analysis (Pro). This uses the
  free Basic level; no per-call charge.
- **Follow-up:** if an AI assistant must legitimately use a protected endpoint later, add a verified-bot
  allowlist to the policy (the `BotVerdict` already carries `isVerifiedBot` / `verifiedBotName`); none
  is needed today.
