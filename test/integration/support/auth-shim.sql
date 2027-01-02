-- Minimal Supabase `auth` surface for the integration harness: only what the RLS
-- policies and the bootstrap function actually read. Applied BEFORE the real
-- migration (which references auth.uid() and grants to `authenticated`).
--
-- Real Supabase provides all of this; GoTrue token issuance is NOT exercised here
-- (repo ADR-0013, stated limitation). The RLS policies depend only on auth.uid()'s
-- value and the database role, both of which this shim reproduces faithfully.

create schema if not exists auth;

-- Minimal stand-in for Supabase's auth.users: the id the memberships FK needs, plus
-- the email the invite_member "already a member" check reads (repo ADR-0024). Real
-- Supabase (GoTrue) owns the full table; the integration tests seed ids and emails.
create table if not exists auth.users (
  id    uuid primary key default gen_random_uuid(),
  email text
);

-- auth.uid() reads the 'sub' of the request JWT claims, exactly as Supabase does,
-- including Supabase's nullif guard so an unset or empty claims string yields NULL
-- (a signed-out caller) instead of a JSON parse error.
create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(
    nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub', ''
  )::uuid;
$$;

-- Application roles. `authenticated` is a normal role (no BYPASSRLS), so RLS applies
-- to it. The superuser that applies this file stands in for the privileged service
-- role used to seed, which bypasses RLS.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
end
$$;

grant usage on schema auth to authenticated, anon;
grant execute on function auth.uid() to authenticated, anon;
