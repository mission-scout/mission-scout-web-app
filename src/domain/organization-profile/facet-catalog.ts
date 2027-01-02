// Domain layer: pure, framework-free (enforced by scripts/check-architecture.mjs).
//
// The canonical organization-profile facet catalog: the fixed template every
// organization is measured against (requirements ADR-0005 "Metadata Mapping" — the
// template is configuration generic engine code reads; ADR-0059 — one template and one
// facet catalog apply to all orgs, so recommendations are consistent across every
// organization and the platform scales without hand-modeling each one).
//
// This file is the SINGLE SOURCE OF TRUTH for the facet -> readiness-area mapping, so
// the readiness area is derived here and never stored on a fact row (see the
// organization_profile_facts migration). The catalog is transcribed verbatim from the
// requirements "Ontology Variables Catalog" (file 43), org-ontology (facts) layer; the
// four readiness areas are its molecules (file 41, Sec 5-7; ADR-0059).
//
// A facet can relate to more than one readiness area in the catalog (e.g. "1 and 4");
// for gap grouping each facet is assigned ONE primary area — the area that best fits
// its group — recorded below with the catalog molecule it came from. That collapsing is
// a documented modeling choice (repo ADR-0033), not new content.

/** The four areas every funder weighs (ADR-0059; the catalog's molecules). */
export type ReadinessArea =
  | "alignment"
  | "impact"
  | "credibility"
  | "value_exchange";

export const READINESS_AREAS: readonly ReadinessArea[] = [
  "alignment",
  "impact",
  "credibility",
  "value_exchange",
] as const;

/** Human-readable names for the four areas, as the requirements word them. */
export const READINESS_AREA_LABELS: Readonly<Record<ReadinessArea, string>> = {
  alignment: "Mission and audience alignment",
  impact: "Measurable impact and outcomes",
  credibility: "Credibility",
  value_exchange: "Value exchange",
};

/** One catalog facet: a fact the profile can hold about the organization. */
export interface ProfileFacet {
  /** Canonical, stable key stored on a fact row (never the display label). */
  readonly key: string;
  /** Display label, as the requirements catalog words it. */
  readonly label: string;
  /** The catalog group this facet belongs to (for display sectioning). */
  readonly group: string;
  /** The primary readiness area, used for gap grouping (ADR-0059). */
  readonly area: ReadinessArea;
  /** Plain description, from the catalog. */
  readonly description: string;
  /** Where this fact is typically found, from the catalog (cheapest-source hints). */
  readonly suggestedSources: string;
}

// The 30 org-ontology (facts) facets, verbatim from file 43. Grouped as in the catalog;
// `area` is the documented primary-area assignment (ADR-0033).
export const FACET_CATALOG: readonly ProfileFacet[] = [
  // ── Identity and credibility (molecule 3 Credibility) ──────────────────────
  {
    key: "legal_name",
    label: "Legal name",
    group: "Identity and credibility",
    area: "credibility",
    description: "The organization's registered legal name.",
    suggestedSources: "State/registry record, website footer, Form 990",
  },
  {
    key: "common_or_trade_name",
    label: "Common or trade name",
    group: "Identity and credibility",
    area: "credibility",
    description: "Any other name the org is known by.",
    suggestedSources: "Website, brand guide",
  },
  {
    key: "business_entity_type",
    label: "Business entity type",
    group: "Identity and credibility",
    area: "credibility",
    description: "For example, nonprofit corporation.",
    suggestedSources: "IRS record, website About page",
  },
  {
    key: "tax_status_and_identifiers",
    label: "Tax status and identifiers",
    group: "Identity and credibility",
    area: "credibility",
    description: "For example, 501(c)(3) status and EIN.",
    suggestedSources: "IRS determination letter, Form 990, GuideStar/Candid",
  },
  {
    key: "year_founded",
    label: "Year founded",
    group: "Identity and credibility",
    area: "credibility",
    description: "The year the organization began.",
    suggestedSources: "About page, Form 990",
  },
  {
    key: "locations_and_service_area",
    label: "Locations and geographic service area",
    group: "Identity and credibility",
    area: "credibility",
    description: "Where the org is based and the area it serves.",
    suggestedSources: "About/Contact page, Form 990",
  },
  {
    key: "annual_budget_size",
    label: "Annual budget size",
    group: "Identity and credibility",
    area: "credibility",
    description: "The size of the yearly budget.",
    suggestedSources: "Form 990, annual report",
  },
  {
    key: "audited_financials_or_990",
    label: "Audited financials or Form 990",
    group: "Identity and credibility",
    area: "credibility",
    description: "Filed financial statements or the 990.",
    suggestedSources: "Form 990, finance page",
  },
  {
    key: "major_funding_sources",
    label: "Major funding sources",
    group: "Identity and credibility",
    area: "credibility",
    description: "The main sources of current funding.",
    suggestedSources: "Annual report, Form 990",
  },
  {
    key: "published_board_list",
    label: "Published board list",
    group: "Identity and credibility",
    area: "credibility",
    description: "The named board of directors.",
    suggestedSources: "About/Leadership page, Form 990",
  },
  {
    key: "governance_policies",
    label: "Conflict-of-interest and other policies",
    group: "Identity and credibility",
    area: "credibility",
    description: "Governance and ethics policies on record.",
    suggestedSources: "Policies page, Form 990",
  },
  // ── Mission and alignment (molecule 1 Alignment) ───────────────────────────
  {
    key: "mission_statement",
    label: "Mission statement",
    group: "Mission and alignment",
    area: "alignment",
    description: "What the organization exists to do.",
    suggestedSources: "About/Mission page",
  },
  {
    key: "vision_statement",
    label: "Vision statement",
    group: "Mission and alignment",
    area: "alignment",
    description: "The future the organization is working toward.",
    suggestedSources: "About/Mission page",
  },
  {
    key: "focus_areas",
    label: "Focus areas or cause areas",
    group: "Mission and alignment",
    area: "alignment",
    description: "The fields of work the org concentrates on.",
    suggestedSources: "About/Programs page",
  },
  {
    key: "who_the_org_serves",
    label: "Who the organization serves",
    group: "Mission and alignment",
    area: "alignment",
    description: "Populations, demographics, and geography served.",
    suggestedSources: "Programs/Impact page",
  },
  // ── Programs and impact (molecule 2 Impact) ────────────────────────────────
  {
    key: "programs_and_services",
    label: "Programs and services offered",
    group: "Programs and impact",
    area: "impact",
    description: "The programs and services the org runs.",
    suggestedSources: "Programs page",
  },
  {
    key: "measurable_outcomes",
    label: "Measurable outcomes",
    group: "Programs and impact",
    area: "impact",
    description: "The real results the programs produce.",
    suggestedSources: "Impact report, annual report",
  },
  {
    key: "metrics_used",
    label: "Metrics used",
    group: "Programs and impact",
    area: "impact",
    description: "The measures used to track outcomes.",
    suggestedSources: "Impact report",
  },
  {
    key: "evaluation_methods",
    label: "Evaluation methods",
    group: "Programs and impact",
    area: "impact",
    description: "How the org evaluates its results.",
    suggestedSources: "Impact/Methodology page",
  },
  {
    key: "evidence_and_stories",
    label: "Evidence and stories",
    group: "Programs and impact",
    area: "impact",
    description: "Proof and stories that back the outcomes.",
    suggestedSources: "Stories/News page, annual report",
  },
  // ── Audience and reach (catalog molecule "1 and 4"; primary: alignment) ─────
  {
    key: "audience_size",
    label: "Audience size",
    group: "Audience and reach",
    area: "alignment",
    description: "How many people the org reaches.",
    suggestedSources: "Annual report, media kit",
  },
  {
    key: "audience_demographics",
    label: "Audience demographics",
    group: "Audience and reach",
    area: "alignment",
    description: "The make-up of that audience.",
    suggestedSources: "Media kit, annual report",
  },
  {
    key: "channels_and_reach",
    label: "Channels and reach",
    group: "Audience and reach",
    area: "alignment",
    description:
      "Email list size, social following, events and attendance, community footprint.",
    suggestedSources: "Social profiles, media kit, events page",
  },
  // ── Assets and value to offer (molecule 4 Value exchange) ──────────────────
  {
    key: "assets_to_exchange",
    label: "Assets to exchange",
    group: "Assets and value to offer",
    area: "value_exchange",
    description:
      "Sponsorship assets, visibility and co-branding, volunteer or employee-engagement, expertise, data, event presence.",
    suggestedSources: "Sponsorship/partners page, media kit",
  },
  {
    key: "offerings_products_or_services_sold",
    label: "Offerings, products, or services sold",
    group: "Assets and value to offer",
    area: "value_exchange",
    description: "What the org sells or could sell.",
    suggestedSources: "Shop/Services page",
  },
  // ── Relationships and warm paths (catalog: Cross-cutting; primary: value) ───
  {
    key: "board_members_and_affiliations",
    label: "Board members and affiliations",
    group: "Relationships and warm paths",
    area: "value_exchange",
    description: "Board members and the organizations they are tied to.",
    suggestedSources: "Leadership page, Form 990, LinkedIn",
  },
  {
    key: "major_supporters_and_corporate_relationships",
    label: "Major supporters and corporate relationships",
    group: "Relationships and warm paths",
    area: "value_exchange",
    description: "Existing major supporters and corporate ties.",
    suggestedSources: "Annual report, partners page",
  },
  {
    key: "alumni_and_warm_connections",
    label: "Alumni and other warm connections",
    group: "Relationships and warm paths",
    area: "value_exchange",
    description: "Other warm connections the org can draw on.",
    suggestedSources: "Network records, person-supplied",
  },
  // ── Brand (catalog molecule "1 and 4"; primary: alignment) ─────────────────
  {
    key: "brand_values",
    label: "Brand values",
    group: "Brand",
    area: "alignment",
    description: "What the organization stands for.",
    suggestedSources: "Brand guide, About page",
  },
  {
    key: "voice_and_tone",
    label: "Voice and tone",
    group: "Brand",
    area: "alignment",
    description: "How the organization sounds.",
    suggestedSources: "Brand guide",
  },
] as const;

/** The set of valid facet keys, for O(1) membership checks. */
const FACET_KEYS: ReadonlySet<string> = new Set(
  FACET_CATALOG.map((facet) => facet.key),
);

/** Look up a facet by its canonical key, or undefined if the key is unknown. */
export function findFacet(key: string): ProfileFacet | undefined {
  return FACET_CATALOG.find((facet) => facet.key === key);
}

/** Whether a string is a known catalog facet key. */
export function isFacetKey(key: string): boolean {
  return FACET_KEYS.has(key);
}
