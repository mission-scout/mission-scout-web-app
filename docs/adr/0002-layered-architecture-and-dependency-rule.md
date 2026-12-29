# 0002 - Layered architecture and the dependency rule

- Status: Accepted
- Date: 2026-12-29
- Deciders: Mission Scout owner (mdenner), this build session
- Relates to: enterprise-architecture-standards (Clean Architecture dependency rule), ADR-0003 (how it is gated)

## Context and problem statement

Business rules that end up in route handlers or UI components cannot be reused or
tested without faking a request, so agents copy them and the logic forks. We need a
structure that keeps business decisions out of the framework edge, and a *mechanical*
way to keep it that way, because a convention no one enforces drifts under deadline.

## Decision drivers

- Business rules (calculations, checks, workflows) must be reusable and unit-testable in isolation.
- Dependencies must point inward (Martin's Dependency Rule); the framework and transport stay at the edge.
- The rule has to be enforced on every change, not just reviewed once.

## Considered options

1. **Convention only** - document the layering in the README and rely on review.
   Zero tooling, but it rots the first busy week; nothing fails when domain imports `next`.
2. **Layered folders enforced by a committed architecture gate** - `src/domain`,
   `src/application`, `src/infrastructure`, with a dependency-direction checker in CI that
   fails when an inner layer imports an outer layer or the framework.
3. **Nx / module-boundary tooling** - powerful, but a heavy dependency and config surface
   for a single app tier at this stage (over-engineered now).

## Decision outcome

**Chosen: option 2.** Layers:

- `src/domain` - pure business logic; may not import `next`, `react`, `react-dom`,
  `server-only`/`client-only`, or any outer layer.
- `src/application` - use-cases/services; depend on domain only; no framework, no presentation.
- `src/infrastructure` - adapters (DB, Redis, external services) implementing ports; no presentation.
- `src/app`, `src/components` - the outer edge (Next routes + UI); may depend inward.

Enforced by `scripts/check-architecture.mjs` (`npm run check:architecture`), a
dependency-free static checker that fails closed (no `src/`, or zero files scanned,
exits non-zero) and lists every violation with its file, import, and the forbidden entry.

## Consequences

- Good: business logic is reachable and unit-testable without a request; "could another
  part of the app find this tomorrow?" is answered by the folder.
- Good: drift fails the build with a precise message, not a review comment.
- Bad / cost: a little ceremony early (health logic lives in `domain`, the route just
  translates); contributors must learn the layers (documented here and in the README).
- Limitation: the checker is static and string-literal based - it does not resolve
  re-exports or computed import specifiers. An escaped case is treated as a missing rule
  to widen (per arch-encode), not a reason to distrust the gate.

## Confirmation

- `npm run check:architecture` runs in CI (`.github/workflows/ci.yml`) and blocks merge.
- `test/unit/check-architecture.test.ts` is a discriminating test: the gate exits non-zero
  on a domain-imports-`next` violation, on an application-imports-`@/components` violation,
  and fails closed with no `src/`. The mutation gate (`npm run check:gates`, ADR-0003)
  proves that test goes red if the gate is neutralized.
