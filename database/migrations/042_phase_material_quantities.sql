-- Phase-level material plans and append-only installed/used quantity history.

create table public.phase_materials (
  id               uuid primary key default gen_random_uuid(),
  phase_id         uuid not null references public.project_phases (id) on delete restrict,
  name             text not null check (length(trim(name)) between 2 and 100),
  specification    text not null default '' check (length(specification) <= 120),
  unit             text not null check (length(trim(unit)) between 1 and 24),
  planned_quantity numeric(14, 3) not null check (planned_quantity > 0),
  created_by       uuid references public.profiles (id) on delete set null,
  created_at       timestamptz not null default now()
);

create unique index phase_materials_phase_item_idx
  on public.phase_materials (phase_id, lower(name), lower(specification), lower(unit));
create index phase_materials_phase_idx on public.phase_materials (phase_id, created_at, id);

create table public.phase_material_entries (
  id             uuid primary key default gen_random_uuid(),
  material_id    uuid not null references public.phase_materials (id) on delete restrict,
  entry_date     date not null,
  entry_type     text not null check (entry_type in ('usage', 'adjustment')),
  quantity_delta numeric(14, 3) not null check (quantity_delta <> 0),
  note           text,
  created_by     uuid references public.profiles (id) on delete set null,
  created_at     timestamptz not null default now(),
  constraint phase_material_entry_type_quantity check (
    (entry_type = 'usage' and quantity_delta > 0)
    or (entry_type = 'adjustment' and length(trim(coalesce(note, ''))) between 5 and 500)
  ),
  constraint phase_material_entry_note_length check (note is null or length(note) <= 500)
);
create index phase_material_entries_material_date_idx
  on public.phase_material_entries (material_id, entry_date desc, created_at desc);

alter table public.phase_materials enable row level security;
alter table public.phase_material_entries enable row level security;
revoke all on public.phase_materials, public.phase_material_entries from public, anon, authenticated;
grant select on public.phase_materials, public.phase_material_entries to authenticated;
grant all on public.phase_materials, public.phase_material_entries to service_role;

create policy "phase materials: staff read" on public.phase_materials
  for select to authenticated using ((select private.is_staff()));
create policy "phase material entries: staff read" on public.phase_material_entries
  for select to authenticated using ((select private.is_staff()));
create or replace function public.prevent_phase_material_entry_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if old.created_by is not null
      and new.created_by is null
      and (to_jsonb(new) - 'created_by') = (to_jsonb(old) - 'created_by') then
      return new;
    end if;
  end if;
  raise exception 'Material quantity history is append-only.'
    using errcode = '55000';
end;
$$;

create trigger phase_material_entries_append_only
  before update or delete on public.phase_material_entries
  for each row execute function public.prevent_phase_material_entry_mutation();

create or replace function public.record_phase_material_entry(
  p_project_id uuid,
  p_material_id uuid,
  p_entry_date date,
  p_entry_type text,
  p_quantity_delta numeric,
  p_note text,
  p_created_by uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_verified_at timestamptz;
  v_installed numeric;
  v_entry_id uuid;
begin
  select p.completion_verified_at
    into v_verified_at
  from public.projects p
  where p.id = p_project_id
  for update;

  if not found then
    return null;
  end if;
  if v_verified_at is not null then
    raise exception 'This project''s completion was verified; its material quantities can no longer change.'
      using errcode = '55000';
  end if;

  perform 1
  from public.phase_materials m
  join public.project_phases ph on ph.id = m.phase_id
  where m.id = p_material_id and ph.project_id = p_project_id
  for update of m;
  if not found then
    return null;
  end if;

  select coalesce(sum(e.quantity_delta), 0)
    into v_installed
  from public.phase_material_entries e
  where e.material_id = p_material_id;

  if v_installed + p_quantity_delta < 0 then
    raise exception 'This adjustment cannot make the installed/used total negative.'
      using errcode = '55000';
  end if;

  insert into public.phase_material_entries (
    material_id, entry_date, entry_type, quantity_delta, note, created_by
  ) values (
    p_material_id, p_entry_date, p_entry_type, p_quantity_delta, nullif(trim(p_note), ''), p_created_by
  )
  returning id into v_entry_id;

  return v_entry_id;
end;
$$;

revoke all on function public.record_phase_material_entry(uuid, uuid, date, text, numeric, text, uuid) from public, anon, authenticated;
grant execute on function public.record_phase_material_entry(uuid, uuid, date, text, numeric, text, uuid) to service_role;
