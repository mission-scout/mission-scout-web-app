# Architecture review - feat/edge-ua-blocklist (ADR-0029)

- Date: 2027-01-02
- Change ref: feat/edge-ua-blocklist
- Reviewer: judge-arch (fresh-context subagent, general-purpose)
- Standard: docs/adr/0002 (layered dependency rule), docs/adr/0014 + 0023 and
  src/domain/security/headers.ts (the pattern to mirror), CLAUDE.md four questions,
  verifiable-quality-gates.
- Scope: src/domain/security/user-agent-blocklist.ts, src/domain/security/blocked-user-agents.data.ts,
  src/proxy.ts, test/unit/security/user-agent-blocklist.test.ts,
  features/security/user-agent-blocklist.feature (+ steps), docs/adr/0029.

## Matrix (file x four questions)

- user-agent-blocklist.ts: boundary cleared (pure decision fn, no req/res); data cleared
  (reads data module only); dependency cleared (arch gate passes, domain stays
  framework-free); error-handling = F1 + F2 (now fixed).
- blocked-user-agents.data.ts: boundary cleared; data = F3 (generator absent) + F4 (short
  cores) (now fixed); dependency cleared; error = F1 (ReDoS) (now fixed).
- proxy.ts: boundary cleared (reads header, calls fn, returns 403 as job 1); dependency
  cleared (outer layer, correct direction); error = F2 (now fixed).
- test / feature / steps: cleared (bind the domain fn); gap = no ReDoS / compile-failure
  test (now added).

## Findings and resolution

- **F1 - ReDoS (CRITICAL, @error-handling).** `.*SELECT.*FROM.*WHERE.*` and peers: >= 2
  interior `.*` cause cubic V8 backtracking (~922 ms/pattern at the 1024-char bound,
  measured), a sub-1KB-UA unauthenticated DoS before CSRF. The ADR's "no ReDoS" claim was
  empirically false. **FIXED:** the committed generator now strips redundant end-wildcards
  and DROPS any fragment with >= 2 interior `.*` (34 dropped incl. all 71 multi-wildcard
  patterns). Proven by `test/unit/security/user-agent-blocklist.test.ts`: a structural
  invariant (no committed pattern has >= 2 wildcards) and a timing test (the hostile
  `SELECT FROM …` UA matches in < 100 ms). ADR claims corrected.
- **F2 - Crash-on-load (HIGH, @error-handling).** Unguarded `new RegExp` at module load:
  one malformed fragment from a future refresh would throw on import and 500 every request.
  **FIXED:** `compileBlocklist` now retries a failing chunk fragment-by-fragment, keeping
  good fragments live and recording bad ones in `skipped` (reported, not swallowed). Test
  injects a malformed fragment and asserts the module still loads and still blocks good
  agents.
- **F3 - Generator cited but absent (MEDIUM, @data-ownership).** The data header and ADR
  referenced `scripts/gen-ua-blocklist.mjs`, which did not exist, so collision-safety was
  not reproducible. **FIXED:** committed the generator plus the two vendored source lists
  under `scripts/ua-blocklist-sources/`; the generator IS the re-runnable collision/ReDoS
  gate. Count reconciled to 1,451 everywhere.
- **F4 - Short krogza cores (LOW-MED, false-positives).** The 8-char floor hit only mthcht;
  krogza kept `Bolt`, `Leap`, `Zeus`, `Xenu`, `TMP`, etc., which match as bare substrings.
  **FIXED:** a min-core-length floor (5 chars) now applies to BOTH lists.
- **MINOR - redundant end-wildcards.** Every fragment was wrapped in leading/trailing `.*`,
  redundant under `RegExp.test`. **FIXED:** the generator strips them (which is also how the
  harmful interior `.*` of F1 were surfaced).

## Verdict

Initial review: 4 findings (1 critical, 1 high, 1 medium, 1 low-med) + 1 minor; NOT PASS,
launch-blockers present. After fixes: F1 and F2 resolved with discriminating tests; F3 and
F4 resolved; MINOR resolved. All gates green (architecture 0 violations, 100% unit coverage
/ 329 tests, BDD 67 scenarios, owasp, security-coverage, adr, discrimination, typecheck,
lint). Cleared positives unchanged: boundary placement and dependency direction mirror
headers.ts; allowlist-wins correct; missing/empty UA correctly not blocked; the 403
short-circuits before CSRF.
