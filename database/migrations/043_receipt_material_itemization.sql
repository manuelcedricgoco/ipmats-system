-- Receipt itemization and private site-photo evidence, added after phase materials (042).

create table public.finance_receipt_items (
  id                 uuid primary key default gen_random_uuid(),
  receipt_id         uuid not null references public.finance_receipts (id) on delete cascade,
  phase_material_id  uuid not null references public.phase_materials (id) on delete restrict,
  purchase_quantity  numeric(14, 3) not null check (purchase_quantity > 0),
  unit_price         numeric(15, 4) not null check (unit_price > 0),
  line_total         numeric(25, 2) generated always as (round(purchase_quantity * unit_price, 2)) stored,
  created_at         timestamptz not null default now(),
  constraint finance_receipt_item_total_limit check (line_total <= 9999999999999.99)
);
create index finance_receipt_items_receipt_idx on public.finance_receipt_items (receipt_id, id);
create index finance_receipt_items_material_idx on public.finance_receipt_items (phase_material_id, receipt_id);

create or replace function public.guard_finance_receipt_item()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_receipt_project uuid;
  v_material_project uuid;
  v_receipt_status text;
begin
  if pg_trigger_depth() > 1 then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  if tg_op <> 'INSERT' then
    raise exception 'Receipt material items cannot be changed after upload.'
      using errcode = '55000';
  end if;

  select r.project_id, r.status
    into v_receipt_project, v_receipt_status
  from public.finance_receipts r
  where r.id = new.receipt_id;
  select p.project_id
    into v_material_project
  from public.phase_materials m
  join public.project_phases p on p.id = m.phase_id
  where m.id = new.phase_material_id;

  if v_receipt_project is null or v_material_project is null or v_receipt_project <> v_material_project then
    raise exception 'Receipt items must refer to a material planned for the same project.'
      using errcode = 'P0001';
  end if;
  if v_receipt_status <> 'submitted' then
    raise exception 'Material items can only be added to a submitted receipt.'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger finance_receipt_items_guard
  before insert or update or delete on public.finance_receipt_items
  for each row execute function public.guard_finance_receipt_item();

create table public.phase_material_photos (
  id           uuid primary key default gen_random_uuid(),
  entry_id     uuid not null references public.phase_material_entries (id) on delete cascade,
  project_id   uuid not null references public.projects (id) on delete cascade,
  storage_path text not null unique,
  size_bytes   integer not null check (size_bytes > 0),
  uploaded_by  uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now()
);
create index phase_material_photos_entry_idx on public.phase_material_photos (entry_id, created_at);

alter table public.finance_receipt_items enable row level security;
alter table public.phase_material_photos enable row level security;
revoke all on public.finance_receipt_items, public.phase_material_photos from public, anon, authenticated;
grant select on public.finance_receipt_items, public.phase_material_photos to authenticated;
grant all on public.finance_receipt_items, public.phase_material_photos to service_role;

create policy "receipt material items: staff read" on public.finance_receipt_items
  for select to authenticated using ((select private.is_staff()));
create policy "phase material photos: staff read" on public.phase_material_photos
  for select to authenticated using ((select private.is_staff()));

-- Keep 042's seven-argument RPC available for older callers. New callers pass the photo metadata
-- explicitly to this overload, which creates the entry and its photos in the same transaction.
create function public.record_phase_material_entry(
  p_project_id uuid,
  p_material_id uuid,
  p_entry_date date,
  p_entry_type text,
  p_quantity_delta numeric,
  p_note text,
  p_created_by uuid,
  p_photos jsonb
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
  if p_photos is null or jsonb_typeof(p_photos) <> 'array' then
    raise exception 'Site photos must be a JSON array.'
      using errcode = '22023';
  end if;
  if jsonb_array_length(p_photos) > 3 then
    raise exception 'At most 3 site photos can be attached to a material entry.'
      using errcode = '22023';
  end if;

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

  insert into public.phase_material_photos (
    entry_id, project_id, storage_path, size_bytes, uploaded_by
  )
  select v_entry_id, p_project_id, photo.storage_path, photo.size_bytes, photo.uploaded_by
  from jsonb_to_recordset(p_photos) as photo(
    storage_path text,
    size_bytes integer,
    uploaded_by uuid
  );

  return v_entry_id;
end;
$$;

revoke all on function public.guard_finance_receipt_item() from public, anon, authenticated;
revoke all on function public.record_phase_material_entry(uuid, uuid, date, text, numeric, text, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.record_phase_material_entry(uuid, uuid, date, text, numeric, text, uuid, jsonb) to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('phase-material-photos', 'phase-material-photos', false, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
