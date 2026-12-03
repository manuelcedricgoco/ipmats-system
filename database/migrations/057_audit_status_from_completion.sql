-- =============================================================================
-- 057 — Audit status follows the Auditor's completion verification (2026-12-03)
--
-- Until now projects.audit_status changed only when an Auditor reviewed the flag or added a
-- finding. A project whose completion the Auditor verified still showed "Not audited". From now
-- on the API sets audit_status = 'verified' when an Auditor verifies the completion (and the
-- project is still 'not_audited' or 'under_review'). This brings the existing projects in line:
-- every Completed project whose latest Auditor completion decision is 'verified'.
-- =============================================================================

update public.projects p
set audit_status = 'verified'
where p.status = 'completed'
  and p.audit_status in ('not_audited', 'under_review')
  and (
    select v.decision
    from public.completion_verifications v
    where v.project_id = p.id and v.verifier_role = 'auditor'
    order by v.created_at desc
    limit 1
  ) = 'verified';
