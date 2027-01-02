import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Discrimination test for the ADR well-formedness gate: PASS a complete MADR ADR,
// FAIL closed on a missing Status / Context / Consequences, a one-option MADR, an
// unfilled placeholder in prose, and a bad filename; usage and zero-scan fail with
// exit 2. A no-op'd gate turns every FAIL case green, so those assertions go red.

const GATE = join(process.cwd(), "scripts", "check-adr.mjs");

function run(...args: string[]): number {
  try {
    execFileSync("node", [GATE, ...args], { encoding: "utf8", stdio: "pipe" });
    return 0;
  } catch (e) {
    return (e as { status?: number }).status ?? 1;
  }
}

const GOOD = `# 0099 - A sample decision

- Status: Accepted
- Date: 2026-12-31
- Deciders: someone

## Context and problem statement

This context paragraph is comfortably longer than the forty non-space characters the gate requires.

## Considered options

1. The option we chose, for stated reasons.
2. The option we rejected, for stated reasons.

## Decision outcome

Chosen: option 1.

## Consequences

Some real consequences, including the costs we accept.
`;

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "adr-gate-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function write(name: string, body: string): string {
  const p = join(dir, name);
  writeFileSync(p, body);
  return p;
}

describe("check-adr gate", () => {
  it("passes a complete MADR ADR (exit 0)", () => {
    expect(run(write("0099-a-sample-decision.md", GOOD))).toBe(0);
  });

  it("FAILS a missing Status (exit 1)", () => {
    expect(run(write("0099-no-status.md", GOOD.replace("- Status: Accepted\n", "")))).toBe(1);
  });

  it("FAILS a missing Context section (exit 1)", () => {
    expect(run(write("0099-no-context.md", GOOD.replace(/## Context and problem statement[\s\S]*?\n## Considered/, "## Considered")))).toBe(1);
  });

  it("FAILS a missing Consequences section (exit 1)", () => {
    expect(run(write("0099-no-conseq.md", GOOD.replace(/## Consequences[\s\S]*$/, "")))).toBe(1);
  });

  it("FAILS a MADR ADR with fewer than two options (exit 1)", () => {
    expect(run(write("0099-one-option.md", GOOD.replace("2. The option we rejected, for stated reasons.\n", "")))).toBe(1);
  });

  it("FAILS an unfilled placeholder in prose (exit 1)", () => {
    expect(run(write("0099-placeholder.md", GOOD.replace("Chosen: option 1.", "Chosen: {decision}.")))).toBe(1);
  });

  it("does NOT flag a placeholder inside a fenced code block (exit 0)", () => {
    const withCode = GOOD.replace("Chosen: option 1.", "Chosen: option 1.\n\n\u0060\u0060\u0060\nconst x = { y: 1 };\n\u0060\u0060\u0060");
    expect(run(write("0099-code-ok.md", withCode))).toBe(0);
  });

  it("FAILS a bad filename (exit 1)", () => {
    expect(run(write("not-an-adr.md", GOOD))).toBe(1);
  });

  it("FAILS CLOSED on no arguments (exit 2)", () => {
    expect(run()).toBe(2);
  });

  it("FAILS CLOSED on a directory with zero ADR files (exit 2)", () => {
    const empty = join(dir, "empty");
    mkdirSync(empty);
    expect(run(empty)).toBe(2);
  });

  it("passes a directory of good ADRs (exit 0)", () => {
    write("0099-a-sample-decision.md", GOOD);
    write("0100-another-decision.md", GOOD.replace("0099", "0100"));
    expect(run(dir)).toBe(0);
  });

  it("FAILS two ADRs that share a number (exit 1)", () => {
    // Each file is well-formed on its own; only the shared number is wrong.
    write("0099-a-sample-decision.md", GOOD);
    write("0099-a-clashing-decision.md", GOOD);
    expect(run(dir)).toBe(1);
  });

  it("treats 0099 and 099 as the same number (exit 1)", () => {
    // Compared by numeric value, so a short prefix still collides.
    write("0099-a-sample-decision.md", GOOD);
    write("099-short-prefix.md", GOOD);
    expect(run(dir)).toBe(1);
  });
});
