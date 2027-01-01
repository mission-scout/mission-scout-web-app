import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Discrimination test for the security-coverage gate (ADR-0010). The gate reads
// features/ from its working directory, so each case runs the REAL gate as a
// subprocess with cwd set to a fixture root holding its own features/ + code + config.
// It must: PASS when a triggered surface has a matching @security @owasp:<sheet>
// scenario; FAIL when the scenario is absent; PASS when no surface is touched; FAIL
// CLOSED on a missing config, no inputs, a triggered surface with no features at all,
// and a placeholder-reason waiver; and honor a valid, unexpired waiver. A no-op'd gate
// turns every FAIL case green, so those assertions go red and the mutation gate catches it.

const GATE = join(process.cwd(), "scripts", "check-security-coverage.mjs");

const FEATURE_OK = `@security @quality:security
Feature: Test auth

  @audience:user @usecase:auth-session @category:happy @severity:high @owasp:Session_Management
  Scenario: A session is valid
    Given a session
    When it is checked
    Then it is valid
`;

// Same scenario, but carrying a DIFFERENT @owasp sheet — so the session-cookie
// surface's required @owasp:Session_Management is genuinely absent.
const FEATURE_WRONG_SHEET = FEATURE_OK.replace("@owasp:Session_Management", "@owasp:OAuth2");

const CONFIG = JSON.stringify({
  rules: [
    {
      surface: "session-cookie",
      contentMatch: ["httpOnly", "sameSite"],
      requireTags: ["@owasp:Session_Management"],
      sheets: ["Session_Management"],
    },
  ],
});

const CODE_TRIGGERS = `export function setCookie() {\n  return { httpOnly: true, sameSite: "lax" };\n}\n`;
const CODE_CLEAN = `export const x = 1;\nexport function add(a: number, b: number) { return a + b; }\n`;

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "sec-cov-"));
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function scaffold(opts: {
  feature?: string; // feature file body, or omit for no features/ dir
  code: string; // the code file body
  config?: string; // config json, defaults to CONFIG
  waivers?: string; // waivers json, optional
}): { args: string[] } {
  if (opts.feature !== undefined) {
    mkdirSync(join(root, "features", "auth"), { recursive: true });
    writeFileSync(join(root, "features", "auth", "x.feature"), opts.feature);
  }
  mkdirSync(join(root, "code"), { recursive: true });
  writeFileSync(join(root, "code", "session.ts"), opts.code);
  const cfg = join(root, "cfg.json");
  writeFileSync(cfg, opts.config ?? CONFIG);
  const args = ["--config", cfg];
  if (opts.waivers !== undefined) {
    const wf = join(root, "waivers.json");
    writeFileSync(wf, opts.waivers);
    args.push("--waivers", wf);
  }
  args.push(join(root, "code"));
  return { args };
}

function run(args: string[]): number {
  try {
    execFileSync("node", [GATE, ...args], { encoding: "utf8", stdio: "pipe", cwd: root });
    return 0;
  } catch (e) {
    return (e as { status?: number }).status ?? 1;
  }
}

describe("check-security-coverage gate", () => {
  it("passes when a triggered surface has a matching @security @owasp scenario (exit 0)", () => {
    const { args } = scaffold({ feature: FEATURE_OK, code: CODE_TRIGGERS });
    expect(run(args)).toBe(0);
  });

  it("FAILS when a triggered surface has no matching @owasp scenario (exit 1)", () => {
    const { args } = scaffold({ feature: FEATURE_WRONG_SHEET, code: CODE_TRIGGERS });
    expect(run(args)).toBe(1);
  });

  it("passes when the code touches no security surface (exit 0)", () => {
    const { args } = scaffold({ feature: FEATURE_OK, code: CODE_CLEAN });
    expect(run(args)).toBe(0);
  });

  it("FAILS CLOSED when a surface is triggered but there are no feature files (exit 2)", () => {
    const { args } = scaffold({ code: CODE_TRIGGERS }); // no feature => no features/ dir
    expect(run(args)).toBe(2);
  });

  it("FAILS CLOSED with no --config (exit 2)", () => {
    expect(run([join(root, "code")])).toBe(2);
  });

  it("FAILS CLOSED with a config but no files/dirs to scan (exit 2)", () => {
    const cfg = join(root, "only-cfg.json");
    writeFileSync(cfg, CONFIG);
    expect(run(["--config", cfg])).toBe(2);
  });

  it("honors a valid, unexpired waiver (exit 0)", () => {
    const waivers = JSON.stringify([
      {
        tag: "@owasp:Session_Management",
        reason: "covered by the shared session platform suite, scenario lands next slice",
        approvedBy: "mdenner",
        expires: "2999-01-01",
      },
    ]);
    const { args } = scaffold({ feature: FEATURE_WRONG_SHEET, code: CODE_TRIGGERS, waivers });
    expect(run(args)).toBe(0);
  });

  it("FAILS CLOSED on a placeholder-reason waiver (exit 2)", () => {
    const waivers = JSON.stringify([
      { tag: "@owasp:Session_Management", reason: "TBD", approvedBy: "mdenner", expires: "2999-01-01" },
    ]);
    const { args } = scaffold({ feature: FEATURE_WRONG_SHEET, code: CODE_TRIGGERS, waivers });
    expect(run(args)).toBe(2);
  });

  it("does NOT honor an expired waiver (exit 1)", () => {
    const waivers = JSON.stringify([
      {
        tag: "@owasp:Session_Management",
        reason: "was covered elsewhere, waiver has since lapsed",
        approvedBy: "mdenner",
        expires: "2000-01-01",
      },
    ]);
    const { args } = scaffold({ feature: FEATURE_WRONG_SHEET, code: CODE_TRIGGERS, waivers });
    expect(run(args)).toBe(1);
  });
});
