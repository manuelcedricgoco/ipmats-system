-- =============================================================================
-- 058 — Draft PACC cases from automatic Red flags (2026-12-03)
--
-- When the system flag of a project turns Red, the API makes a DRAFT case for PACC. A draft is
-- not a case: PACC reads it, then either opens a real case (pacc_cases) with the charges it wrote,
-- or dismisses it with a note. Only one pending draft per project. Readable only by PACC.
-- Backfill: every project that is Red now and has no open case gets a pending draft.
-- =============================================================================

create table if not exists public.pacc_case_drafts (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null references public.projects (id) on delete cascade,
  project_code  text not null,
  contractor_id uuid references public.contractors (id) on delete set null,
  reasons       text not null,                       -- the Red reasons the system found, as plain text
  status        text not null default 'pending' check (status in ('pending', 'accepted', 'dismissed')),
  decision_note text check (char_length(decision_note) <= 1000),
  decided_by    uuid references public.profiles (id) on delete set null,
  decided_at    timestamptz,
  case_id       uuid references public.pacc_cases (id) on delete set null,
  created_at    timestamptz not null default now()
);
comment on table public.pacc_case_drafts is 'Draft PACC cases made by the system when a project flag turns Red. Not a case until PACC opens one. Readable only by PACC.';

create unique index if not exists pacc_case_drafts_one_pending on public.pacc_case_drafts (project_id) where status = 'pending';

-- 002 sets default privileges that grant SELECT to anon and authenticated: start from nothing.
revoke all on public.pacc_case_drafts from anon, authenticated;
grant select on public.pacc_case_drafts to authenticated;
grant all on public.pacc_case_drafts to service_role;

alter table public.pacc_case_drafts enable row level security;

drop policy if exists "pacc drafts: pacc read" on public.pacc_case_drafts;
create policy "pacc drafts: pacc read" on public.pacc_case_drafts
  for select to authenticated using ((select private.is_pacc()));

-- Backfill: current Red projects without an open case and without a pending draft.
insert into public.pacc_case_drafts (project_id, project_code, contractor_id, reasons)
select p.id, p.project_code, p.contractor_id,
       coalesce(
         (select string_agg('- ' || (r->>'message'), E'\n')
            from jsonb_array_elements(coalesce(p.auto_flag_reasons, '[]'::jsonb)) r
           where r->>'severity' = 'red'),
         '- The system found a Red reason. See the project flag history.')
from public.projects p
where p.auto_flag = 'red'
  and not exists (select 1 from public.pacc_cases c where c.project_id = p.id and c.status in ('under_investigation', 'case_filed'))
  and not exists (select 1 from public.pacc_case_drafts d where d.project_id = p.id and d.status = 'pending');
