-- =============================================================================
-- 034 — Contractor accounts removed
--
-- Contractors stay as companies (the contractor list, bidding and the good-standing badge), but
-- no longer sign in: everything the contractor portal did (progress, photos, receipts) is DPWH
-- Personnel work. This undoes the account side of 029–032:
--   * contractor accounts are deactivated (role removed, marked rejected with a note);
--   * every "…: contractor read" policy and private.contractor_company() are dropped;
--   * sign-up (handle_new_user) accepts only dpwh_personnel / auditor requests again;
--   * the contractor columns and constraints on public.profiles are dropped.
-- The 'contractor' value stays in the user_role enum (Postgres cannot drop an enum value
-- safely); nothing can hold or request it any more.
--
-- Apply AFTER the API without contractor accounts is deployed (the API before it reads the
-- dropped columns on every request). Idempotent.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Deactivate contractor accounts (and pending contractor requests)
-- ---------------------------------------------------------------------------
update public.profiles
set role            = null,
    requested_role  = null,
    approval_status = 'rejected',
    review_note     = 'Contractor accounts were removed: contractor work is now done by DPWH Personnel.'
where role = 'contractor' or requested_role = 'contractor';

-- ---------------------------------------------------------------------------
-- 2. Contractor read policies and their helper
-- ---------------------------------------------------------------------------
drop policy if exists "projects: contractor read"         on public.projects;
drop policy if exists "contractors: contractor read"      on public.contractors;
drop policy if exists "phases: contractor read"           on public.project_phases;
drop policy if exists "progress: contractor read"         on public.progress_updates;
drop policy if exists "financial: contractor read"        on public.financial_records;
drop policy if exists "images: contractor read"           on public.site_images;
drop policy if exists "history: contractor read"          on public.flag_history;
drop policy if exists "reviews: contractor read"          on public.flag_reviews;
drop policy if exists "findings: contractor read"         on public.audit_findings;
drop policy if exists "documents: contractor read"        on public.project_documents;
drop policy if exists "activities: contractor read"       on public.phase_activities;
drop policy if exists "progress photos: contractor read"  on public.progress_photos;
drop policy if exists "verifications: contractor read"    on public.completion_verifications;
drop policy if exists "receipts: contractor read"         on public.finance_receipts;
drop policy if exists "bidding rounds: contractor read"   on public.bidding_rounds;
drop policy if exists "bids: contractor read"             on public.bids;

drop function if exists private.contractor_company();

-- ---------------------------------------------------------------------------
-- 3. Sign-up: staff requests only (the 017 definition)
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  meta     jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_req    text := meta ->> 'requested_role';
  v_agency smallint;
begin
  if v_req is not null and v_req not in ('dpwh_personnel', 'auditor') then
    v_req := null;
  end if;
  if (meta ->> 'agency_id') ~ '^\d{1,4}$' then
    select a.id into v_agency from public.agencies a where a.id = (meta ->> 'agency_id')::smallint;
  end if;
  -- No valid requested role: nothing to approve (public browsing needs no account).
  -- Accounts created by the System Administrator are approved by the API right after.
  insert into public.profiles (id, email, full_name, role, agency_id, position, requested_role, approval_status, requested_at, review_note)
  values (
    new.id,
    coalesce(new.email, ''),
    left(coalesce(meta ->> 'full_name', ''), 120),
    null,
    v_agency,
    nullif(left(coalesce(meta ->> 'position', ''), 120), ''),
    v_req::public.user_role,
    case when v_req is null then 'rejected' else 'pending' end,
    now(),
    case when v_req is null then 'No staff role was requested. Browsing the public portal needs no account.' end
  )
  on conflict (id) do nothing;
  return new;
end;
$$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Profile columns and constraints
-- ---------------------------------------------------------------------------
alter table public.profiles drop constraint if exists profiles_contractor_has_company;
alter table public.profiles drop constraint if exists profiles_requested_contractor_license_check;
alter table public.profiles drop constraint if exists profiles_requested_role_check;
alter table public.profiles
  add constraint profiles_requested_role_check
  check (requested_role is null or requested_role in ('dpwh_personnel', 'auditor'));
alter table public.profiles drop constraint if exists profiles_no_contractor_role;
alter table public.profiles add constraint profiles_no_contractor_role
  check (role is distinct from 'contractor');

drop index if exists public.profiles_contractor_idx;
drop index if exists public.profiles_requested_contractor_idx;
alter table public.profiles drop column if exists contractor_id;
alter table public.profiles drop column if exists requested_contractor_id;
alter table public.profiles drop column if exists requested_contractor_license;
