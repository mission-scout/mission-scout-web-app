# Arch review — create-org screen (UC29 Step 1) + CSP secure-origin fix

- Change: `7d35aa5` on `feat/create-org-screen` (vs `baeca33`)
- Reviewer: judge-arch, fresh context, every changed file x the four questions
- Verdict: **Architecture gate: PASS — 0 findings**

## What was reviewed

22 files: the create-org screen + app shell + shadcn primitives + `org-options`
(ADR-0022), the CSP `secure`-origin directive split (ADR-0023), the tightened
SQL-injection coverage regex, plus their ADRs, unit/e2e/BDD tests and coverage log.

## Key results

- **Dependency direction (domain purity).** `src/domain/security/headers.ts` stays
  framework-free after gaining `secure: boolean` — it is still policy-as-data over
  primitives. Grep over `src/domain/**` finds no `request`/`response`/`next`/`react`/
  `window`/`document` imports (only comments and param names like `requestedOrgId`).
- **Boundary placement.** The request-protocol inspection (`x-forwarded-proto` /
  `nextUrl.protocol`) lives in `src/proxy.ts` (the edge), not the domain — exactly as
  ADR-0023 intends. Components hold no business logic and no data access; the page's
  error-code→message map is view formatting with a non-leaking generic fallback.
- **Security gate regex.** The SQL contentMatch was tightened from
  `\bSELECT\b[\s\S]{0,120}\bFROM\b` to `\bSELECT\s+(?!})[\s\S]{0,120}?\bFROM\b`.
  Verified by a 9-case battery: it still matches `SELECT col FROM`, `select * from`,
  `SELECT ${x} FROM` and multiline SQL, and no longer false-matches
  `import { Select } from …`. Low-severity note only: `SELECT*FROM` with no space is no
  longer matched, but `.query/.execute/.raw/createQueryBuilder` still cover DB calls and
  this is a source-tag heuristic, not a runtime defense. Not a finding.

## Mechanical gate

- `check:architecture` — OK, 0 violations (exit 0)
- `check:security-coverage` — OK, 6 surfaces all covered (exit 0)
- `check:csp-dynamic-pages` — OK (exit 0)
- `check:adr` — PASS, 19 ADRs incl. 0022/0023 (exit 0)
- Unit tests — 21 passed (headers 15, org-options 6); the secure-gate tests are
  discriminating (flipping the gate fails them).

Full matrix and evidence: the companion `…-create-org-screen-csp.json` in `entries/`.
