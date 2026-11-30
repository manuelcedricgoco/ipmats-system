-- =============================================================================
-- 052 — The public portal shows a project's flag right away (no more "Under review")
--
-- Until now (021) projects.public_flag was NULL until an Auditor or Admin had confirmed or
-- overridden the automatic flag, and the portal said "Under review" meanwhile. Decision
-- (1 Dec 2026): as soon as DPWH Personnel upload or update a project, the public sees its flag.
--
-- projects.public_flag stays a GENERATED column, now simply current_flag:
--   * never reviewed  -> the automatic flag (current_flag follows auto_flag)
--   * reviewed        -> the Auditor's decision (confirm / override); when the automatic flag
--                        changes afterwards current_flag never drops below the Auditor's last
--                        decision (019), so neither does the public flag
--   * not evaluated   -> NULL (a project the automatic evaluation has not run on yet)
-- The Auditor still reviews flags (flag_review_status, flag_reviews) and PACC's "Auditor-confirmed
-- Red" now reads flag_review_status + current_flag instead of public_flag (API).
-- anon still reads public_flag only: auto_flag, the reasons and the review status stay staff-only.
--
-- A generated column's expression cannot be changed in place on every Postgres version, so the
-- view is dropped, the column re-created and the view re-created exactly as in 030 (same columns,
-- same order, security_invoker, grants of 016). Nothing else depends on v_public_projects.
--
-- Idempotent: safe to run again.
-- =============================================================================

drop view if exists public.v_public_projects;

alter table public.projects drop column if exists public_flag;

alter table public.projects
  add column public_flag public.flag_color
  generated always as (current_flag) stored;

comment on column public.projects.public_flag is
  'Flag shown on the public portal: current_flag (the automatic flag, or the Auditor''s decision once reviewed). NULL only before the first evaluation. Generated; never written directly.';

grant select (public_flag) on public.projects to anon;

-- Public view: 030's definition, unchanged.
create view public.v_public_projects with (security_invoker = true) as
select
  p.id, p.project_code, p.name, p.description, p.project_type, p.status, p.contract_amount,
  p.notice_to_proceed, p.duration_days, p.target_completion_date, p.actual_completion_date,
  p.latitude, p.longitude, p.overall_progress, p.updated_at,
  p.municipality_id, m.name as municipality_name,
  p.barangay_id, b.name as barangay_name,
  p.agency_id, a.name as agency_name,
  p.contractor_id, c.name as contractor_name,
  coalesce(img.image_count, 0::bigint) as image_count,
  img.latest_inspection_date,
  p.public_flag,
  p.pacc_public_status,
  p.completion_verified_at
from public.projects p
join public.municipalities m on m.id = p.municipality_id
left join public.barangays b on b.id = p.barangay_id
join public.agencies a on a.id = p.agency_id
left join public.contractors c on c.id = p.contractor_id
left join lateral (
  select count(*) as image_count, max(i.inspection_date) as latest_inspection_date
  from public.site_images i where i.project_id = p.id and i.is_public
) img on true;

revoke all on public.v_public_projects from public, anon, authenticated, service_role;
grant select on public.v_public_projects to anon, service_role;
