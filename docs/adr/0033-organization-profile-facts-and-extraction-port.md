# 0033 - Organization profile facts: review-gated draft store, extraction behind a port, SSRF source gate

- Status: Accepted
- Date: 2027-01-02
- Deciders: Mission Scout owner (mdenner), this build session
- Relates to: repo ADR-0005 (one ontology per org, provenance on every item), repo
  ADR-0013 (multi-tenant RLS and the is_org_member / is_org_admin helpers), repo ADR-0021
  (organization profile columns on the organizations table), repo ADR-0026 (active-org
  routing). Grounded in requirements files 41/42/43 (the systematized ontology: four
  readiness areas, the facet catalog) and backlog use case UC78.

## Context and problem statement

The product's first real step is: a member gives their organization's website and files,
and the app proposes facts about the organization, mapped to a fixed profile template,
so the member does not have to type everything by hand. Those facts later feed the
business-rules ontology and lead scoring, so their provenance and trust level matter from
the first write. Three forces shape this slice:

1. **The facts are proposals, not truths.** An extractor (a web scrape plus an LLM) is
   fallible, so nothing it produces may be treated as a confirmed fact about the
   organization until a member reviews it (UC79, a later slice). The store must record a
   trust state, a source, and a confidence on every item (ADR-0005 provenance).
2. **The real extractor is not stood up yet.** Self-hosted Firecrawl + DeepSeek is the
   decided infrastructure but is not running. The owner chose "build the core now,
   extraction behind a port," so the whole feature must be testable and shippable with the
   real scrape/LLM wired in later, not blocking this slice.
3. **Fetching a user-supplied URL is an SSRF sink.** The extractor will fetch whatever URL
   the member gives. A naive fetch of `http://169.254.169.254/` or an internal host would
   let a tenant reach cloud metadata or the private network. The URL must be gated before
   anything fetches it.

## Decision drivers

- Provenance and a trust state on every fact (draft / confirmed / rejected), enforced by
  the database, not by hope.
- Tenant isolation: a member reads and writes only their own org's facts (ADR-0013 RLS).
- The extractor is a swappable dependency, so the stub today and Firecrawl+DeepSeek later
  are the same seam, and the domain never imports a network client (dependency direction).
- The SSRF decision is a pure, unit-testable rule in the domain, not buried in an adapter.
- Readiness guidance (what to add and the funding it helps win) is derived from the facts,
  never a second stored copy that could drift (single source of truth).

## Considered options

1. **A review-gated `organization_profile_facts` table + an `ExtractionPort` + a pure
   SSRF source gate (chosen).**
   - **Store.** One row per proposed fact: `org_id`, `facet_key`, `value`, `source`,
     `confidence` (low/medium/high), `status` (default `draft`, in draft/confirmed/
     rejected). RLS policies `_select_member` and `_insert_member` gate on
     `is_org_member(org_id)`; there is deliberately no update/delete policy yet (review is
     UC79). The readiness *area* is not stored; it is derived in code from the facet, so it
     cannot drift.
   - **Extraction behind a port.** `ExtractionPort.extract(request)` is an application
     interface. `StubExtractionAdapter` returns no facts today; the Firecrawl+DeepSeek
     adapter drops in later at the same seam. The domain depends on neither.
   - **SSRF source gate.** `evaluateSource(url)` is a pure domain rule that rejects
     non-http(s) schemes, malformed URLs, private/loopback/link-local IPv4 and IPv6,
     cloud-metadata hosts, bare internal names, and login-gated paths, returning a branded
     `AllowedSourceUrl` only for a public web URL. The service runs it before extraction.
   - **Readiness gaps** are computed by `computeReadinessGaps(presentFacetKeys)` purely
     from the catalog and the facts present.
2. **Store facts straight onto the organizations row / a JSON blob (rejected).** No
   per-fact provenance, trust state, or review path; the blob would need a second "is this
   confirmed" structure beside it. Fails ADR-0005 and the review requirement.
3. **Call the scraper/LLM directly from the service, gate the URL inside the adapter
   (rejected).** Couples the domain to a network client (dependency-direction violation),
   makes the SSRF decision untestable without a live fetch, and blocks the whole slice on
   infrastructure that is not running.

**Primary-area facet mapping (part of this decision).** Each catalog facet is assigned one
primary readiness area so recommendations group cleanly: Identity & credibility →
credibility; Mission → alignment; Programs → impact; Audience → alignment; Assets → value
exchange; Relationships → value exchange; Brand → alignment. A facet can inform more than
one area in scoring later; this is only its primary bucket for the gap view.

## Consequences

- **Good.** Every fact carries source + confidence + trust state from its first write; the
  DB enforces tenant isolation and the draft default; the extractor is swappable with no
  domain change; the SSRF rule is pure and fully unit-tested; readiness guidance cannot
  drift from the facts because it is derived.
- **Costs / limits accepted.**
  - The `StubExtractionAdapter` proposes no facts, so end-to-end value is partial until the
    real adapter lands; this is the owner's chosen sequencing, recorded here.
  - `evaluateSource` gates the URL string; it does **not** defend DNS-rebinding (a public
    name that resolves to a private IP at fetch time). That residual is owned by the
    extraction adapter, which must pin/recheck the resolved IP at fetch time (a requirement
    on the future Firecrawl adapter, noted in `source-gate.ts`).
  - No update/delete path yet: draft facts accumulate until UC79 adds review. Acceptable
    for this slice; UC79 adds the confirm/reject transitions and their own RLS.
- **Confirmation.** Domain rules are unit-tested to 100% (facet catalog, source gate,
  profile-fact validation, upload validation, readiness gaps) and the service to 100% with
  fake ports; the SSRF and login-gated behavior ship as `@security` BDD scenarios in
  `features/org-profile/build-profile.feature`; tenant isolation is proven by
  `test/integration/organization-profile-rls.test.ts` against the real migration in CI.

## More information

The catalog of 30 facets and their groups comes verbatim from requirements file 43; the
per-area funding guidance in `readiness.ts` is grounded in file 42 (sponsors → audience +
value, partners → alignment + impact, grantors → credibility + alignment, customers →
value exchange).
