# 0039 - Waitlist popup via a lazily-loaded Fillout embed triggered from our own buttons

- Status: Accepted
- Date: 2027-01-02
- Deciders: Mission Scout owner (mdenner), this build session
- Relates to: ADR-0028 (Astro marketing site, zero-JS AEO posture), ADR-0029 (edge
  user-agent blocklist / WAF on the public site). Security framing follows OWASP
  "Third Party Javascript Management". Applies only to the marketing site (`apps/site`);
  the Next platform app is unaffected.

## Context and problem statement

The public home page (`apps/site`, Astro, ADR-0028) has seven "Join the Waitlist" CTAs
(desktop nav + hero + early-access, their mobile twins, and two footer links). The owner
wants each to open the organization's **Fillout** waitlist form (form `w2gwd5KSBGus`) in a
responsive in-page popup, using the Fillout popup-embed snippet they provided:

```html
<div data-fillout-id="w2gwd5KSBGus" data-fillout-embed-type="popup" data-fillout-dynamic-resize
     data-fillout-inherit-parameters data-fillout-popup-size="medium"></div>
<script src="https://server.fillout.com/embed/v1/"></script>
```

Two hard constraints collide. (1) ADR-0028's AEO posture requires the **initial HTTP
response to carry no client JavaScript** (answer-engine crawlers do not run JS), and the
`check-aeo` gate fails the build on any non-JSON-LD `<script>`. Loading Fillout's embed
script in the static HTML would break that. (2) Fillout's popup embed, placed on a `<div>`,
renders **its own floating launcher button** — not the behavior wanted, which is "clicking
*our* approved, pixel-perfect button opens the popup."

Inspecting the embed script settles (2): its trigger wiring is
`F=(e,n)=>{ if(e.tagName!=="DIV"){ e.onclick=n; return } /* else build its own button */ }`.
So when the `data-fillout-embed-type="popup"` attributes sit on a **non-`<div>`** element
(our `<a>` CTAs), Fillout attaches its open handler directly to that element — our button
becomes the trigger, with no separate launcher. (Observed: reading the script at
`https://server.fillout.com/embed/v1/`, 2027-01-02.)

## Decision drivers

- Preserve ADR-0028's zero-JS initial response (AEO) and keep the `check-aeo` gate meaningful.
- Open from our own approved buttons, not a Fillout-rendered launcher; keep the pixel-perfect
  design intact.
- Degrade gracefully with no JavaScript, and minimize third-party-script exposure and attack
  surface (OWASP Third Party Javascript Management).
- Reuse the owner's chosen tool (Fillout) rather than reimplement a form.

## Considered options

1. **Self-built accessible modal hosting Fillout's form in an `<iframe>`** — our own ~40-line
   overlay (focus trap, Escape, `aria-modal`, sandboxed iframe at
   `https://forms.fillout.com/t/w2gwd5KSBGus`). Maximum control over a11y/security, and does
   not load Fillout's script at all. Cost: meaningfully more code we own and must keep correct,
   and it does not use Fillout's own popup machinery (resize, parameters, completion events).
2. **Fillout's embed script loaded up-front (the snippet verbatim)** — simplest, but it ships a
   third-party `<script src>` in the initial HTML: breaks the AEO zero-JS guarantee and the
   `check-aeo` gate, loads third-party JS for every visitor whether or not they engage, and
   (on a `<div>`) renders Fillout's own launcher rather than using our buttons.
3. **Lazy-load Fillout's embed on first click, attributes on our `<a>` buttons** — the initial
   HTML stays zero-JS; one small reviewed **inline** loader defers Fillout's script until the
   first waitlist click; Fillout then wires the open handler onto our buttons (per the `F`
   function above). `href` on each button is the no-JS fallback (navigate to the hosted form).

## Decision outcome

Chosen: **option 3** (the owner's proposal — "turn Fillout's launcher into the Join the
Waitlist button").

- **Attributes on our buttons.** The seven waitlist `<a>` CTAs spread one `WAITLIST` config
  (`data-fillout-id`, `data-fillout-embed-type="popup"`, `data-fillout-dynamic-resize`,
  `data-fillout-inherit-parameters`, `data-fillout-popup-size="medium"`, `aria-haspopup="dialog"`,
  and `href="https://forms.fillout.com/t/w2gwd5KSBGus"`). The "Sign In" link is unchanged.
- **One reviewed inline loader** (`<script is:inline id="waitlist-popup-loader">`, the only
  client script on the page): on the first click of any waitlist CTA it `preventDefault`s the
  `href` navigation, lazily injects `https://server.fillout.com/embed/v1/`, waits for Fillout to
  wire the trigger, then opens the popup. Subsequent clicks are handled by Fillout's own handler.
- **No-JS fallback.** With scripting off, the loader never runs, so the button's `href` simply
  navigates to the hosted Fillout form — the waitlist is still reachable.
- **AEO gate narrowed, not weakened.** `check-aeo` now allows **exactly one** inline script
  whose `id` is `waitlist-popup-loader` and which has **no `src`** attribute; it still fails on
  any other inline script and on **any** `<script src>` (including the loader id carrying a src).
  So no third-party script can enter the initial HTML. Four discrimination tests pin this.

### Security (OWASP Third Party Javascript Management) — threat model

- **Reduced exposure by deferral.** Fillout's script loads only after an explicit user click, so
  a visitor who never engages runs no third-party code, and the script is absent from the
  crawlable/initial surface. (Observed via Playwright: 0 requests to `fillout.com` before click;
  the popup iframe `embed.fillout.com/t/w2gwd5KSBGus` opens after, with no navigation away.)
- **Pinned origin.** The loader's source is a single hard-coded origin constant
  (`https://server.fillout.com/embed/v1/`), reviewed in-repo.
- **No Subresource Integrity (accepted limitation).** `/embed/v1/` is a mutable, versioned
  endpoint, so an SRI hash is not viable; we accept this, mitigated by deferral, the single
  pinned origin, and trusting the vendor (the owner's chosen form tool). A compromise of
  `server.fillout.com` would run on the marketing origin — which holds no auth, no session, and
  no user data (the app is a separate origin, `app.missionscout.org`, with its own strict CSP,
  ADR-0014). Blast radius is the public brochure page only.
- **Data flow / privacy.** Emails and any fields entered go to Fillout (the data processor the
  owner chose). The marketing page itself collects nothing; the form is hosted by Fillout.
- **Response to each threat:** deferral and origin-pinning *mitigate* third-party-script risk;
  the iframe isolation (the form runs in Fillout's own frame, not our DOM) *transfers* form-input
  handling to the vendor; the absence of SRI is an *accepted* residual with a stated reason.

## Consequences

- Positive: the popup opens from our own pixel-perfect buttons; the initial response stays
  zero-JS (AEO intact, gate still meaningful); no third-party JS for non-engaging visitors; a
  working no-JS fallback; one small, reviewed, lazily-loaded dependency.
- Negative / accepted: a third-party script does load on interaction (no SRI, as above); the
  popup's internal accessibility is Fillout's responsibility, not ours (our trigger carries
  `aria-haspopup="dialog"`); and the behavior depends on Fillout's current embed-script contract
  (the `non-div → e.onclick` wiring), which a future Fillout change could alter — caught by the
  Playwright open-check, not a unit test.
- Follow-up (tracked, not in this ADR): the marketing site ships **no CSP header** today; a
  `Content-Security-Policy` on `apps/site` that allowlists `script-src https://server.fillout.com`,
  `frame-src https://embed.fillout.com https://forms.fillout.com`, and
  `connect-src https://*.fillout.com` would harden this further and is recommended as a separate
  infra change.
