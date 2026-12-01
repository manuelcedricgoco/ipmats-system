-- =============================================================================
-- 054 — Checklist items "Removed from scope" (owner decision 2026-12-02)
--
-- Work taken out of the contract (a deductive variation order) left its checklist item open forever, so the phase
-- and the project could never complete. The System Administrator may now close an OPEN item as removed from scope,
-- with a reason. It is an ordinary progress report (like a tick, without photos): the item gets checked_at /
-- checked_by / progress_update_id, so its points count (048 trigger phase_checklist_items_points), and these columns
-- label it everywhere. Undoing it (untick, while the phase is not complete) clears them. Re-runnable.
-- =============================================================================

alter table public.phase_checklist_items add column if not exists removed_from_scope boolean not null default false;
alter table public.phase_checklist_items add column if not exists removed_reason text;

alter table public.phase_checklist_items drop constraint if exists phase_checklist_items_removed;
alter table public.phase_checklist_items
  add constraint phase_checklist_items_removed check (
    (not removed_from_scope and removed_reason is null)
    or (removed_from_scope and checked_at is not null and char_length(trim(removed_reason)) between 10 and 500)
  );

comment on column public.phase_checklist_items.removed_from_scope is
  'Closed by the System Administrator because the work was removed from the contract (054); its points count, it is labelled in the checklist, reports and annex.';
comment on column public.phase_checklist_items.removed_reason is 'Why the work was removed from scope (10–500 characters), e.g. the deductive variation order.';
