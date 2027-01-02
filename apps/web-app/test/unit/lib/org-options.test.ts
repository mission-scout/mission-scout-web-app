import { describe, it, expect } from "vitest";
import { LEGAL_ENTITIES, COUNTRIES, US_STATES } from "@/lib/org-options";
import {
  validateCountry,
  validateOrganizationProfile,
  ORG_LEGAL_ENTITY_MAX_LENGTH,
  ORG_REGION_MAX_LENGTH,
} from "@/domain/tenancy/organization";

// The create-org form's option lists are a UI convenience, not a domain constraint
// (ADR-0021). These tests pin two things: the lists are well-formed (non-empty,
// unique, labelled), and every curated value is one the DOMAIN actually accepts — so
// the dropdowns can never offer a choice that the server would then reject. That ties
// the UI data to its real contract instead of letting the two drift.

const lists = { LEGAL_ENTITIES, COUNTRIES, US_STATES };

describe("org-options lists are well-formed", () => {
  for (const [name, list] of Object.entries(lists)) {
    it(`${name} is non-empty, uniquely valued, and fully labelled`, () => {
      expect(list.length).toBeGreaterThan(0);
      const values = list.map((o) => o.value);
      expect(new Set(values).size).toBe(values.length);
      for (const o of list) {
        expect(o.label.trim()).not.toBe("");
        expect(o.value.trim()).not.toBe("");
      }
    });
  }
});

describe("every curated value is one the domain accepts", () => {
  it("every country value is a valid ISO-3166 alpha-2 code the domain keeps", () => {
    for (const { value } of COUNTRIES) {
      const result = validateCountry(value);
      expect(result.ok, `country ${value}`).toBe(true);
      if (result.ok) expect(result.value).toBe(value);
    }
  });

  it("legal-entity and state labels fit the domain's length bounds", () => {
    for (const { value } of LEGAL_ENTITIES) {
      expect(value.length, value).toBeLessThanOrEqual(ORG_LEGAL_ENTITY_MAX_LENGTH);
    }
    for (const { value } of US_STATES) {
      expect(value.length, value).toBeLessThanOrEqual(ORG_REGION_MAX_LENGTH);
    }
  });

  it("a full selection of curated values passes whole-profile validation", () => {
    const result = validateOrganizationProfile({
      name: "Riverbend Youth Arts",
      website: "https://riverbend.example.org",
      legalEntity: LEGAL_ENTITIES[0]?.value,
      country: COUNTRIES[0]?.value,
      region: US_STATES[0]?.value,
    });
    expect(result.ok).toBe(true);
  });
});
