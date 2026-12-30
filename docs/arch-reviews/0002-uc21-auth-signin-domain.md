# Arch review 0002 - UC21 sign-in (auth domain slice)

- Date: 2026-12-30
- Scope: branch `feat/auth-signin-domain` vs `origin/main` - the first slice of
  UC21 sign-in: `src/domain/auth/{session,csrf,authorization,identity,invitation,redirect}.ts`,
  their unit tests, `features/auth/sign-in.feature` + `features/steps/auth.steps.ts`,
  the regenerated BDD datastore, the coverage-log entry, and `docs/adr/0004`.
- Reviewer: fresh-context subagent (judge-arch), dispatched with the scoped diff,
  the four questions, and the dependency grep battery. Findings relayed here.

## Matrix (every changed code file x four questions)

| File | Boundary | Data ownership | Dependency dir | Error handling |
|---|---|---|---|---|
| domain/auth/session.ts | cleared | cleared | cleared (`@/domain/result` only) | **F1 (low), fixed** |
| domain/auth/csrf.ts | cleared | cleared | cleared | cleared |
| domain/auth/authorization.ts | cleared | cleared | cleared | cleared |
| domain/auth/identity.ts | cleared | cleared | cleared | cleared |
| domain/auth/invitation.ts | cleared | cleared | cleared | cleared |
| domain/auth/redirect.ts | cleared | cleared | cleared (no imports) | cleared (N1 hardened) |
| features/steps/auth.steps.ts | cleared | n/a | cleared (cucumber/assert/`@/domain/*`) | cleared |

## Evidence (re-runnable)

- `npm run check:architecture` -> OK, 0 violations across 8 governed domain files.
- `npm run test:coverage` -> 100% statements/branches/functions/lines over
  `src/domain` (strict thresholds).
- `npm run check:bdd` + `npm run test:bdd:verify` -> 26 scenarios / 80 steps pass
  strict; `check-bdd-executed` reconciles 26/26.
- Grep battery over `src/domain/auth`:
  - `rg -i '\b(request|response|session|cookie|req\.|res\.|window|document|localStorage)\b'`
    -> only comments and local `req.*` field reads on the `CsrfRequest` DTO; no web object. Cleared in context.
  - `rg 'fetch\(|new Response|from "next|from "react|@/app|@/infrastructure|@/components|@/lib'` -> no matches.
  - `rg 'catch|\.catch\(|return null|return false|return undefined'` -> no matches; every failure is a typed `err()`.

## Findings and disposition

**F1 - fail-closed guard missed a future `lastActiveAt`** - `@question:error-handling`
`@severity:low` `@file:src/domain/auth/session.ts`.
The malformed-clock guard rejected a future `issuedAt` but not a future
`lastActiveAt`; with `lastActiveAt > now` the idle check went negative and never
fired, silently disabling the 60-minute idle timeout (the 24-hour absolute cap
still bounded the session). The module docstring already promised "the session
cannot be dated in the future," so this was a doc/impl gap.
**Fixed in this change:** added `|| lastActiveAt > now` to the guard
(`session.ts`) and a covering malformed-clock test row
(`test/unit/auth/session.test.ts`). Branch coverage re-confirmed 100% (66/66).

**N1 - redirect control-char class was C0+DEL only** - `@question:error-handling`
`@severity:low` (advisory; the reviewer could not construct a working bypass -
a local path with such chars is percent-encoded in a `Location` header).
**Hardened in this change:** widened `CONTROL_CHARS` to include the C1 controls
and the Unicode line/paragraph separators (`redirect.ts`) plus a test row, as
defence in depth.

## Mechanical gate

`npm run check:architecture` exits 0. The architecture gate is green: mechanical
check clean, this review PASS after the F1 fix.

## Verdict

**PASS** (after fixing F1 and hardening N1). All four questions cleared across
every changed file; domain purity intact; error handling returns typed `Result`
err values with nothing swallowed; the security rules survived the disconfirming
hunt (CSRF unknown-method fail-closed, inclusive session boundaries, issuer-first
identity ordering, whole-address email compare, all three named redirect bypasses
blocked). Domain-only scoping is the intended, ADR-0004-recorded design.
