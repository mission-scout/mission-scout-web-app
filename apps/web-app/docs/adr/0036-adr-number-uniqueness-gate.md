# 0036 - Enforce ADR number uniqueness in the check-adr gate

- Status: Accepted
- Date: 2027-01-02
- Deciders: Mission Scout owner (mdenner), this build session
- Relates to: ADR-0006 (why the skill gates are hand-ported to `.mjs`), ADR-0034 (the
  previous check-adr-adjacent gate work). Number 0035 is reserved for the concurrent
  BotID ADR renumber (the other half of the clash this ADR responds to), so this takes 0036.
- Prompted by: two ADRs numbered 0032 reaching `main` at once
  (`0032-aeo-gate-drops-faqpage-requirement.md` from PR #21 and
  `0032-botid-bot-protection.md` from PR #22; `observed` on `origin/main`), which the
  existing `check:adr` gate did not catch.

## Context and problem statement

`scripts/check-adr.mjs` validates each ADR file in isolation: filename shape, a Status,
a non-trivial Context, a Consequences section, and (for MADR) at least two options. It has
no cross-file check, so two files that are each well-formed but share a number both pass.

That is exactly what happened: PRs #21 and #22 each added a `0032-*.md` ADR and merged
independently, leaving two ADR-0032 records on `main`. Nothing failed, because every
per-file check was satisfied. A duplicate ADR number is a real defect: ADRs are referenced
by number ("see ADR-0032"), numbers are meant to be assigned "sequentially and monotonically"
and never reused, and a collision makes a reference ambiguous and the decision log
untrustworthy. The gate should make this impossible, not leave it to reviewers to notice.

## Decision drivers

- Close the specific gap that let the 0032 clash through, at the layer that owns ADR
  well-formedness (the `check:adr` gate), not a new separate monitor.
- Fail closed and be provably able to detect (discrimination test), per
  verifiable-quality-gates.
- Keep it simple: a duplicate is an ordinary content failure (exit 1), like a missing
  Status, not a usage error.

## Considered options

1. **Add a per-directory uniqueness check to `check-adr.mjs` (chosen).** When scanning a
   directory, group the ADR files by their numeric prefix (compared by value, so `032` and
   `0032` collide) and fail if any number has more than one file, listing the offenders.
   One file, the layer that already owns ADR validation, covered by the existing
   discrimination registry entry. The gate's real invocation (`check:adr` →
   `check-adr.mjs docs/adr`) is a full-directory scan, so it sees every ADR and catches the
   collision.
2. **A separate `check-adr-unique.mjs` gate (rejected).** A second script re-walking the same
   directory to check one cross-cutting property is a redundant monitor of a guarantee the
   ADR gate already owns; it would drift and need its own wiring and discrimination test for
   no benefit over extending the owner.
3. **Leave it to review / the PR checklist (rejected).** This is precisely the class of
   mistake a mechanical gate should stop; two independent PRs cannot see each other's number,
   so human review across PRs is exactly what failed here.

## Decision outcome

- `scripts/check-adr.mjs`: the directory-scan branch now, after the zero-scan guard and
  before the per-file reports, groups the directory's ADRs by numeric value and emits a
  `FAIL  duplicate ADR number NNNN` (exit 1) for any number carried by more than one file.
  Per-file checks are unchanged. A single-file invocation is unchanged (uniqueness is only
  meaningful across a directory).
- `test/unit/check-adr.test.ts`: two added cases — two files sharing `0099` fail (exit 1),
  and `0099` vs `099` collide by numeric value (exit 1) — alongside the existing pass case
  for a directory of distinct ADRs.

## Consequences

- Good: a duplicate ADR number can no longer reach `main` unnoticed; the build fails first,
  naming the colliding files.
- Good: no new script or pipeline wiring; the rule lives in the gate that already owns ADR
  validation and is already in the discrimination registry, so it is proven able to detect.
- Cost / sequencing: the gate is correct about the present tree, so while the live 0032
  duplicate still exists on `main` this gate fails on that directory. This PR therefore
  cannot go green until the BotID ADR is renumbered to 0035 (tracked separately with the
  owning session); that ordering is intentional, not a gate bug.
- Limit: uniqueness is enforced per directory scanned. It does not detect a number reused
  across two different ADR directories, which this repo does not have (all ADRs live in
  `docs/adr`).

## Confirmation

- Unit: `test/unit/check-adr.test.ts` — "FAILS two ADRs that share a number (exit 1)" and
  "treats 0099 and 99 as the same number (exit 1)". Discriminating: no-op'ing the gate turns
  both FAIL cases green, so the test goes red (proven via `verify-check-discrimination.mjs`,
  where `check-adr.mjs` is already registered).
- Real-world: run against the live `docs/adr` on this branch, `check:adr` now reports the
  `0032` duplicate and exits 1, where on `main` it exits 0. That exit-code flip is the
  observed proof it detects the actual defect.
