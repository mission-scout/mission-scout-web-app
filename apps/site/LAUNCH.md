# Launching the Mission Scout marketing site

This is the checklist to take the Astro marketing site (`apps/site`) live on the public
domain. It separates what is already done from the steps that need your Vercel, DNS, or legal
access. Nothing here changes the running app on its own; each account-gated step is yours to do.

## What is done (in the repo, gated green in CI)

- The home page, built from the approved Figma frame: server-rendered, zero client JavaScript,
  AEO/SEO (JSON-LD `@graph`, canonical, Open Graph, sitemap, crawler-friendly `robots.txt`).
- The footer pages exist, so no link 404s at launch: `/accessibility` (a genuine statement),
  `/privacy`, and `/terms`.
- Accessibility gate: axe (WCAG 2.2 A/AA) across Chromium, Firefox, and WebKit over **every**
  route, plus the structural checks. A change cannot merge if any page regresses.
- The hero image is an optimized WebP (~64 KB, down from 1.28 MB).
- Drift checks (`check-aeo`, `check-token-parity`) run in CI.

## Step 1 — Merge the marketing PR (yours)

PR #17 is green and ready. Per our workflow, you click merge; I do not. Merging lands
everything above on `main`.

## Step 2 — Deploy the Astro site as its own Vercel project (your Vercel access)

`apps/site` is a separate package and is not built by the existing Next.js project. Create a
second Vercel project for it:

1. Vercel → Add New → Project → the same `mission-scout/mission-scout-web-app` repo.
2. Set **Root Directory** to `apps/site`.
3. Framework preset: **Astro**. Build command `npm run build`, output `dist` (defaults).
4. Deploy. You will get a URL such as `mission-scout-site.vercel.app`.

## Step 3 — Put the marketing site on the public domain (your choice of path)

**Path A — subdomain split (recommended; ADR-0028's target).**
Point the apex `missionscout.org` / `www.missionscout.org` at the new Astro project, and move
the Next.js app to `app.missionscout.org`. This is the clean long-term shape (marketing and app
deploy, cache, and scale independently). It requires updating the Supabase Auth redirect URLs
and the Google OAuth redirect to the new app subdomain, so plan it as a deliberate change.

**Path B — interim, one domain (less disruptive now).**
Keep the domain on the Next.js project and rewrite only the marketing paths to the Astro
project, leaving the app routes (`/sign-in`, `/org`, `/auth/*`, `/api/*`) on Next. Add a
`vercel.json` to the **repo root** (do NOT commit the Astro project's URL into a shared file
without checking it against the running app first):

```jsonc
{
  "rewrites": [
    { "source": "/", "destination": "https://<astro-project>.vercel.app/" },
    { "source": "/accessibility", "destination": "https://<astro-project>.vercel.app/accessibility" },
    { "source": "/privacy", "destination": "https://<astro-project>.vercel.app/privacy" },
    { "source": "/terms", "destination": "https://<astro-project>.vercel.app/terms" },
    { "source": "/landing/:path*", "destination": "https://<astro-project>.vercel.app/landing/:path*" },
    { "source": "/_site/:path*", "destination": "https://<astro-project>.vercel.app/_site/:path*" }
  ]
}
```

Verify on a preview deployment before promoting: confirm `/` shows the marketing page and that
`/sign-in` still reaches the real app.

## Step 4 — Finalize the legal content (needs legal review; a hard launch gate)

`/privacy` and `/terms` are honest working summaries clearly marked "not the final policy."
Before a true public launch that collects personal data (Google sign-in), replace them with
finalized text reviewed by counsel. GDPR/CCPA require a real privacy policy. The
`/accessibility` statement is already substantive and accurate.

## Optional — make preview deployments work

Preview deployments currently return 500 because the Supabase environment variables are set for
Production only. If you want preview URLs to render, add the same Supabase keys to the
**Preview** environment in the Next.js project's Vercel settings. Production is unaffected.

## Not launch-blocking (follow-ups)

- Optimize the Open Graph image (`public/landing/hero-photo.png`, still 1.28 MB) for social
  sharing; the on-page hero is already optimized.
- Replace the grey image placeholders with real product imagery when available.
- Extract a shared header/footer component (the footer markup is currently duplicated between
  `index.astro` and `ContentPage.astro`).
