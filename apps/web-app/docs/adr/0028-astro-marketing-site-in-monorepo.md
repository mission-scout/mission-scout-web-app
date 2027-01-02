# 0028 - Astro marketing site in the same repo, Next.js stays the platform

- Status: Accepted
- Date: 2027-01-02
- Deciders: Mission Scout owner (mdenner), this build session
- Relates to: repo ADR-0002 (layered architecture of the Next app), ADR-0013 (tenancy RLS),
  ADR-0014 (browser security headers + strict nonce CSP), ADR-0022 (the create-org screen /
  app shell), requirements ADR-0044 (CSP). The app is hosted on Vercel + Supabase
  (requirements: `16 Mission Scout web app infra`).
- Superseded in part by ADR-0033: the "later, separate apps/web move" this ADR deferred (the
  options discussion below) is now done, as apps/web-app. This ADR otherwise stands: the Astro
  site sits beside the Next app, and the Next app is now at apps/web-app instead of the repo root.

## Context and problem statement

The public-facing pages (the logged-out home/marketing pages, Figma node 62:99 and siblings)
must be maximally SEO- and AEO-ready: the content has to appear in the **initial HTTP
response** because most answer-engine crawlers (ChatGPT, Perplexity, Claude, Google AI
Overviews) do not execute JavaScript, and the pages should ship little or no client JS for
speed. The platform itself (sign-in, organizations, members, scanners) is a stateful,
authenticated Next.js app and stays that way.

Astro renders to static HTML with **zero JavaScript by default**, which is a better fit for
the marketing pages than Next's React runtime. The owner has decided to use Astro for the
info pages and keep Next.js for the platform, **in one repository**. The open questions this
ADR settles: where Astro lives relative to the live Next app, how one domain serves both, how
design tokens stay in sync, and what "AEO-ready" concretely means here.

The hard constraint: the Next app is **already live** at `www.missionscout.org` with working
Google sign-in, a configured Supabase redirect allowlist, and ~25 blocking CI gates. Any
change that reshuffles it risks all of that. The safe posture is to add Astro **without moving
or reconfiguring the Next app.**

## Decision drivers

- Do not disturb the live app: keep its routes, its domain, its Supabase/OAuth config, and
  every CI gate working unchanged.
- AEO/SEO/performance: server-rendered HTML in the first response, semantic markup, JSON-LD,
  near-zero client JS on marketing pages.
- One repository (owner's choice), with a single visual system across both apps.
- Reversible and incremental: no flag-day restructure of a repo that is mid-flight.

## Considered options

1. **Separate Astro project on a subdomain** — Astro on `missionscout.org`, the Next app moved
   to `app.missionscout.org`. Clean separation, but it **moves the app**, forcing a redo of the
   Supabase redirect allowlist and Google OAuth config that were just set up, and splits the
   brand domain.
2. **Full monorepo restructure now** — move the entire Next app into `apps/web`, add Astro at
   `apps/site`, convert the root to npm workspaces. Symmetric and "textbook", but it relocates
   every path the ~25 gates, the CI workflow, and the Vercel project assume, on a live app —
   high risk for cosmetic tidiness.
3. **One repo, Next untouched at root, Astro added at `apps/site`** — the Next app stays exactly
   where it is; Astro is a second, self-contained package in the same repo; the domain stays on
   the Next Vercel project and rewrites the marketing paths to a second (Astro) Vercel project.
4. **Stay a single Next.js app** — no Astro; get AEO/SEO wins in Next (SSR, JSON-LD, semantic
   HTML). Simplest, but the owner specifically wants Astro's zero-JS output for the info pages.

## Decision outcome

Chosen: **option 3.**

- **Layout.** One repo. The Next app stays at the repository root, unchanged. The Astro
  marketing app is a self-contained package at `apps/site/` with its own `package.json` and
  dependencies. The root `package.json` is **not** converted to npm workspaces, so `npm ci` and
  every existing gate at the root behave exactly as before (the Astro package installs and
  builds independently). This is the "add alongside, do not move" posture; promoting to a
  symmetric `apps/web` + workspaces layout is a possible **later, separate** refactor, not part
  of this change.
- **One domain, two Vercel projects.** `www.missionscout.org` stays attached to the existing
  **Next** project. A second Vercel project builds `apps/site` (root directory `apps/site`). The
  Next project **rewrites the marketing paths** (`/`, and future `/about`, `/pricing`, etc.) to
  the Astro project, and keeps serving every app path itself (`/sign-in`, `/org/*`, `/auth/*`,
  `/api/*`, `/_vercel/*`). Astro serves its own static assets under a dedicated base
  (`/_site/*`) so they never collide with Next's `/_next/*`. The domain and the login flow are
  therefore **untouched**; only the marketing paths are routed out to Astro. The root
  `src/app/page.tsx` placeholder is superseded by the rewrite of `/` and will be removed when the
  rewrite lands.
- **Design tokens.** The Astro app mirrors the Next app's visual tokens — the palette (the
  near-black `#1f2328` / GitHub-style grays `#f6f8fa`/`#d0d7de`, the navy accent), the fonts
  (Hanken Grotesk 700 headings, Lexend body), and the responsive type scale (1rem = 20px base) —
  in its own token file. To stop silent drift, a small parity check compares the shared token
  values between the two apps and fails CI if they diverge. (A shared workspace package would
  sync them automatically but requires the option-2 restructure; the parity check buys the same
  guarantee without touching the root.)
- **AEO/SEO (what "ready" means, concretely).** Each marketing page: is fully server-rendered
  static HTML (no content behind client JS); uses semantic landmarks and exactly one `<h1>`,
  with section headings phrased as real questions where natural; leads each section with a
  40–60 word direct answer, then expands; carries a JSON-LD `@graph` linking `Organization`,
  `WebSite`, `SoftwareApplication`, `FAQPage`, and `HowTo` (the "How it works" steps) by `@id`;
  sets `<title>`, meta description, canonical, and Open Graph / Twitter tags; and is listed in a
  generated `sitemap.xml`. A **permissive `robots.txt`** allows all crawlers on the marketing
  content (so every current and future AI crawler is allowed by default — robots.txt is
  allow-by-default) and explicitly `Allow`s the answer-engine bots for clarity — `Googlebot`,
  `Bingbot`, `DuckDuckBot`/`DuckAssistBot`, `OAI-SearchBot`, `ChatGPT-User`, `GPTBot`,
  `PerplexityBot`, `Perplexity-User`, `ClaudeBot`, `Claude-User`, `Claude-SearchBot`,
  `Google-Extended`, `Applebot`, `Applebot-Extended`, `Amazonbot`, `meta-externalagent`,
  `FacebookBot`, `CCBot`, `cohere-ai`, `YandexBot`, `Baiduspider` — and `Disallow`s only the app
  routes (`/org`, `/auth`, `/api`, `/sign-in`). No `nosnippet`/`noarchive`.

## Consequences

- Positive: the marketing pages get Astro's zero-JS, first-response HTML (the AEO/SEO/perf win)
  while the live app — its routes, domain, Supabase/OAuth config, and all CI gates — is
  completely unchanged. The change is additive and reversible (delete `apps/site` and the
  rewrites). Login keeps working because the domain never moves.
- Negative / accepted: two Vercel projects to operate instead of one; a rewrite map the Next
  project must maintain as marketing paths grow; token duplication, mitigated (not eliminated)
  by the parity check; and an **asymmetric layout** (Next at root, Astro under `apps/`) until an
  optional future `apps/web` move. Cross-project rewrites add one edge hop for marketing paths
  (negligible for static pages).
- Follow-ups (tracked, not in this ADR): the detailed Vercel rewrite/base configuration and its
  verification on the live domain; the token-parity check; and, if desired later, the symmetric
  `apps/web` + workspaces restructure.
