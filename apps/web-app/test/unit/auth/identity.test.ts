import { describe, it, expect } from "vitest";
import {
  validateIdentity,
  identityKey,
  type OidcClaims,
  type ExpectedIdentity,
} from "@/domain/auth/identity";

const NOW = 1_700_000_000_000; // epoch ms
const EXPECTED: ExpectedIdentity = {
  issuer: "https://accounts.google.com",
  audience: "mission-scout-client-id",
};

function claims(overrides: Partial<OidcClaims> = {}): OidcClaims {
  return {
    iss: EXPECTED.issuer,
    sub: "google-subject-123",
    aud: EXPECTED.audience,
    exp: NOW / 1000 + 3600, // one hour in the future (seconds)
    email: "person@example.org",
    emailVerified: true,
    ...overrides,
  };
}

describe("identityKey", () => {
  it("joins issuer and subject, never email", () => {
    expect(identityKey("iss", "sub")).toBe("iss|sub");
  });
});

describe("validateIdentity", () => {
  it("accepts a verified identity and links it by issuer and subject", () => {
    const r = validateIdentity(claims(), EXPECTED, NOW);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.key).toBe(`${EXPECTED.issuer}|google-subject-123`);
      expect(r.value.email).toBe("person@example.org");
    }
  });

  it.each<[string, Partial<OidcClaims>, number]>([
    ["empty issuer", { iss: "" }, NOW],
    ["empty subject", { sub: "" }, NOW],
    ["empty audience", { aud: "" }, NOW],
    ["empty email", { email: "" }, NOW],
    ["non-finite exp", { exp: Number.NaN }, NOW],
  ])("rejects malformed claims: %s", (_label, overrides) => {
    const r = validateIdentity(claims(overrides), EXPECTED, NOW);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("malformed");
  });

  it("rejects a non-finite now as malformed", () => {
    const r = validateIdentity(claims(), EXPECTED, Number.NaN);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("malformed");
  });

  it("rejects an unexpected issuer (mix-up defence)", () => {
    const r = validateIdentity(claims({ iss: "https://evil.example" }), EXPECTED, NOW);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("issuer-mismatch");
  });

  it("rejects a token minted for a different audience", () => {
    const r = validateIdentity(claims({ aud: "some-other-client" }), EXPECTED, NOW);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("audience-mismatch");
  });

  it("rejects an expired token (exp exactly at now is expired)", () => {
    const r = validateIdentity(claims({ exp: NOW / 1000 }), EXPECTED, NOW);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("expired");
  });

  it("rejects an identity whose email the provider has not verified", () => {
    const r = validateIdentity(claims({ emailVerified: false }), EXPECTED, NOW);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("email-unverified");
  });
});
