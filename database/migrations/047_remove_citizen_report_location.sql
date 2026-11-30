-- 047: remove the device-location feature of citizen reports (added in 044 and 045).
-- Reports no longer collect the reporter's device location, and PACC no longer reviews it.
alter table public.citizen_reports
  drop constraint if exists citizen_reports_location_review,
  drop constraint if exists citizen_reports_location_pair,
  drop constraint if exists citizen_reports_latitude_range,
  drop constraint if exists citizen_reports_longitude_range;

alter table public.citizen_reports
  drop column if exists location_review,
  drop column if exists latitude,
  drop column if exists longitude;
