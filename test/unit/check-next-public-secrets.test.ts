import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Discrimination test for the NEXT_PUBLIC secret-leak gate (howtoharden 6.4;
// repo ADR-0034). The gate scans src/ and committed .env* files under its working
// directory, so each case runs the REAL gate as a subprocess with cwd set to a
// fixture root. It must PASS safe publishable names, FAIL a secret-shaped
// NEXT_PUBLIC_ name (in source and in .env), NOT false-flag a server-only secret
// (no NEXT_PUBLIC_ prefix), and FAIL CLOSED when there is nothing to scan. A
// no-op'd gate turns every FAIL case green, so the mutation gate catches it.

const GATE = join(process.cwd(), "scripts", "check-next-public-secrets.mjs");

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "next-public-"));
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function withSrc(body: string): void {
  mkdirSync(join(root, "src"), { recursive: true });
  writeFileSync(join(root, "src", "config.ts"), body);
}

function run(): number {
  try {
    execFileSync("node", [GATE], { encoding: "utf8", stdio: "pipe", cwd: root });
    return 0;
  } catch (e) {
    return (e as { status?: number }).status ?? 1;
  }
}

describe("check-next-public-secrets gate (howtoharden 6.4, ADR-0034)", () => {
  it("passes the real app's safe publishable names (exit 0)", () => {
    withSrc(
      `const url = process.env.NEXT_PUBLIC_SUPABASE_URL;\n` +
        `const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;\n`,
    );
    expect(run()).toBe(0);
  });

  it("FAILS a secret-shaped NEXT_PUBLIC_ name in source (exit 1)", () => {
    withSrc(`const k = process.env.NEXT_PUBLIC_STRIPE_SECRET_KEY;\n`);
    expect(run()).toBe(1);
  });

  it("FAILS NEXT_PUBLIC_ + API_KEY / SERVICE_ROLE / DATABASE_URL (exit 1)", () => {
    for (const name of [
      "NEXT_PUBLIC_OPENAI_API_KEY",
      "NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY",
      "NEXT_PUBLIC_DATABASE_URL",
    ]) {
      withSrc(`const v = process.env.${name};\n`);
      expect(run(), name).toBe(1);
    }
  });

  it("FAILS a MIXED-CASE secret-shaped name Next.js still inlines (exit 1)", () => {
    // Next.js inlines NEXT_PUBLIC_ vars regardless of the suffix case, so the gate
    // must not be fooled by NEXT_PUBLIC_Stripe_SECRET_KEY (regression: the suffix
    // was once matched uppercase-only). Flagged by Vercel agent review on PR #23.
    withSrc(`const k = process.env.NEXT_PUBLIC_Stripe_SECRET_KEY;\n`);
    expect(run()).toBe(1);
  });

  it("FAILS a secret-shaped name in a committed .env example (exit 1)", () => {
    withSrc(`export const ok = true;\n`);
    writeFileSync(join(root, ".env.example"), `NEXT_PUBLIC_JWT_SECRET=changeme\n`);
    expect(run()).toBe(1);
  });

  it("does NOT flag a server-only secret (no NEXT_PUBLIC_ prefix) (exit 0)", () => {
    withSrc(
      `const s = process.env.STRIPE_SECRET_KEY;\n` +
        `const j = process.env.JWT_SECRET;\n`,
    );
    expect(run()).toBe(0);
  });

  it("FAILS CLOSED when there is nothing to scan (exit 2)", () => {
    // no src/ tree and no .env* files
    expect(run()).toBe(2);
  });
});
