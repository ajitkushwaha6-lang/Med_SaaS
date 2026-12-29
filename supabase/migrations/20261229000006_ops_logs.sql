-- ============================================================================
-- Bizo Pharma — Phase 4, migration 6/7: activity, notifications, support,
-- admin audit, platform settings.
-- Activity logs carry qualifies_for_compliance (W8 qualifying updates).
-- admin_audit_logs and activity_logs are append-only (no client write policies).
-- ============================================================================

create table public.activity_logs (
  id                       uuid primary key default gen_random_uuid(),
  pharmacy_id              uuid not null references public.pharmacies (id) on delete cascade,
  actor_user_id            uuid references auth.users (id) on delete set null,
  action                   text not null check (char_length(action) between 1 and 100),
  entity_type              text not null check (char_length(entity_type) between 1 and 50),
  entity_id                uuid,
  changed_fields           jsonb not null default '{}'::jsonb,
  -- W8: medicine/stock/publish/profile changes qualify; logins/views do not
  qualifies_for_compliance boolean not null default false,
  created_at               timestamptz not null default now()
);

create index activity_logs_pharmacy_idx on public.activity_logs (pharmacy_id, created_at desc);
create index activity_logs_compliance_idx
  on public.activity_logs (pharmacy_id, created_at)
  where qualifies_for_compliance;

create type public.notification_kind as enum (
  'info', 'verification', 'subscription', 'reminder', 'website', 'announcement'
);

create table public.notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  -- null = platform-level notification (not tenant-scoped)
  pharmacy_id uuid references public.pharmacies (id) on delete cascade,
  kind        public.notification_kind not null default 'info',
  title       text not null check (char_length(title) between 1 and 200),
  body        text not null check (char_length(body) between 1 and 5000),
  link        text,
  read_at     timestamptz,
  created_at  timestamptz not null default now()
);

create index notifications_user_idx on public.notifications (user_id, read_at, created_at desc);
create index notifications_pharmacy_idx on public.notifications (pharmacy_id, created_at desc);

create type public.ticket_status as enum ('open', 'pending', 'closed');
create type public.ticket_priority as enum ('low', 'normal', 'high');

create table public.support_tickets (
  id          uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies (id) on delete cascade,
  created_by  uuid references auth.users (id) on delete set null,
  subject     text not null check (char_length(subject) between 3 and 200),
  status      public.ticket_status not null default 'open',
  priority    public.ticket_priority not null default 'normal',
  assigned_to uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint support_tickets_tenant_uniq unique (id, pharmacy_id)
);

create index support_tickets_pharmacy_idx on public.support_tickets (pharmacy_id, created_at desc);
create index support_tickets_status_idx on public.support_tickets (status);

create trigger support_tickets_set_updated_at
  before update on public.support_tickets
  for each row execute function public.set_updated_at();

create table public.support_messages (
  id              uuid primary key default gen_random_uuid(),
  ticket_id       uuid not null references public.support_tickets (id) on delete cascade,
  -- Denormalised for cheap RLS checks
  pharmacy_id     uuid not null references public.pharmacies (id) on delete cascade,
  author_user_id  uuid references auth.users (id) on delete set null,
  is_admin        boolean not null default false,
  body            text not null check (char_length(body) between 1 and 10000),
  created_at      timestamptz not null default now(),
  -- Message can only belong to a ticket of the same pharmacy (D3)
  constraint support_messages_tenant_fk
    foreign key (ticket_id, pharmacy_id)
    references public.support_tickets (id, pharmacy_id)
);

create index support_messages_ticket_idx on public.support_messages (ticket_id, created_at);
-- D5: RLS filters on pharmacy_id — needs its own index
create index support_messages_pharmacy_idx on public.support_messages (pharmacy_id, created_at);

-- Platform-wide admin audit trail. Append-only: admin SELECT, writes via service role only.
create table public.admin_audit_logs (
  id             uuid primary key default gen_random_uuid(),
  actor_user_id  uuid references auth.users (id) on delete set null,
  action         text not null check (char_length(action) between 1 and 100),
  entity_type    text not null check (char_length(entity_type) between 1 and 50),
  entity_id      uuid,
  pharmacy_id    uuid references public.pharmacies (id) on delete set null,
  reason         text check (reason is null or char_length(reason) <= 1000),
  changed_fields jsonb not null default '{}'::jsonb,
  created_at     timestamptz not null default now()
);

create index admin_audit_logs_created_idx on public.admin_audit_logs (created_at desc);
create index admin_audit_logs_pharmacy_idx on public.admin_audit_logs (pharmacy_id, created_at desc);
create index admin_audit_logs_actor_idx on public.admin_audit_logs (actor_user_id);

create table public.platform_settings (
  key        text primary key check (char_length(key) between 1 and 100),
  value      jsonb not null,
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);

create trigger platform_settings_set_updated_at
  before update on public.platform_settings
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- W8 compliance: per-cycle snapshots + qualifying website update events
-- ---------------------------------------------------------------------------
create type public.compliance_status as enum ('updated', 'pending', 'overdue', 'no_activity');

create table public.weekly_compliance_snapshots (
  id                uuid primary key default gen_random_uuid(),
  pharmacy_id       uuid not null references public.pharmacies (id) on delete cascade,
  cycle_start       timestamptz not null,
  cycle_end         timestamptz not null,
  status            public.compliance_status not null default 'no_activity',
  qualifying_events integer not null default 0 check (qualifying_events >= 0),
  days_overdue      integer not null default 0 check (days_overdue >= 0),
  reminder_sent     boolean not null default false,
  computed_at       timestamptz not null default now(),
  created_at        timestamptz not null default now(),
  constraint compliance_cycle_order check (cycle_end > cycle_start),
  -- One snapshot per pharmacy per weekly cycle
  unique (pharmacy_id, cycle_start)
);

create index weekly_compliance_status_idx
  on public.weekly_compliance_snapshots (status, cycle_start desc);
create index weekly_compliance_pharmacy_idx
  on public.weekly_compliance_snapshots (pharmacy_id, cycle_start desc);

-- Spec §9.2: distinct record of meaningful public-site updates (W8 evidence
-- stream; activity_logs remains the general audit trail).
create type public.update_event_kind as enum ('product', 'stock', 'profile', 'publish');

create table public.website_update_events (
  id            uuid primary key default gen_random_uuid(),
  pharmacy_id   uuid not null references public.pharmacies (id) on delete cascade,
  kind          public.update_event_kind not null,
  entity_type   text check (entity_type is null or char_length(entity_type) <= 50),
  entity_id     uuid,
  actor_user_id uuid references auth.users (id) on delete set null,
  occurred_at   timestamptz not null default now(),
  created_at    timestamptz not null default now()
);

create index website_update_events_pharmacy_idx
  on public.website_update_events (pharmacy_id, occurred_at desc);

-- ---------------------------------------------------------------------------
-- W9 notifications: templates (EN + HI) and per-user channel preferences
-- ---------------------------------------------------------------------------
create table public.notification_templates (
  id         uuid primary key default gen_random_uuid(),
  -- Stable trigger key, e.g. 'weekly_due', 'trial_ending', 'verification_rejected'
  trigger_key text not null,
  channel    public.reminder_channel not null,
  locale     text not null default 'en' check (locale in ('en', 'hi')),
  subject    text not null check (char_length(subject) between 1 and 200),
  body       text not null check (char_length(body) between 1 and 10000),
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (trigger_key, channel, locale)
);

create trigger notification_templates_set_updated_at
  before update on public.notification_templates
  for each row execute function public.set_updated_at();

create table public.notification_preferences (
  user_id     uuid not null references auth.users (id) on delete cascade,
  kind        public.notification_kind not null,
  enabled     boolean not null default true,
  channel_dashboard boolean not null default true,
  channel_email     boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (user_id, kind)
);

create trigger notification_preferences_set_updated_at
  before update on public.notification_preferences
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Admin staff scoped permissions (PRD §2 / §8): super_admin holds all
-- permissions implicitly; admin_staff gets explicit grants only.
-- Phase 8 wires has_admin_permission() into module policies.
-- ---------------------------------------------------------------------------
create table public.admin_permissions (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users (id) on delete cascade,
  -- e.g. 'verification', 'subscriptions', 'reports', 'support', 'reminders'
  permission_key text not null check (char_length(permission_key) between 1 and 50),
  granted_by     uuid references auth.users (id) on delete set null,
  created_at     timestamptz not null default now(),
  unique (user_id, permission_key)
);

create index admin_permissions_user_idx on public.admin_permissions (user_id);
