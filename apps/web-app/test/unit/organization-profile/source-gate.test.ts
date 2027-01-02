import { describe, it, expect } from "vitest";
import { isOk, isErr } from "@/domain/result";
import {
  evaluateSource,
  EMPTY_SOURCE_GATE_CONFIG,
  type SourceGateConfig,
} from "@/domain/organization-profile/source-gate";

describe("evaluateSource — allowed", () => {
  it("accepts a normal public https URL and returns it trimmed", () => {
    const result = evaluateSource("  https://riverbendarts.org/about  ");
    expect(isOk(result)).toBe(true);
    if (isOk(result)) expect(result.value).toBe("https://riverbendarts.org/about");
  });

  it("accepts a public http URL", () => {
    expect(isOk(evaluateSource("http://example.org"))).toBe(true);
  });

  it("accepts a public host with a port", () => {
    expect(isOk(evaluateSource("https://example.org:8443/programs"))).toBe(true);
  });

  it("accepts a public IPv4 address", () => {
    expect(isOk(evaluateSource("http://8.8.8.8/"))).toBe(true);
  });

  it("accepts a public IPv6 address", () => {
    expect(isOk(evaluateSource("http://[2001:db8::1]/"))).toBe(true);
  });
});

describe("evaluateSource — malformed and scheme", () => {
  it("refuses an unparseable string as malformed", () => {
    const result = evaluateSource("not a url");
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error).toBe("malformed");
  });

  it("refuses a relative URL as malformed", () => {
    expect(isErr(evaluateSource("/about"))).toBe(true);
  });

  it("refuses a javascript: URL as not-http", () => {
    const result = evaluateSource("javascript:alert(1)");
    expect(isErr(result) && result.error).toBe("not-http");
  });

  it("refuses file: and ftp: URLs as not-http", () => {
    expect(isErr(evaluateSource("file:///etc/passwd")) && true).toBe(true);
    const ftp = evaluateSource("ftp://example.org/x");
    expect(isErr(ftp) && ftp.error).toBe("not-http");
  });
});

describe("evaluateSource — SSRF: private and internal hosts", () => {
  const cases: readonly string[] = [
    "http://localhost/",
    "http://localhost:3000/admin-ish-ok", // localhost is blocked regardless of path
    "http://127.0.0.1/",
    "http://127.255.255.254/",
    "http://0.0.0.0/",
    "http://10.0.0.5/",
    "http://172.16.0.1/",
    "http://172.31.255.255/",
    "http://192.168.1.1/",
    "http://169.254.169.254/latest/meta-data/", // cloud metadata
    "http://100.64.0.1/", // carrier-grade NAT
    "http://[::1]/", // IPv6 loopback (bracketed)
    "http://[fc00::1]/", // IPv6 unique-local (fc)
    "http://[fd00::1]/", // IPv6 unique-local (fd)
    "http://[fe80::1]/", // IPv6 link-local (fe8)
    "http://[fe90::1]/", // IPv6 link-local (fe9)
    "http://[fea0::1]/", // IPv6 link-local (fea)
    "http://[feb0::1]/", // IPv6 link-local (feb)
    "http://[::ffff:169.254.169.254]/", // IPv4-mapped IPv6 -> cloud metadata (F1)
    "http://[::ffff:127.0.0.1]/", // IPv4-mapped IPv6 -> loopback (F1)
    "http://[::ffff:a9fe:a9fe]/", // IPv4-mapped IPv6, hex tail -> metadata (F1)
    "http://[::]/", // IPv6 unspecified "this host" (F1)
    "http://localhost./", // trailing-dot FQDN of localhost (F1)
    "http://intranet./", // trailing-dot bare internal name (F1)
    "http://intranet/", // bare hostname, no dot
    "http://metadata.google.internal/",
  ];
  for (const url of cases) {
    it(`refuses ${url} as private-or-internal`, () => {
      const result = evaluateSource(url);
      expect(isErr(result)).toBe(true);
      if (isErr(result)) expect(result.error).toBe("private-or-internal");
    });
  }

  it("still allows a public host in the 172 range outside the private block", () => {
    // 172.15.x and 172.32.x are public, not part of 172.16.0.0/12.
    expect(isOk(evaluateSource("http://172.15.0.1/"))).toBe(true);
    expect(isOk(evaluateSource("http://172.32.0.1/"))).toBe(true);
  });

  it("treats a 4-part non-numeric dotted host as a public hostname", () => {
    // "a.b.c.d" is not an IPv4 literal; it has dots so it is a public hostname.
    expect(isOk(evaluateSource("http://a.b.c.d/"))).toBe(true);
  });
});

describe("evaluateSource — banned list", () => {
  it("refuses a host on the configured banned list (case-insensitive)", () => {
    const config: SourceGateConfig = {
      bannedHosts: new Set(["paywall.example"]),
    };
    const result = evaluateSource("https://PayWall.Example/article", config);
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error).toBe("banned");
  });

  it("refuses a banned host given with a trailing dot (FQDN form cannot bypass the list)", () => {
    // "paywall.example." is the fully-qualified form of "paywall.example"; without
    // normalizing the trailing dot the denylist lookup would miss it. Red before the
    // normalizeHost fix, green after.
    const config: SourceGateConfig = { bannedHosts: new Set(["paywall.example"]) };
    const result = evaluateSource("https://paywall.example./article", config);
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error).toBe("banned");
  });

  it("allows a host not on the banned list", () => {
    const config: SourceGateConfig = { bannedHosts: new Set(["paywall.example"]) };
    expect(isOk(evaluateSource("https://open.example/x", config))).toBe(true);
  });

  it("uses an empty banned list by default", () => {
    expect(EMPTY_SOURCE_GATE_CONFIG.bannedHosts.size).toBe(0);
  });
});

describe("evaluateSource — login-gated paths", () => {
  const gated: readonly string[] = [
    "https://example.org/login",
    "https://example.org/signin",
    "https://example.org/sign-in",
    "https://example.org/account/settings",
    "https://example.org/wp-admin/",
    "https://example.org/admin",
    "https://example.org/dashboard",
    "https://example.org/oauth/authorize",
  ];
  for (const url of gated) {
    it(`refuses ${url} as login-gated`, () => {
      const result = evaluateSource(url);
      expect(isErr(result)).toBe(true);
      if (isErr(result)) expect(result.error).toBe("login-gated");
    });
  }

  it("allows a normal content path that merely contains a safe word", () => {
    // "logindustries" is not a path segment equal to "login".
    expect(isOk(evaluateSource("https://example.org/logindustries"))).toBe(true);
  });
});
