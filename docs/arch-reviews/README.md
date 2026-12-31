# Architecture review log (judge-arch receipts)

This folder is the **append-only receipts history** for the fresh-context `judge-arch`
reviews run before a change is called done or a PR is opened. It is the "evidence the
change was actually examined" half of the architecture gate (the mechanical half is
`scripts/check-architecture.mjs` + its discrimination test). See ADR-0006 (why the skill
gates are hand-ported) and ADR-0007 (why there is no separate `check-arch-rules-discriminate`
gate here).

## What lands here, and when

A change that adds, moves, deletes, or restructures code or schema gets a fresh-context
review against the four questions — boundary placement, data ownership, dependency
direction, error handling (plus over/under-engineering) — covering **every changed file**,
each cell with a verdict (`finding` / `cleared` / `n/a`) and a re-runnable evidence source.
The reviewer reports findings; it never edits. The receipt is committed here in the same
change.

## Format (one file per review, append-only)

- `entries/<YYYYMMDDTHHMMSSZ>-<slug>.json` — the canonical, machine-readable record.
- `entries/<YYYYMMDDTHHMMSSZ>-<slug>.md` — a human-readable companion.

Each entry records: the date; the change ref (the **branch name** or PR ref, never the
change's own commit SHA); the scope (the changed file list); the matrix (per file × four
questions, each `finding` / `cleared` / `n/a` with evidence or reason); every finding with
its `@question`, `@severity`, and `@file` plus an Evidence line; the grep-battery commands
run; the mechanical `check-architecture` result; and the final verdict (`PASS` or
`N findings`). Entries are only appended — a past entry is never edited or deleted (git
history is the backing record).

## History note (pre-log reviews)

Reviews predating this log, recorded here as `reported` from the build session, not as a
reconstructed matrix:

- **UC21 sign-in slice 1** (`feat/auth-signin-domain`, merged #2): fresh-context judge-arch
  review, verdict PASS (pure domain rules, no framework imports).
- **UC21 sign-in slice 2 / OAuth flow** (`feat/auth-signin-flow`, merged #3): fresh-context
  judge-arch review, verdict PASS after four findings were resolved in-change — F1
  (duplicated session-cookie options → consolidated into `SESSION_COOKIE_OPTIONS`), F2
  (sign-out ignored its `Result` → now reports), F3 (session refresh ignored `getUser()`
  error → now reports non-`AuthSessionMissingError`), F4 (untyped page error map → typed).

The first **full, in-repo** entry is the review of the CI-hardening change itself, under
`entries/`.
