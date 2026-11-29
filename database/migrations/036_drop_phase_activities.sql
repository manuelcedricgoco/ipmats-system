-- =============================================================================
-- 036 — Sub-activities removed
--
-- 035 replaced the sub-activities of 030 with whole-number points per phase, proven by 1–3
-- photos and a note for every phase that changes in a report. Nothing reads or writes the
-- sub-activities any more:
--   * public.phase_activities is dropped (with its policies, index and trigger);
--   * progress_updates.activity_snapshot is dropped (it was [] on every report: no project
--     ever had sub-activities).
--
-- Apply AFTER the API without sub-activities is deployed (the API before it reads both on
-- every phase and progress page). Idempotent.
-- =============================================================================

drop table if exists public.phase_activities;

alter table public.progress_updates drop column if exists activity_snapshot;
