-- ============================================================================
-- Bizo Pharma — Phase 4, migration 5/7: weekly reminders (W7, §4.5)
-- Defaults: enabled, Monday, 10:00, Asia/Kolkata, Dashboard + Email.
-- Duplicate prevention: unique (pharmacy_id, iso_week) on reminder_jobs.
-- Delivery tracked per channel independently (dashboard / email).
-- ============================================================================

create type public.reminder_channel as enum ('dashboard', 'email');
create type public.delivery_status as enum ('queued', 'sent', 'delivered', 'failed');
create type public.reminder_job_status as enum ('pending', 'processing', 'sent', 'failed');

create table public.reminder_preferences (
  pharmacy_id      uuid primary key references public.pharmacies (id) on delete cascade,
  enabled          boolean not null default true,
  -- ISO weekday: 0=Sunday … 6=Saturday; default 1 = Monday
  weekday          integer not null default 1 check (weekday between 0 and 6),
  -- 30-minute steps (§4.5); default 10:00 local
  local_time       time not null default '10:00:00'
                     check (extract(minute from local_time) in (0, 30)),
  -- Fixed in V1 (§4.5)
  timezone         text not null default 'Asia/Kolkata' check (timezone = 'Asia/Kolkata'),
  channel_dashboard boolean not null default true,
  channel_email    boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint reminder_channels check (channel_dashboard or channel_email)
);

create trigger reminder_preferences_set_updated_at
  before update on public.reminder_preferences
  for each row execute function public.set_updated_at();

create table public.reminder_jobs (
  id            uuid primary key default gen_random_uuid(),
  pharmacy_id   uuid not null references public.pharmacies (id) on delete cascade,
  -- e.g. '2026-W01'; ISO weeks are W01–W53
  iso_week      text not null check (iso_week ~ '^\d{4}-W(0[1-9]|[1-4][0-9]|5[0-3])$'),
  scheduled_for timestamptz not null,
  status        public.reminder_job_status not null default 'pending',
  attempts      integer not null default 0 check (attempts >= 0),
  last_error    text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  -- Duplicate prevention: at most one reminder per (pharmacy, ISO week) (§4.5)
  unique (pharmacy_id, iso_week)
);

create index reminder_jobs_schedule_idx on public.reminder_jobs (scheduled_for);
create index reminder_jobs_pharmacy_idx on public.reminder_jobs (pharmacy_id);

create trigger reminder_jobs_set_updated_at
  before update on public.reminder_jobs
  for each row execute function public.set_updated_at();

create table public.reminder_deliveries (
  id                  uuid primary key default gen_random_uuid(),
  job_id              uuid not null references public.reminder_jobs (id) on delete cascade,
  pharmacy_id         uuid not null references public.pharmacies (id) on delete cascade,
  channel             public.reminder_channel not null,
  status              public.delivery_status not null default 'queued',
  provider            text check (provider is null or provider = 'resend'),
  provider_message_id text,
  error               text,
  attempted_at        timestamptz,
  delivered_at        timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  -- One delivery row per channel per job — independent states (§4.5)
  unique (job_id, channel)
);

create index reminder_deliveries_pharmacy_idx on public.reminder_deliveries (pharmacy_id);
create index reminder_deliveries_status_idx on public.reminder_deliveries (status);

create trigger reminder_deliveries_set_updated_at
  before update on public.reminder_deliveries
  for each row execute function public.set_updated_at();
