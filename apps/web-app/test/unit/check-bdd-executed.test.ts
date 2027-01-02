import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Discrimination test for the BDD execution gate: it must pass when the report
// shows every datastore scenario passed, FAIL when one is missing or failed, and
// FAIL CLOSED on a missing/empty report. A no-op'd gate turns these green.

const GATE = join(process.cwd(), "scripts", "check-bdd-executed.mjs");

const FEATURE = `@quality:reliability
Feature: Sample
  @audience:internal @usecase:sample @category:happy @quality:reliability @severity:high
  Scenario: happy one
    Given a thing
    When it happens
    Then it is ok

  @audience:internal @usecase:sample @category:error @quality:reliability @severity:high
  Scenario: sad one
    Given a thing
    When it breaks
    Then it is not ok
`;

function run(reportPath: string, cwd: string): number {
  try {
    execFileSync("node", [GATE, "--report", reportPath], { cwd, encoding: "utf8" });
    return 0;
  } catch (e) {
    return (e as { status?: number }).status ?? 1;
  }
}

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "bdd-exec-"));
  mkdirSync(join(dir, "features", "sample"), { recursive: true });
  writeFileSync(join(dir, "features", "sample", "sample.feature"), FEATURE);
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function writeReport(obj: unknown): string {
  const p = join(dir, "cucumber.json");
  writeFileSync(p, JSON.stringify(obj));
  return p;
}

const passedStep = { result: { status: "passed" } };

describe("check-bdd-executed gate", () => {
  it("passes when every datastore scenario ran and passed", () => {
    const report = [
      {
        elements: [
          { type: "scenario", name: "happy one", steps: [passedStep, passedStep, passedStep] },
          { type: "scenario", name: "sad one", steps: [passedStep, passedStep, passedStep] },
        ],
      },
    ];
    expect(run(writeReport(report), dir)).toBe(0);
  });

  it("FAILS when a covered scenario was not executed", () => {
    const report = [
      { elements: [{ type: "scenario", name: "happy one", steps: [passedStep] }] },
    ];
    expect(run(writeReport(report), dir)).toBe(1);
  });

  it("FAILS when an executed scenario did not pass", () => {
    const report = [
      {
        elements: [
          { type: "scenario", name: "happy one", steps: [passedStep] },
          { type: "scenario", name: "sad one", steps: [{ result: { status: "failed" } }] },
        ],
      },
    ];
    expect(run(writeReport(report), dir)).toBe(1);
  });

  it("FAILS CLOSED when the report is missing", () => {
    expect(run(join(dir, "nope.json"), dir)).toBe(2);
  });

  it("FAILS CLOSED when the report has zero executed scenarios", () => {
    expect(run(writeReport([{ elements: [] }]), dir)).toBe(2);
  });

  it("FAILS CLOSED when two scenarios share a name (ambiguous reconciliation)", () => {
    mkdirSync(join(dir, "features", "other"), { recursive: true });
    writeFileSync(
      join(dir, "features", "other", "other.feature"),
      `@quality:reliability
Feature: Other
  @audience:internal @usecase:other @category:happy @quality:reliability @severity:low
  Scenario: happy one
    Given a
    When b
    Then c
`,
    );
    const report = [
      { elements: [{ type: "scenario", name: "happy one", steps: [passedStep] }] },
    ];
    expect(run(writeReport(report), dir)).toBe(2);
  });
});
