---
date: 2027-01-02
change: feat/edge-ua-blocklist (repo ADR-0029, edge User-Agent blocklist)
event: added
gate: check-gherkin-valid OK (7 features); check-bdd-tags OK (67 scenarios); gen-bdd-index --check OK; check-bdd-coverage OK; check:architecture OK (0 violations, domain stays pure); check:owasp OK; check:security-coverage OK (6 surfaces covered); check:adr OK (ADR-0029); check:shape OK (325 unit tests); check:gates (discrimination) OK (15 checks); typecheck OK; lint OK; test:bdd passed (67 scenarios); unit coverage 100% (325 tests). judge-arch fresh-context review: see docs/arch-reviews/entries/20270102T012000Z-edge-user-agent-blocklist.md.
---

# Edge User-Agent blocklist (repo ADR-0029)

A second, in-code network layer that twins the Vercel WAF User-Agent rules: the WAF is
hard-capped at 40 custom rules, far too few for the ~1,450-pattern list, so the full
collision-safe blocklist lives in the domain layer and runs in the proxy before any
handler. A User-Agent is attacker-controlled, so this blocks NAMED bad agents, not a
disguised attacker; that residual is owned by Vercel Bot Protection / BotID.

## Scenarios added (5, `features/security/user-agent-blocklist.feature`, `@adr:0029 @owasp:Bot_Management_and_Anti-Automation`)

Bound to the pure rule `shouldBlockUserAgent` (`src/domain/security/user-agent-blocklist.ts`)
via `features/steps/user-agent-blocklist.steps.ts`:

- A known-bad scraper is blocked at the edge — `@audience:anonymous @category:happy @severity:high`
- A real browser is allowed through — `@audience:user @category:negative @severity:critical`
- A verified search crawler is allowed so SEO is never broken — `@audience:anonymous @category:boundary @severity:critical`
- A verified AI crawler is allowed so AEO is never broken — `@audience:anonymous @category:boundary @severity:critical`
- A request with no user agent is not blocked — `@audience:anonymous @category:edge @severity:medium`

## Where each behavior is proven (lowest owning layer)

- **The decision rule** (allow real browsers + verified crawlers, block named bad agents,
  allowlist-wins, missing-UA allowed, length bound): `test/unit/security/user-agent-blocklist.test.ts`,
  100% (10 tests), against a 40-UA real-traffic corpus.
- **The committed blocklist data** is the collision-safe strict subset: every pattern was
  tested against that corpus and dropped if it matched a real browser or verified crawler;
  mthcht entries under 8 chars and broad wildcard patterns (which would have blocked all
  Linux/Firefox traffic) were excluded. Provenance and regeneration are in the data-file
  header.
- **The wiring** (proxy returns 403 on a block, before CSRF): `src/proxy.ts`; exercised
  end-to-end by the existing security-header e2e path.

## Honest limits (stated, not hidden)

- UA matching is spoofable: a normal browser string bypasses it. Behavioral Bot Protection /
  BotID is the layer for a disguised attacker.
- The strict subset still names a few dual-use tools (e.g. `axios`, `undici`); the app is a
  same-origin BFF with no third-party API consumers, so they do not appear in legitimate
  traffic here (ADR-0029 consequences).
