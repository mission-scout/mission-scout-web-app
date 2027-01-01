import { describe, it, expect } from "vitest";
import { evaluateCsrf, isStateChanging, type CsrfRequest } from "@/domain/auth/csrf";

const TARGET = "https://app.missionscout.example";

function req(overrides: Partial<CsrfRequest>): CsrfRequest {
  return {
    method: "POST",
    secFetchSite: null,
    origin: null,
    targetOrigin: TARGET,
    ...overrides,
  };
}

describe("isStateChanging", () => {
  it.each(["GET", "get", "HEAD", "OPTIONS"])("is false for the safe method %s", (m) => {
    expect(isStateChanging(m)).toBe(false);
  });

  it.each(["POST", "put", "PATCH", "DELETE"])("is true for the unsafe method %s", (m) => {
    expect(isStateChanging(m)).toBe(true);
  });
});

describe("evaluateCsrf", () => {
  it("allows a safe method with no origin evidence (it changes no state)", () => {
    const r = evaluateCsrf(req({ method: "GET", secFetchSite: "cross-site" }));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toBe("same-origin");
  });

  it("allows an unsafe request when Sec-Fetch-Site is same-origin", () => {
    const r = evaluateCsrf(req({ secFetchSite: "same-origin" }));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toBe("same-origin");
  });

  it.each(["cross-site", "same-site", "none"])(
    "refuses an unsafe request when Sec-Fetch-Site is %s",
    (site) => {
      const r = evaluateCsrf(req({ secFetchSite: site }));
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toBe("cross-site");
    },
  );

  it("falls back to an exact Origin match when Sec-Fetch-Site is absent", () => {
    const r = evaluateCsrf(req({ secFetchSite: null, origin: TARGET }));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toBe("same-origin");
  });

  it("refuses a lookalike origin via exact comparison", () => {
    const r = evaluateCsrf(
      req({ secFetchSite: null, origin: "https://app.missionscout.example.attacker.com" }),
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("untrusted-origin");
  });

  it.each([null, "null"])(
    "fails closed on a missing or literal-null origin with no Fetch-Metadata (%s)",
    (origin) => {
      const r = evaluateCsrf(req({ secFetchSite: null, origin }));
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toBe("untrusted-origin");
    },
  );
});
