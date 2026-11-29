-- 038: role-specific offices and fixed registration designations.
-- Apply after 037 and before deploying the registration changes.

insert into public.agencies (code, name, office_type, address)
values ('COMMISSION-ON-AUDIT', 'Commission on Audit', 'other', null)
on conflict (code) do update
set name = excluded.name,
    office_type = excluded.office_type,
    is_active = true;

-- Keep registration office and position rules on the server as well as in the form:
-- DPWH applicants choose an active DPWH DEO / Field Office; Auditor and PACC values are fixed.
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
    select a.id into v_agency
    from public.agencies a
    where a.code = 'COMMISSION-ON-AUDIT' and a.is_active;
  elsif v_req = 'pacc' then
    v_position := 'Investigator';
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
