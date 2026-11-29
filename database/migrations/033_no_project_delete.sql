-- =============================================================================
-- 033 — Projects are never deleted
--
-- A project's records (phases, progress, finance, photos, documents, flags, findings, bidding) stay
-- for audits and PACC investigations. The API has no project delete any more, and the deletion
-- requests of 027 are gone with it:
--   * a BEFORE DELETE trigger on public.projects refuses every delete, the service role included
--     (TRUNCATE does not fire it: that is a database administrator's tool, not the app's);
--   * public.project_deletion_requests is dropped.
-- Wrong photos, finance records, documents and receipts can still be deleted by the System
-- Administrator through the API, as before.
--
-- Apply AFTER the API without the project delete is deployed (the API before it reads the
-- deletion-requests table on every project page). Idempotent.
-- =============================================================================

create or replace function private.refuse_project_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Projects are never deleted: their records stay for audits and PACC investigations.'
    using errcode = 'P0001';
end;
$$;

drop trigger if exists projects_no_delete on public.projects;
create trigger projects_no_delete
  before delete on public.projects
  for each row execute function private.refuse_project_delete();

drop table if exists public.project_deletion_requests;
