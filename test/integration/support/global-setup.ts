// Integration-test global setup: start a throwaway Postgres (Testcontainers),
// install the minimal auth shim, apply the REAL Supabase migrations in order, then
// grant the application role the coarse table privileges Supabase grants by default
// (RLS still restricts which rows it sees). The connection string is handed to the
// tests via Vitest's provide/inject. Repo ADR-0013.
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { PostgreSqlContainer } from "@testcontainers/postgresql";
import { Client } from "pg";

const MIGRATIONS_DIR = resolve("supabase/migrations");
const AUTH_SHIM = resolve("test/integration/support/auth-shim.sql");

export default async function setup({
  provide,
}: {
  provide: (key: "tenancyDbUrl", value: string) => void;
}) {
  const container = await new PostgreSqlContainer("postgres:16-alpine").start();
  const client = new Client({ connectionString: container.getConnectionUri() });
  await client.connect();
  try {
    // 1) auth shim (auth.uid(), roles) — the migration references these.
    await client.query(readFileSync(AUTH_SHIM, "utf8"));
    // 2) every migration, in filename order, exactly as production applies them.
    const migrations = readdirSync(MIGRATIONS_DIR)
      .filter((f) => f.endsWith(".sql"))
      .sort();
    for (const file of migrations) {
      await client.query(readFileSync(resolve(MIGRATIONS_DIR, file), "utf8"));
    }
    // 3) coarse privileges, exactly as Supabase grants them by default; RLS is the
    //    fine gate. Supabase's default privileges grant coarse table access to every
    //    table in `public` (authenticated reads+writes, anon reads) and relies on RLS
    //    to scope rows. We replicate that on ALL tables, not a hand-kept per-table
    //    list: that way each table's RLS is what the suite actually tests, and a new
    //    migration cannot silently regress to "permission denied for table X" because
    //    someone forgot to add X here. A table that must be RPC-only simply ships no
    //    permissive RLS policy, so the coarse grant is inert (the SECURITY DEFINER RPC
    //    is still the only write path). anon gets SELECT only, so it can never write at
    //    the coarse layer; RLS returns it 0 rows since it is a member of nothing.
    await client.query(`
      grant usage on schema public to authenticated, anon;
      grant select, insert, update, delete on all tables in schema public to authenticated;
      grant select on all tables in schema public to anon;
      grant usage, select on all sequences in schema public to authenticated;
    `);
  } finally {
    await client.end();
  }

  provide("tenancyDbUrl", container.getConnectionUri());
  return async () => {
    await container.stop();
  };
}

declare module "vitest" {
  export interface ProvidedContext {
    tenancyDbUrl: string;
  }
}
