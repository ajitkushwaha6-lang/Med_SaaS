-- ============================================================================
-- Bizo Pharma — Phase 4, migration 3/7: catalogue + manual stock
-- Categories, medicines (draft/publish, batch public toggles default OFF),
-- images, batches, current stock snapshot, immutable stock update log.
-- Manual stock only — no purchase/supplier/POS/automatic deduction (§1.2).
-- ============================================================================

create type public.dosage_form as enum ('tablet', 'syrup', 'capsule', 'injection', 'other');
create type public.stock_mode as enum ('quantity', 'available');
create type public.medicine_status as enum ('draft', 'published', 'hidden', 'archived');

create table public.medicine_categories (
  id          uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies (id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 100),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  -- Tenant composite key: children reference (id, pharmacy_id) to block cross-tenant writes
  constraint medicine_categories_tenant_uniq unique (id, pharmacy_id)
);

create index medicine_categories_pharmacy_idx on public.medicine_categories (pharmacy_id);
create unique index medicine_categories_unique_name
  on public.medicine_categories (pharmacy_id, lower(name));

create trigger medicine_categories_set_updated_at
  before update on public.medicine_categories
  for each row execute function public.set_updated_at();

create table public.medicines (
  id           uuid primary key default gen_random_uuid(),
  pharmacy_id  uuid not null references public.pharmacies (id) on delete cascade,
  category_id  uuid references public.medicine_categories (id) on delete set null,
  name         text not null check (char_length(name) between 1 and 200),
  brand_generic text check (brand_generic is null or char_length(brand_generic) <= 200),
  manufacturer text check (manufacturer is null or char_length(manufacturer) <= 200),
  strength     text check (strength is null or char_length(strength) <= 50),
  dosage_form  public.dosage_form,
  description  text check (description is null or char_length(description) <= 2000),
  image_path   text,
  stock_mode   public.stock_mode not null default 'available',
  status       public.medicine_status not null default 'draft',
  -- Home page featured medicines slot (PRD Home page)
  featured     boolean not null default false,
  -- Public display toggles for batch/MFG/expiry — DEFAULT OFF (§15, legal L3 pending)
  show_batch   boolean not null default false,
  show_mfg     boolean not null default false,
  show_expiry  boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint medicines_tenant_uniq unique (id, pharmacy_id),
  -- Category must belong to the same pharmacy (D3 cross-tenant fix)
  constraint medicines_category_tenant_fk
    foreign key (category_id, pharmacy_id)
    references public.medicine_categories (id, pharmacy_id)
);

create index medicines_pharmacy_idx on public.medicines (pharmacy_id);
create index medicines_public_idx on public.medicines (pharmacy_id, status)
  where status = 'published';
create index medicines_category_idx on public.medicines (category_id);

create trigger medicines_set_updated_at
  before update on public.medicines
  for each row execute function public.set_updated_at();

create table public.medicine_images (
  id           uuid primary key default gen_random_uuid(),
  medicine_id  uuid not null references public.medicines (id) on delete cascade,
  pharmacy_id  uuid not null references public.pharmacies (id) on delete cascade,
  storage_path text not null,
  sort_order   integer not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  -- Image can only attach to a medicine of the same pharmacy (D3)
  constraint medicine_images_tenant_fk
    foreign key (medicine_id, pharmacy_id)
    references public.medicines (id, pharmacy_id)
);

create index medicine_images_medicine_idx on public.medicine_images (medicine_id);
create index medicine_images_pharmacy_idx on public.medicine_images (pharmacy_id);

create trigger medicine_images_set_updated_at
  before update on public.medicine_images
  for each row execute function public.set_updated_at();

create table public.medicine_batches (
  id          uuid primary key default gen_random_uuid(),
  medicine_id uuid not null references public.medicines (id) on delete cascade,
  pharmacy_id uuid not null references public.pharmacies (id) on delete cascade,
  batch_no    text check (batch_no is null or char_length(batch_no) <= 100),
  mfg_date    date,
  expiry_date date,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  -- Batch can only attach to a medicine of the same pharmacy (D3)
  constraint medicine_batches_tenant_fk
    foreign key (medicine_id, pharmacy_id)
    references public.medicines (id, pharmacy_id),
  constraint batches_mfg_not_future check (mfg_date is null or mfg_date <= current_date),
  constraint batches_expiry_after_mfg check (expiry_date is null or mfg_date is null or expiry_date > mfg_date)
);

create index medicine_batches_medicine_idx on public.medicine_batches (medicine_id);
create index medicine_batches_pharmacy_idx on public.medicine_batches (pharmacy_id);

create trigger medicine_batches_set_updated_at
  before update on public.medicine_batches
  for each row execute function public.set_updated_at();

-- Current stock snapshot (one row per medicine). Source of truth for availability.
create table public.stock_records (
  medicine_id uuid primary key references public.medicines (id) on delete cascade,
  pharmacy_id uuid not null references public.pharmacies (id) on delete cascade,
  quantity    integer check (quantity is null or quantity >= 0),
  available   boolean not null default true,
  updated_by  uuid references auth.users (id),
  updated_at  timestamptz not null default now(),
  -- Stock row must belong to the medicine's pharmacy (D3)
  constraint stock_records_tenant_fk
    foreign key (medicine_id, pharmacy_id)
    references public.medicines (id, pharmacy_id)
);

create index stock_records_pharmacy_idx on public.stock_records (pharmacy_id);

-- Touch updated_at / updated_by on every stock change (D4)
create or replace function public.stock_records_touch()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  if new.updated_by is null then
    new.updated_by = auth.uid();
  end if;
  return new;
end;
$$;

create trigger stock_records_touch
  before update on public.stock_records
  for each row execute function public.stock_records_touch();

-- Auto-create the stock snapshot row when a medicine is inserted (D10:
-- fresh medicines default to available instead of rendering out-of-stock).
create or replace function public.create_default_stock_record()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  insert into public.stock_records (medicine_id, pharmacy_id, available)
  values (new.id, new.pharmacy_id, true)
  on conflict (medicine_id) do nothing;
  return new;
end;
$$;

create trigger medicines_create_stock_record
  after insert on public.medicines
  for each row execute function public.create_default_stock_record();

-- Immutable manual stock change log (W4). No client write policies — service role only.
create table public.stock_update_logs (
  id             uuid primary key default gen_random_uuid(),
  pharmacy_id    uuid not null references public.pharmacies (id) on delete cascade,
  medicine_id    uuid not null references public.medicines (id) on delete cascade,
  prev_quantity  integer,
  new_quantity   integer,
  prev_available boolean,
  new_available  boolean,
  actor_user_id  uuid references auth.users (id),
  created_at     timestamptz not null default now()
);

create index stock_update_logs_pharmacy_idx
  on public.stock_update_logs (pharmacy_id, created_at desc);
create index stock_update_logs_medicine_idx on public.stock_update_logs (medicine_id);

-- W4 evidence: every stock change appends an immutable log row automatically.
-- SECURITY DEFINER because clients have no insert policy on stock_update_logs.
create or replace function public.log_stock_update()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  if new.quantity is distinct from old.quantity
     or new.available is distinct from old.available then
    insert into public.stock_update_logs (
      pharmacy_id, medicine_id,
      prev_quantity, new_quantity,
      prev_available, new_available,
      actor_user_id
    ) values (
      new.pharmacy_id, new.medicine_id,
      old.quantity, new.quantity,
      old.available, new.available,
      coalesce(new.updated_by, auth.uid())
    );
  end if;
  return new;
end;
$$;

create trigger stock_records_log_update
  after update on public.stock_records
  for each row execute function public.log_stock_update();
