# 0030 - Pixel-perfect public home from the approved Figma frames, dual-frame responsive, zero-JS

- Status: Accepted
- Date: 2027-01-02
- Deciders: Mission Scout owner (mdenner), this build session
- Relates to: ADR-0028 (Astro marketing site, one repo), ADR-0012 (responsive type scale,
  1rem = 20px base). Amends ADR-0028's structured-data list (drops `FAQPage`, see below).
  Sources: approved Figma frames — desktop "Home Logged out" (node `62:99`, 1440px) and
  mobile "Home Logged out · Mobile" (node `128:2`, 390px).

## Context and problem statement

The first public home page was built with independent design judgment: it invented a FAQ
section, a "How it works / Features / FAQ" nav, "Get started" buttons, and rewritten copy that
did not exist in the approved design. The owner is the sole source of truth for the design and
requires the page reproduced **pixel-for-pixel from the approved Figma frames** — exact copy,
colors, fonts, spacing, and layout — adding nothing the frames do not show.

Two approved frames exist and they carry **different content**, not just different layout: the
mobile frame has a different hero headline ("Find nonprofit funders without a fundraising
team" vs the desktop "Build nonprofit fundraising pipelines without a fundraising team"), a
different stats set (60% / $617 billion / $18 trillion vs $18 trillion / 60% / 0.4%), a
stacked lead-category legend instead of the desktop puzzle callouts, no portrait wall, and a
four-step "How it works" (no "Track"). So the page is not one layout that reflows; it is two
designed compositions that must each be reproduced exactly at their own widths.

The page is part of the Astro marketing site (ADR-0028): **zero client JavaScript** so content
is in the first HTTP response for answer-engine crawlers. That rules out switching content at
a breakpoint with JS. The platform app uses shadcn/ui (React); the owner chose "Astro + shadcn
design tokens" for this page — the same visual tokens, not the React components (which would
add client JS). The responsive switch point is Bootstrap's `lg` **pixel value** (992px) used
as a plain CSS media query; Bootstrap the framework is **not** a dependency.

## Decision drivers

- Fidelity first: reproduce each approved frame exactly; invent nothing the frame does not show.
- Zero client JS (ADR-0028): content must be in the first response; no JS content-swapping.
- Both frames are authoritative: mobile and desktop content differ and both must be faithful.
- One canonical `<h1>` for SEO/AEO and the `check-aeo` gate, across both rendered states.
- Keep the shared design tokens (ADR-0028 parity check) as the single styling source.

## Considered options

1. **Two content trees, one document, CSS-toggled at 992px** — render both the desktop and the
   mobile composition in the HTML; show exactly one per viewport with a single
   `@media (min-width: 992px)` rule. Zero JS. Each frame is reproduced exactly at its width.
   Cost: both trees are in the HTML source (responsive show/hide, which search engines support);
   requires care to keep exactly one `<h1>`.
2. **One fluid tree that reflows** — a single set of content styled to scale from 390px to
   1440px. Less markup. Rejected: the two frames have **different copy and components**, so one
   tree cannot reproduce both faithfully — it would force a compromise the owner rejected.
3. **JavaScript swaps content at the breakpoint** — one tree, JS replaces content below 992px.
   Rejected: breaks the zero-JS/AEO guarantee (ADR-0028); crawlers would see only one variant.
4. **React shadcn components as hydrated islands** — use the actual shadcn Button/Card. Rejected:
   adds client JS to an otherwise static page for no visual gain; the design tokens reproduce the
   same look with zero JS.

## Decision outcome

Chosen: **option 1.**

- **Dual composition, one `<main>`/`<header>`/`<footer>`.** The shared landmarks each contain a
  `.home-lg` (desktop frame) and a `.home-sm` (mobile frame) subtree. A single
  `@media (min-width: 992px)` rule shows one and hides the other, so there is exactly one
  `<main id="main">`, one `<header>`, one `<footer>` in the document, and the skip link resolves.
- **One canonical `<h1>`, announced at every width.** A single visually hidden `<h1>` ("Mission
  Scout: find nonprofit funders without a fundraising team") sits at the top of `<main>`, OUTSIDE
  both display-toggled trees, so it is always in the accessibility tree — a screen-reader user
  gets a top-level heading on mobile and desktop alike. Both visible hero headlines are styled
  `<p>` elements that reproduce their frame exactly. This keeps exactly one `<h1>` in the HTML
  source (satisfies `check-aeo`) while closing the mobile-no-heading gap that a desktop-only `<h1>`
  (hidden by `display:none` below 992px) would leave for assistive tech (WCAG 1.3.1 / 2.4.6). The
  axe WCAG-2.2-AA pass runs on Chromium, Firefox, and WebKit at both widths.
- **Sizing in rem against the 20px base (ADR-0012).** Every frame pixel value is written as
  `px / 20` rem, so it renders pixel-exact at default zoom **and** scales with the user's
  font-size setting (an accessibility win) rather than being locked in hard px.
- **Tokens, not components.** Styling uses the shared design tokens from `global.css`
  (`--color-ink` `#1f2328`, surfaces, line, the Hanken/Lexend fonts, radii); no React/shadcn
  component and no Bootstrap dependency are added. The token-parity gate (ADR-0028) still guards
  drift.
- **Responsive switch point.** 992px — Bootstrap's `lg` breakpoint **value**, used as a plain CSS
  media query. The mobile frame drives `< 992px`; the desktop frame drives `>= 992px`.
- **Waitlist call to action.** Every "Join the Waitlist" control links to the app sign-in at
  `https://app.missionscout.org/sign-in` (absolute HTTPS).
- **Amends ADR-0028's structured data.** The approved frames have **no FAQ section**, so the page
  carries no `FAQPage` JSON-LD, and `check-aeo` no longer requires a `FAQPage` node. The required
  `@graph` nodes are `Organization`, `WebSite`, `SoftwareApplication`, and `HowTo` (the real "How
  it works" steps). Requiring structured data for content the approved design does not show would
  force invented copy — the exact drift this rebuild removes.

## Consequences

- Positive: the page reproduces both approved frames exactly, with zero client JS, one canonical
  `<h1>`, accessible rem sizing, and the shared tokens. The invented FAQ, nav, and copy are gone.
  `check-aeo`, `check-token-parity`, the Astro build, and the axe/cross-browser a11y suite all
  pass. The `check-aeo` change is matched by an updated discriminating test (it now plants a
  missing `HowTo` node instead of `FAQPage`), so the gate still detects a missing required node.
- Negative / accepted: both compositions live in the HTML source, so the document is larger than
  a single-tree page and the two hero headlines both appear in the markup (one hidden per
  viewport). This is standard responsive show/hide, which search engines support, but it is
  duplicated content in the source that must be kept in sync by hand when copy changes. Grey
  blocks stand in for product imagery until real images are supplied (per the owner).
- Follow-ups (not in this change): real imagery to replace the grey placeholders; if a mobile
  menu is wired, the hamburger becomes interactive (it currently anchors to `#main`); true tablet
  frames if the owner designs them (today 390–991px uses the mobile frame, 992px+ the desktop).
