---
date: 2027-01-02
change: feat/botid-bot-protection (repo ADR-0032, Vercel BotID on the mutation endpoints)
reviewer: judge-arch, fresh context (subagent, did not write the change)
scope: 7 code files x 4 questions, + the test/feature artifacts
mechanical_gate: check:architecture OK (0 violations, 37 governed files)
verdict: PASS
---

# judge-arch review — ADR-0032 Vercel BotID on the two mutation endpoints

Fresh-context review of the whole change against the four questions (boundary placement,
data ownership, dependency direction, error handling) plus over/under-engineering. The
reviewer read every changed file, `src/proxy.ts`, the pre-change routes (`git diff
e37feae~1`), and `AuthService.safeDestination`.

## Verdict matrix (code files x four questions)

| File | Boundary | Data ownership | Dependency direction | Error handling |
|---|---|---|---|---|
| src/domain/security/bot-policy.ts | cleared | n/a | cleared | n/a |
| src/infrastructure/security/bot-detection.ts | cleared | n/a | cleared | cleared |
| src/instrumentation-client.ts | cleared | n/a | cleared (note) | n/a |
| src/components/google-sign-in-button.tsx | cleared | n/a | cleared | cleared |
| src/components/create-org-form.tsx | cleared | n/a | cleared | cleared |
| src/app/auth/signin/route.ts | cleared | cleared | cleared | cleared |
| src/app/org/route.ts | cleared | cleared | cleared | cleared |

Test/feature files are confirmation artifacts (n/a to the four questions); they pin the
policy: human allow, bot block, verified-bot block, bypassed allow, bot+bypassed block.

## Evidence for the load-bearing cells

- **Boundary / dependency:** the allow/deny rule is pure `isBotBlocked` (bot-policy.ts:38-40),
  no imports at all; the vendor `checkBotId()` is imported ONLY in bot-detection.ts:1 and
  mapped onto the domain `BotVerdict`; routes call `isBotBlocked(await detectBot())`. Note
  (non-blocking): instrumentation-client.ts imports `botid/client/core` — a Next-mandated
  root client-edge entry; check:architecture scopes the vendor-import rule to domain+application
  and passes at 0.
- **Error handling:** bot-detection.ts catch does report + recover (console.error then a
  bypassed verdict). Fail-open is the correct call: a BotID outage must not lock everyone out
  of sign-in, and the residual is bounded because proxy CSRF, the UA blocklist, the edge
  rate-limit, and the endpoints' own server-side auth (OIDC + authenticated RPC) all survive
  the outage — fail-open lets a bot ATTEMPT, it does not expose an unauthenticated mutation.
- **fetch+JSON dropped no security:** CSRF still enforced in the proxy before the route
  (proxy.ts:56-64, fail-closed); `credentials:"same-origin"` keeps the `__Host-` cookie;
  `next` still sanitized by `safeDestination` server-side (signin/route.ts:27); the `?error=`
  display maps codes to fixed strings with a generic fallback (no reflection). OIDC/`__Host-`
  handling is entirely outside the diff.

## Non-blocking observations and disposition

1. **No-JS fallback rendered raw JSON (low).** The create-org form kept native `method/action`
   while `handleSubmit` preventDefaults, so a no-JS submit would paint `{ok:true}`.
   **FIXED in this change**: dropped `method="post" action="/org"`; a no-JS submit now reloads
   the page harmlessly instead. (Sign-in already used `<button type="button">`, no leak.)
2. **YAGNI on verdict DTO fields (low).** `isVerifiedBot`/`verifiedBotName` are carried but not
   used by the policy today. **Kept**: they faithfully mirror BotID's result shape, a test pins
   "verified bot still blocked," and ADR-0032 names the verified-bot allowlist as the imminent
   extension point. Minimal, documented surface.
3. **Thin outage signal (very low).** The catch logged only `error.name`. **FIXED**: now logs
   `name: message` for debuggability.

## Evidence limits

Static review. ADR-0032's two "verify in staging" items — the CSP carrying BotID's challenge
under `connect-src 'self'`, and the live Google/BotID round-trip — are not verifiable in CI and
remain `documented`/`inferred`, not `proven`, exactly as the ADR states.
