# Arch review — organization profile fields (UC29 rich flow)

- Timestamp: 20270101T215500Z
- Change: `feat/create-org` (uncommitted working tree) — optional org profile fields
  (website, legal_entity, country, region) on the create-organization use-case.
- Reviewer: judge-arch, fresh-context subagent (general-purpose)
- Standard: docs/adr/0002 (layered dependency rule), 0013 (tenancy backbone), 0016
  (create-org use-case), 0021 (this change), the four questions.
- **Verdict: PASS — 0 findings.** 6 code files × 4 questions, every cell observed clean.

## Matrix (every cell cleared or n/a, with evidence)

| File | Boundary | Ownership | Dependency | Error handling |
|---|---|---|---|---|
| `domain/tenancy/organization.ts` | cleared (pure validators) | n/a | cleared (grep: only `@/domain/result`) | cleared (`try/catch` around `new URL` reports via `err`) |
| `application/tenancy/service.ts` | cleared | cleared (via port) | cleared | cleared (short-circuits before gateway) |
| `application/tenancy/gateway.ts` | cleared | n/a (contract) | cleared (type-only) | n/a |
| `infrastructure/tenancy/supabase-gateway.ts` | cleared (thin) | cleared (single RPC writer) | cleared | cleared (defensive null coercion, no swallow) |
| `app/org/route.ts` | cleared (`field()` only adapts transport) | cleared (via service) | cleared (next/server at edge) | cleared (`isErr` → redirect, never 500) |
| `migrations/…organization_profile.sql` | n/a | cleared (sole production writer) | n/a | cleared (28000 on null uid; grants re-established) |

## Grep battery (run)

- Domain purity: `rg -n -i '\b(request|response|session|cookie|next/|react|supabase|fetch)\b' src/domain/tenancy/organization.ts` → no matches (exit 1). Pure.
- Single writer: the sole production writer of `organizations` is `create_organization` via the adapter's `.rpc(...)`; other inserts are the RPC body and test fixtures.

## Migration safety

Drop-and-replace of `create_organization` is safe as described: the 1-arg version is
dropped before the 5-arg version is created (no overload → no PostgREST named-arg
ambiguity); grants re-established on the new signature (signed-out → 42501 →
`not-authenticated` preserved); columns additive/nullable; idempotent. Country CHECK
`^[A-Z]{2}$` is consistent with the domain (which uppercases then tests the same shape);
the DB is the intentional backstop.

## Minor notes (no action; both disclosed in ADR-0021)

- `validateWebsite` allowlists http(s), so `data:` is blocked by exclusion (allowlist > denylist).
- `validateCountry` checks shape, not ISO-list membership; the UI's curated list is the membership gate.

## Mechanical gate

- `npm run check:architecture` → exit 0 (0 violations, 24 governed files); `npm run typecheck` → exit 0. Both re-run by the reviewer.
- Test/coverage claims (249 unit @ 100% new-domain, 51 BDD, all BDD/OWASP/ADR/CSP gates) were run by this session before the review; the reviewer read the tests but did not re-execute them.
