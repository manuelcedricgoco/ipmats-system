-- PACC manually reviews the device location attached to a public citizen report.
alter table public.citizen_reports
  add column if not exists location_review text not null default 'pending';

alter table public.citizen_reports
  add constraint citizen_reports_location_review
  check (location_review in ('pending', 'verified', 'mismatch'));

comment on column public.citizen_reports.location_review is 'PACC review of the reporter-shared device location.';
