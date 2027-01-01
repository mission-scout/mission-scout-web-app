# Arch review — post-quantum cryptography gates (ADRs 0017-0020)

- Date: 2027-01-01
- Change ref: branch `feat/pqc-crypto-gates` (ADRs 0017-0020)
- Reviewer: fresh-context subagent (Explore), did not write the change
- Method: full read of the three new gate scripts, their three discrimination
  tests, the four ADRs, and the three modified config files; compared against
  `scripts/check-auth-provider.mjs` (the gate pattern) and `docs/adr/0013` (the MADR
  template); grep for `getSession` / `subtle.` / `createCipheriv` over `src/`.
- Scope (reviewed in full): `scripts/check-crypto-policy.mjs`,
  `scripts/check-session-verification.mjs`, `scripts/check-crypto-agility.mjs`,
  `test/unit/check-crypto-policy.test.ts`,
  `test/unit/check-session-verification.test.ts`,
  `test/unit/check-crypto-agility.test.ts`, `docs/adr/0017..0020`,
  `scripts/verify-check-discrimination.mjs` (REGISTRY +3), `package.json` (+3
  scripts), `.github/workflows/ci.yml` (+3 matrix entries, counts 22->25).

## Verdict

Architecture gate: **PASS** (after fixes). The four-question matrix is clean across
every file. These are standalone dependency-free CLI gate scripts: boundary —
correct placement in `scripts/`, mirroring `check-auth-provider.mjs`; dependency —
n/a, they import only `node:fs`/`node:path`; error-handling — all fail closed (exit
2 on missing/empty `src/`, 1 on violation, 0 clean; no swallowed catch). Data
ownership — each gate owns an invariant nothing else owns: crypto-policy (AES-256-GCM
+ no asymmetric confidentiality), session-verification (no unverified `getSession()`),
crypto-agility (algId+keyId tagging); confirmed no overlap with `check-owasp-lints`
(alg:none + cookies) or the domain claim validation. The originally-planned
alg-pinning gate was dropped BEFORE review as redundant (Supabase owns JWT
verification), which the review endorsed.

## Grep battery (observed)

- `grep -rn getSession src/` -> 0 (session-verification passes today; pure drift tripwire).
- `grep -rnE "subtle\.|createCipheriv" src/` -> 0 (no crypto yet; crypto-policy and
  crypto-agility are tripwires, their detection proven by fixtures not live code).

## Findings and dispositions

- **F1 (medium) — Web Crypto / edge-runtime false-negative gap.** The gates keyed
  only off `node:crypto` identifiers, so a Web Crypto path in this Next.js app
  (`subtle.encrypt({name:"RSA-OAEP"})`, `"AES-CBC"`, ECDH) would evade all three.
  FIXED: crypto-policy now forbids the Web Crypto name literals
  `"AES-CBC"/"AES-CTR"/"AES-ECB"/"RSA-OAEP"/"ECDH"` and uses an AES allowlist (only
  `aes-256-gcm` / `-gcm-siv`), so `aes-256-ccm` and AES-128/192 are caught;
  crypto-agility now counts `subtle.encrypt`/`subtle.wrapKey` as cipher construction.
  Six new crypto-policy fixtures + two crypto-agility fixtures prove the new
  detection (31 tests total); `check:gates` still 15/15.
- **F2 (low) — two stale "22" aggregate counts in ci.yml comments.** FIXED: both -> 25.
- **F3 (low) — crypto-agility is a presence check** (the tokens may appear anywhere
  in the file), honestly scoped and documented; the real guarantee is the envelope
  unit test that lands with the crypto module. DISPOSITION: accepted as a documented
  limitation; not blocking.
- **F4 (nit) — cipher regex permitted `aes-256-ccm` and separator-less spellings.**
  FIXED by the allowlist (part of the F1 rewrite); the separator-less form remains a
  documented fail-safe limit (Node rejects that form anyway).

## Mechanical gate (observed, post-fix)

typecheck 0 · lint 0 · check:architecture 0 · check:adr 0 (20 files) · check:owasp 0
· check:security-coverage 0 · check:csp-pages 0 · check:auth-provider 0 · check:bdd 0
· check:gates 0 (15/15 discriminate) · check:shape 0 · unit coverage 100% (117/117
stmts, 92/92 branches) · the 3 crypto/auth gates exit 0 on the real `src/` · the 3
new suites 31/31. Not run locally (run in CI): integration (Docker), e2e (browsers),
mutation-auth, build.
