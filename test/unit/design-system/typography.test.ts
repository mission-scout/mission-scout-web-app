import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it, expect } from "vitest";

// Contract test for the responsive typography design system (ADR-0012).
//
// jsdom does not run CSS layout, so the lowest layer that proves the token
// contract is to read the committed CSS and assert the design-system invariants
// directly. This asserts each token's value WITHIN its own breakpoint block, so
// it catches value drift and block transposition (e.g. swapping the mobile and
// lg paragraph sizes) — not merely that the strings exist somewhere. The axe
// e2e (test/e2e/accessibility.spec.ts) proves the pages render accessibly with
// the new fonts; rendered pixels are not measured here (no layout engine).
const css = readFileSync(resolve(process.cwd(), "src/app/globals.css"), "utf8");

/** Return the body of the first `:root { … }` block that contains `marker`. */
function rootBlock(marker: string): string {
  const re = new RegExp(`:root\\s*\\{([^}]*${marker}[^}]*)\\}`);
  const m = css.match(re);
  expect(m, `:root block containing ${marker} not found`).not.toBeNull();
  return m![1];
}

/** Return the `:root { … }` body nested inside a `@media (min-width: <bp>)` rule. */
function mediaRootBlock(bp: string): string {
  const re = new RegExp(
    `@media \\(min-width:\\s*${bp}\\)\\s*\\{\\s*:root\\s*\\{([^}]*)\\}`,
  );
  const m = css.match(re);
  expect(m, `@media (min-width: ${bp}) :root block not found`).not.toBeNull();
  return m![1];
}

function expectToken(block: string, token: string, value: string): void {
  const re = new RegExp(`${token}:\\s*${value.replace(/\./g, "\\.")}\\s*;`);
  expect(re.test(block), `expected "${token}: ${value};"`).toBe(true);
}

// The scale, keyed by breakpoint. 1rem = 20px, so these resolve to the owner's
// spec: paragraph 16 / 20 / 24px across mobile / md / lg.
const SCALE = {
  mobile: {
    "--text-h1": "1.8rem",
    "--text-h2": "1.5rem",
    "--text-h3": "1.2rem",
    "--text-h4": "1rem",
    "--text-h5": "0.9rem",
    "--text-h6": "0.8rem",
    "--text-body": "0.8rem", // 16px
    "--text-small": "0.7rem",
  },
  md: {
    "--text-h1": "2.25rem",
    "--text-h2": "1.8rem",
    "--text-h3": "1.5rem",
    "--text-h4": "1.2rem",
    "--text-h5": "1.1rem",
    "--text-h6": "1rem",
    "--text-body": "1rem", // 20px
    "--text-small": "0.8rem",
  },
  lg: {
    "--text-h1": "2.8rem",
    "--text-h2": "2.2rem",
    "--text-h3": "1.8rem",
    "--text-h4": "1.4rem",
    "--text-h5": "1.3rem",
    "--text-h6": "1.2rem",
    "--text-body": "1.2rem", // 24px
    "--text-small": "0.9rem",
  },
} as const;

describe("typography design system (globals.css)", () => {
  it("sets the base unit to 20px (1rem) relative to the browser default", () => {
    expect(css).toContain("font-size: 125%");
  });

  it("maps body text to Lexend and headings to Hanken Grotesk (no self-reference)", () => {
    expect(css).toContain("--font-sans: var(--font-body)");
    expect(css).toContain("--font-heading: var(--font-display)");
    expect(css).toContain("font-family: var(--font-display)");
    expect(css).toContain("font-weight: 700");
    // The old self-referential shapes must not come back.
    expect(css).not.toContain("--font-sans: var(--font-sans)");
    expect(css).not.toContain("--font-heading: var(--font-heading)");
  });

  it("anchors paragraph size at exactly 16 / 20 / 24px per breakpoint", () => {
    expectToken(rootBlock("--text-body"), "--text-body", "0.8rem"); // mobile 16px
    expectToken(mediaRootBlock("48rem"), "--text-body", "1rem"); // md 20px
    expectToken(mediaRootBlock("64rem"), "--text-body", "1.2rem"); // lg 24px
  });

  it("defines the full h1–h6 + small scale with the exact value at each breakpoint", () => {
    const blocks = {
      mobile: rootBlock("--text-body"),
      md: mediaRootBlock("48rem"),
      lg: mediaRootBlock("64rem"),
    };
    for (const [bp, tokens] of Object.entries(SCALE)) {
      for (const [token, value] of Object.entries(tokens)) {
        expectToken(blocks[bp as keyof typeof blocks], token, value);
      }
    }
  });

  it("applies every heading-level token to its element", () => {
    for (const level of ["h1", "h2", "h3", "h4", "h5", "h6"]) {
      expect(css).toContain(`font-size: var(--text-${level})`);
    }
  });
});
