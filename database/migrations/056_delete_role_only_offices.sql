-- =============================================================================
-- 056 — Delete the retired role-only offices (2026-12-02)
--
-- 039 deactivated "Commission on Audit" and "National Government Offices": Auditor and PACC
-- accounts have no implementing office. The rows were kept, so they still appeared in office
-- dropdowns that list every agency. Nothing references them any more (no project, no profile),
-- so they are removed for good. Any profile still pointing at one is detached first
-- (profiles.agency_id is ON DELETE SET NULL anyway); projects.agency_id is ON DELETE RESTRICT,
-- so the delete fails loudly instead of orphaning a project if one was ever assigned to them.
-- =============================================================================

update public.profiles
set agency_id = null
where agency_id in (
  select id from public.agencies
  where code in ('COMMISSION-ON-AUDIT', 'NATIONAL-GOVERNMENT-OFFICES')
);

delete from public.agencies
where code in ('COMMISSION-ON-AUDIT', 'NATIONAL-GOVERNMENT-OFFICES');
