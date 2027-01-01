import { describe, it, expect } from "vitest";
import { isOk, isErr } from "@/domain/result";
import {
  validateOrganizationName,
  validateWebsite,
  validateCountry,
  validateOrganizationProfile,
  ORG_NAME_MAX_LENGTH,
  ORG_WEBSITE_MAX_LENGTH,
  ORG_LEGAL_ENTITY_MAX_LENGTH,
  ORG_REGION_MAX_LENGTH,
} from "@/domain/tenancy/organization";

describe("validateOrganizationName", () => {
  it("accepts a normal name and trims surrounding whitespace", () => {
    const result = validateOrganizationName("  Helping Hands  ");
    expect(isOk(result)).toBe(true);
    if (isOk(result)) expect(result.value).toBe("Helping Hands");
  });

  it("rejects an empty name", () => {
    const result = validateOrganizationName("");
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error).toBe("empty");
  });

  it("rejects a whitespace-only name as empty", () => {
    const result = validateOrganizationName("   \t\n ");
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error).toBe("empty");
  });

  it("accepts a name exactly at the maximum length", () => {
    const result = validateOrganizationName("a".repeat(ORG_NAME_MAX_LENGTH));
    expect(isOk(result)).toBe(true);
  });

  it("rejects a name past the maximum length", () => {
    const result = validateOrganizationName("a".repeat(ORG_NAME_MAX_LENGTH + 1));
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error).toBe("too-long");
  });

  it("measures length after trimming, so padding cannot push a valid name over", () => {
    const padded = `  ${"a".repeat(ORG_NAME_MAX_LENGTH)}  `;
    expect(isOk(validateOrganizationName(padded))).toBe(true);
  });
});

describe("validateWebsite (optional)", () => {
  it("treats a missing value as null", () => {
    const result = validateWebsite(undefined);
    expect(isOk(result)).toBe(true);
    if (isOk(result)) expect(result.value).toBeNull();
  });

  it("treats a whitespace-only value as null", () => {
    const result = validateWebsite("   ");
    expect(isOk(result)).toBe(true);
    if (isOk(result)) expect(result.value).toBeNull();
  });

  it("accepts an https URL and keeps the trimmed value", () => {
    const result = validateWebsite("  https://helpinghands.org/about  ");
    expect(isOk(result)).toBe(true);
    if (isOk(result)) expect(result.value).toBe("https://helpinghands.org/about");
  });

  it("accepts a plain http URL", () => {
    expect(isOk(validateWebsite("http://example.org"))).toBe(true);
  });

  it("rejects a string with no scheme as invalid", () => {
    const result = validateWebsite("helpinghands.org");
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error).toBe("website-invalid");
  });

  it("rejects a javascript: URL as invalid (no dangerous scheme stored)", () => {
    const result = validateWebsite("javascript:alert(1)");
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error).toBe("website-invalid");
  });

  it("rejects a non-web scheme such as ftp: as invalid", () => {
    const result = validateWebsite("ftp://files.example.org");
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error).toBe("website-invalid");
  });

  it("rejects an over-long value before attempting to parse it", () => {
    const tooLong = `https://e.org/${"a".repeat(ORG_WEBSITE_MAX_LENGTH)}`;
    const result = validateWebsite(tooLong);
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error).toBe("website-too-long");
  });
});

describe("validateCountry (optional)", () => {
  it("treats a missing value as null", () => {
    const result = validateCountry(undefined);
    expect(isOk(result)).toBe(true);
    if (isOk(result)) expect(result.value).toBeNull();
  });

  it("uppercases and accepts a two-letter code", () => {
    const result = validateCountry("  us  ");
    expect(isOk(result)).toBe(true);
    if (isOk(result)) expect(result.value).toBe("US");
  });

  it("rejects a three-letter code", () => {
    const result = validateCountry("usa");
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error).toBe("country-invalid");
  });

  it("rejects a value with digits", () => {
    const result = validateCountry("U1");
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error).toBe("country-invalid");
  });
});

describe("validateOrganizationProfile", () => {
  it("accepts a name-only input, leaving every profile fact null", () => {
    const result = validateOrganizationProfile({ name: "Helping Hands" });
    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value).toEqual({
        name: "Helping Hands",
        website: null,
        legalEntity: null,
        country: null,
        region: null,
      });
    }
  });

  it("validates and normalizes every field together", () => {
    const result = validateOrganizationProfile({
      name: "  Helping Hands  ",
      website: "  https://helpinghands.org  ",
      legalEntity: "  501(c)(3)  ",
      country: "  us  ",
      region: "  California  ",
    });
    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value).toEqual({
        name: "Helping Hands",
        website: "https://helpinghands.org",
        legalEntity: "501(c)(3)",
        country: "US",
        region: "California",
      });
    }
  });

  it("refuses an empty name before any profile field is considered", () => {
    const result = validateOrganizationProfile({
      name: "   ",
      website: "javascript:alert(1)",
    });
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error).toBe("empty");
  });

  it("surfaces a website error", () => {
    const result = validateOrganizationProfile({
      name: "Helping Hands",
      website: "not-a-url",
    });
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error).toBe("website-invalid");
  });

  it("surfaces an over-long legal entity", () => {
    const result = validateOrganizationProfile({
      name: "Helping Hands",
      legalEntity: "a".repeat(ORG_LEGAL_ENTITY_MAX_LENGTH + 1),
    });
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error).toBe("legal-entity-too-long");
  });

  it("accepts a legal entity exactly at the maximum length", () => {
    const result = validateOrganizationProfile({
      name: "Helping Hands",
      legalEntity: "a".repeat(ORG_LEGAL_ENTITY_MAX_LENGTH),
    });
    expect(isOk(result)).toBe(true);
  });

  it("surfaces an invalid country", () => {
    const result = validateOrganizationProfile({
      name: "Helping Hands",
      country: "usa",
    });
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error).toBe("country-invalid");
  });

  it("surfaces an over-long region", () => {
    const result = validateOrganizationProfile({
      name: "Helping Hands",
      region: "a".repeat(ORG_REGION_MAX_LENGTH + 1),
    });
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error).toBe("region-too-long");
  });
});
