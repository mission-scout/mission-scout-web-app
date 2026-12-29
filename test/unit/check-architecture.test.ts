import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Discrimination test for the architecture gate (verifiable-quality-gates):
// the gate must EXIT NON-ZERO on a real dependency-rule violation and EXIT ZERO
// on a clean tree, and FAIL CLOSED when there is nothing to scan. If the gate
// were replaced by a no-op (always exit 0), the violation and fail-closed cases
// below would fail — which is the proof the test asserts detection, not just
// execution.

const GATE = join(process.cwd(), "scripts", "check-architecture.mjs");

function runGateIn(cwd: string): { code: number; out: string } {
  try {
    const out = execFileSync("node", [GATE], { cwd, encoding: "utf8" });
    return { code: 0, out };
  } catch (e) {
    const err = e as { status?: number; stdout?: string; stderr?: string };
    return { code: err.status ?? 1, out: `${err.stdout ?? ""}${err.stderr ?? ""}` };
  }
}

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "arch-gate-"));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function writeFile(rel: string, contents: string) {
  const full = join(dir, rel);
  mkdirSync(join(full, ".."), { recursive: true });
  writeFileSync(full, contents);
}

describe("check-architecture gate", () => {
  it("passes a clean domain file that imports only inward", () => {
    writeFile("src/domain/calc.ts", `export const two = 1 + 1;\n`);
    writeFile(
      "src/domain/use-calc.ts",
      `import { two } from "@/domain/calc";\nexport const four = two + two;\n`,
    );
    const { code } = runGateIn(dir);
    expect(code).toBe(0);
  });

  it("FAILS when a domain file imports the framework (next)", () => {
    writeFile(
      "src/domain/leak.ts",
      `import { cookies } from "next/headers";\nexport const x = cookies;\n`,
    );
    const { code, out } = runGateIn(dir);
    expect(code).toBe(1);
    expect(out).toContain("next/headers");
  });

  it("FAILS when an application file imports an outer layer", () => {
    writeFile(
      "src/application/service.ts",
      `import { Button } from "@/components/ui/button";\nexport const b = Button;\n`,
    );
    const { code, out } = runGateIn(dir);
    expect(code).toBe(1);
    expect(out).toContain("@/components");
  });

  it("FAILS when a domain file imports the UI lib (@/lib)", () => {
    writeFile(
      "src/domain/style.ts",
      `import { cn } from "@/lib/utils";\nexport const x = cn;\n`,
    );
    const { code, out } = runGateIn(dir);
    expect(code).toBe(1);
    expect(out).toContain("@/lib");
  });

  it("FAILS CLOSED (exit 2) when there is no src tree to scan", () => {
    const { code } = runGateIn(dir); // empty temp dir, no src/
    expect(code).toBe(2);
  });
});
