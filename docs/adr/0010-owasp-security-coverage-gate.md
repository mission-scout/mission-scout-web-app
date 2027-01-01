# 0010 - OWASP security-coverage gate (every security surface has an @security scenario)

- Status: Accepted
- Date: 2026-12-31
- Deciders: Mission Scout owner (mdenner), this build session
- Relates to: ADR-0004 (auth/session architecture), ADR-0006 (hand-ported skill
  gates); the skills owasp-secure-coding-bdd, bdd-comprehensive-testing,
  verifiable-quality-gates; the existing gates check-owasp-lints and check-bdd-tags.

## Context and problem statement

owasp-secure-coding-bdd requires the security-selection flow to be enforced at the
OUTCOME: code that touches a security-relevant surface (sessions, CSRF, authorization,
OAuth, redirects, SQL, XSS, and so on) must be matched by an executable `@security` BDD
scenario carrying the surface's OWASP cheat-sheet tag, or the build fails. The repo had
the code-level lint (check-owasp-lints) but not this coverage gate, so security-relevant
code could ship with no scenario testing it. The auth slice is exactly such code.

Two facts about the repo shaped the port:

1. The sign-in feature already tags scenarios the skill's own way: a **feature-level**
   `@security @quality:security` block, and **per-scenario** `@owasp:<Cheat_Sheet_Name>`
   tags (`@owasp:Session_Management`, `@owasp:Cross-Site_Request_Forgery_Prevention`,
   etc.). The skill's stock gate expects `@security` and `@owasp:` on the *same* tag
   block; here they are on different blocks (feature vs scenario).
2. check-bdd-tags validates only the five required dimensions and ignores extra tags, so
   `@owasp:` and `@security` tags coexist with the taxonomy without conflict.

## Decision drivers

- Count a scenario's INHERITED feature tags, so the repo's real tagging is honored
  rather than forcing redundant per-scenario `@security` tags.
- Reuse the repo's official-Gherkin parser (`scripts/lib/bdd.mjs`), not a second ad-hoc
  tag scanner that could disagree with it.
- Fail closed, and ship a discriminating test, per verifiable-quality-gates.

## Considered options

1. **Build the gate on `lib/bdd.mjs` `normalize()`, recognise `@quality:security` as
   well as a bare `@security`, collect `@owasp:` tags from security scenarios, and run
   WHOLE-REPO.** A surface triggers when a scanned file matches a configured
   `contentMatch`; each triggered surface must have a security scenario carrying its
   `@owasp:<sheet>` tag, or a reasoned, unexpired waiver.
2. **Port the skill's gate verbatim (diff-scoped, same-block tag detection).** Rejected:
   its block-based detection would not see the feature-level `@security`, so the repo's
   scenarios would not count; and diff-scoping needs changed-file machinery in CI that
   whole-repo avoids.
3. **Add bare `@security` to every scenario block to fit the stock gate.** Rejected:
   redundant tags the parser already inherits, duplicating state that drifts.

## Decision outcome

**Chosen: option 1.** `scripts/check-security-coverage.mjs` with
`scripts/security-coverage.config.json`. Two deliberate adaptations from the skill's
stock gate, both recorded here:

- **Inherited-tag + `@quality:security` recognition.** A scenario counts as a security
  scenario if its tags (feature tags included, via the official parser) contain
  `@security` OR `@quality:security`. Its `@owasp:<sheet>` tags are the coverage set.
- **Whole-repo scope.** The gate scans all of `src` (not just a diff): every security
  surface present in the code must be covered. For a small, new codebase built
  surface-by-surface this is a stronger invariant than diff-scoping and needs no
  changed-file machinery. The cost (below) is that a new surface with no scenario fails
  the build immediately, which is the intent.

Config `requireTags` use the repo's `@owasp:<Cheat_Sheet_File_Name>` convention so they
match the scenarios already written. Waivers are JSON records (`tag`, `reason`,
`approvedBy`, `expires`); placeholder reasons/approvers and unparseable or past expiries
fail closed.

## Consequences

- Security-relevant code cannot ship without an `@security` scenario carrying the
  surface's OWASP tag; on the current `src`, 5 surfaces trigger and all are covered
  (observed: `npm run check:security-coverage` exit 0).
- A genuinely new surface (say a first SQL query) will fail the gate until its scenario
  exists — the desired forcing function, but it means surface work and its scenario land
  together, not in separate PRs.
- The `contentMatch` patterns are heuristics: a comment mentioning `SameSite` can trigger
  `session-cookie`. That errs toward over-triggering (requiring a scenario that already
  exists), not under-triggering, so it fails safe. New false triggers are tuned in the
  config with a recorded reason.
- The gate proves a surface HAS a tagged scenario; it cannot prove the scenario is the
  right test or the chosen sheet is correct. That judgment stays with a judge-arch review
  and the scenario's own execution (the strict BDD run).

## Confirmation

- `test/unit/check-security-coverage.test.ts` runs the real gate against fixtures and
  discriminates: PASS when covered, FAIL when the scenario is absent, PASS when no
  surface is touched, and FAIL CLOSED on missing config, no inputs, a triggered surface
  with no features, and a placeholder-reason waiver (observed: 9/9 passing).
- Registered in `scripts/verify-check-discrimination.mjs`, so no-opping the gate turns
  its test red (the mutation gate blocks a vacuous version).
- Wired as a blocking CI step (`npm run check:security-coverage`) and a `package.json`
  script.
