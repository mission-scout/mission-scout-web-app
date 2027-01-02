# Arch review — organization profile foundation (UC78 slice 1)

- Timestamp: 20270102T061500Z
- Change: `feat/org-profile-foundation` (worktree branch) — backend slice of "build the
  organization profile from a website and files" (UC78): facet catalog, SSRF source gate,
  fact/upload validation, readiness derivation, extraction + facts ports, service,
  Supabase facts gateway, stub extractor, service factory, facts table + RLS migration.
- Reviewer: judge-arch, fresh-context subagent (general-purpose)
- Standard: docs/adr/0002 (layered dependency rule), 0013 (tenancy RLS), 0021 (org
  profile fields), 0033 (this change), the four questions + over/under-engineering.
- **Verdict: FINDINGS — 2 (1 high, 1 medium).** 12 code files × 4 questions; one security
  boundary is incomplete (F1) and its unit battery hides it (F2). Everything else clean.

## Matrix (every cell cleared/n/a unless a finding is named)

| File | Boundary | Ownership | Dependency | Error handling |
|---|---|---|---|---|
| `domain/…/facet-catalog.ts` | cleared (pure) | cleared (**sole owner** of facet→area; area derived) | cleared (no imports) | n/a |
| `domain/…/source-gate.ts` | **F1** (SSRF boundary incomplete) | n/a | cleared (only `@/domain/result`) | cleared (`try/catch`→`err('malformed')`, deny-by-default, no throw) |
| `domain/…/profile-fact.ts` | cleared (pure validation) | n/a | cleared | cleared (Result; no throw) |
| `domain/…/uploaded-file.ts` | cleared (pure validation) | n/a | cleared | cleared (Result; no throw) |
| `domain/…/readiness.ts` | cleared (pure derivation) | cleared (gaps **derived**, not stored) | cleared | n/a (total) |
| `application/…/extraction-port.ts` | cleared (port) | n/a | cleared (type-only) | n/a (contract) |
| `application/…/gateway.ts` | cleared (port) | n/a | cleared (type-only) | n/a (contract) |
| `application/…/service.ts` | cleared (orchestration only) | cleared (writes via port) | cleared (no framework/HTTP/Supabase) | cleared (Result throughout; dropped-fact recover is documented — M1) |
| `infrastructure/…/supabase-gateway.ts` | cleared (thin) | cleared (**sole writer** of facts table) | cleared (Supabase in infra) | cleared (maps 28000/42501, fail-closed; malformed row→`err`) |
| `infrastructure/…/stub-extraction-adapter.ts` | cleared (documented placeholder) | n/a | cleared | cleared (`ok([])`) |
| `infrastructure/…/service-factory.ts` | cleared (composition root) | n/a | cleared | n/a |
| `migrations/…organization_profile_facts.sql` | n/a | cleared (new table, own RLS, area not stored) | n/a | cleared (CHECKs + draft default + member RLS) |

## Grep battery (run)

- Domain purity: `grep -rniE '\b(request|response|next/|react|@supabase|supabase-js|fetch|cookie|session)\b' src/domain/organization-profile/` → only comment-line prose + the `"session"` login-segment string literal; **zero** code imports of framework/transport/HTTP/Supabase.
- Application purity: same battery over `src/application/organization-profile/` → one comment match (`fetch time`); **zero** code matches.
- Imports: domain pulls only `@/domain/result` + intra-module; application pulls only `@/domain/*` (mostly `type`-only) and its own ports. Dependency direction points inward throughout.

## SSRF gate probe (re-runnable, node)

WHATWG `URL` normalizes decimal/octal/hex IPv4 to dotted-decimal **before** the gate sees
it, so `2130706433`, `0177.0.0.1`, `0x7f.0.0.1`, `127.1`, `0300.0250.0.1` all arrive as
`127.0.0.1`/`192.168.0.1` and are correctly blocked. But four literal forms pass:

| Input | `URL.hostname` | Gate verdict | Reaches |
|---|---|---|---|
| `http://[::ffff:169.254.169.254]/` | `[::ffff:a9fe:a9fe]` | **ALLOWED** | cloud metadata |
| `http://[::ffff:127.0.0.1]/` | `[::ffff:7f00:1]` | **ALLOWED** | loopback |
| `http://[::]/` | `[::]` | **ALLOWED** | localhost |
| `http://localhost./` | `localhost.` | **ALLOWED** | localhost |

## Findings

### F1 — SSRF source gate lets IPv4-mapped IPv6, `[::]`, and trailing-dot hosts through (@boundary @security, high)

`isPrivateIpv6` (source-gate.ts:106-116) only matches `::1`, `fc*`, `fd*`, `fe8/9/a/b*`,
so `::ffff:7f00:1` and `::ffff:a9fe:a9fe` (IPv4-mapped loopback / metadata) and `::`
(unspecified) return `false`. `isPrivateOrInternalHost` ends with `!host.includes(".")`,
so `localhost.` — which has a dot — is treated as a public host. ADR-0035 promises the
gate rejects private/loopback/link-local IPv4 **and IPv6** and cloud-metadata; it does not.
The adapter's documented residual covers DNS-rebinding only; these are literal addresses
the string gate already claims to block. No live exploit **today** (the stub fetches
nothing), but this pure gate is the durable first layer the Firecrawl adapter will trust.
**Smallest fix:** strip one trailing dot from the lowercased hostname; in `isPrivateIpv6`
block `::`/`::0` and extract the embedded IPv4 from `::ffff:a.b.c.d` / `::ffff:HHHH:HHHH`
and run `isPrivateIpv4` on it.

### F2 — SSRF unit battery shares the gate's blind spot (@error-handling, medium)

`test/unit/organization-profile/source-gate.test.ts:56-85` looks exhaustive and is green,
so the mechanical gate and coverage both signal the boundary is proven — yet it asserts
`[::1]` and fc/fd/fe8-b but never `[::]`, `[::ffff:…]`, or `localhost.`. The green suite
hides F1. **Smallest fix:** add the F1 vectors as expected `private-or-internal` cases;
they must go red on today's code, then green after F1's fix (discriminating test, ADR-0003).

## Minor notes (non-blocking)

- **M1** `service.ts` step 5 silently drops invalid proposed facts (documented recover in
  ADR-0035) with no dropped-count; surface a count when the real extractor lands.
- **M2** `presentFacetKeys` counts unconfirmed drafts as filling a gap; consistent with
  ADR-0035 but revisit at UC79.
- **M3** gateway casts `confidence`/`status` via `as`; safe only while the table CHECK
  constraints stand.

## Mechanical gate

- Session reported `npm run check:architecture` exit 0 (0 violations); the grep battery
  independently confirms the dependency rule holds. F1/F2 are the judgment layer the
  mechanical gate and the green unit suite cannot see; the reviewer did not re-run the suite.

---

## Resolution (2027-01-02T06:30Z)

Both findings fixed before the PR; see `entries/20270102T063000Z-org-profile-foundation-resolution.json`.

- **F1 (HIGH, SSRF bypass) — fixed.** `source-gate.ts` now strips a trailing dot from the
  host (so `localhost.` / `intranet.` resolve to their blocked base), blocks the IPv6
  unspecified address `::`, and extracts the embedded IPv4 from an IPv4-mapped literal
  `::ffff:HHHH:HHHH` (the form `URL.hostname` produces) and runs `isPrivateIpv4` on it, so
  `::ffff:169.254.169.254` (metadata) and `::ffff:127.0.0.1` (loopback) are refused.
- **F2 (MEDIUM, test adequacy) — fixed.** The six bypass vectors were added to the
  source-gate unit battery. They were observed ALLOWED on the pre-fix gate (the review's
  probe) and pass after the fix (49/49 green) — red-on-old, green-after discrimination.
- **Minor notes M1/M2/M3:** deferred to their named future slices (M1 real adapter, M2
  UC79) or accepted (M3 the table CHECK constraints are the real guarantee).

Verdict after resolution: **PASS**, no open high findings. Gates re-run green (arch 0
violations, unit 427 passed 100%, BDD 81/81, security-coverage 6 surfaces, ADR-0035).
