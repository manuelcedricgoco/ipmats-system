-- =============================================================================
-- 048 — Phase checklists drive progress; a phase at 100% is locked
--
-- The Liquidation tab describes every construction phase as a checklist of completed activities
-- ("Conducted initial site inspection, boundary verification, and topographic survey/staking", …).
-- A phase's weight is split in whole points over its items; ticking an item (with 1–3 photos)
-- is a progress report that adds the item's points to the phase. A trigger (section 3) keeps
-- project_phases.points = the points of the ticked items, and the items of a phase total its weight.
--
--   phase_checklist_items     The items of a phase. Ticked items say when, by whom and in which
--                             progress report. is_legacy marks the one ticked item the API seeds
--                             for points reported before 048 ("Progress reported before the
--                             checklist (P pts)"), so no project's progress changes.
--   progress_photos.checklist_item_id   The item a photo proves (NULL on photos before 048).
--
-- The 100% lock: a phase whose points equal its weight is complete. Its checklist, its planned
-- materials, new quantity entries of those materials, and its name, weight, planned dates and
-- points can no longer change (error 55000). Financial records and receipts are NOT locked:
-- receipts often arrive after the work and the Auditor still reviews them.
-- Exceptions: a profile deletion may still clear created_by / checked_by (on delete set null), and
-- the API may insert a ticked item on a complete phase (seeding the legacy item).
--
-- Default checklists and the legacy item are seeded by the API (services/checklist.js), so the
-- templates live in one place. Apply BEFORE deploying the API that reads the checklist. Idempotent.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Checklist items
-- ---------------------------------------------------------------------------
create table if not exists public.phase_checklist_items (
  id                 uuid primary key default gen_random_uuid(),
  phase_id           uuid not null references public.project_phases (id) on delete restrict,
  sequence_no        smallint not null check (sequence_no > 0),
  description        text not null check (char_length(trim(description)) between 10 and 300),
  points             smallint not null check (points >= 1),
  is_legacy          boolean not null default false,
  checked_at         date,
  checked_by         uuid references public.profiles (id) on delete set null,
  progress_update_id uuid references public.progress_updates (id),
  note               text check (char_length(note) <= 500),
  created_at         timestamptz not null default now(),
  constraint phase_checklist_items_order unique (phase_id, sequence_no) deferrable initially deferred,
  -- Ticked exactly when it has a report and a date (the legacy item may predate any report).
  constraint phase_checklist_items_checked check (
    (checked_at is null) = (progress_update_id is null)
    or (is_legacy and checked_at is not null)
  )
);
create index if not exists phase_checklist_items_phase_idx on public.phase_checklist_items (phase_id, sequence_no);
comment on table public.phase_checklist_items is
  'Completed-activity checklist of a construction phase. Items total the phase weight in whole points; the phase points are the points of its ticked items. Written only by the API.';

alter table public.progress_photos
  add column if not exists checklist_item_id uuid references public.phase_checklist_items (id) on delete set null;
create index if not exists progress_photos_checklist_item_idx on public.progress_photos (checklist_item_id);
comment on column public.progress_photos.checklist_item_id is
  'The checklist item this photo proves (1–3 per tick). NULL on photos from before 048.';

alter table public.phase_checklist_items enable row level security;
revoke all on public.phase_checklist_items from public, anon, authenticated;
grant select on public.phase_checklist_items to authenticated;
grant all on public.phase_checklist_items to service_role;
drop policy if exists "phase checklist items: staff read" on public.phase_checklist_items;
create policy "phase checklist items: staff read" on public.phase_checklist_items
  for select to authenticated using ((select private.is_staff()));

-- ---------------------------------------------------------------------------
-- 2. The 100% lock
-- ---------------------------------------------------------------------------
create or replace function private.phase_is_complete(p_phase_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce((select ph.points >= ph.weight from public.project_phases ph where ph.id = p_phase_id), false);
$$;

create or replace function private.raise_phase_complete()
returns void
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'This phase is complete (100%%); it can no longer be changed.' using errcode = '55000';
end;
$$;

-- Checklist items of a complete phase.
create or replace function private.lock_phase_checklist_items()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Seeding the ticked legacy item of a phase reported before 048.
  if tg_op = 'INSERT' and new.checked_at is not null then
    return new;
  end if;
  -- A profile deletion clears checked_by (on delete set null).
  if tg_op = 'UPDATE' and old.checked_by is not null and new.checked_by is null
    and (to_jsonb(new) - 'checked_by') = (to_jsonb(old) - 'checked_by') then
    return new;
  end if;
  if private.phase_is_complete(case when tg_op = 'DELETE' then old.phase_id else new.phase_id end)
    or (tg_op = 'UPDATE' and private.phase_is_complete(old.phase_id)) then
    perform private.raise_phase_complete();
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

drop trigger if exists phase_checklist_items_lock on public.phase_checklist_items;
create trigger phase_checklist_items_lock
  before insert or update or delete on public.phase_checklist_items
  for each row execute function private.lock_phase_checklist_items();

-- Planned materials of a complete phase.
create or replace function private.lock_phase_materials()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- A profile deletion clears created_by (on delete set null).
  if tg_op = 'UPDATE' and old.created_by is not null and new.created_by is null
    and (to_jsonb(new) - 'created_by') = (to_jsonb(old) - 'created_by') then
    return new;
  end if;
  if private.phase_is_complete(case when tg_op = 'DELETE' then old.phase_id else new.phase_id end)
    or (tg_op = 'UPDATE' and private.phase_is_complete(old.phase_id)) then
    perform private.raise_phase_complete();
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

drop trigger if exists phase_materials_lock on public.phase_materials;
create trigger phase_materials_lock
  before insert or update or delete on public.phase_materials
  for each row execute function private.lock_phase_materials();

-- New installed/used entries of a complete phase's materials (the history is append-only, 042).
create or replace function private.lock_phase_material_entries()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if private.phase_is_complete((select m.phase_id from public.phase_materials m where m.id = new.material_id)) then
    perform private.raise_phase_complete();
  end if;
  return new;
end;
$$;

drop trigger if exists phase_material_entries_lock on public.phase_material_entries;
create trigger phase_material_entries_lock
  before insert on public.phase_material_entries
  for each row execute function private.lock_phase_material_entries();

-- The phase itself: no removal and no change of what defines it once complete. Runs before
-- project_phases_points (035, alphabetical order), so accomplishment is checked too.
create or replace function private.lock_project_phases()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.points < old.weight then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  if tg_op = 'DELETE'
    or new.name is distinct from old.name
    or new.weight is distinct from old.weight
    or new.planned_start is distinct from old.planned_start
    or new.planned_end is distinct from old.planned_end
    or new.points is distinct from old.points
    or new.accomplishment is distinct from old.accomplishment then
    perform private.raise_phase_complete();
  end if;
  return new;
end;
$$;

drop trigger if exists project_phases_lock on public.project_phases;
create trigger project_phases_lock
  before update or delete on public.project_phases
  for each row execute function private.lock_project_phases();

-- ---------------------------------------------------------------------------
-- 3. The phase points come from the ticked items (the database is the source of truth)
-- ---------------------------------------------------------------------------
-- Every write of a checklist item recomputes its phase: points = the points of the ticked items,
-- actual_start = the first tick, actual_end = the last tick once every point is done (cleared
-- otherwise). Two ticks at the same time therefore both count. Phases without a checklist are
-- never touched. A phase already at these values is not updated (so a complete phase is never
-- written and its lock is not hit when the API seeds its legacy item).
create or replace function private.sync_phase_points_from_checklist()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_phase uuid;
  v_sum integer;
  v_date date;
begin
  for v_phase in
    select distinct x from unnest(array[
      case when tg_op <> 'INSERT' then old.phase_id end,
      case when tg_op <> 'DELETE' then new.phase_id end
    ]) as x where x is not null
  loop
    select coalesce(sum(i.points), 0), max(i.checked_at) into v_sum, v_date from public.phase_checklist_items i where i.phase_id = v_phase and i.checked_at is not null;
    update public.project_phases ph
      set points = v_sum,
          actual_start = case when v_sum > 0 then coalesce(ph.actual_start, v_date) else ph.actual_start end,
          actual_end = case when v_sum >= ph.weight then coalesce(ph.actual_end, v_date) else null end
    where ph.id = v_phase
      and (ph.points is distinct from v_sum
        or (v_sum > 0 and ph.actual_start is null)
        or (v_sum >= ph.weight and ph.actual_end is null)
        or (v_sum < ph.weight and ph.actual_end is not null));
  end loop;
  return null;
end;
$$;

drop trigger if exists phase_checklist_items_points on public.phase_checklist_items;
create trigger phase_checklist_items_points
  after insert or update or delete on public.phase_checklist_items
  for each row execute function private.sync_phase_points_from_checklist();
