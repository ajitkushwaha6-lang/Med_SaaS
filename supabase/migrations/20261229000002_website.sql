-- ============================================================================
-- Bizo Pharma — Phase 4, migration 2/7: website engine tables
-- Settings, pages, immutable publication log (locks slug), preview tokens.
-- ============================================================================

create type public.website_status as enum ('draft', 'published', 'suspended');

create table public.website_settings (
  pharmacy_id     uuid primary key references public.pharmacies (id) on delete cascade,
  status          public.website_status not null default 'draft',
  theme           jsonb not null default '{}'::jsonb,
  contact_sections jsonb not null default '{}'::jsonb,
  published_at    timestamptz,
  suspended_at    timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create trigger website_settings_set_updated_at
  before update on public.website_settings
  for each row execute function public.set_updated_at();

create table public.website_pages (
  id          uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies (id) on delete cascade,
  page_key    text not null check (page_key in ('home', 'medicines', 'about', 'pharmacist', 'licence', 'contact')),
  content     jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (pharmacy_id, page_key)
);

create index website_pages_pharmacy_idx on public.website_pages (pharmacy_id);

create trigger website_pages_set_updated_at
  before update on public.website_pages
  for each row execute function public.set_updated_at();

create table public.website_publications (
  id           uuid primary key default gen_random_uuid(),
  pharmacy_id  uuid not null references public.pharmacies (id) on delete cascade,
  published_by uuid references auth.users (id),
  published_at timestamptz not null default now(),
  note         text check (note is null or char_length(note) <= 500)
);

create index website_publications_pharmacy_idx
  on public.website_publications (pharmacy_id, published_at desc);

-- First publication locks the slug forever (§15, immutable path-based URLs).
create or replace function public.lock_slug_after_publish()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  update public.pharmacies
     set slug_locked = true
   where id = new.pharmacy_id
     and slug_locked = false;
  return new;
end;
$$;

create trigger website_publications_lock_slug
  after insert on public.website_publications
  for each row execute function public.lock_slug_after_publish();

create table public.website_preview_tokens (
  id          uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies (id) on delete cascade,
  token_hash  text not null unique,
  expires_at  timestamptz not null,
  created_by  uuid references auth.users (id),
  used_at     timestamptz,
  created_at  timestamptz not null default now()
);

create index website_preview_tokens_pharmacy_idx on public.website_preview_tokens (pharmacy_id);
create index website_preview_tokens_expiry_idx on public.website_preview_tokens (expires_at);

-- Spec §9.2: DB record of website assets (files live in the pharmacy-assets bucket).
create table public.website_assets (
  id           uuid primary key default gen_random_uuid(),
  pharmacy_id  uuid not null references public.pharmacies (id) on delete cascade,
  kind         text not null check (kind in ('logo', 'banner', 'gallery', 'other')),
  storage_path text not null,
  alt_text     text check (alt_text is null or char_length(alt_text) <= 200),
  sort_order   integer not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index website_assets_pharmacy_idx on public.website_assets (pharmacy_id, kind, sort_order);

create trigger website_assets_set_updated_at
  before update on public.website_assets
  for each row execute function public.set_updated_at();
