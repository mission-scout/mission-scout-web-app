# 0022 - The create-organization screen (UC29 Step 1)

- Status: Accepted
- Date: 2027-01-01
- Deciders: Mission Scout owner (mdenner), this build session
- Implements (requirements): UC29 "Allow a user to create more than one organization under one
  account" (Org Setup epic); the approved Figma Step-1 frames (file 5pNNI7XMq7pVjrSVenl2IC).
- Relates to: repo ADR-0016 (create-organization use case, the name-only backend), repo ADR-0021
  (organization profile fields), repo ADR-0012 (responsive typography), repo ADR-0014 / ADR-0023
  (the nonce CSP and its secure-origin directive), repo ADR-0009 (cross-browser a11y e2e).

## Context and problem statement

UC29 is the first product screen: the authenticated entry point where a user creates an
organization and becomes its admin. The backend (ADR-0016, ADR-0021) already accepts a name plus
optional profile facts through `POST /org`. This decision covers the **screen**: what to render,
how faithfully to clone the approved Figma frame, and which control primitives to use.

The Figma Step-1 frame shows the create-org card inside the full app shell: a top nav with an
account control, a left sidebar of ten destinations (Dashboard, Activity Feed, Assistant, Data,
Discovery, Outreach, Company, Business Rules, Users, Account), and a footer. None of those
destinations exist yet. The owner chose to **clone the full frame now** rather than build only
the focused card, so the shell lands with this screen.

## Decision drivers

- Clone the owner's approved frame, do not invent a layout (the house rule for new screens).
- The form must work and post every field with no client JavaScript (progressive enhancement),
  because a create flow must not depend on JS to function.
- Accessible on all three engines (ADR-0009): WCAG 2.2 AA, including `target-size`.
- Reuse the established design system (shadcn primitives, the ADR-0012 type scale), not new
  one-off styling.
- The nav destinations do not exist, so their links must not look available or mislead.

## Considered options (control primitive for the dropdowns)

1. **Native `<select>` styled with the design system (chosen).** Renders real `<option>`s, so it
   posts with no JS, is reachable by label, is keyboard- and screen-reader-native on every
   engine, and is trivially testable (`getByLabel().locator("option")`). Styled via a shared
   `Select` component (`appearance-none` + a chevron overlay). Cost: less visual control than a
   custom listbox, and the native control needs `-webkit-appearance: none` plus padding-based
   height so WebKit honors the box (set globally for `select[data-slot=select]`).
2. **base-ui Combobox / listbox (rejected for this slice).** Matches the "searchable" look of the
   prototype more closely and gives full style control. Cost: a client-only portal popup with its
   own focus management, no-JS posting needs a hidden input, and it is harder to test and to get
   accessible across engines. Deferred: the native select can be progressively enhanced into a
   searchable combobox later without changing the posted contract.

## Considered options (shell scope)

1. **Clone the full frame: top nav + sidebar + footer + card (chosen, owner's call).** Highest
   fidelity to the approved design; the shell is reusable by later screens. The nav items to
   unbuilt destinations are rendered as **non-interactive placeholders** (`aria-disabled`, "Coming
   soon"), and the active item ("Company" on this screen) is the design's inverted black pill, so
   nothing is a dead link.
2. **Focused card only, shell later (rejected by the owner).** Less nav-to-nowhere, smaller slice,
   but it does not match the approved frame and would rebuild the shell later anyway.

## Decision outcome

- **`src/app/org/new/page.tsx`** (server component, `export const instant = false` + `await
  connection()` per ADR-0014): renders `AppShell` > "Create organization" h1 + a two-step stepper
  (step 1 current, step 2 "Invite members" upcoming) + the card (brand mark, "Organization
  details" h2, intro, an error alert region, and the form). `?error=<code>` maps to a friendly,
  non-leaking message and marks the matching field `aria-invalid` (the codes come from the
  `CreateOrganizationError` union; the map never echoes raw gateway text).
- **`src/components/app-shell.tsx`** (server component): the top nav (brand mark + generic account
  control), the sidebar (sections Home / Lead Management / Settings; every item except the active
  one is an `aria-disabled` "Coming soon" placeholder; the active item is the two-tone black pill),
  and the footer. The sidebar is hidden below `lg`; a mobile nav drawer is a deliberate follow-up.
- **`src/components/create-org-form.tsx`** (`"use client"`): a `method="post"` form to `/org` that
  posts name (required) + website/legal entity/country/region (optional). The only enhancement is
  the Figma "Submitting" state (a pending flag that disables the button and shows a spinner during
  the native navigation). Fields use the shared `Input`/`Label`/`Select` primitives.
- **`src/components/ui/{input,label,select}.tsx`** and **`src/lib/org-options.ts`**: the shared
  primitives and the curated starter option lists (legal entities, 40 countries, US states), UI
  convenience that does not constrain the domain.
- **Auth**: the GET page renders publicly (the proxy does not auth-gate GETs); `POST /org` is the
  fail-closed auth gate (ADR-0016). Tightening the GET route to require a session is a tracked
  follow-up, not a gap this screen introduces.

## Consequences

- Good: a working, accessible, no-JS create-org flow cloned from the approved frame, reusable
  shell included. Proven on three engines by `test/e2e/create-org.spec.ts` (render, options,
  error + aria-invalid, non-leaking gateway error, and a full axe WCAG 2.2 A/AA scan).
- Cost / tracked follow-ups: the sidebar links to unbuilt screens (rendered as non-interactive
  placeholders so they are not dead links); no mobile nav drawer yet; the GET route is not yet
  session-gated; the account control shows a generic avatar (the real signed-in user is wired when
  the session is surfaced to the shell); the dropdowns are native selects (searchable combobox
  deferred).

## Confirmation

- E2e: `test/e2e/create-org.spec.ts` on Chromium, Firefox, and WebKit — the shell/stepper/fields
  render, the curated country options are present, `?error=empty` shows the message and marks the
  field invalid, a gateway error maps to a generic message, and the axe scan finds no WCAG 2.2
  A/AA violations.
- The domain and route behavior (validation, the fail-closed auth gate, the profile fields) is
  proven at the unit / integration / BDD layers under ADR-0016 and ADR-0021, not re-driven here.
