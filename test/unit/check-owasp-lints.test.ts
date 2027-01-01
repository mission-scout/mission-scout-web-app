import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Discrimination test for the OWASP code-lint gate: it must PASS clean source,
// FAIL closed on jwt alg:none and on a cookie set without HttpOnly+Secure+SameSite,
// PASS a correctly-flagged cookie, honor a reasoned ignore, and FAIL CLOSED on a
// zero-file scan (unless --allow-empty). A no-op'd gate turns every FAIL case
// green, so those assertions go red and the discrimination gate catches it.

const GATE = join(process.cwd(), "scripts", "check-owasp-lints.mjs");

function runLints(...args: string[]): number {
  try {
    execFileSync("node", [GATE, ...args], { encoding: "utf8", stdio: "pipe" });
    return 0;
  } catch (e) {
    return (e as { status?: number }).status ?? 1;
  }
}

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "owasp-lints-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function write(name: string, body: string): string {
  const p = join(dir, name);
  writeFileSync(p, body);
  return p;
}

describe("check-owasp-lints gate", () => {
  it("passes clean source (exit 0)", () => {
    const f = write("clean.ts", "export const x = 1;\nexport function add(a: number, b: number) { return a + b; }\n");
    expect(runLints(f)).toBe(0);
  });

  it("FAILS on a JWT alg:none literal (exit 1)", () => {
    const f = write("jwt.ts", 'jwt.verify(token, key, { algorithms: ["none"] });\n');
    expect(runLints(f)).toBe(1);
  });

  it("FAILS on a cookie set without HttpOnly+Secure+SameSite (exit 1)", () => {
    const f = write("cookie.ts", 'res.cookie("session", token, { path: "/" });\n');
    expect(runLints(f)).toBe(1);
  });

  it("passes a cookie set with all three flags (exit 0)", () => {
    const f = write("cookie-ok.ts", 'res.cookie("session", token, { httpOnly: true, secure: true, sameSite: "lax" });\n');
    expect(runLints(f)).toBe(0);
  });

  it("FAILS on a cookieStore.set sink without the three flags (exit 1)", () => {
    const f = write("store.ts", 'cookieStore.set("session", token, { path: "/" });\n');
    expect(runLints(f)).toBe(1);
  });

  it("passes a cookieStore.set sink with all three flags (exit 0)", () => {
    const f = write("store-ok.ts", 'cookieStore.set("session", token, { httpOnly: true, secure: true, sameSite: "lax" });\n');
    expect(runLints(f)).toBe(0);
  });

  it("honors a reasoned owasp-lint:ignore on the finding line (exit 0)", () => {
    const f = write("ignored.ts", 'res.cookie("session", token, { path: "/" }); // owasp-lint:ignore=cookie-insecure flags applied downstream\n');
    expect(runLints(f)).toBe(0);
  });

  it("does NOT suppress when the ignore has no reason (exit 1)", () => {
    const f = write("badignore.ts", 'res.cookie("session", token, { path: "/" }); // owasp-lint:ignore\n');
    expect(runLints(f)).toBe(1);
  });

  it("FAILS CLOSED on a zero-file scan (exit 2)", () => {
    const empty = join(dir, "empty");
    mkdirSync(empty);
    expect(runLints(empty)).toBe(2);
  });

  it("passes a zero-file scan under --allow-empty (exit 0)", () => {
    const empty = join(dir, "empty2");
    mkdirSync(empty);
    expect(runLints("--allow-empty", empty)).toBe(0);
  });
});
