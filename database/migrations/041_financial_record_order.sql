-- 041: allow DPWH Personnel to reorder a project's financial records.

alter table public.financial_records
  add column if not exists display_order integer;

with ranked as (
  select
    id,
    (row_number() over (
      partition by project_id
      order by record_date desc, created_at desc, id desc
    ) - 1)::integer as display_order
  from public.financial_records
)
update public.financial_records r
set display_order = ranked.display_order
from ranked
where r.id = ranked.id
  and r.display_order is null;

alter table public.financial_records
  alter column display_order set default 0,
  alter column display_order set not null;

create index if not exists financial_records_project_order_idx
  on public.financial_records (project_id, display_order);

create or replace function public.prepend_financial_record_order()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1
  from public.projects p
  where p.id = new.project_id
  for update;

  update public.financial_records
  set display_order = display_order + 1
  where project_id = new.project_id;

  new.display_order := 0;
  return new;
end;
$$;

drop trigger if exists financial_records_prepend_order on public.financial_records;
create trigger financial_records_prepend_order
  before insert on public.financial_records
  for each row execute function public.prepend_financial_record_order();

create or replace function public.reorder_financial_records(p_project_id uuid, p_record_ids uuid[])
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  expected_count integer;
  requested_count integer;
begin
  perform 1
  from public.projects p
  where p.id = p_project_id
  for update;
  if not found then
    return false;
  end if;

  perform 1
  from public.financial_records r
  where r.project_id = p_project_id
  for update;

  select count(*) into expected_count
  from public.financial_records r
  where r.project_id = p_project_id;

  if p_record_ids is null or cardinality(p_record_ids) <> expected_count then
    return false;
  end if;

  select count(distinct requested.id) into requested_count
  from unnest(p_record_ids) as requested(id);
  if requested_count <> expected_count then
    return false;
  end if;

  if exists (
    select 1
    from unnest(p_record_ids) as requested(id)
    left join public.financial_records r
      on r.id = requested.id
      and r.project_id = p_project_id
    where r.id is null
  ) then
    return false;
  end if;

  update public.financial_records r
  set display_order = requested.ordinality::integer - 1
  from unnest(p_record_ids) with ordinality as requested(id, ordinality)
  where r.project_id = p_project_id
    and r.id = requested.id;

  return true;
end;
$$;

revoke all on function public.reorder_financial_records(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.reorder_financial_records(uuid, uuid[]) to service_role;
