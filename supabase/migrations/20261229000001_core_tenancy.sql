-- ============================================================================
-- Bizo Pharma — Phase 4, migration 1/7: core tenancy
-- Users/roles, pharmacies, members, profile, pharmacists, licence, documents.
-- Additive only. Applied to LOCAL stack via `supabase db reset`.
-- Never applied to production without explicit owner approval (Phase 12/G10).
-- ============================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Shared triggers
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Users / platform roles
-- ---------------------------------------------------------------------------
create type public.user_role as enum ('super_admin', 'admin_staff');

create table public.user_profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  display_name  text not null default '' check (char_length(display_name) <= 100),
  phone         text,
  language      text not null default 'en' check (language in ('en', 'hi')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create trigger user_profiles_set_updated_at
  before update on public.user_profiles
  for each row execute function public.set_updated_at();

create table public.user_roles (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  role       public.user_role not null,
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  unique (user_id, role)
);

create index user_roles_user_idx on public.user_roles (user_id);

-- ---------------------------------------------------------------------------
-- Tenancy
-- ---------------------------------------------------------------------------
create type public.pharmacy_status as enum ('draft', 'active', 'suspended');
create type public.verification_status as enum ('pending', 'verified', 'rejected', 'update_required');
create type public.member_role as enum ('owner', 'staff');
create type public.member_status as enum ('active', 'inactive');

create table public.pharmacies (
  id                  uuid primary key default gen_random_uuid(),
  name                text not null check (char_length(name) between 2 and 200),
  slug                text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  pharmacy_type       text not null default 'retail'
                        check (pharmacy_type in ('retail', 'hospital', 'clinic', 'other')),
  status              public.pharmacy_status not null default 'draft',
  verification_status public.verification_status not null default 'pending',
  verification_reason text check (verification_reason is null or char_length(verification_reason) <= 1000),
  verified_at         timestamptz,
  verified_by         uuid references auth.users (id),
  slug_locked         boolean not null default false,
  is_demo             boolean not null default false,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create index pharmacies_verification_idx on public.pharmacies (verification_status);
create index pharmacies_status_idx on public.pharmacies (status);

create trigger pharmacies_set_updated_at
  before update on public.pharmacies
  for each row execute function public.set_updated_at();

-- Slug is immutable after first website publication (§15).
create or replace function public.enforce_slug_immutability()
returns trigger
language plpgsql
as $$
begin
  if old.slug_locked and new.slug <> old.slug then
    raise exception 'pharmacy slug is immutable after first publish';
  end if;
  return new;
end;
$$;

create trigger pharmacies_slug_immutable
  before update of slug on public.pharmacies
  for each row execute function public.enforce_slug_immutability();

create table public.pharmacy_members (
  id          uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  role        public.member_role not null default 'owner',
  status      public.member_status not null default 'active',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (pharmacy_id, user_id)
);

create index pharmacy_members_user_idx on public.pharmacy_members (user_id);
create index pharmacy_members_pharmacy_idx on public.pharmacy_members (pharmacy_id);

create trigger pharmacy_members_set_updated_at
  before update on public.pharmacy_members
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Pharmacy profile (owner-editable public/private contact details)
-- ---------------------------------------------------------------------------
create table public.pharmacy_profiles (
  pharmacy_id     uuid primary key references public.pharmacies (id) on delete cascade,
  logo_path       text,
  banner_path     text,
  address_line    text check (address_line is null or char_length(address_line) <= 300),
  city            text check (city is null or char_length(city) <= 100),
  state           text check (state is null or char_length(state) <= 100),
  pincode         text check (pincode is null or pincode ~ '^[0-9]{6}$'),
  phone           text check (phone is null or phone ~ '^\+?[0-9][0-9 -]{6,14}$'),
  whatsapp        text check (whatsapp is null or whatsapp ~ '^\+?[0-9][0-9 -]{6,14}$'),
  hours           jsonb not null default '[]'::jsonb,
  map_link        text check (map_link is null or char_length(map_link) <= 500),
  about           text check (about is null or char_length(about) <= 5000),
  -- Per-field public visibility (public views honour these; defaults keep contact page useful)
  public_address  boolean not null default true,
  public_phone    boolean not null default true,
  public_whatsapp boolean not null default true,
  public_hours    boolean not null default true,
  public_map      boolean not null default true,
  public_about    boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create trigger pharmacy_profiles_set_updated_at
  before update on public.pharmacy_profiles
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Pharmacist + licence metadata (private documents live in storage)
-- ---------------------------------------------------------------------------
create table public.pharmacists (
  id              uuid primary key default gen_random_uuid(),
  pharmacy_id     uuid not null references public.pharmacies (id) on delete cascade,
  name            text not null check (char_length(name) between 2 and 200),
  qualification   text check (qualification is null or char_length(qualification) <= 200),
  registration_no text check (registration_no is null or char_length(registration_no) <= 100),
  photo_path      text,
  -- Public display default OFF pending legal review (L2)
  public_display  boolean not null default false,
  is_primary      boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index pharmacists_pharmacy_idx on public.pharmacists (pharmacy_id);

create trigger pharmacists_set_updated_at
  before update on public.pharmacists
  for each row execute function public.set_updated_at();

create table public.pharmacy_licenses (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id     uuid not null references public.pharmacies (id) on delete cascade,
  licence_no      text not null check (char_length(licence_no) between 1 and 100),
  licence_type    text check (licence_type is null or char_length(licence_type) <= 100),
  issued_by       text check (issued_by is null or char_length(issued_by) <= 200),
  issue_date      date,
  expiry_date     date,
  state           text check (state is null or char_length(state) <= 100),
  -- Which licence fields may appear on the public Licence page.
  -- Empty object = nothing public (default until L1 legal review decides).
  public_field_visibility jsonb not null default '{}'::jsonb,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint licence_dates_order check (expiry_date is null or issue_date is null or expiry_date >= issue_date)
);

create index pharmacy_licenses_pharmacy_idx on public.pharmacy_licenses (pharmacy_id);

create trigger pharmacy_licenses_set_updated_at
  before update on public.pharmacy_licenses
  for each row execute function public.set_updated_at();

create table public.pharmacy_documents (
  id            uuid primary key default gen_random_uuid(),
  pharmacy_id   uuid not null references public.pharmacies (id) on delete cascade,
  kind          text not null check (kind in ('licence', 'pharmacist_id', 'other')),
  storage_path  text not null unique,
  mime_type     text,
  size_bytes    bigint check (size_bytes is null or (size_bytes > 0 and size_bytes <= 10485760)),
  original_name text,
  uploaded_by   uuid references auth.users (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index pharmacy_documents_pharmacy_idx on public.pharmacy_documents (pharmacy_id);

create trigger pharmacy_documents_set_updated_at
  before update on public.pharmacy_documents
  for each row execute function public.set_updated_at();
