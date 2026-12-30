import { describe, it, expect } from "vitest";
import { safeRedirectPath } from "@/domain/auth/redirect";

describe("safeRedirectPath", () => {
  it("keeps a local absolute path (with query and fragment)", () => {
    expect(safeRedirectPath("/leads?sort=new#top")).toBe("/leads?sort=new#top");
  });

  it("returns the default fallback for a null destination", () => {
    expect(safeRedirectPath(null)).toBe("/");
  });

  it("honours a custom fallback", () => {
    expect(safeRedirectPath(null, "/home")).toBe("/home");
  });

  it.each([
    ["a relative path", "leads"],
    ["an absolute http url", "https://evil.example/leads"],
    ["a javascript scheme", "javascript:alert(1)"],
    ["a protocol-relative url", "//evil.example"],
    ["a backslash trick", "/\\evil.example"],
    ["an embedded backslash", "/a\\b"],
    ["a CR/LF header-splitting attempt", "/leads\r\nSet-Cookie: x=1"],
    ["a Unicode line separator", "/leads\u2028evil"],
  ])("rejects %s and falls back to the root", (_label, candidate) => {
    expect(safeRedirectPath(candidate)).toBe("/");
  });
});
