-- 039: Auditor and PACC registrations do not belong to implementing offices.
-- Retire the role-only office rows while preserving any historical project references.

update public.profiles p
set agency_id = null
where p.agency_id in (
  select a.id
  from public.agencies a
  where a.code in ('COMMISSION-ON-AUDIT', 'NATIONAL-GOVERNMENT-OFFICES')
)
and (
  p.requested_role::text in ('auditor', 'pacc')
  or p.role::text in ('auditor', 'pacc')
);

update public.agencies
set is_active = false
where code in ('COMMISSION-ON-AUDIT', 'NATIONAL-GOVERNMENT-OFFICES');

-- Enforce the same role rules when Supabase creates a profile from Auth metadata.
-- Auditor and PACC profiles have no implementing office; DPWH Personnel must select
-- an active District Engineering Office or Field Office.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  meta      jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_req     text := meta ->> 'requested_role';
  v_agency  smallint;
  v_position text;
begin
  if v_req is not null and v_req not in ('dpwh_personnel', 'auditor', 'pacc') then
    v_req := null;
  end if;

  if v_req = 'dpwh_personnel' then
    v_position := 'Engineer';
    if (meta ->> 'agency_id') ~ '^[0-9]{1,4}$' then
      select a.id into v_agency
      from public.agencies a
      where a.id = (meta ->> 'agency_id')::smallint
        and a.is_active
        and a.office_type in ('district_engineering_office', 'field_office');
    end if;
  elsif v_req = 'auditor' then
    v_position := 'Auditor';
  elsif v_req = 'pacc' then
    v_position := 'Investigator';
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
    v_position,
    v_req::public.user_role,
    case when v_req is null then 'rejected' else 'pending' end,
    now(),
    case when v_req is null then 'No staff role was requested. Browsing the public portal needs no account.' end
  )
  on conflict (id) do nothing;
  return new;
end;
$$;
