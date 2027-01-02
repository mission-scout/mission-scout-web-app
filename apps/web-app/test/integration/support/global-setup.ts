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
    // 3) coarse privileges, as Supabase grants by default; RLS is the fine gate.
    //    anon may SELECT (and sees 0 rows, since it is a member of nothing);
    //    authenticated may also write (RLS still scopes writes to its own org).
    await client.query(`
      grant usage on schema public to authenticated, anon;
      grant select on table public.organizations, public.memberships to anon;
      grant select, insert, update, delete
        on table public.organizations, public.memberships to authenticated;
      -- Invitations: authenticated may read (RLS scopes it to an org's admins) for the
      -- Pending tab; the invariant-bearing writes go through the SECURITY DEFINER RPCs.
      grant select, insert, update on table public.invitations to authenticated;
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
