import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Discrimination test for the test-shape gate: it must pass a healthy pyramid,
// FAIL an inverted one, and FAIL CLOSED on a missing report. A no-op'd gate
// would turn the inverted and fail-closed cases green, so these go red.

const GATE = join(process.cwd(), "scripts", "check-test-shape.mjs");

const CONFIG = JSON.stringify({
  layers: {
    unit: { match: ["test/unit/"], floorPct: 50 },
    integration: { match: ["test/integration/"], capPct: 40 },
    e2e: { match: ["test/e2e/"], capPct: 25 },
  },
  maxUnclassifiedPct: 0,
});

function runShape(reportPath: string, configPath: string): number {
  try {
    execFileSync("node", [GATE, "--report", reportPath, "--config", configPath], {
      encoding: "utf8",
    });
    return 0;
  } catch (e) {
    return (e as { status?: number }).status ?? 1;
  }
}

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "shape-gate-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function writeConfig(): string {
  const p = join(dir, "test-shape.json");
  writeFileSync(p, CONFIG);
  return p;
}
function writeReport(xml: string): string {
  const p = join(dir, "junit.xml");
  writeFileSync(p, xml);
  return p;
}

describe("check-test-shape gate", () => {
  it("passes a healthy pyramid (unit-heavy)", () => {
    const xml = `<testsuites>
      <testsuite name="test/unit/a.test.ts"><testcase name="t1"/><testcase name="t2"/><testcase name="t3"/></testsuite>
      <testsuite name="test/e2e/x.test.ts"><testcase name="e1"/></testsuite>
    </testsuites>`;
    expect(runShape(writeReport(xml), writeConfig())).toBe(0);
  });

  it("FAILS an inverted pyramid (e2e-heavy, unit below floor)", () => {
    const xml = `<testsuites>
      <testsuite name="test/e2e/x.test.ts"><testcase name="e1"/><testcase name="e2"/><testcase name="e3"/></testsuite>
      <testsuite name="test/unit/a.test.ts"><testcase name="t1"/></testsuite>
    </testsuites>`;
    expect(runShape(writeReport(xml), writeConfig())).toBe(1);
  });

  it("FAILS CLOSED when the report is missing", () => {
    expect(runShape(join(dir, "nope.xml"), writeConfig())).toBe(2);
  });

  it("FAILS CLOSED when the report has zero testcases", () => {
    expect(runShape(writeReport("<testsuites></testsuites>"), writeConfig())).toBe(2);
  });
});
