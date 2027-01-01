# 0021 - Organization profile: optional, recommended facts validated in the domain

- Status: Accepted
- Date: 2027-01-01
- Deciders: Mission Scout owner (mdenner), this build session
- Implements (requirements): the "Create an organization" use case UC29 rich flow (Org Setup
  epic); the organization ontology (requirements files 41/42/43), whose guiding principle is
  "recommend facets, prompt only for real gaps" — facts are collected to sharpen discovery and
  the fit rubric, never forced.
- Relates to: repo ADR-0016 (the create-organization use-case this extends), repo ADR-0013
  (the tenancy backbone and the `create_organization` RPC), repo ADR-0002 (layered dependency
  rule), repo ADR-0012 (the type system this screen uses), requirements ADR-0043 (stored values
  render as plain text).

## Context and problem statement

ADR-0016 built create-org as name-only. The rich create-org flow (the Figma Step-1 frame) also
collects four facts about the organization: website, legal entity, country, and region. These
become the first entries in the organization ontology and feed the lead-fit rubric. The question
is how to collect and store them: which are required, where they are validated, and how the
`create_organization` RPC and its one caller change to carry them.

## Decision drivers

- The ontology principle (requirements files 41/42): facts are **recommended, not required**.
  The product prompts for gaps and explains what providing a fact unlocks; it does not block a
  real organization for a missing website or legal entity. So the profile facts are optional at
  every layer, and only the name stays required.
- Each fact is untrusted input that becomes stored, displayed, and (for the website) a
  potentially clickable value. Validation must be a pure rule, testable in isolation, reused
  wherever an organization is described — not re-checked in the handler.
- The website is the one fact that can carry an attack: a stored `javascript:` or `data:` URL
  later rendered as a link is stored XSS / an unvalidated redirect. The rule must allow only
  `http(s)`.
- Fail closed and surface failures as values (repo ADR-0002), exactly as ADR-0016 already does.
- Reuse the single atomic write path (`create_organization`); do not open a second writer.

## Considered options

### Where the profile facts are validated

1. **Extend the pure domain validator, compose in the service (chosen).** Add
   `validateWebsite`, `validateCountry`, and a composing `validateOrganizationProfile` to
   `src/domain/tenancy/organization.ts`, returning a normalized `OrganizationProfile` or the
   first `OrgProfileError`. The service validates the whole input, then calls the gateway. Pure,
   100% unit-tested, reused by any future caller.
2. **Validate in the route handler / rely on the database CHECKs (rejected).** Puts business
   rules in the transport layer (violates ADR-0002) and leans on database errors for
   user-facing validation, which are coarse (a single `23514` for any CHECK) and cannot
   distinguish "bad website" from "bad country" for the form.

### Which facts are required

1. **Only the name is required; website, legal entity, country, region are optional (chosen).**
   Matches the ontology "recommend, don't force" principle and the one "Optional" label the
   frame actually shows (on website). A real org is never blocked.
2. **Require legal entity and country too (rejected).** The frame shows no "Optional" tag on
   them, which could read as required, but hard-requiring country/region is US-centric and
   blocks legitimate orgs; it also contradicts the documented ontology principle. Left as a
   recommended prompt in the UI instead of a hard gate.

### How the country is validated

1. **Shape check: ISO-3166-1 alpha-2, two uppercase letters, normalized (chosen).** The domain
   checks the shape; the UI offers the curated country list. Light, standard-based, no 250-entry
   table in the domain.
2. **Membership check against the full ISO list (rejected for now).** More correct, but bundles
   a country table into the pure domain for little gain while the UI already constrains the
   options. Stated adequacy limit below.

### How the RPC changes (migration safety)

1. **Drop the one-arg function, create the five-arg version with defaults (chosen).** The four
   profile params default to `NULL`, so the contract stays "name is the only required input."
   The old one-arg function is dropped to avoid an overload that would make the existing
   named-argument call ambiguous. Safe because the single caller (the Supabase adapter) is
   updated in the same change and no live data depends on the old signature (pre-production).
2. **Add a second overloaded function (rejected).** Leaves two `create_organization` functions
   and makes PostgREST named-argument resolution ambiguous.

## Decision outcome

**Chosen: option 1 in each group.**

- **Domain.** `OrganizationProfileInput` (raw strings) → `validateOrganizationProfile` →
  `OrganizationProfile` (branded name; each optional fact a trimmed value or `null`). Rules:
  website is optional and, when present, must be an `http(s)` URL within 2048 chars (any other
  scheme or unparseable value is `website-invalid`); country is optional and, when present, must
  match `^[A-Z]{2}$`, normalized to uppercase; legal entity and region are optional, trimmed,
  bounded at 80 chars. A blank field is normalized to `null`, never refused.
- **Application / infrastructure.** The `TenancyGateway` port and `SupabaseTenancyGateway` now
  take an `OrganizationProfile` and pass all five params to the RPC; the adapter maps the new
  columns back (snake_case → camelCase), treating a non-string as `null`. Error mapping is
  unchanged (ADR-0016).
- **Database.** `organizations` gains nullable `website`, `legal_entity`, `country`, `region`
  with CHECK backstops (country `^[A-Z]{2}$`; the rest length-bounded). `create_organization`
  is replaced with the five-arg version; EXECUTE re-granted to `authenticated` only.
- **Design tokens (the screen this backs).** Two reconciliations between the Figma frame and the
  repo's design system, recorded here because they are the first screen to surface them:
  - **Primary color → brand navy `#184a74`.** The repo's `--primary` was still the shadcn
    near-black default; the documented design system (the "NEW Tech Fleet" library the prototype
    subscribes to) uses navy as the primary. Adopting navy is configuring the brand, not a new
    choice. Sign-in uses the `outline` variant, so it is unaffected.
  - **Form-component micro-text → Lexend, not Figtree.** The library renders component labels in
    Figtree; the repo standardizes on the two-font system ADR-0012 set (Hanken Grotesk display,
    Lexend body), which the owner stated directly. Labels and input text are body text, so they
    use Lexend. A third font is not introduced; the visual difference at 14px is negligible.

## Consequences

- Good: the facts are collected the way the ontology intends — recommended, never blocking — and
  the one rule with a security edge (website scheme) is a pure, tested domain rule, not a handler
  check. The `javascript:`/`data:` scheme can never be stored.
- Good: additive and reversible at the data layer (nullable columns); the RPC change is a single
  atomic replace with its one caller, in a pre-production database.
- Honest limit / adequacy: `validateCountry` checks the **shape**, not membership in the real ISO
  list, so a well-formed but unassigned code (e.g. `ZZ`) passes the domain and is caught only by
  the UI's curated options and is otherwise stored as-is. Tightening to a membership check is a
  later change if a non-UI caller (an API, an import) ever sets the field.
- Honest limit / deferred: the curated combobox option lists (countries, US states, legal-entity
  kinds) that the screen offers are a **starter set**, extensible, and are a UI convenience, not
  a domain constraint. The screen itself (the cloned Step-1 frame) ships in the following slice
  (PR 1b); this slice is the data path behind it.
- Cost: four columns, five validators, and a wider gateway signature. The shape mirrors ADR-0016
  exactly, so it is familiar; the cost buys per-field validation the form can show and reuse.

## Confirmation

- `test/unit/tenancy/organization.test.ts` covers every new validator to 100%: website (blank →
  null, http, https, no-scheme, `javascript:`, `ftp:`, over-long), country (blank, lowercase →
  upper, three-letter, digits), and `validateOrganizationProfile` (name-only, full normalization,
  name-error short-circuit, and each field's error). Reverting the `http(s)` guard or the country
  shape turns a test red.
- `test/unit/tenancy/service.test.ts` proves the service passes the normalized profile through and
  short-circuits a malformed field before the gateway is touched.
- `test/unit/tenancy/supabase-gateway.test.ts` proves the adapter sends the five snake_case params
  to the RPC and maps the new columns back (including non-string → null).
- `test/integration/tenancy-rls.test.ts` proves, against real Postgres, that `create_organization`
  persists the profile facts and that the `country` CHECK rejects a non-two-letter code.
- `features/tenancy/create-organization.feature` adds 5 profile scenarios (happy full-profile with
  normalization, the `@security` `javascript:` rejection, a non-URL website, a malformed country,
  and name-only), in the shared index and run strict in CI.
- The architecture gate (`npm run check:architecture`) keeps the domain pure; `check-owasp-lints`
  and judge-arch reviewed this change in fresh context.
