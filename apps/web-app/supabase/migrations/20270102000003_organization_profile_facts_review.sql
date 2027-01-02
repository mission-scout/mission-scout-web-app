-- Organization profile facts: the REVIEW step (UC79). A member reviews each DRAFT fact
-- the agent proposed (UC78) and either confirms it (it becomes a trusted fact) or rejects
-- it (it is discarded). This migration adds the one write path the facts migration
-- deliberately left out (20270102000002_organization_profile_facts.sql said "the UPDATE
-- policy arrives in UC79"): a member-scoped UPDATE that can only move a draft to a
-- terminal status, can never change the fact's content, and records who reviewed it and
-- when. Repo ADR-0040; builds on the facts table + its member RLS (repo ADR-0037) and the
-- tenancy backbone's is_org_member() helper (20261231000001_tenancy.sql, repo ADR-0013).
-- Additive: new columns (nullable) + one UPDATE policy + one BEFORE UPDATE trigger;
-- existing rows and policies are untouched (expand/contract: no column is dropped or made
-- NOT NULL on existing data).

-- ── Review stamp ──────────────────────────────────────────────────────────────
-- Who reviewed the fact and when. Null while the fact is still a draft. Because a review
-- is once-only (a confirmed/rejected fact can never transition again, enforced below),
-- this single stamp is the COMPLETE, tamper-evident record of the fact's review — there
-- is never a second review to log, so no separate append-only table is needed (the row's
-- own immutable-after-review state is the audit trail). reviewed_by references the auth
-- user so a deleted account nulls the stamp without deleting the fact (compliance:
-- retention of the fact is independent of the reviewer's account).
alter table public.organization_profile_facts
  add column if not exists reviewed_at timestamptz,
  add column if not exists reviewed_by uuid references auth.users (id) on delete set null;

-- ── Row-level security: a member may REVIEW a draft of their organization ──────
-- USING restricts which existing rows are updatable to drafts of an org the caller
-- belongs to; WITH CHECK restricts what the row may become to a terminal status still in
-- the caller's org. Together they make "promote to confirmed/rejected" the only update a
-- member can perform, and only on a draft. A member of another organization matches no
-- row (is_org_member is false), so there is no cross-tenant review path.
create policy organization_profile_facts_review_member
  on public.organization_profile_facts
  for update
  using (public.is_org_member(org_id) and status = 'draft')
  with check (public.is_org_member(org_id) and status in ('confirmed', 'rejected'));

-- ── Trigger: the content-immutable, once-only, self-stamping guard ─────────────
-- Defense in depth beneath RLS, and the part RLS cannot express: that a review changes
-- ONLY the status (plus the stamp this function sets) and nothing else. It fires for every
-- update path — a member through RLS, or any definer/admin path — so a draft fact's
-- content is structurally immutable and a reviewed fact is frozen. SECURITY INVOKER: it
-- needs no elevated rights; it only inspects OLD/NEW and stamps the reviewer.
create or replace function public.organization_profile_facts_review_guard()
  returns trigger
  language plpgsql
  security invoker
  set search_path = ''
as $$
begin
  -- Only a draft may be reviewed (once-only: a confirmed/rejected fact is frozen).
  if old.status <> 'draft' then
    raise exception
      'organization_profile_facts: only a draft fact can be reviewed (id=%, status=%)',
      old.id, old.status
      using errcode = 'check_violation';
  end if;

  -- A review moves the fact to exactly one terminal status.
  if new.status not in ('confirmed', 'rejected') then
    raise exception
      'organization_profile_facts: a review must set status to confirmed or rejected (got %)',
      new.status
      using errcode = 'check_violation';
  end if;

  -- The fact's content and identity are immutable across a review: only status (and the
  -- review stamp set below) may change. Any edit to the value, facet, source, confidence,
  -- tenant, id, or creation time in the same update is rejected, so review can never be a
  -- cover for tampering with what was proposed and sourced.
  if new.id <> old.id
     or new.org_id <> old.org_id
     or new.facet_key <> old.facet_key
     or new.value <> old.value
     or new.source <> old.source
     or new.confidence <> old.confidence
     or new.created_at <> old.created_at then
    raise exception
      'organization_profile_facts: a review cannot change fact content (id=%)', old.id
      using errcode = 'check_violation';
  end if;

  -- Stamp the complete review record. The reviewer is the signed-in member; a definer
  -- path with no auth context leaves reviewed_by null but still records the time.
  new.reviewed_at := now();
  new.reviewed_by := auth.uid();
  return new;
end;
$$;

drop trigger if exists organization_profile_facts_review_guard
  on public.organization_profile_facts;

create trigger organization_profile_facts_review_guard
  before update on public.organization_profile_facts
  for each row
  execute function public.organization_profile_facts_review_guard();
