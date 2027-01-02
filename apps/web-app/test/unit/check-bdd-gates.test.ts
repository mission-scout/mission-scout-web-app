import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Discrimination tests for the four BDD gates (verifiable-quality-gates). Each
// gate is spawned as the REAL script against a temp fixture whose `features/`
// tree the test controls; the import of scripts/lib/bdd.mjs resolves relative to
// the script, while the gate reads features/ relative to cwd (the fixture). Each
// gate must pass a clean fixture, FAIL a planted violation, and FAIL CLOSED when
// there is nothing to check — so a no-op'd gate would turn these red.

const SCRIPTS = join(process.cwd(), "scripts");

function run(script: string, cwd: string): { code: number; out: string } {
  try {
    const out = execFileSync("node", [join(SCRIPTS, script)], { cwd, encoding: "utf8" });
    return { code: 0, out };
  } catch (e) {
    const err = e as { status?: number; stdout?: string; stderr?: string };
    return { code: err.status ?? 1, out: `${err.stdout ?? ""}${err.stderr ?? ""}` };
  }
}

function runArgs(script: string, args: string[], cwd: string): { code: number; out: string } {
  try {
    const out = execFileSync("node", [join(SCRIPTS, script), ...args], { cwd, encoding: "utf8" });
    return { code: 0, out };
  } catch (e) {
    const err = e as { status?: number; stdout?: string; stderr?: string };
    return { code: err.status ?? 1, out: `${err.stdout ?? ""}${err.stderr ?? ""}` };
  }
}

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "bdd-gate-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function write(rel: string, contents: string) {
  const full = join(dir, rel);
  mkdirSync(join(full, ".."), { recursive: true });
  writeFileSync(full, contents);
}

const VALID_FEATURE = `@quality:reliability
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

/** A fixture that passes every gate: valid feature, generated index, a log entry. */
function scaffoldPassing() {
  write("features/sample/sample.feature", VALID_FEATURE);
  const gen = run("gen-bdd-index.mjs", dir); // writes index.json + INDEX.md
  expect(gen.code).toBe(0);
  write("features/bdd-coverage-log/20260101T000000Z-seed.md", "---\nevent: added\n---\nseed\n");
}

describe("check-gherkin-valid", () => {
  it("passes a valid feature", () => {
    write("features/sample/sample.feature", VALID_FEATURE);
    expect(run("check-gherkin-valid.mjs", dir).code).toBe(0);
  });
  it("FAILS on malformed Gherkin", () => {
    write("features/bad/bad.feature", "this is not gherkin at all\nGiven nothing\n");
    expect(run("check-gherkin-valid.mjs", dir).code).toBe(1);
  });
  it("FAILS CLOSED when there are no feature files", () => {
    expect(run("check-gherkin-valid.mjs", dir).code).toBe(2);
  });
});

describe("check-bdd-tags", () => {
  it("passes fully tagged scenarios", () => {
    write("features/sample/sample.feature", VALID_FEATURE);
    expect(run("check-bdd-tags.mjs", dir).code).toBe(0);
  });
  it("FAILS a scenario missing @severity", () => {
    write(
      "features/sample/sample.feature",
      `Feature: S
  @audience:internal @usecase:s @category:happy @quality:reliability
  Scenario: untagged severity
    Given a
    When b
    Then c
`,
    );
    expect(run("check-bdd-tags.mjs", dir).code).toBe(1);
  });
  it("FAILS an @audience outside the vocabulary", () => {
    write(
      "features/sample/sample.feature",
      `Feature: S
  @audience:martians @usecase:s @category:happy @quality:reliability @severity:low
  Scenario: bad audience
    Given a
    When b
    Then c
`,
    );
    expect(run("check-bdd-tags.mjs", dir).code).toBe(1);
  });
  it("FAILS CLOSED when there are no feature files", () => {
    expect(run("check-bdd-tags.mjs", dir).code).toBe(2);
  });
});

describe("gen-bdd-index --check", () => {
  it("passes right after generating", () => {
    write("features/sample/sample.feature", VALID_FEATURE);
    expect(run("gen-bdd-index.mjs", dir).code).toBe(0);
    expect(runArgs("gen-bdd-index.mjs", ["--check"], dir).code).toBe(0);
  });
  it("FAILS when the feature changed but the index was not regenerated", () => {
    write("features/sample/sample.feature", VALID_FEATURE);
    expect(run("gen-bdd-index.mjs", dir).code).toBe(0);
    // mutate the feature so the committed index is now stale
    write("features/sample/sample.feature", VALID_FEATURE.replace("happy one", "renamed one"));
    expect(runArgs("gen-bdd-index.mjs", ["--check"], dir).code).toBe(1);
  });
});

describe("check-bdd-coverage", () => {
  it("passes a complete fixture", () => {
    scaffoldPassing();
    const r = run("check-bdd-coverage.mjs", dir);
    expect(r.code).toBe(0);
  });
  it("FAILS a feature with only a happy path", () => {
    write(
      "features/sample/sample.feature",
      `Feature: S
  @audience:internal @usecase:s @category:happy @quality:reliability @severity:high
  Scenario: only happy
    Given a
    When b
    Then c
`,
    );
    run("gen-bdd-index.mjs", dir);
    write("features/bdd-coverage-log/20260101T000000Z-seed.md", "seed\n");
    expect(run("check-bdd-coverage.mjs", dir).code).toBe(1);
  });
  it("FAILS when the coverage log is missing", () => {
    write("features/sample/sample.feature", VALID_FEATURE);
    run("gen-bdd-index.mjs", dir);
    // no bdd-coverage-log/ directory
    expect(run("check-bdd-coverage.mjs", dir).code).toBe(1);
  });
  it("FAILS when the datastore is stale", () => {
    scaffoldPassing();
    // change the feature so the committed index drifts
    write("features/sample/sample.feature", VALID_FEATURE.replace("sad one", "grumpy one"));
    expect(run("check-bdd-coverage.mjs", dir).code).toBe(1);
  });
  it("FAILS CLOSED when there are no feature files", () => {
    expect(run("check-bdd-coverage.mjs", dir).code).toBe(2);
  });
});
