# 0001 - Stack and app-tier baseline

- Status: Accepted
- Date: 2026-12-29
- Deciders: Mission Scout owner (mdenner), this build session
- Implements (requirements ADRs): ADR-0012 (Next.js app tier), ADR-0037 (app tier is a separate tier from the Python scan worker), ADR-0009/0019 (Supabase Postgres + RLS), ADR-0041 (Google-only sign-in), ADR-0035 (Stripe), ADR-0057 (Redis for app rate limits)

## Context and problem statement

`mission-scout-app` (the repo, at `apps/web-app`) is the **app tier** (the Python scan
worker is a separate repository, requirements ADR-0037). The requirements workspace already decided the
system shape; this ADR records how the codebase realizes it, and settles the one
code-level choice the requirements did not fix: the UI component foundation. The Week
5 lecture notes name **Material UI**; the Mission Scout prototypes have their own look.

## Decision drivers

- Follow the requirements ADRs (Next.js app tier, Supabase, Google-only auth).
- Honor the Week 5 source of truth where it does not conflict with a Mission Scout decision.
- Give the team full control of the coded design components and keep accessibility testable.
- Keep the first-release surface small (no bring-your-own-agent, requirements ADR-0049).

## Considered options (UI foundation)

1. **Material UI, themed to the prototypes** - the Week 5 default; batteries-included,
   accessible components; but heavier to restyle to the prototype and a large dependency.
2. **shadcn/ui (Tailwind + Radix primitives)** - copy-in components the repo owns
   outright, close control of the prototype look; the team owns accessibility and tests
   for each component. Departs from the Week 5 "Material UI" example.
3. **Headless primitives + a bespoke design system** - highest fidelity, by far the most
   build and test work.

## Decision outcome

**Chosen: option 2, shadcn/ui on Tailwind CSS v4, with Next.js 16 (App Router,
TypeScript, `src/`) and React 19.** The owner chose shadcn this session; it overrides
the Week 5 "Material UI" example the same way Google-only sign-in (requirements
ADR-0041) overrides Week 5's generic 2FA login example - a specific Mission Scout
decision wins over a generic lecture default.

Realized stack: Next.js 16 + TypeScript + Tailwind v4 + shadcn/ui on Vercel (app tier);
Supabase Postgres with row-level security for multi-tenancy; Supabase Auth with Google
as the only provider; Stripe for billing; Redis for app-side rate limits. Each is the
code-level realization of the requirements ADR cited above, added when the feature that
needs it is built - not all at once.

## Consequences

- Good: the repo owns its components, so the prototype look and WCAG conformance are
  under our control and testable; small, legible dependency surface.
- Good: consistent with the requirements ADRs; the Python worker stays out of this repo.
- Bad / cost: we own accessibility and tests for every shadcn component we paste in
  (addressed by the `universal-accessibility-wcag` pass + e2e); we diverge from the Week
  5 "Material UI" example, so Week 5 code samples need light translation.
- Bad / cost: Tailwind v4 + shadcn + Next 16 is recent; occasional version-edge issues
  (already hit one: route segment `dynamic` is incompatible with `cacheComponents`, so
  dynamic routes use `await connection()` instead).

## Confirmation

- `package.json` pins Next 16, React 19, Tailwind v4, and shadcn's components; `npm run build` passes in CI.
- The architecture gate (ADR-0002) proves the layering; the test gates (ADR-0003) prove behavior.
- Supabase/Stripe/Redis realizations will each arrive with their own feature ADR and tests; until then they are documented intent, not running code.
