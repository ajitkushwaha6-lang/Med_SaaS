-- ============================================================================
-- Bizo Pharma — Phase 4, migration 4/7: plans, subscriptions, payment records
-- Admin-configurable plans (B1 pending — no invented prices; defaults are 0).
-- One current subscription row per pharmacy + immutable event history (W6).
-- Payments are admin-recorded offline EVIDENCE only — no gateway in V1 (B4).
-- payment_transactions / payment_webhook_events (spec §9.2) are DEFERRED to a
-- future phase if/when a gateway is approved; offline evidence uses payment_records.
-- ============================================================================

create type public.subscription_status as enum (
  'trial', 'active', 'expiring_soon', 'grace', 'expired',
  'suspended', 'cancelled', 'payment_pending'
);

create table public.plans (
  id              uuid primary key default gen_random_uuid(),
  name            text not null unique check (char_length(name) between 1 and 100),
  duration_days   integer not null check (duration_days > 0),
  price           numeric(10, 2) not null default 0 check (price >= 0),
  currency        text not null default 'INR' check (char_length(currency) = 3),
  product_limit   integer check (product_limit is null or product_limit > 0),
  trial_eligible  boolean not null default false,
  trial_days      integer check (trial_days is null or trial_days > 0),
  active          boolean not null default true,
  sort_order      integer not null default 0,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create trigger plans_set_updated_at
  before update on public.plans
  for each row execute function public.set_updated_at();

create table public.plan_features (
  id          uuid primary key default gen_random_uuid(),
  plan_id     uuid not null references public.plans (id) on delete cascade,
  feature_key text not null check (char_length(feature_key) between 1 and 100),
  enabled     boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (plan_id, feature_key)
);

create trigger plan_features_set_updated_at
  before update on public.plan_features
  for each row execute function public.set_updated_at();

create table public.subscriptions (
  id             uuid primary key default gen_random_uuid(),
  pharmacy_id    uuid not null unique references public.pharmacies (id) on delete cascade,
  -- Plans in use cannot be deleted (explicit RESTRICT; admin must retire, not delete)
  plan_id        uuid references public.plans (id) on delete restrict,
  status         public.subscription_status not null default 'trial',
  trial_start_at timestamptz,
  trial_end_at   timestamptz,
  period_start   timestamptz,
  period_end     timestamptz,
  grace_end_at   timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint trial_window check (trial_end_at is null or trial_start_at is null or trial_end_at > trial_start_at),
  constraint period_window check (period_end is null or period_start is null or period_end > period_start)
);

create index subscriptions_status_idx on public.subscriptions (status);
create index subscriptions_plan_idx on public.subscriptions (plan_id);
create index subscriptions_period_end_idx on public.subscriptions (period_end);

create trigger subscriptions_set_updated_at
  before update on public.subscriptions
  for each row execute function public.set_updated_at();

-- Immutable subscription lifecycle history (W6). Service-role writes only.
create table public.subscription_events (
  id              uuid primary key default gen_random_uuid(),
  pharmacy_id     uuid not null references public.pharmacies (id) on delete cascade,
  subscription_id uuid references public.subscriptions (id) on delete set null,
  event           text not null check (char_length(event) between 1 and 50),
  from_status     public.subscription_status,
  to_status       public.subscription_status,
  plan_id         uuid references public.plans (id),
  actor_user_id   uuid references auth.users (id),
  reason          text check (reason is null or char_length(reason) <= 500),
  created_at      timestamptz not null default now()
);

create index subscription_events_pharmacy_idx
  on public.subscription_events (pharmacy_id, created_at desc);

create table public.payment_records (
  id              uuid primary key default gen_random_uuid(),
  pharmacy_id     uuid not null references public.pharmacies (id) on delete cascade,
  subscription_id uuid references public.subscriptions (id) on delete set null,
  reference       text not null check (char_length(reference) between 1 and 200),
  amount          numeric(10, 2) not null check (amount >= 0),
  currency        text not null default 'INR' check (char_length(currency) = 3),
  status          text not null default 'recorded' check (status in ('recorded', 'verified', 'rejected')),
  -- Only offline-recorded evidence exists in V1; gateway rows arrive if B4 is approved.
  source          text not null default 'offline_recorded' check (source in ('offline_recorded')),
  evidence_path   text,
  notes           text check (notes is null or char_length(notes) <= 1000),
  recorded_by     uuid references auth.users (id),
  created_at      timestamptz not null default now()
);

create index payment_records_pharmacy_idx on public.payment_records (pharmacy_id, created_at desc);
create index payment_records_subscription_idx on public.payment_records (subscription_id);
