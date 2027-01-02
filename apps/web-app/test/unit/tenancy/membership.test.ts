import { describe, it, expect } from "vitest";
import {
  organizationsOf,
  resolveActiveOrg,
  type Membership,
} from "@/domain/tenancy/membership";

const ORG_A = "11111111-1111-1111-1111-111111111111";
const ORG_B = "22222222-2222-2222-2222-222222222222";

const memberOfA: Membership = { orgId: ORG_A, role: "member" };
const adminOfB: Membership = { orgId: ORG_B, role: "admin" };

describe("organizationsOf", () => {
  it("returns an empty list for no memberships", () => {
    expect(organizationsOf([])).toEqual([]);
  });

  it("lists every organization a user belongs to, in first-seen order", () => {
    expect(organizationsOf([memberOfA, adminOfB])).toEqual([ORG_A, ORG_B]);
  });

  it("deduplicates repeated organization ids", () => {
    const dup: Membership = { orgId: ORG_A, role: "admin" };
    expect(organizationsOf([memberOfA, dup, adminOfB])).toEqual([ORG_A, ORG_B]);
  });
});

describe("resolveActiveOrg", () => {
  it("resolves the membership (with its role) for an organization the user belongs to", () => {
    const result = resolveActiveOrg([memberOfA, adminOfB], ORG_B);
    expect(result).toEqual({ ok: true, value: adminOfB });
  });

  it("refuses an organization the user is not a member of", () => {
    const result = resolveActiveOrg([memberOfA], ORG_B);
    expect(result).toEqual({ ok: false, error: "not-a-member" });
  });

  it("refuses when the user has no memberships at all", () => {
    expect(resolveActiveOrg([], ORG_A)).toEqual({
      ok: false,
      error: "not-a-member",
    });
  });
});
