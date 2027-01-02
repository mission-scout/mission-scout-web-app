-- Member management: invite-link invitations, confirm-on-signup, and the last-admin
-- invariant (repo ADR-0024; requirements ADR-0009 and use cases UC31-33). The database
-- is the AUTHORITATIVE guard for every rule that must always hold, so the application
-- layer cannot break one by forgetting a check:
--   * only an admin of an organization may invite, change roles, or remove members
--     (RLS, mirroring the memberships policies in the tenancy migration);
--   * at most one PENDING invitation exists per (organization, normalized email) — a
--     partial unique index, with the email stored normalized so it cannot be bypassed
--     by case or whitespace (ADR-0024 F6);
--   * an organization can NEVER be left with zero admins — a trigger that refuses the
--     delete or demotion that would remove the last admin, made race-proof by a per-org
--     advisory lock so two concurrent demotions cannot both pass (ADR-0024 F1);
--   * joining is by a secure INVITE LINK, not an email match: the link carries a
--     256-bit capability token, stored only as a SHA-256 HASH, so a database leak
--     exposes no usable link (OWASP Forgot_Password / Secrets). Redemption reads the
--     signer's own identity from the session (auth.uid()), looks the invite up strictly
--     by token hash, and creates the membership — so a person may sign up with ANY
--     Google account via the link, and is a confirmed member only once sign-up
--     completes (ADR-0024; the member's "confirmed" status is the existence of a
--     memberships row).
--
-- The raw token is generated and hashed in the application; only its hash reaches the
-- database here. This is post-quantum-secure on its own: a 256-bit random secret plus
-- SHA-256 are symmetric/hash primitives that quantum (Grover) only halves to 128-bit,
-- with no Shor-vulnerable public-key crypto in the path (ADR-0024 hardening).
--
-- Like the tenancy migration, the SECURITY DEFINER functions pin search_path and rely
-- on their owner (postgres) bypassing RLS; do not change their owner.

-- ── Perf index on memberships for the admin-count guard (ADR-0024 F4) ────────────
-- The last-admin trigger counts an organization's admins on every admin delete/demote;
-- this index keeps that count off a scan as organizations and memberships grow.
create index if not exists memberships_org_role_idx on public.memberships (org_id, role);

-- ── Table ─────────────────────────────────────────────────────────────────────
create table if not exists public.invitations (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations (id) on delete cascade,
  -- Display and audit only; does NOT gate redemption (the token does). Stored
  -- normalized (lowercased, trimmed); the CHECK makes normalization impossible to
  -- bypass, so the one-pending-per-email index cannot be fooled by case/whitespace.
  email       text not null check (email = lower(btrim(email)) and length(email) between 3 and 320),
  role        text not null default 'member' check (role in ('member', 'admin')),
  status      text not null default 'pending' check (status in ('pending', 'accepted', 'revoked')),
  -- SHA-256 hash (hex) of the 256-bit capability token. The raw token lives only in
  -- the emailed link and the one-time display to the admin; the database never sees it.
  token_hash  text not null,
  -- The inviting admin, for the audit trail. Kept (set null) if that admin is later
  -- deleted, so a pending invitation is not silently dropped.
  invited_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null default (now() + interval '14 days'),
  -- When it left 'pending' (accepted or revoked); null while pending.
  decided_at  timestamptz
);

-- At most one PENDING invitation per (organization, email). Accepted/revoked rows stay
-- for history and do not block a fresh invite.
create unique index if not exists invitations_one_pending_per_email
  on public.invitations (org_id, email) where status = 'pending';
-- Redemption looks the invite up strictly by token hash: unique, so O(1) and no two
-- invitations can ever share a token.
create unique index if not exists invitations_token_hash_idx
  on public.invitations (token_hash);
-- The "Pending invitations" tab lists an organization's pending invites.
create index if not exists invitations_org_status_idx
  on public.invitations (org_id, status);

-- ── Row-level security ───────────────────────────────────────────────────────
-- Only an admin of the organization may see or manage its invitations (invited
-- emails are PII, so regular members never see the pending-invite list). The
-- invariant-bearing writes go through the SECURITY DEFINER RPCs below, but the
-- policies are still explicit and admin-only as defence in depth. There is no DELETE
-- policy (invites are revoked, not deleted; retention purges them on a schedule).
alter table public.invitations enable row level security;

create policy invitations_select_admin on public.invitations
  for select using (public.is_org_admin(org_id));
create policy invitations_insert_admin on public.invitations
  for insert with check (public.is_org_admin(org_id) and status = 'pending');
create policy invitations_update_admin on public.invitations
  for update using (public.is_org_admin(org_id)) with check (public.is_org_admin(org_id));

-- ── The last-admin invariant (authoritative, race-proof) ─────────────────────
-- Refuse any delete or role change that would leave an organization with no admin.
-- Admins MAY remove or demote each other; only the FINAL admin is protected (ADR-0024,
-- owner decision). A BEFORE trigger, so the bad change never lands, on EVERY path
-- (RPC, RLS, or a future direct write).
--
-- Race-proofing (ADR-0024 F1): a per-row lock is not enough — two concurrent demotions
-- of DIFFERENT admin rows each count two admins under READ COMMITTED and both commit,
-- leaving zero admins (write-skew). So when the change is an admin delete/demote we
-- first take a transaction-scoped advisory lock keyed on the organization, which
-- serializes admin-count changes per org: the second transaction blocks until the
-- first commits, then re-counts against the committed result and is correctly rejected.
-- The lock lives in the trigger (the invariant's owning layer), so no code path can
-- bypass it.
create or replace function public.prevent_last_admin_loss()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_other_admins integer;
begin
  -- Escape hatch: when the ORGANIZATION itself is being deleted, its memberships
  -- cascade away and there is no living org left to orphan, so the guard must not
  -- fire — otherwise the last admin's membership (cascaded) would raise and roll the
  -- whole deletion back. By the time this BEFORE DELETE cascade runs, the org row is
  -- already gone (the parent is deleted before its FK cascade), so its absence is the
  -- reliable signal. This is the sole admin's exit (delete the org, ADR-0024) and
  -- keeps the existing admin org-delete path (tenancy RLS) working.
  if tg_op = 'DELETE'
     and not exists (select 1 from public.organizations where id = old.org_id) then
    return old;
  end if;

  if (tg_op = 'DELETE' and old.role = 'admin')
     or (tg_op = 'UPDATE' and old.role = 'admin'
         and (new.role <> 'admin' or new.org_id <> old.org_id)) then
    -- Serialize admin-count changes for this organization (two int4 keys: a constant
    -- class id for this invariant, and the org id hashed).
    perform pg_advisory_xact_lock(hashtext('memberships_last_admin'), hashtext(old.org_id::text));
    select count(*) into v_other_admins
      from public.memberships m
      where m.org_id = old.org_id and m.role = 'admin' and m.id <> old.id;
    if v_other_admins = 0 then
      raise exception 'organization must keep at least one admin'
        using errcode = 'check_violation';
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

drop trigger if exists memberships_keep_one_admin on public.memberships;
create trigger memberships_keep_one_admin
  before update or delete on public.memberships
  for each row execute function public.prevent_last_admin_loss();

-- ── Invite a member (admin only) ─────────────────────────────────────────────
-- Encapsulates the admin check, the "already a member" short-circuit, and the upsert
-- onto the one-pending-per-email index. The application generates the 256-bit token
-- and passes only its SHA-256 hash. Returns the pending invitation, or null when the
-- email already belongs to a member of the organization (the caller reads null as
-- "already a member", creating no duplicate — UC31). A resend calls this again with a
-- fresh token hash, which replaces the old one (invalidating the previous link).
create or replace function public.invite_member(
  p_org_id     uuid,
  p_email      text,
  p_role       text,
  p_token_hash text
)
returns public.invitations
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email  text := lower(btrim(p_email));
  v_invite public.invitations;
begin
  if not public.is_org_admin(p_org_id) then
    raise exception 'only an admin may invite members' using errcode = '42501';
  end if;
  if p_role not in ('member', 'admin') then
    raise exception 'invalid role' using errcode = 'check_violation';
  end if;
  if p_token_hash is null or length(btrim(p_token_hash)) = 0 then
    raise exception 'missing token' using errcode = 'check_violation';
  end if;

  -- Already a member of this organization? Do nothing, create no duplicate.
  if exists (
    select 1
      from public.memberships m
      join auth.users u on u.id = m.user_id
      where m.org_id = p_org_id and lower(btrim(u.email)) = v_email
  ) then
    return null;
  end if;

  insert into public.invitations (org_id, email, role, status, token_hash, invited_by, expires_at)
    values (p_org_id, v_email, p_role, 'pending', p_token_hash, auth.uid(), now() + interval '14 days')
  on conflict (org_id, email) where status = 'pending'
    do update set role       = excluded.role,
                  token_hash = excluded.token_hash,
                  invited_by = excluded.invited_by,
                  expires_at = excluded.expires_at
  returning * into v_invite;

  return v_invite;
end;
$$;

-- ── Revoke a pending invitation (admin only) ─────────────────────────────────
create or replace function public.revoke_invitation(p_invite_id uuid)
returns public.invitations
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invite public.invitations;
begin
  -- Authorize and exist in one step: a row comes back only if the invitation exists
  -- AND the caller administers its organization, so an unknown id and one in another
  -- org yield the SAME "not authorized" error — no existence oracle (F-D).
  select * into v_invite
    from public.invitations
    where id = p_invite_id and public.is_org_admin(org_id);
  if not found then
    raise exception 'only an admin may revoke invitations' using errcode = '42501';
  end if;
  -- Already decided (revoked or accepted): idempotent no-op, return it as-is rather
  -- than a null the adapter would read as a failure (F-C).
  if v_invite.status <> 'pending' then
    return v_invite;
  end if;
  update public.invitations
    set status = 'revoked', decided_at = now()
    where id = p_invite_id
  returning * into v_invite;
  return v_invite;
end;
$$;

-- ── Redeem an invite link (confirm-on-signup) ────────────────────────────────
-- Called right after a Google sign-in, with the SHA-256 hash of the token from the
-- link. Reads the signer's own identity from the session (auth.uid()), never from an
-- argument, and looks the invite up strictly by token hash. The token is the
-- authority: any signed-in Google account may redeem a valid link. Single-use (the
-- row is locked and flipped to 'accepted') and idempotent (a second redeem by an
-- account already in the org hits the memberships unique constraint and is a no-op,
-- ADR-0024 F7). Returns the organization id joined. Raises a generic error on an
-- unknown, used, revoked, or expired token (the route shows one message for all).
create or replace function public.redeem_invitation(p_token_hash text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid    uuid := auth.uid();
  v_invite public.invitations;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  select * into v_invite
    from public.invitations
    where token_hash = p_token_hash and status = 'pending' and expires_at > now()
    for update;
  if not found then
    raise exception 'invite link is no longer valid' using errcode = 'check_violation';
  end if;

  insert into public.memberships (org_id, user_id, role)
    values (v_invite.org_id, v_uid, v_invite.role)
  on conflict (org_id, user_id) do nothing;

  update public.invitations
    set status = 'accepted', decided_at = now()
    where id = v_invite.id;

  return v_invite.org_id;
end;
$$;

-- ── Retention: purge aged invitations (ADR-0024 F3) ──────────────────────────
-- Invited emails are PII, so invitations are not kept forever: expired/unaccepted
-- pending invites are purged after a 30-day grace, and accepted/revoked rows are kept
-- as an audit trail for one year, then purged. Intended to run on a schedule (pg_cron
-- or an external scheduler); it is owner/service-only, never callable by the client.
-- The windows are deliberately explicit so they are easy to adjust.
create or replace function public.purge_expired_invitations()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deleted integer;
begin
  with gone as (
    delete from public.invitations
      where (status = 'pending'  and expires_at < now() - interval '30 days')
         or (status in ('accepted', 'revoked') and decided_at < now() - interval '1 year')
    returning 1
  )
  select count(*) into v_deleted from gone;
  return v_deleted;
end;
$$;

-- ── Least privilege ──────────────────────────────────────────────────────────
revoke all on function public.prevent_last_admin_loss() from public;
revoke all on function public.invite_member(uuid, text, text, text) from public;
revoke all on function public.revoke_invitation(uuid) from public;
revoke all on function public.redeem_invitation(text) from public;
revoke all on function public.purge_expired_invitations() from public;
-- Only a signed-in user may issue, revoke, or redeem invitations. Any authenticated
-- account may redeem a link (the token is the authority); the RPC's own checks gate the
-- rest. purge is NOT granted to application roles — only the owner/service runs it.
grant execute on function public.invite_member(uuid, text, text, text) to authenticated;
grant execute on function public.revoke_invitation(uuid) to authenticated;
grant execute on function public.redeem_invitation(text) to authenticated;
