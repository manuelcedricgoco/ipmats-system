-- =============================================================================
-- 055 — Idempotency keys: a double click or a retry on a weak connection never writes twice (2026-12-02)
--
-- The web app sends an Idempotency-Key with every POST / PUT / PATCH / DELETE (a UUID). The API
-- (middleware/idempotency.js) claims (scope, key) here before running the request; a 2xx answer is stored and
-- replayed to any repeat for 24 hours; any other answer deletes the row so a retry runs again. scope = the user's id,
-- or "anon:<ip>" for anonymous requests (citizen reports). Only the API (service role) reads or writes it.
-- Additive and re-runnable. The API runs without it (fail open), so it can be applied before or after the deploy.
-- =============================================================================

create table if not exists public.idempotency_keys (
  scope       text not null check (char_length(scope) between 1 and 120),
  key         text not null check (char_length(key) between 8 and 100),
  method      text not null check (method in ('POST', 'PUT', 'PATCH', 'DELETE')),
  path        text not null check (char_length(path) <= 300),
  status      smallint check (status between 200 and 299),
  body        jsonb,
  created_at  timestamptz not null default now(),
  primary key (scope, key)
);
create index if not exists idempotency_keys_created_idx on public.idempotency_keys (created_at);
comment on table public.idempotency_keys is
  'Idempotency keys (055): one row per (user, key) of a write request; a 2xx answer is replayed to repeats for 24 h. API only.';

alter table public.idempotency_keys enable row level security;
revoke all on public.idempotency_keys from public, anon, authenticated;
grant all on public.idempotency_keys to service_role;
