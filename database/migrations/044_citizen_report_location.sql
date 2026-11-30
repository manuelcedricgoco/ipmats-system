-- Optional device coordinates for anonymous public reports. Visible only to PACC through existing RLS.
alter table public.citizen_reports
  add column if not exists latitude double precision,
  add column if not exists longitude double precision;

alter table public.citizen_reports
  add constraint citizen_reports_location_pair check ((latitude is null) = (longitude is null)),
  add constraint citizen_reports_latitude_range check (latitude is null or latitude between -90 and 90),
  add constraint citizen_reports_longitude_range check (longitude is null or longitude between -180 and 180);

comment on column public.citizen_reports.latitude is 'Optional device location explicitly shared by the reporter; readable only by PACC.';
comment on column public.citizen_reports.longitude is 'Optional device location explicitly shared by the reporter; readable only by PACC.';
