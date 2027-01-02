# 0006 - Hand-port the enterprise-skill CI gates (esk-genesis manifest unavailable)

- Status: Accepted
- Date: 2026-12-31
- Deciders: Mission Scout owner (mdenner), this build session
- Relates to: ADR-0005 (brokered identity), ADR-0004 (auth/session, the session
  cookie); the enterprise skills owasp-secure-coding-bdd, verifiable-quality-gates,
  comprehensive-test-strategy, architectural-decision-records, judge-arch,
  universal-accessibility-wcag, universal-browser-device-support; bootstrap
  (esk-genesis).

## Context and problem statement

A skeptical audit of this repo's CI found the pipeline had a strong core (lint,
typecheck, architecture gate, 100% coverage, test-shape, the full BDD gate chain,
the check-discrimination mutation gate, build, e2e) but was **missing several gates
the always-on enterprise skills specify**: the OWASP code lints and security-coverage
gate, mutation testing of application code (auth), an ADR well-formedness gate, the
accessibility gate, cross-browser coverage, and the judge-arch review-log /
rules-discriminate gates. The `@security` scenarios ran, the page was accessible by
construction, and a judge-arch review was performed by hand, but those were not
mechanically enforced, so a future change could regress them silently.

The skills ship a canonical installer, `esk-genesis` (the bootstrap skill), that
installs the gate set into a consumer repo **from the upstream skills repo's
`gate-manifest.json`**. On this machine the skills are present only as a *mirror* of
the 17 skill folders under `~/.claude/skills/`; the upstream repo's `gate-manifest.json`
and `always-on/` machinery are not present. Running the installer fails closed:

```
$ node .claude/skills/bootstrap/scripts/esk-genesis.mjs
[esk-genesis] FAIL: no gate-manifest.json under the source repo ... (exit 2)
```

So the canonical installer cannot run here. The question: how do we add the
skill-specified gates without it?

## Decision drivers

- Faithful to the skills: reuse the skills' own gate scripts, not re-inventions.
- Every gate must be able to detect (verifiable-quality-gates): each ported check
  ships a committed, discriminating test and is registered in the mutation gate, so a
  no-op'd check turns its test red.
- No vacuous green: a check that false-positives on correct code is not "passing"; it
  is wrong. Where a text lint cannot see a correct structural control, prove the
  invariant at its owning layer instead.
- Minimise divergence: ported scripts keep the upstream logic unchanged and carry a
  provenance header, so a later manual re-sync is a diff, not a rewrite.
- Security-critical first: this is an auth app, so the OWASP gates lead.

## Considered options

1. **Hand-port the skills' gate scripts into `scripts/`, each with a discriminating
   test registered in `verify-check-discrimination`, wired into `ci.yml`.** Faithful,
   enforceable, and self-contained; the cost is that a future upstream change must be
   re-synced by hand.
2. **Run `esk-genesis`.** Rejected (cannot run): the mirrored skills tree has no
   `gate-manifest.json`; the installer exits 2 (observed above). Available later if the
   full upstream skills repo is cloned onto the machine.
3. **Leave CI partial.** Rejected: that is exactly the gap the audit surfaced, and it
   leaves security/mutation/a11y/ADR regressions unguarded on an app whose goal is to
   be structurally hard to fail.

## Decision outcome

**Chosen: option 1 — hand-port, faithful and discriminating, gate by gate.**

First gate landed in this change: **`check-owasp-lints`** (ported verbatim from
`owasp-secure-coding-bdd/scripts/check-owasp-lints.mjs`), which fails on a JWT
`alg:none` literal and on a cookie set without HttpOnly+Secure+SameSite. It scans
`src/` in CI (`npm run check:owasp`), skips test/vendor dirs, and is registered in
`verify-check-discrimination` so its discriminating test
(`test/unit/check-owasp-lints.test.ts`) is itself proven.

The two Supabase cookie-adapter write sites in `update-session.ts` take their flags
from the audited `SESSION_COOKIE_OPTIONS` constant (ADR-0004), which a text lint
cannot see, so they carry a reasoned `owasp-lint:ignore=cookie-insecure`. The real
guarantee for those cookies is moved to its **owning layer**: a unit test
(`test/unit/infrastructure/auth/session-cookie.test.ts`) that goes red if HttpOnly,
Secure, or a cross-site-restricting SameSite is ever dropped. The text lint remains
live everywhere else (any future *inline* insecure cookie is caught).

Subsequent gates (ADR well-formedness `check_adr`; OWASP `check-security-coverage`;
judge-arch `check-arch-rules-discriminate` + the review log; mutation testing of the
auth modules; the axe accessibility gate; cross-browser Playwright) follow this same
pattern and may carry their own ADRs where they introduce a distinct decision.

## Consequences

- CI now blocks `alg:none` and inline insecure cookies on every push; the mutation
  gate proves the new check can detect.
- Cost (tracked, not dropped): the ported scripts are a manual copy, so an upstream
  skill update must be re-synced by hand. `esk-genesis` would automate this; if the
  full upstream skills repo is later cloned onto the machine, we can adopt it (it
  preserves repo-local gates). Until then the provenance header on each script is the
  pointer for re-sync.
- Conformance vs adequacy: the owasp-lints gate conforms to the skill's two
  text-detectable rules; it does **not** cover the rest of the OWASP flow (threat
  model, the `@security` scenario coverage), which the `check-security-coverage` gate
  (a later change) and the existing BDD gates own.
- The cookie-lint suppression is a reviewed exception with a reason, backed by the
  owning-layer test; it is not a silent waiver.

## Confirmation

- `npm run check:owasp` runs in CI (`.github/workflows/ci.yml`) and exits 0 on the
  current `src/` (observed: 27 files scanned, 0 findings).
- `npm run check:gates` reports the new check discriminates: no-op'd, its test fails
  (observed: "8 check(s) each have a discriminating test").
- The cookie invariant is pinned by `test/unit/infrastructure/auth/session-cookie.test.ts`
  (observed: 4 passed), inside the required `npm run test:coverage` set.
- Lint, typecheck, 100% coverage, test-shape, and the architecture gate stay green
  (observed this session).
