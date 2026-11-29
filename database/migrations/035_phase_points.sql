-- =============================================================================
-- 035 — Phase progress in whole-number points, with photos per phase
--
-- A phase's weight is its share of the project in points (whole numbers; the weights total 100).
-- Its progress is how many of those points are done: "8 / 15" for Site Preparation means 8 of its
-- 15 points. The project's overall progress is the sum of the points (at most 99 until the
-- Auditor and PACC verify the completion, 030), so it is always a whole number.
--
--   project_phases.points      Points done, 0 … weight (whole number). Written by the API.
--   project_phases.accomplishment  Kept as the matching % (points × 100 ÷ weight) by the trigger
--                              below, so everything that reads a phase's % (flags, completion,
--                              reports, the public view) keeps working. Never written directly
--                              any more; a write of it alone (the API before 035) is turned into
--                              points.
--   progress_updates.phase_changes  What changed in each phase of a report:
--                              [{ phase_id, sequence_no, name, weight, from, to, note }]
--                              (note: what was finished). [] on reports from before 035.
--   progress_photos.phase_id   The phase a reference photo proves (1–3 per changed phase,
--                              checked by the API). NULL on photos from before 035.
--
-- Data: every phase gets points from its current % (rounded; a phase below 100% stays below its
-- weight), the % is re-derived from the points, and each project's overall progress becomes the
-- sum of its points (capped at 99 until verified). Weights are already whole numbers.
--
-- Apply BEFORE deploying the API that reports points (it reads every new column). Additive: the
-- API before it keeps working (the trigger keeps points and % together). Idempotent.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Points on the phases
-- ---------------------------------------------------------------------------
alter table public.project_phases add column if not exists points smallint not null default 0;

alter table public.project_phases drop constraint if exists project_phases_whole_weight;
alter table public.project_phases
  add constraint project_phases_whole_weight check (weight = trunc(weight));

comment on column public.project_phases.points is
  'Points done in this phase, 0 to its weight (whole numbers). The project''s overall progress is the sum of the points of its phases.';
comment on column public.project_phases.accomplishment is
  'The phase''s % (points × 100 ÷ weight), kept by the trigger project_phases_points.';

-- Points from a % (the old way of reporting): rounded, but a phase below 100% stays below its weight.
create or replace function private.points_from_percent(p_weight numeric, p_percent numeric)
returns smallint
language sql
immutable
set search_path = ''
as $$
  select case
    when p_percent >= 100 then p_weight
    else greatest(0, least(round(p_weight * p_percent / 100), p_weight - 1))
  end::smallint;
$$;

-- Keeps points and accomplishment together: points are the record; the % follows them.
create or replace function private.sync_phase_points()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.points = 0 and new.accomplishment > 0 then
      new.points := private.points_from_percent(new.weight, new.accomplishment);
    end if;
  elsif new.points is not distinct from old.points and new.accomplishment is distinct from old.accomplishment then
    new.points := private.points_from_percent(new.weight, new.accomplishment);
  end if;
  if new.points < 0 or new.points > new.weight then
    raise exception 'A phase''s points are 0 to its weight (% points).', new.weight using errcode = '23514';
  end if;
  new.accomplishment := round(new.points * 100.0 / new.weight, 2);
  return new;
end;
$$;

-- Existing phases first (before the trigger, so the % they had decides their points).
update public.project_phases
set points = private.points_from_percent(weight, accomplishment)
where points = 0 and accomplishment > 0;

drop trigger if exists project_phases_points on public.project_phases;
create trigger project_phases_points
  before insert or update on public.project_phases
  for each row execute function private.sync_phase_points();

-- Re-derive the % from the points where it differs (fires the trigger).
update public.project_phases set points = points
where accomplishment is distinct from round(points * 100.0 / weight, 2);

alter table public.project_phases drop constraint if exists project_phases_points_range;
alter table public.project_phases
  add constraint project_phases_points_range check (points >= 0 and points <= weight);

-- ---------------------------------------------------------------------------
-- 2. What changed in each phase of a report, and the photos per phase
-- ---------------------------------------------------------------------------
alter table public.progress_updates
  add column if not exists phase_changes jsonb not null default '[]'::jsonb;
comment on column public.progress_updates.phase_changes is
  'Phases whose points changed in this report: [{ phase_id, sequence_no, name, weight, from, to, note }].';

alter table public.progress_photos
  add column if not exists phase_id uuid references public.project_phases (id) on delete set null;
create index if not exists progress_photos_phase_idx on public.progress_photos (phase_id);
comment on column public.progress_photos.phase_id is
  'The phase this photo proves (1–3 photos per changed phase). NULL on photos from before 035.';

-- ---------------------------------------------------------------------------
-- 3. Overall progress = the sum of the points (whole numbers, at most 99 until verified)
-- ---------------------------------------------------------------------------
update public.projects p
set overall_progress = case when p.completion_verified_at is null then least(s.total, 99) else s.total end
from (select project_id, sum(points) as total from public.project_phases group by project_id) s
where s.project_id = p.id
  and p.overall_progress is distinct from (case when p.completion_verified_at is null then least(s.total, 99) else s.total end);

update public.projects set planned_progress = round(planned_progress) where planned_progress <> round(planned_progress);
