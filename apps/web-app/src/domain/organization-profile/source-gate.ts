// Domain layer: pure, framework-free (enforced by scripts/check-architecture.mjs).
//
// The source gate: the single rule that decides whether a user-supplied URL is an
// acceptable source to read when building the organization profile (UC78 adverse
// scenario "a login-gated or banned URL is refused by the source gate"; requirements
// ADR-0029 source gate, ADR-0014 cheapest source first).
//
// This is a SECURITY boundary, not a convenience. The profile build fetches URLs that a
// member types, which is a classic Server-Side Request Forgery (SSRF) sink: without a
// gate, a member (or an attacker who tricked one) could aim the server's fetcher at
// localhost, a private/internal address, or a cloud metadata endpoint and read data the
// member can never reach themselves. The gate therefore decides allow/deny on the URL
// STRING BEFORE any fetch happens (OWASP SSRF Prevention: validate and allowlist the
// scheme and host, block private ranges, do this on the parsed URL). The actual fetch
// lives behind the ExtractionPort adapter, which must only ever receive a URL this gate
// returned as allowed.
//
// Honest limit (adequacy): a string-level gate cannot by itself stop DNS rebinding or a
// public hostname that resolves to a private IP; the fetching adapter must ALSO pin the
// resolved IP and re-check it at connect time. That runtime check is the adapter's
// responsibility (recorded in repo ADR-0033); this pure gate is the first, testable
// layer, not the whole defense.

import { ok, err, type Result } from "@/domain/result";

/** Why a URL was refused as a source. */
export type SourceGateRejection =
  | "malformed" // not a parseable absolute URL
  | "not-http" // scheme other than http/https (e.g. file:, javascript:, ftp:)
  | "private-or-internal" // loopback, private range, link-local, or metadata host (SSRF)
  | "login-gated" // a page behind a login, which the fetcher cannot read as the public would
  | "banned"; // host on the configured banned list

/** An absolute http(s) URL the gate has cleared for fetching. Branded. */
export type AllowedSourceUrl = string & {
  readonly __brand: "AllowedSourceUrl";
};

/** Configuration for the gate: the banned hosts the platform maintains. */
export interface SourceGateConfig {
  /** Exact hostnames (lowercased) that are never fetched, e.g. known paywalls. */
  readonly bannedHosts: ReadonlySet<string>;
}

/** The default, empty banned list; the platform supplies the real one. */
export const EMPTY_SOURCE_GATE_CONFIG: SourceGateConfig = {
  bannedHosts: new Set<string>(),
};

// Path fragments that indicate a login/authenticated area. A public fetcher would get a
// login wall, not the content, so these are refused early with a clear reason. This is a
// heuristic (it cannot catch every gated page), paired with the adapter noticing a
// login redirect at fetch time; see the adequacy limit above.
const LOGIN_GATED_SEGMENTS: readonly string[] = [
  "login",
  "signin",
  "sign-in",
  "log-in",
  "account",
  "auth",
  "oauth",
  "session",
  "wp-admin",
  "admin",
  "dashboard",
  "myaccount",
];

/** Cloud metadata and loopback hostnames that must never be fetched. */
const BLOCKED_HOSTNAMES: ReadonlySet<string> = new Set([
  "localhost",
  "ip6-localhost",
  "ip6-loopback",
  "metadata.google.internal",
]);

/** Parse a dotted IPv4 address into its four octets, or null if it is not one. */
function parseIpv4(hostname: string): readonly number[] | null {
  const parts = hostname.split(".");
  if (parts.length !== 4) return null;
  const octets: number[] = [];
  for (const part of parts) {
    // A non-numeric part means this is a hostname, not an IPv4 literal. (A 4-part
    // all-numeric host with an octet over 255 is rejected by the URL parser before it
    // reaches here, so url.hostname never yields an out-of-range octet.)
    if (!/^\d{1,3}$/.test(part)) return null;
    octets.push(Number(part));
  }
  return octets;
}

/** Whether an IPv4 address is loopback, private, link-local, or otherwise internal. */
function isPrivateIpv4(octets: readonly number[]): boolean {
  const [a, b] = octets;
  if (a === 0) return true; // 0.0.0.0/8 "this host"
  if (a === 10) return true; // 10.0.0.0/8 private
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local (incl. 169.254.169.254 metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 private
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 private
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 carrier-grade NAT
  return false;
}

/**
 * The IPv4 address embedded in an IPv4-mapped IPv6 literal ("::ffff:a.b.c.d"), or null.
 * URL.hostname always compresses the tail to two hex groups (e.g. "::ffff:7f00:1"), so
 * that is the form parsed here. This closes the mapped-address SSRF bypass where
 * "::ffff:169.254.169.254" would otherwise reach cloud metadata.
 */
function embeddedIpv4(addr: string): readonly number[] | null {
  const mapped = addr.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (!mapped) return null;
  const high = parseInt(mapped[1], 16);
  const low = parseInt(mapped[2], 16);
  return [(high >> 8) & 0xff, high & 0xff, (low >> 8) & 0xff, low & 0xff];
}

/** Whether an IPv6 address (no brackets) is loopback, unspecified, unique-local, link-local, or an embedded internal IPv4. */
function isPrivateIpv6(addr: string): boolean {
  if (addr === "::") return true; // unspecified "this host" (URL normalizes ::0 to ::)
  if (addr === "::1") return true; // loopback
  if (addr.startsWith("fc") || addr.startsWith("fd")) return true; // fc00::/7 unique local
  // fe80::/10 link-local (fe8_, fe9_, fea_, feb_).
  if (
    addr.startsWith("fe8") ||
    addr.startsWith("fe9") ||
    addr.startsWith("fea") ||
    addr.startsWith("feb")
  ) {
    return true;
  }
  // IPv4-mapped / IPv4-compatible forms (e.g. "::ffff:169.254.169.254") carry an IPv4
  // target; block it if that target is internal.
  const embedded = embeddedIpv4(addr);
  if (embedded) return isPrivateIpv4(embedded);
  return false;
}

/**
 * Canonical hostname for comparison: lowercased with a single trailing dot removed.
 * A trailing dot is a fully-qualified form of the same host ("localhost." == "localhost",
 * "evil.com." == "evil.com"), so every host check — the internal/private test AND the
 * configured banned list — must normalize identically, or a trailing-dot host slips past
 * one of them.
 */
function normalizeHost(hostname: string): string {
  return hostname.toLowerCase().replace(/\.$/, "");
}

/** Whether a hostname is an internal/loopback/private target that must not be fetched. */
function isPrivateOrInternalHost(hostname: string): boolean {
  const host = normalizeHost(hostname);
  if (BLOCKED_HOSTNAMES.has(host)) return true;
  // IPv6 literals arrive bracketed from URL.hostname, e.g. "[::1]", "[fc00::1]".
  if (host.startsWith("[")) {
    return isPrivateIpv6(host.slice(1, -1));
  }
  const ipv4 = parseIpv4(host);
  if (ipv4) return isPrivateIpv4(ipv4);
  // A bare name with no dot is an internal host (e.g. "intranet"); a dotted public
  // hostname (and a public IP) is allowed.
  return !host.includes(".");
}

/** Whether any path segment looks like a login/authenticated area. */
function isLoginGatedPath(pathname: string): boolean {
  const segments = pathname.toLowerCase().split("/").filter(Boolean);
  return segments.some((segment) => LOGIN_GATED_SEGMENTS.includes(segment));
}

/**
 * Decide whether a raw, member-supplied URL may be fetched as a profile source.
 * Pure: parses and inspects the URL string, performs no I/O, never throws. A URL is
 * allowed only if it is an absolute http(s) URL, to a public host (not loopback,
 * private, link-local, or a metadata endpoint), not on the banned list, and not an
 * obvious login-gated path. Returns the branded allowed URL, or the reason it was
 * refused. The refusal is deny-by-default: any shape that does not clearly pass is
 * refused.
 */
export function evaluateSource(
  raw: string,
  config: SourceGateConfig = EMPTY_SOURCE_GATE_CONFIG,
): Result<AllowedSourceUrl, SourceGateRejection> {
  const trimmed = raw.trim();
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return err("malformed");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return err("not-http");
  }
  if (isPrivateOrInternalHost(url.hostname)) {
    return err("private-or-internal");
  }
  if (config.bannedHosts.has(normalizeHost(url.hostname))) {
    return err("banned");
  }
  if (isLoginGatedPath(url.pathname)) {
    return err("login-gated");
  }
  return ok(trimmed as AllowedSourceUrl);
}
