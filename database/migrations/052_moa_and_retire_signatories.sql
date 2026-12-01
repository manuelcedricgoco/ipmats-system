-- =============================================================================
-- 052 — Memorandum of Agreement (DPWH ↔ Contractor) for wet signing; retire typed report signatories
--
-- Signatures in IPMATS are handwritten (050). This migration:
--   1. lets report_signings hold a project's MOA (report_type 'moa'): DPWH Personnel generate it from the
--      project and contractor data, print it, have it signed by hand (DPWH, the Contractor and two witnesses),
--      and upload the signed copy (a file or page photos combined into one PDF by the API). The Auditor accepts
--      or returns it, exactly like the signed reports. Its ref no. is MOA-<year>-<6 digits> (reports keep RPT-).
--   2. retires the "report signatories" setting: the PDFs print blank Checked by / Approved by lines that are
--      signed and named by hand, so the typed names are removed. Old activity-log rows stay.
-- Re-runnable.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. The MOA is a project-scoped signing
-- ---------------------------------------------------------------------------
alter table public.report_signings drop constraint if exists report_signings_report_type_check;
alter table public.report_signings
  add constraint report_signings_report_type_check check (report_type in ('flagged', 'financial', 'project_audit', 'moa'));

alter table public.report_signings drop constraint if exists report_signings_project;
alter table public.report_signings
  add constraint report_signings_project check ((report_type in ('project_audit', 'moa')) = (project_id is not null));

comment on table public.report_signings is
  'Wet-signed documents (050, 052): one row per "Download for signing" of a report (flagged, financial, project audit) or a project''s Memorandum of Agreement (moa), with the stored original PDF in the private signed-reports bucket. Readable by staff; written only by the API.';

-- ---------------------------------------------------------------------------
-- 2. Ref no. by type: MOA-<Manila year>-<6 digits> (moa_ref_seq) for a MOA, RPT-<year>-<6 digits>
--    (report_signing_ref_seq, as in 050) for a report. Set by a trigger instead of the column default, so a MOA never
--    uses up an RPT number (no gaps in the report numbering).
-- ---------------------------------------------------------------------------
create sequence if not exists public.moa_ref_seq;
revoke all on sequence public.moa_ref_seq from public, anon, authenticated;
grant usage, select on sequence public.moa_ref_seq to service_role;

alter table public.report_signings alter column ref_no drop default;

drop trigger if exists report_signings_moa_ref on public.report_signings;
drop function if exists private.report_signings_moa_ref();

create or replace function private.report_signings_ref_no()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  yr text := to_char(now() at time zone 'Asia/Manila', 'YYYY');
begin
  if new.report_type = 'moa' then
    new.ref_no := 'MOA-' || yr || '-' || lpad(nextval('public.moa_ref_seq'::regclass)::text, 6, '0');
  else
    new.ref_no := 'RPT-' || yr || '-' || lpad(nextval('public.report_signing_ref_seq'::regclass)::text, 6, '0');
  end if;
  return new;
end;
$$;
revoke all on function private.report_signings_ref_no() from public, anon, authenticated;

drop trigger if exists report_signings_ref_no on public.report_signings;
create trigger report_signings_ref_no before insert on public.report_signings
  for each row execute function private.report_signings_ref_no();

-- ---------------------------------------------------------------------------
-- 3. Retire the typed report signatories
-- ---------------------------------------------------------------------------
delete from public.system_settings where key = 'report_signatories';
