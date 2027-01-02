import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Discrimination test for the CSP dynamic-page gate (ADR-0014 enforcement). The
// gate scans src/app under its working directory, so each case runs the REAL gate
// as a subprocess with cwd set to a fixture root. It must PASS a page that opts
// into per-request rendering, FAIL a page that forgets the marker, NOT be satisfied
// by a comment, and FAIL CLOSED on a missing or empty app tree. A no-op'd gate
// turns every FAIL case green, so the mutation gate catches it.

const GATE = join(process.cwd(), "scripts", "check-csp-dynamic-pages.mjs");

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "csp-pages-"));
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function writePage(route: string, body: string): void {
  const dir = join(root, "src", "app", route);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "page.tsx"), body);
}

function run(): number {
  try {
    execFileSync("node", [GATE], { encoding: "utf8", stdio: "pipe", cwd: root });
    return 0;
  } catch (e) {
    return (e as { status?: number }).status ?? 1;
  }
}

describe("check-csp-dynamic-pages gate (ADR-0014)", () => {
  it("passes a page that opts into per-request rendering (exit 0)", () => {
    writePage(
      ".",
      `export const instant = false;\nexport default async function P() { return null; }\n`,
    );
    expect(run()).toBe(0);
  });

  it("FAILS a page missing the blocking-route marker (exit 1)", () => {
    writePage(".", `export default function P() { return null; }\n`);
    expect(run()).toBe(1);
  });

  it("is NOT satisfied by a comment mentioning the marker (exit 1)", () => {
    writePage(
      "x",
      `// TODO export const instant = false\nexport default function P() { return null; }\n`,
    );
    expect(run()).toBe(1);
  });

  it("FAILS when any one of several pages forgets the marker (exit 1)", () => {
    writePage("a", `export const instant = false;\nexport default function P(){return null;}\n`);
    writePage("b", `export default function P(){return null;}\n`);
    expect(run()).toBe(1);
  });

  it("FAILS CLOSED when there is no src/app tree (exit 2)", () => {
    expect(run()).toBe(2);
  });

  it("FAILS CLOSED on an app tree with no pages (exit 2)", () => {
    mkdirSync(join(root, "src", "app"), { recursive: true });
    expect(run()).toBe(2);
  });
});
