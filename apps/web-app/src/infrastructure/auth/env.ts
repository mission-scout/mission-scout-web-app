// Infrastructure: read and validate the Supabase connection settings from the
// environment, failing closed when a required variable is absent. Keys live only
// in the environment (Vercel env / GitHub Actions secrets / local .env.local),
// are never committed, and only the public anon (publishable) key is exposed to
// the browser (docs/adr/0004). The secret service-role key is never read here.

export interface SupabaseEnv {
  readonly url: string;
  readonly anonKey: string;
}

/**
 * Returns the Supabase URL and anon key, or throws (fail closed) if either is
 * missing or empty — a misconfigured deployment must not start a half-wired auth
 * flow that silently never signs anyone in.
 */
export function readSupabaseEnv(): SupabaseEnv {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error(
      "Supabase configuration missing: set NEXT_PUBLIC_SUPABASE_URL and " +
        "NEXT_PUBLIC_SUPABASE_ANON_KEY in the environment.",
    );
  }
  return { url, anonKey };
}
