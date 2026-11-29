-- 040: heartbeat timestamp used to show online/offline presence in Admin User Management.
-- The API only updates the signed-in user's own timestamp; admins read derived status via /users.

alter table public.profiles
  add column if not exists last_seen_at timestamptz;

comment on column public.profiles.last_seen_at is
  'Last authenticated app presence heartbeat; considered offline when older than 45 seconds.';
