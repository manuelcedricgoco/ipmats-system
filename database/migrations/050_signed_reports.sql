-- =============================================================================
-- 050 — Wet-signed PDF reports
--
-- Signatures in IPMATS are handwritten. DPWH Personnel download a PDF report "for signing" (flagged
-- projects, financial, or one project's audit report); the PDF carries a reference number
-- (RPT-<year>-<6 digits>). They print it, sign it by hand (Prepared, Checked and Approved by), scan it
-- and upload the scan against that reference number. The Auditor sees the stored original next to the
-- scan and accepts or returns it (with a reason), like finance receipts (031).
--
--   report_signings        one row per "Download for signing": which report, its filters or project,
--                          who made it, and the stored original PDF.
--   report_signed_copies   the uploaded scans of a signing: submitted → accepted | returned (the
--                          Auditor; a reason when returned). An accepted copy is final.
--                          A signing's status is its newest copy's status, or "awaiting upload".
--
-- Access: staff (admin, dpwh_personnel, auditor) read both tables; every write goes through the API
-- (service role). Files are in the private 'signed-reports' bucket, no storage policies:
--   <signing_id>/original.pdf     the generated PDF
--   <signing_id>/<uuid>.<ext>     each uploaded scan (PDF / JPEG / PNG / WebP, at most 15 MB)
-- Signed copies do not change liquidation, flags or completion.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------
create sequence if not exists public.report_signing_ref_seq;

create table if not exists public.report_signings (
  id             uuid primary key default gen_random_uuid(),
  ref_no         text not null unique
                   default ('RPT-' || to_char(now() at time zone 'Asia/Manila', 'YYYY') || '-' || lpad(nextval('public.report_signing_ref_seq'::regclass)::text, 6, '0')),
  report_type    text not null check (report_type in ('flagged', 'financial', 'project_audit')),
  project_id     uuid references public.projects (id) on delete cascade,
  filters        jsonb not null default '{}'::jsonb,
  filter_text    text check (char_length(filter_text) <= 1000),
  original_path  text not null unique,      -- '<id>/original.pdf' in 'signed-reports'
  generated_by   uuid references public.profiles (id) on delete set null,
  created_at     timestamptz not null default now(),
  -- the audit report is for one project; the flagged and financial reports are not
  constraint report_signings_project check ((report_type = 'project_audit') = (project_id is not null))
);
comment on table public.report_signings is
  'Wet-signed reports (050): one row per "Download for signing" (report type, filters or project, the stored original PDF in the private signed-reports bucket). Readable by staff; written only by the API.';

create index if not exists report_signings_project_idx on public.report_signings (project_id);
create index if not exists report_signings_generated_by_idx on public.report_signings (generated_by);
create index if not exists report_signings_created_idx on public.report_signings (created_at desc);

create table if not exists public.report_signed_copies (
  id            uuid primary key default gen_random_uuid(),
  signing_id    uuid not null references public.report_signings (id) on delete cascade,
  storage_path  text not null unique,      -- '<signing_id>/<uuid>.<ext>' in 'signed-reports'
  file_name     text not null check (char_length(file_name) between 1 and 200),
  mime_type     text not null check (mime_type in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  size_bytes    integer not null check (size_bytes > 0 and size_bytes <= 15728640),
  status        text not null default 'submitted' check (status in ('submitted', 'accepted', 'returned')),
  review_note   text check (char_length(review_note) <= 500),
  reviewed_by   uuid references public.profiles (id) on delete set null,
  reviewed_at   timestamptz,
  uploaded_by   uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  -- A returned copy always says why (5–500 characters).
  constraint report_signed_copies_returned_note check (status <> 'returned' or coalesce(char_length(trim(review_note)), 0) >= 5),
  -- Reviewed exactly when accepted or returned.
  constraint report_signed_copies_reviewed_at check ((status = 'submitted') = (reviewed_at is null))
);
comment on table public.report_signed_copies is
  'Scans of wet-signed reports (050), files in the private signed-reports bucket. Submitted → accepted | returned by the Auditor; an accepted copy is final. Readable by staff; written only by the API.';

create index if not exists report_signed_copies_signing_idx on public.report_signed_copies (signing_id, created_at desc);
create index if not exists report_signed_copies_uploaded_by_idx on public.report_signed_copies (uploaded_by);
create index if not exists report_signed_copies_reviewed_by_idx on public.report_signed_copies (reviewed_by);

drop trigger if exists report_signed_copies_updated_at on public.report_signed_copies;
create trigger report_signed_copies_updated_at before update on public.report_signed_copies
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 2. Rules kept by the database as well as the API
--    * status moves only submitted → accepted | returned;
--    * an accepted copy is never changed or deleted on its own. Cascades (deleting the signing or
--      the project) and ON DELETE SET NULL of a removed account run at trigger depth > 1 and are allowed.
-- ---------------------------------------------------------------------------
create or replace function private.report_signed_copies_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if pg_trigger_depth() > 1 then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    if old.status = 'accepted' then
      raise exception 'An accepted signed copy cannot be deleted.' using errcode = 'P0001';
    end if;
    return old;
  end if;

  if old.status = 'accepted' then
    raise exception 'An accepted signed copy cannot be changed.' using errcode = 'P0001';
  end if;
  if new.status <> old.status and old.status <> 'submitted' then
    raise exception 'Only a submitted signed copy can be accepted or returned.' using errcode = 'P0001';
  end if;
  if new.signing_id is distinct from old.signing_id or new.storage_path is distinct from old.storage_path then
    raise exception 'A signed copy cannot be moved to another report or file.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function private.report_signed_copies_guard() from public, anon, authenticated;

drop trigger if exists report_signed_copies_guard on public.report_signed_copies;
create trigger report_signed_copies_guard before update or delete on public.report_signed_copies
  for each row execute function private.report_signed_copies_guard();

-- ---------------------------------------------------------------------------
-- 3. Access: staff read (RLS); the API (service role) writes
-- ---------------------------------------------------------------------------
-- 002 set default privileges that grant SELECT on new tables to anon and authenticated:
-- start from nothing, then grant only what is needed.
revoke all on public.report_signings, public.report_signed_copies from anon, authenticated;
grant select on public.report_signings, public.report_signed_copies to authenticated;
grant all on public.report_signings, public.report_signed_copies to service_role;
revoke all on sequence public.report_signing_ref_seq from public, anon, authenticated;
grant usage, select on sequence public.report_signing_ref_seq to service_role;

alter table public.report_signings enable row level security;
alter table public.report_signed_copies enable row level security;

drop policy if exists "report signings: staff read" on public.report_signings;
create policy "report signings: staff read" on public.report_signings
  for select to authenticated using ((select private.is_staff()));
drop policy if exists "report signed copies: staff read" on public.report_signed_copies;
create policy "report signed copies: staff read" on public.report_signed_copies
  for select to authenticated using ((select private.is_staff()));

-- ---------------------------------------------------------------------------
-- 4. Storage bucket (private; only the API reads or writes it)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('signed-reports', 'signed-reports', false, 15728640, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public             = excluded.public,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
