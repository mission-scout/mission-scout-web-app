import { describe, it, expect } from "vitest";
import { isOk, isErr } from "@/domain/result";
import {
  validateOrganizationName,
  ORG_NAME_MAX_LENGTH,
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
