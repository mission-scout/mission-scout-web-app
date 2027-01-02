// @ts-check
import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";

// Mission Scout marketing site (repo ADR-0028). Static output (zero client JS by
// default) for the best SEO/AEO and performance: every page is fully rendered HTML in
// the first response. Built assets live under /_site/ so they never collide with the
// Next app's /_next/ when both are served on one domain via Vercel rewrites. The
// canonical production origin is www.missionscout.org.
export default defineConfig({
  site: "https://www.missionscout.org",
  output: "static",
  build: {
    // Namespace hashed assets away from Next's /_next/* for the one-domain setup.
    assets: "_site",
    // Inline ALL page CSS into the document <head> so no stylesheet is a render-blocking
    // request (PageSpeed "render-blocking requests"). The marketing pages' CSS is small
    // (~9 KiB), and inlining also removes the CSS->font request chain, so @font-face is
    // discovered in the first response. Enforced by check-perf-budget.mjs.
    inlineStylesheets: "always",
  },
  integrations: [sitemap()],
  vite: {
    plugins: [tailwindcss()],
  },
});
