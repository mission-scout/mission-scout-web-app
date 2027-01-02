-- Organization profile facts: the DRAFT facts the agent proposes from an organization's
-- website and uploaded files (UC78; requirements ADR-0005 organization ontology,
-- ADR-0059 two authored ontologies + readiness template). Each fact is mapped to a
-- canonical profile-template facet, carries its source and a confidence level
-- (provenance is carried on every stored item, ADR-0005), and starts life as a DRAFT.
-- Nothing becomes a trusted fact until a member reviews and confirms it; the
-- review/confirm step and its append-only record are a separate task (UC79, slice 2).
-- This migration lays the facts foundation and the per-member tenant isolation.
--
-- Repo ADR-0035; builds on the tenancy backbone (20261231000001_tenancy.sql, repo
-- ADR-0013) and the organization profile fields (20270101000001_organization_profile.sql,
-- repo ADR-0021). Additive: a new table with its own RLS; existing tables are untouched.

-- ── Table ────────────────────────────────────────────────────────────────────
-- A fact belongs to exactly one organization (tenant) and one template facet. The
-- facet_key is the canonical key from the domain facet catalog
-- (src/domain/organization-profile/facet-catalog.ts), which OWNS the facet -> readiness
-- area mapping; the readiness area is therefore DERIVED in code and deliberately not
-- stored here, so a stored area can never disagree with the catalog (single source of
-- truth). Provenance (source + confidence) is required on every row (ADR-0005). status
-- is the review lifecycle: a proposed fact is 'draft' and is excluded from any scan
-- baseline until a member confirms it (that exclusion is enforced where baselines are
-- read, UC79 / slice 2).
create table if not exists public.organization_profile_facts (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references public.organizations (id) on delete cascade,
  facet_key  text not null check (length(btrim(facet_key)) between 1 and 80),
  value      text not null check (length(btrim(value)) between 1 and 8000),
  -- The page URL or file name the fact was drawn from (provenance). A fact a member
  -- adds by hand for a gap the agent could not fill is sourced as 'member-provided'.
  source     text not null check (length(btrim(source)) between 1 and 2048),
  confidence text not null check (confidence in ('low', 'medium', 'high')),
  status     text not null default 'draft' check (status in ('draft', 'confirmed', 'rejected')),
  created_at timestamptz not null default now()
);

create index if not exists organization_profile_facts_org_id_idx
  on public.organization_profile_facts (org_id);
create index if not exists organization_profile_facts_org_status_idx
  on public.organization_profile_facts (org_id, status);

-- ── Row-level security: member-scoped, like every tenant-owned table ──────────
-- A signed-in member of the owning organization may read the org's facts and propose
-- (insert) new ones for it. There is no cross-organization path: the policies call the
-- same is_org_member() helper the rest of the tenancy uses (20261231000001_tenancy.sql),
-- so a member of another organization matches no rows and cannot read or write a fact
-- they do not own. The review actions (edit/confirm/reject) and their append-only
-- record arrive in UC79 (slice 2), which adds the UPDATE policy then; there is no
-- UPDATE or DELETE policy here, so in this slice a proposed fact can only be read or
-- added, never changed or destroyed.
alter table public.organization_profile_facts enable row level security;

create policy organization_profile_facts_select_member
  on public.organization_profile_facts
  for select using (public.is_org_member(org_id));

-- A member may only PROPOSE facts: every row they insert directly must be a draft.
-- Promotion to 'confirmed'/'rejected' is the review step (UC79) and happens through a
-- reviewed path, never a raw member insert. Without the status predicate a member could
-- insert status='confirmed' straight through Supabase and skip review entirely.
create policy organization_profile_facts_insert_member
  on public.organization_profile_facts
  for insert with check (public.is_org_member(org_id) and status = 'draft');
