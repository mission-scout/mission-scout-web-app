import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Discrimination test for the RLS-grant drift gate (ADR-0013/ADR-0035). The gate
// reads supabase/migrations/*.sql and test/integration/support/global-setup.ts
// relative to its working directory, so each case runs the REAL gate as a
// subprocess with cwd set to a fixture root holding those two files. It must PASS a
// policied RLS table the harness reaches via the all-tables grant, PASS the legacy
// per-table-list grant that still lists the table, FAIL a table dropped from a list
// grant, FAIL an RLS table with no policy, FAIL a table the harness does not grant
// anon SELECT, and FAIL CLOSED on a missing migrations tree or harness file. A
// no-op'd gate turns every FAIL case green, so the mutation gate catches it.

const GATE = join(process.cwd(), "scripts", "check-rls-grants.mjs");

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "rls-grants-"));
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function migration(sql: string, name = "0001_init.sql"): void {
  mkdirSync(join(root, "supabase", "migrations"), { recursive: true });
  writeFileSync(join(root, "supabase", "migrations", name), sql);
}

function harness(grantSql: string): void {
  mkdirSync(join(root, "test", "integration", "support"), { recursive: true });
  // Mimic the real global-setup.ts shape: the grants live in a client.query tagged
  // template, surrounded by JS and `//` comments the gate must ignore.
  writeFileSync(
    join(root, "test", "integration", "support", "global-setup.ts"),
    `// coarse privileges, RLS is the fine gate\nawait client.query(\`\n${grantSql}\n\`);\n`,
  );
}

const ALL_TABLES_GRANT = `
  grant usage on schema public to authenticated, anon;
  grant select, insert, update, delete on all tables in schema public to authenticated;
  grant select on all tables in schema public to anon;
`;

function rlsTable(name: string, withPolicy = true): string {
  const policy = withPolicy
    ? `create policy ${name}_sel on public.${name} for select using (true);\n`
    : "";
  return (
    `create table public.${name} (id uuid primary key);\n` +
    `alter table public.${name} enable row level security;\n` +
    policy
  );
}

function run(): number {
  try {
    execFileSync("node", [GATE], { encoding: "utf8", stdio: "pipe", cwd: root });
    return 0;
  } catch (e) {
    return (e as { status?: number }).status ?? 1;
  }
}

describe("check-rls-grants gate (RLS tables reachable by the harness, ADR-0013/0033)", () => {
  it("passes an RLS table with a policy reached by the all-tables grant (exit 0)", () => {
    migration(rlsTable("widgets"));
    harness(ALL_TABLES_GRANT);
    expect(run()).toBe(0);
  });

  it("passes the legacy per-table-list grant when it still lists the table (exit 0)", () => {
    migration(rlsTable("widgets"));
    harness(`
      grant usage on schema public to authenticated, anon;
      grant select, insert, update, delete on table public.widgets to authenticated;
      grant select on table public.widgets to anon;
    `);
    expect(run()).toBe(0);
  });

  it("FAILS when a list grant drops the new table (the PR #26 regression) (exit 1)", () => {
    // Two RLS tables, but the harness list only covers the first.
    migration(rlsTable("organizations") + rlsTable("profile_facts"));
    harness(`
      grant usage on schema public to authenticated, anon;
      grant select, insert, update, delete on table public.organizations to authenticated;
      grant select on table public.organizations to anon;
    `);
    expect(run()).toBe(1);
  });

  it("FAILS an RLS table that has no policy (deny-all lockout) (exit 1)", () => {
    migration(rlsTable("widgets", /* withPolicy */ false));
    harness(ALL_TABLES_GRANT);
    expect(run()).toBe(1);
  });

  it("FAILS when the harness never grants anon SELECT (exit 1)", () => {
    migration(rlsTable("widgets"));
    harness(`
      grant usage on schema public to authenticated;
      grant select, insert, update, delete on all tables in schema public to authenticated;
    `);
    expect(run()).toBe(1);
  });

  it("FAILS when authenticated is missing a write privilege (exit 1)", () => {
    migration(rlsTable("widgets"));
    harness(`
      grant usage on schema public to authenticated, anon;
      grant select on all tables in schema public to authenticated;
      grant select on all tables in schema public to anon;
    `);
    expect(run()).toBe(1);
  });

  it("does NOT count a grant that lives only in a comment (exit 1)", () => {
    migration(rlsTable("widgets"));
    harness(`
      grant usage on schema public to authenticated, anon;
      -- grant select, insert, update, delete on all tables in schema public to authenticated;
      -- grant select on all tables in schema public to anon;
    `);
    expect(run()).toBe(1);
  });

  it("FAILS CLOSED when there are no migrations (exit 2)", () => {
    mkdirSync(join(root, "supabase", "migrations"), { recursive: true });
    harness(ALL_TABLES_GRANT);
    expect(run()).toBe(2);
  });

  it("FAILS CLOSED when the harness setup file is missing (exit 2)", () => {
    migration(rlsTable("widgets"));
    expect(run()).toBe(2);
  });
});
