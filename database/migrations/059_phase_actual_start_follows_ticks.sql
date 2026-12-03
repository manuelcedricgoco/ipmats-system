-- 059 — A phase's actual start follows its ticked checklist items.
--
-- Bug (048): sync_phase_points_from_checklist set actual_start once and never changed it again.
-- An item ticked with the wrong date, undone ("wrong date") and ticked again with the right date
-- left the phase on the wrong date: the checklist said "Done Dec 4, 2026" while Phases & progress
-- said "Nov 15, 2026 – ongoing". Undoing every tick also left the phase "started".
--
-- Now, every write of a checklist item recomputes its phase from the items that are ticked now:
--   actual_start = the earliest tick (none ticked: null, "Not started")
--   actual_end   = unchanged rule: the last tick once every point is done, cleared otherwise
-- Exception: a phase with a ticked legacy item (progress reported before 048) keeps the start it
-- already has, because the legacy item's date is the phase's LAST change before 048, not its start.
--
-- The lock of a complete phase (048, lock_project_phases) does not cover actual_start, and a
-- complete phase cannot be ticked or unticked, so its dates are not touched by the trigger.
-- Additive and safe to run again. Apply before or after the API: no API change goes with it.

create or replace function private.sync_phase_points_from_checklist()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_phase uuid;
  v_sum integer;
  v_first date;
  v_last date;
  v_legacy boolean;
begin
  for v_phase in
    select distinct x from unnest(array[
      case when tg_op <> 'INSERT' then old.phase_id end,
      case when tg_op <> 'DELETE' then new.phase_id end
    ]) as x where x is not null
  loop
    select coalesce(sum(i.points), 0), min(i.checked_at), max(i.checked_at), coalesce(bool_or(i.is_legacy), false)
      into v_sum, v_first, v_last, v_legacy
      from public.phase_checklist_items i
     where i.phase_id = v_phase and i.checked_at is not null;
    update public.project_phases ph
      set points = v_sum,
          actual_start = s.start_date,
          actual_end = case when v_sum >= ph.weight then coalesce(ph.actual_end, v_last) else null end
      from (
        select p.id,
               case
                 when v_sum = 0 then null
                 when v_legacy then coalesce(p.actual_start, v_first)
                 else v_first
               end as start_date
          from public.project_phases p
         where p.id = v_phase
      ) s
    where ph.id = s.id
      and (ph.points is distinct from v_sum
        or ph.actual_start is distinct from s.start_date
        or (v_sum >= ph.weight and ph.actual_end is null)
        or (v_sum < ph.weight and ph.actual_end is not null));
  end loop;
  return null;
end;
$$;

-- Correct the phases already saved with a start that no longer matches their ticks.
-- Only phases that have a checklist and are not complete (a complete phase's ticks cannot change).
with t as (
  select i.phase_id,
         coalesce(sum(i.points) filter (where i.checked_at is not null), 0) as pts,
         min(i.checked_at) as first_tick,
         coalesce(bool_or(i.is_legacy) filter (where i.checked_at is not null), false) as legacy
    from public.phase_checklist_items i
   group by i.phase_id
), fix as (
  select ph.id,
         case
           when t.pts = 0 then null
           when t.legacy then coalesce(ph.actual_start, t.first_tick)
           else t.first_tick
         end as start_date
    from public.project_phases ph
    join t on t.phase_id = ph.id
   where ph.points < ph.weight
)
update public.project_phases ph
   set actual_start = fix.start_date
  from fix
 where ph.id = fix.id
   and ph.actual_start is distinct from fix.start_date;
