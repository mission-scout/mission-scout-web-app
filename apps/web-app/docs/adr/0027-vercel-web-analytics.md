# 0027 - Vercel Web Analytics via `@vercel/analytics/next`

- Status: Accepted
- Date: 2027-01-02
- Deciders: Mission Scout owner (mdenner), this build session
- Relates to: repo ADR-0014 (browser security headers and the strict nonce CSP), repo
  ADR-0023 (secure-origin `upgrade-insecure-requests`), requirements ADR-0044 (the
  strict nonce-based CSP). The app is hosted on Vercel (requirements: Vercel + Supabase).

## Context and problem statement

The owner wants basic traffic analytics (page views, visitors, referrers) for the live
site at `www.missionscout.org` without standing up a separate analytics service. The app
is already deployed on Vercel, which offers first-party Web Analytics. The one real
constraint is the strict Content Security Policy (ADR-0014): `script-src` uses
`'strict-dynamic'` (so `'self'` and host allowlists are ignored — a script runs only if it
carries the per-request nonce, or is loaded by one that does) and `connect-src` is `'self'`
with no vendor allowlisted. Any analytics integration must live inside that policy without
weakening it.

## Decision drivers

- No new external data flow that the CSP would have to allowlist (keep `connect-src 'self'`).
- Privacy: minimize collection of personal data (org-wide policy; requirements
  `compliance-data-lifecycle`). Prefer a cookieless, anonymized analytics product.
- Least change: reuse the platform we already run on.

## Considered options

1. **Vercel Web Analytics** via the `@vercel/analytics/next` `<Analytics />` component in the
   root layout.
2. **A third-party analytics vendor** (e.g. Google Analytics, Plausible, PostHog) loaded from
   the vendor's domain.
3. **No analytics** (defer).

## Decision outcome

Chosen: **option 1, Vercel Web Analytics.** On a Vercel deployment the component renders a
**same-origin** script at `/_vercel/insights/script.js` (via `next/script`, which Next.js
stamps with the request's CSP nonce, so `'strict-dynamic'` permits it) and sends events by a
**same-origin** beacon to `/_vercel/insights/event`. Because both endpoints are first-party,
the existing policy already allows them: **no change to `script-src` or `connect-src`.** That
is the deciding factor against option 2, which would require allowlisting a vendor origin in
both directives and widen the attack surface the strict CSP exists to close. Vercel Web
Analytics is cookieless and does not collect personally identifying information, which fits
the privacy posture better than a general-purpose product. Data collection must also be
enabled for the project in the Vercel dashboard (Analytics → Enable); the code change alone
does not turn it on.

## Consequences

- Positive: analytics with zero CSP relaxation, no cookies, no new vendor relationship, and a
  one-line integration. Reversible by deleting the component and the dependency.
- Negative / accepted: the data lives in Vercel's dashboard, not queryable in our own store;
  it is basic traffic analytics, not product analytics (no funnels/events beyond page views
  unless we later adopt `track()`, which would be its own decision). It depends on staying on
  Vercel.
- Environment gate (decided after the first CI run): `<Analytics />` renders **only when
  `process.env.VERCEL_ENV === "production"`**. The `/_vercel/insights/*` endpoints exist only on
  a Vercel deployment, so off Vercel — local `next dev` and the CI end-to-end run, which serves
  the production build over plain HTTP — the script 404s as `text/plain` and the browser logs a
  "refused to execute … MIME type" violation. The `security-headers` e2e (which asserts zero CSP
  violations on `/` and `/sign-in`) correctly caught this on Chromium and WebKit. Gating on the
  runtime `VERCEL_ENV` keeps dev and CI console-clean while enabling analytics on the live
  production site; it can be widened to preview later by relaxing the condition to
  `process.env.VERCEL` if preview analytics is wanted.
- Runtime note to verify after deploy (`not-assessed` until then): confirm on the live page
  that `/_vercel/insights/script.js` loads with no CSP violation in the console — i.e. that
  Next stamped the nonce onto the injected `<script>`. If a future change made the root layout
  statically rendered, the nonce would not be stamped; the app's pages already render
  per-request (ADR-0044), which keeps the layout dynamic.
