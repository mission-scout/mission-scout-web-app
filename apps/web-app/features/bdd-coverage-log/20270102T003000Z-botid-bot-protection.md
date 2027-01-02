---
date: 2027-01-02
change: feat/botid-bot-protection (repo ADR-0032, Vercel BotID on the mutation endpoints)
event: added
gate: check-gherkin-valid OK (8 features); check-bdd-tags OK (72 scenarios); gen-bdd-index --check OK; check-bdd-coverage OK; typecheck OK; lint OK; test:bdd passed (72 scenarios). Remaining gates (check:architecture, check:owasp, check:security-coverage, check:adr, check:shape, check:gates, unit coverage) recorded in the judge-arch entry below once run.
---

# BotID bot protection on the mutation endpoints (repo ADR-0032)

A behavioural bot check on the two state-changing entry points a scripted client can
reach — `POST /auth/signin` and `POST /org`. The edge WAF, the ~1,600-pattern
user-agent blocklist (ADR-0029) and the 100/10s rate-limit all fall to a headless
browser sending a real `Chrome` user-agent string; BotID judges behaviour, not the
self-reported string, and closes that residual. BotID only guards fetch/XHR, so both
forms were converted from native posts to fetch and the routes return JSON.

## Scenarios added (5, `features/security/bot-protection.feature`, `@adr:0032 @owasp:Bot_Management_and_Anti-Automation`)

Bound to the pure policy `isBotBlocked` (`src/domain/security/bot-policy.ts`) via
`features/steps/bot-protection.steps.ts`:

- A human beginning sign-in is allowed through — `@audience:anonymous @category:happy @severity:high`
- A detected bot is refused at the mutation endpoint — `@audience:anonymous @category:permission @severity:high`
- Even a verified crawler is refused on a mutation endpoint — `@audience:user @category:adverse @severity:high`
- A verdict BotID could not evaluate does not lock real users out — `@audience:anonymous @category:boundary @severity:medium`
- A bot is still refused even when the verdict is also marked bypassed — `@audience:anonymous @category:negative @severity:high`

## Where each behavior is proven (lowest owning layer)

- **The decision rule** (human allowed; detected bot blocked; verified crawler still
  blocked on mutations; bypassed allowed so no self-lock-out; bot-with-bypassed still
  blocked): `test/unit/security/bot-policy.test.ts` (5 unit tests, 100% of the policy).
- **The vendor isolation** (BotID imported only in the infrastructure gateway, mapped
  onto the pure `BotVerdict`): `src/infrastructure/security/bot-detection.ts`; the
  dependency direction is held by `check:architecture`.
- **The route wiring and the real Google/BotID round-trip**: verified in staging, not
  CI — BotID only evaluates on Vercel, the same honest boundary as the OIDC round-trip.

## Honest limit

BotID evaluates only on Vercel; off-Vercel (dev, CI) it returns a bypassed/human
verdict, which the policy correctly does not block. The CSP carrying BotID's
first-party challenge (`connect-src 'self'`) is a staging check, recorded in ADR-0032.
