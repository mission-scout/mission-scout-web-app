# Architecture review — CI-hardening gates

- **When:** 2027-01-01T00:53:03Z
- **Change ref:** `chore/ci-hardening` (branch; 7 commits)
- **Reviewer:** judge-arch, fresh-context subagent (did not write the code)
- **Standard:** docs/adr/0002 (Dependency Rule), 0004 (auth/session), 0006–0011; the four questions
- **Verdict:** **PASS** — no high/medium in-scope findings; two LOW fail-safe findings fixed in-change; one pre-existing out-of-scope item surfaced.

## Scope

30 files changed. Explicit per-question verdicts for the 5 gate scripts + the 1 app-code file
(`src/infrastructure/auth/update-session.ts`). Config, docs, and tests grouped with a reason.

## Matrix (code files)

| File | Boundary | Ownership | Dependency | Error handling |
|---|---|---|---|---|
| check-owasp-lints.mjs | cleared | cleared | n/a | cleared (fail-closed); F2 gap → fixed |
| check-adr.mjs | cleared | n/a | n/a | cleared (fail-closed) |
| check-security-coverage.mjs | cleared | cleared (reuses official gherkin parser, no fork) | n/a | cleared (fail-closed) |
| check-auth-provider.mjs | cleared (focused gate, not bolted onto check-architecture) | cleared (ADR-0004 owns the decision) | n/a | cleared (fail-closed); F1 → fixed |
| verify-check-discrimination.mjs | cleared | cleared (single registry) | n/a | cleared (snapshot/restore on signal/throw) |
| update-session.ts | cleared | cleared (single-owner SESSION_COOKIE_OPTIONS) | cleared (no imports touched) | cleared (getUser recovers/reports; ignore comments honest) |

Grouped cleared: ADRs 0006–0011 (MADR, pass check-adr), arch-reviews/README, 8 test files (gate
tests discriminate via real-subprocess exit codes; auth tests strengthened, not changed;
session-cookie test pins the cookie invariant at its owning layer), playwright/stryker/vitest
configs, ci.yml (all new gates wired blocking), package/lock/.gitignore.

## Findings

**F1 — auth-provider matched forbidden tokens inside comments (LOW, fail-safe).** A comment like
`// never call .signUp()` wrongly failed CI. Evidence: real gate on a comments-only src → exit 1,
3 spurious violations. **Fixed in-change:** added `blankComments()` before matching + a commented-token
fixture. String literals deliberately not blanked (would blind the provider check). `@question:error-handling @severity:low @file:scripts/check-auth-provider.mjs`

**F2 — owasp-lints missed `cookieStore.set(...)` sinks (LOW, no live vuln).** The regex only caught
`.cookie(` / `.cookies.set(`; the repo's own `server-client.ts:26` uses `cookieStore.set`. Evidence:
`cookieStore.set("session", token, { path: "/" })` → exit 0, not flagged. **Fixed in-change:**
broadened `COOKIE_CALL` to `\b\w*cookie\w*\.set\s*\(`, fixed options-form detection, added two
fixtures; the now-flagged `server-client.ts:26` got a reasoned `owasp-lint:ignore` (flags via
`cookieOptions: SESSION_COOKIE_OPTIONS`, pinned by session-cookie.test.ts). `@question:under-engineering @severity:low @file:scripts/check-owasp-lints.mjs`

**O1 — ADR-0004's `__Host-` cookie prefix is unimplemented (OUT OF SCOPE, pre-existing).**
`session-cookie.ts` is unchanged on this branch. ADR-0004 specifies an opaque `__Host-` cookie, but
the options set HttpOnly/Secure/SameSite/Path only and the name is Supabase's `sb-…-auth-token`.
Evidence: `git grep __Host -- src` → none. The update-session.ts ignore comment claims only the three
flags (honest, cleared), not `__Host-`. **Surfaced to the owner** as a follow-up: realize `__Host-`
(non-trivial — Supabase owns the cookie name) or amend ADR-0004 to the implemented design.
`@question:ownership @severity:med-if-in-scope @file:src/infrastructure/auth/session-cookie.ts`

Minor (sub-LOW, acknowledged in ADRs, no action): N1 backtick/non-auth `provider:` (ADR-0011 limit);
N2 surface-level not file-level coverage (ADR-0010, deliberate); N3 check-adr skips non-digit-prefixed
filenames (matches convention).

## Grep battery (run by the reviewer)

- `git grep -nE "request|response|cookie|next/" -- src/domain src/application` → comments/docstrings only; no framework-object use, no `next/` import in inner layers.
- import grep over inner layers → only an application→application **type-only** import; Dependency Rule holds.
- `git grep __Host -- src` → none (O1).

## Mechanical gate

`check-architecture` → exit 0 (0 violations across 17 governed files; 27 scanned). All branch gates
green: owasp-lints, security-coverage, auth-provider, adr, check:gates (11/11 discriminate),
test:coverage 175 @ 100%, shape, lint, typecheck.
