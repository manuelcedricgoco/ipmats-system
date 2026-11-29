-- 037: identity verification for Auditor and PACC account requests.
-- Apply this migration in the Supabase SQL editor before deploying the app changes.

alter table public.profiles
  add column if not exists verification_document_path text,
  add column if not exists verification_document_uploaded_at timestamptz;

alter table public.profiles drop constraint if exists profiles_requested_role_check;
alter table public.profiles
  add constraint profiles_requested_role_check
  check (requested_role is null or requested_role in ('dpwh_personnel', 'auditor', 'pacc'));

comment on column public.profiles.verification_document_path is
  'Private identity document path for pending Auditor or PACC access requests; never a public URL.';
comment on column public.profiles.verification_document_uploaded_at is
  'When the applicant uploaded the private identity document.';

-- A public-facing office record used as the default for Auditor and PACC applications.
insert into public.agencies (code, name, office_type, address)
values ('NATIONAL-GOVERNMENT-OFFICES', 'National Government Offices', 'other', null)
on conflict (code) do update
set name = excluded.name,
    office_type = excluded.office_type,
    is_active = true;

-- handle_new_user never grants a role. Auditor and PACC requests remain pending for Admin review.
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
  if v_req is not null and v_req not in ('dpwh_personnel', 'auditor', 'pacc') then
    v_req := null;
  end if;

  if (meta ->> 'agency_id') ~ '^[0-9]{1,4}$' then
    select a.id into v_agency
    from public.agencies a
    where a.id = (meta ->> 'agency_id')::smallint and a.is_active;
  end if;

  if v_req in ('auditor', 'pacc') and v_agency is null then
    select a.id into v_agency
    from public.agencies a
    where a.code = 'NATIONAL-GOVERNMENT-OFFICES' and a.is_active;
  end if;

  insert into public.profiles (
    id, email, full_name, role, agency_id, position, requested_role,
    approval_status, requested_at, review_note
  )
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

-- ID images are served only through the authenticated API using the service role.
-- No anon/authenticated Storage policies are added for this bucket.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'identity-verifications',
  'identity-verifications',
  false,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp']::text[]
)
on conflict (id) do update
set name = excluded.name,
    public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;
