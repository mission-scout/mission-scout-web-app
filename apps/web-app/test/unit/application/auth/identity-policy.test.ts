import { describe, it, expect } from "vitest";
import {
  verifyBrokeredIdentity,
  GOOGLE_ISSUER,
} from "@/application/auth/identity-policy";
import type { BrokeredIdentity } from "@/application/auth/gateway";

const ISSUER = GOOGLE_ISSUER;

function identity(overrides: Partial<BrokeredIdentity> = {}): BrokeredIdentity {
  return {
    issuer: ISSUER,
    subject: "google-subject-123",
    email: "person@example.org",
    emailVerified: true,
    ...overrides,
  };
}

describe("GOOGLE_ISSUER", () => {
  it("is the issuer Google asserts", () => {
    expect(GOOGLE_ISSUER).toBe("https://accounts.google.com");
  });
});

describe("verifyBrokeredIdentity", () => {
  it("accepts a verified identity and links it by issuer and subject", () => {
    const r = verifyBrokeredIdentity(identity(), ISSUER);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.key).toBe(`${ISSUER}|google-subject-123`);
      expect(r.value.email).toBe("person@example.org");
    }
  });

  it.each<[string, Partial<BrokeredIdentity>]>([
    ["empty issuer", { issuer: "" }],
    ["empty subject", { subject: "" }],
    ["empty email", { email: "" }],
  ])("rejects malformed brokered fields: %s", (_label, overrides) => {
    const r = verifyBrokeredIdentity(identity(overrides), ISSUER);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("malformed");
  });

  it("rejects a non-empty but unexpected issuer (mix-up defence)", () => {
    const r = verifyBrokeredIdentity(
      identity({ issuer: "https://accounts.evil.example" }),
      ISSUER,
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("issuer-mismatch");
  });

  it("rejects an identity whose email the provider has not verified", () => {
    const r = verifyBrokeredIdentity(identity({ emailVerified: false }), ISSUER);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("email-unverified");
  });
});
