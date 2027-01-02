import { describe, it, expect } from "vitest";
import {
  buildContentSecurityPolicy,
  staticSecurityHeaders,
  HSTS_MAX_AGE_SECONDS,
  HSTS_PRELOAD_MIN_MAX_AGE_SECONDS,
} from "@/domain/security/headers";

// Parse a CSP string into a directive -> sources map so assertions target the
// exact directive, not a substring that could match the wrong place.
function directives(csp: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const part of csp.split(";")) {
    const trimmed = part.trim();
    if (trimmed === "") continue;
    const space = trimmed.indexOf(" ");
    if (space === -1) map.set(trimmed, "");
    else map.set(trimmed.slice(0, space), trimmed.slice(space + 1));
  }
  return map;
}

describe("buildContentSecurityPolicy (production, strict nonce-based)", () => {
  const nonce = "r4Nd0m-N0nce==";
  const csp = buildContentSecurityPolicy(nonce, { dev: false, secure: true });
  const d = directives(csp);

  it("roots script trust in the per-request nonce with strict-dynamic", () => {
    expect(d.get("script-src")).toBe(`'self' 'nonce-${nonce}' 'strict-dynamic'`);
  });

  it("nonces inline styles", () => {
    expect(d.get("style-src")).toBe(`'self' 'nonce-${nonce}'`);
  });

  it("denies framing and plugins", () => {
    expect(d.get("frame-ancestors")).toBe("'none'");
    expect(d.get("object-src")).toBe("'none'");
  });

  it("keeps the default restrictive and talks to no outside origin", () => {
    expect(d.get("default-src")).toBe("'self'");
    expect(d.get("connect-src")).toBe("'self'");
    expect(d.get("form-action")).toBe("'self'");
    expect(d.get("base-uri")).toBe("'self'");
  });

  it("allows same-origin assets, data/blob images, and self fonts", () => {
    expect(d.get("img-src")).toBe("'self' blob: data:");
    expect(d.get("font-src")).toBe("'self'");
  });

  it("upgrades insecure requests on a secure (HTTPS) origin", () => {
    expect(d.has("upgrade-insecure-requests")).toBe(true);
  });

  // ADR-0044 confirmation: the production policy carries NO unsafe-inline and NO
  // unsafe-eval anywhere. This is the line that makes the CSP a real backstop.
  it("contains no unsafe-inline or unsafe-eval", () => {
    expect(csp).not.toContain("unsafe-inline");
    expect(csp).not.toContain("unsafe-eval");
  });

  it("embeds the exact nonce it is given (a fresh nonce changes the policy)", () => {
    const other = buildContentSecurityPolicy("a-different-nonce", {
      dev: false,
      secure: true,
    });
    expect(csp).not.toBe(other);
    expect(other).toContain("'nonce-a-different-nonce'");
  });
});

describe("buildContentSecurityPolicy (insecure HTTP origin)", () => {
  // upgrade-insecure-requests is a secure-origin directive. On plain HTTP (local
  // dev, CI end-to-end over `next start`) it tells the browser to fetch every
  // subresource over HTTPS, which on a non-TLS origin just fails to connect and
  // leaves the page unstyled (WebKit applies it even to localhost). It is omitted
  // on an insecure origin, while every real protection stays (ADR-0023).
  const d = directives(buildContentSecurityPolicy("n", { dev: false, secure: false }));

  it("omits upgrade-insecure-requests on an HTTP origin", () => {
    expect(d.has("upgrade-insecure-requests")).toBe(false);
  });

  it("keeps every other protection on an HTTP origin", () => {
    expect(d.get("default-src")).toBe("'self'");
    expect(d.get("script-src")).toBe("'self' 'nonce-n' 'strict-dynamic'");
    expect(d.get("style-src")).toBe("'self' 'nonce-n'");
    expect(d.get("frame-ancestors")).toBe("'none'");
    expect(d.get("object-src")).toBe("'none'");
  });
});

describe("buildContentSecurityPolicy (development only)", () => {
  const csp = buildContentSecurityPolicy("dev-nonce", { dev: true, secure: false });
  const d = directives(csp);

  it("permits eval for React's dev error overlay", () => {
    expect(d.get("script-src")).toContain("'unsafe-eval'");
    expect(d.get("script-src")).toContain("'nonce-dev-nonce'");
  });

  it("permits inline styles for fast refresh", () => {
    expect(d.get("style-src")).toBe("'self' 'unsafe-inline'");
  });
});

describe("staticSecurityHeaders", () => {
  it("denies framing, leaks no referrer, and forbids MIME sniffing", () => {
    const h = staticSecurityHeaders();
    expect(h["X-Frame-Options"]).toBe("DENY");
    expect(h["Referrer-Policy"]).toBe("no-referrer");
    expect(h["X-Content-Type-Options"]).toBe("nosniff");
  });

  it("denies sensor features the app never uses (Permissions-Policy)", () => {
    expect(staticSecurityHeaders()["Permissions-Policy"]).toBe(
      "camera=(), microphone=(), geolocation=(), interest-cohort=()",
    );
  });

  it("disables the legacy XSS auditor with X-XSS-Protection: 0, never 1 (ADR-0034)", () => {
    // OWASP: the legacy auditor introduced its own bugs; the CSP is the real
    // defense, so the value must be exactly "0", never "1; mode=block".
    const value = staticSecurityHeaders()["X-XSS-Protection"];
    expect(value).toBe("0");
    expect(value).not.toContain("1");
  });

  it("sends HSTS at full preload strength by default (two years, includeSubDomains, preload)", () => {
    expect(HSTS_MAX_AGE_SECONDS).toBe(63_072_000);
    expect(staticSecurityHeaders()["Strict-Transport-Security"]).toBe(
      "max-age=63072000; includeSubDomains; preload",
    );
  });

  it("advertises preload for any max-age at or above the one-year preload floor", () => {
    expect(HSTS_PRELOAD_MIN_MAX_AGE_SECONDS).toBe(31_536_000);
    expect(
      staticSecurityHeaders({ hstsMaxAgeSeconds: HSTS_PRELOAD_MIN_MAX_AGE_SECONDS })[
        "Strict-Transport-Security"
      ],
    ).toBe("max-age=31536000; includeSubDomains; preload");
  });

  it("does NOT advertise preload for a max-age below the preload floor (a deliberate rollback)", () => {
    // Below one year the header must not claim preload eligibility it cannot meet.
    expect(
      staticSecurityHeaders({ hstsMaxAgeSeconds: 86_400 })[
        "Strict-Transport-Security"
      ],
    ).toBe("max-age=86400; includeSubDomains");
    expect(
      staticSecurityHeaders({
        hstsMaxAgeSeconds: HSTS_PRELOAD_MIN_MAX_AGE_SECONDS - 1,
      })["Strict-Transport-Security"],
    ).not.toContain("preload");
  });
});
