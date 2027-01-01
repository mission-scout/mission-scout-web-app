import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Discrimination test for the Google-only auth gate (ADR-0004 enforcement). The gate
// scans src/ under its working directory, so each case runs the REAL gate as a
// subprocess with cwd set to a fixture root holding its own src/. It must PASS
// Google-only OAuth, FAIL password / OTP / SSO / non-Google-provider drift, NOT
// false-flag a non-call identifier, and FAIL CLOSED on a missing or empty tree. A
// no-op'd gate turns every FAIL case green, so the mutation gate catches it.

const GATE = join(process.cwd(), "scripts", "check-auth-provider.mjs");

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "auth-provider-"));
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function withSrc(body: string): void {
  mkdirSync(join(root, "src", "infrastructure", "auth"), { recursive: true });
  writeFileSync(join(root, "src", "infrastructure", "auth", "gateway.ts"), body);
}

function run(): number {
  try {
    execFileSync("node", [GATE], { encoding: "utf8", stdio: "pipe", cwd: root });
    return 0;
  } catch (e) {
    return (e as { status?: number }).status ?? 1;
  }
}

describe("check-auth-provider gate (Google-only, ADR-0004)", () => {
  it("passes Google OAuth (exit 0)", () => {
    withSrc(`await client.auth.signInWithOAuth({ provider: "google", options: {} });\n`);
    expect(run()).toBe(0);
  });

  it("FAILS on password sign-in (exit 1)", () => {
    withSrc(`await client.auth.signInWithPassword({ email, password });\n`);
    expect(run()).toBe(1);
  });

  it("FAILS on OTP / magic-link sign-in (exit 1)", () => {
    withSrc(`await client.auth.signInWithOtp({ email });\n`);
    expect(run()).toBe(1);
  });

  it("FAILS on password signup (exit 1)", () => {
    withSrc(`await client.auth.signUp({ email, password });\n`);
    expect(run()).toBe(1);
  });

  it("FAILS on a non-Google OAuth provider (exit 1)", () => {
    withSrc(`await client.auth.signInWithOAuth({ provider: "github" });\n`);
    expect(run()).toBe(1);
  });

  it("does NOT false-flag a non-call identifier (exit 0)", () => {
    withSrc(`const signUpLabel = "Sign up with Google";\nexport function handleSignUpClick() {}\n`);
    expect(run()).toBe(0);
  });

  it("does NOT false-flag forbidden tokens inside comments (exit 0)", () => {
    withSrc(
      `// Auth is Google-only: never call .signUp() or .signInWithPassword().\n` +
        `/* and do not set provider: "github" here */\n` +
        `await client.auth.signInWithOAuth({ provider: "google" });\n`,
    );
    expect(run()).toBe(0);
  });

  it("FAILS CLOSED when there is no src tree (exit 2)", () => {
    // no src/ created
    expect(run()).toBe(2);
  });

  it("FAILS CLOSED on an empty src tree (exit 2)", () => {
    mkdirSync(join(root, "src"), { recursive: true });
    expect(run()).toBe(2);
  });
});
