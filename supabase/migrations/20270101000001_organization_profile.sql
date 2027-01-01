-- Organization profile fields (UC29, rich create-org flow). Adds the optional,
-- recommended facts the create-org screen collects alongside the required name:
-- website, legal entity, country, and region. These feed the organization ontology
-- and the fit rubric (requirements files 41/42: "recommend facets, prompt only for
-- real gaps"), so they are OPTIONAL at the data layer, never hard-required — a real
-- org is never blocked, and what is provided sharpens discovery and scoring.
--
-- Repo ADR-0021; builds on the tenancy backbone (20261231000001_tenancy.sql,
-- repo ADR-0013). Additive + single-caller: the columns are nullable (expand), and
-- the create_organization RPC is replaced atomically in the same deploy as its one
-- caller (the Supabase adapter), with no live data depending on the old signature
-- (pre-production). See docs/adr/0021.

-- ── Columns (all nullable: optional-but-recommended) ─────────────────────────
-- Bounds are backstops to the domain validator (src/domain/tenancy/organization.ts),
-- which owns the real input rules; the database enforces what must always be true.
-- country is ISO-3166-1 alpha-2 (two uppercase letters); the shape is checked here,
-- the curated list is offered by the UI. The domain trims and normalizes before the
-- insert, so a stored value is already trimmed and a blank becomes NULL, not "".
alter table public.organizations
  add column if not exists website      text check (website is null or length(website) between 1 and 2048),
  add column if not exists legal_entity text check (legal_entity is null or length(legal_entity) between 1 and 80),
  add column if not exists country      text check (country is null or country ~ '^[A-Z]{2}$'),
  add column if not exists region       text check (region is null or length(region) between 1 and 80);

-- ── Replace the organization bootstrap RPC to carry the profile ──────────────
-- The previous one-arg create_organization(text) is dropped and replaced by the
-- five-arg version below. Dropping avoids an overload that would make the existing
-- named-argument call ambiguous; it is safe because the only caller (the Supabase
-- adapter) is updated in the same change and no other code or live data depends on
-- the old signature (pre-production). The four profile params default to NULL, so
-- the contract stays "name is the only required input."
drop function if exists public.create_organization(text);

create or replace function public.create_organization(
  p_name         text,
  p_website      text default null,
  p_legal_entity text default null,
  p_country      text default null,
  p_region       text default null
)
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
  insert into public.organizations (name, website, legal_entity, country, region)
    values (p_name, p_website, p_legal_entity, p_country, p_region)
    returning * into v_org;
  insert into public.memberships (org_id, user_id, role)
    values (v_org.id, v_uid, 'admin');
  return v_org;
end;
$$;

-- ── Least privilege on the replaced function ─────────────────────────────────
-- The drop removed the old grants with the old signature; re-establish them on the
-- new one: revoke from public, grant EXECUTE to signed-in users only. A signed-out
-- (anon) caller then hits "permission denied for function" (SQLSTATE 42501) before
-- the body runs, which the adapter maps to "not-authenticated".
revoke all on function public.create_organization(text, text, text, text, text) from public;
grant execute on function public.create_organization(text, text, text, text, text) to authenticated;
