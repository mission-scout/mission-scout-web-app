-- Tenancy backbone: organizations, memberships, and row-level security keyed by
-- organization. Repo ADR-0013; requirements ADR-0009 and ADR-0024.
--
-- Isolation is enforced by the database so application code cannot leak a tenant's
-- data by forgetting a filter. `auth.uid()` and the `auth` schema are provided by
-- Supabase in production and by a minimal shim in the integration harness
-- (test/integration/support/auth-shim.sql), which mirrors only what the policies read.

-- ── Tables ──────────────────────────────────────────────────────────────────
create table if not exists public.organizations (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (length(btrim(name)) between 1 and 200),
  created_at timestamptz not null default now()
);

create table if not exists public.memberships (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references public.organizations (id) on delete cascade,
  -- Bound to the real identity, so a membership cannot name a non-existent user
  -- and deleting a user erases their memberships (data-lifecycle / erasure).
  user_id    uuid not null references auth.users (id) on delete cascade,
  role       text not null default 'member' check (role in ('member', 'admin')),
  created_at timestamptz not null default now(),
  unique (org_id, user_id)
);

create index if not exists memberships_user_id_idx on public.memberships (user_id);
create index if not exists memberships_org_id_idx on public.memberships (org_id);

-- ── Membership helpers (SECURITY DEFINER, to avoid RLS recursion) ────────────
-- A policy on `memberships` that asked "is the caller a member?" by selecting from
-- `memberships` would re-trigger that same policy and recurse. These helpers run as
-- their owner (which bypasses RLS) so the read does not re-enter the policy. The
-- search_path is pinned so an attacker cannot shadow `memberships` with a temp table
-- (OWASP: SECURITY DEFINER functions must set a trusted search_path).
--
-- This relies on the function OWNER bypassing RLS: true for the `postgres` role that
-- owns objects created by a Supabase migration (it has BYPASSRLS) and for the
-- superuser that applies the integration harness. If these functions were ever
-- reassigned to a role without BYPASSRLS, reads of `memberships` would raise
-- "infinite recursion detected in policy". Do not change their owner.
create or replace function public.is_org_member(p_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.memberships m
    where m.org_id = p_org_id and m.user_id = auth.uid()
  );
$$;

create or replace function public.is_org_admin(p_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.memberships m
    where m.org_id = p_org_id and m.user_id = auth.uid() and m.role = 'admin'
  );
$$;

-- ── Row-level security ───────────────────────────────────────────────────────
-- Enabled with no permissive default: every access path below is explicit and
-- least-privilege. The owner/service role (used only for seeding and the SECURITY
-- DEFINER helpers) bypasses RLS; application roles (`authenticated`) do not.
alter table public.organizations enable row level security;
alter table public.memberships   enable row level security;

-- Organizations: a member sees the organizations they belong to; only an admin may
-- rename or delete one. There is deliberately no INSERT policy — organizations are
-- born only through create_organization() below.
create policy organizations_select_member on public.organizations
  for select using (public.is_org_member(id));
create policy organizations_update_admin on public.organizations
  for update using (public.is_org_admin(id)) with check (public.is_org_admin(id));
create policy organizations_delete_admin on public.organizations
  for delete using (public.is_org_admin(id));

-- Memberships: a member sees the roster of organizations they belong to; only an
-- admin may add, change, or remove members (the membership-management split,
-- repo ADR-0004 / requirements ADR-0042).
create policy memberships_select_member on public.memberships
  for select using (public.is_org_member(org_id));
create policy memberships_insert_admin on public.memberships
  for insert with check (public.is_org_admin(org_id));
create policy memberships_update_admin on public.memberships
  for update using (public.is_org_admin(org_id)) with check (public.is_org_admin(org_id));
create policy memberships_delete_admin on public.memberships
  for delete using (public.is_org_admin(org_id));

-- ── Organization bootstrap ───────────────────────────────────────────────────
-- Atomically create an organization and the caller's admin membership. This is the
-- only way a new organization is born, which resolves the chicken-and-egg problem:
-- you cannot insert a membership for an organization you are not yet a member of,
-- and there is no broad insert policy on memberships.
create or replace function public.create_organization(p_name text)
returns public.organizations
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_org public.organizations;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  insert into public.organizations (name) values (p_name) returning * into v_org;
  insert into public.memberships (org_id, user_id, role)
    values (v_org.id, v_uid, 'admin');
  return v_org;
end;
$$;

-- ── Least privilege on the callable functions ────────────────────────────────
revoke all on function public.create_organization(text) from public;
revoke all on function public.is_org_member(uuid) from public;
revoke all on function public.is_org_admin(uuid) from public;
-- Only a signed-in user may create an organization.
grant execute on function public.create_organization(text) to authenticated;
-- Both roles may evaluate the membership checks the SELECT policies call: a
-- signed-out (anon) caller then simply matches no rows, rather than hitting a
-- "permission denied for function" error when the policy runs.
grant execute on function public.is_org_member(uuid) to authenticated, anon;
grant execute on function public.is_org_admin(uuid) to authenticated, anon;
