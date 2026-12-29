-- ============================================================================
-- Bizo Pharma — Phase 7 (builder), migration 10/?: self-service website builder
-- PRD §4.8 / §12 (owner-extended spec, 29 Dec 2026).
--
-- 1) platform_templates / platform_features — Super Admin template library and
--    feature permissions (A15).
-- 2) website_versions — immutable published snapshots; draft/live split via
--    website_settings.live_version_id so O8 edits never touch the live site.
-- 3) validate_website_draft() — server-side allowlists/lengths/patterns (no
--    arbitrary HTML/JS/CSS; plain text only; fonts/sections/URLs allowlisted).
-- 4) save_website_draft() — validated draft write (settings + 6 page rows).
-- 5) publish_website() redefined — validate → snapshot (version_no+1, cap 50,
--    live never pruned) → re-point live_version_id → publications + slug lock.
-- 6) restore_website_version() — append-only restore (restored_from), gated by
--    the website.version_history feature flag; blocked while suspended.
-- 7) Public views re-pointed to the live snapshot only (draft isolation at the
--    read path) + public_website_settings allowlist view.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Platform-managed tables
-- ---------------------------------------------------------------------------
create table public.platform_templates (
  id           uuid primary key default gen_random_uuid(),
  key          text not null unique check (key ~ '^[a-z0-9-]{3,40}$'),
  name         text not null check (char_length(name) between 1 and 100),
  description  text check (description is null or char_length(description) <= 500),
  preview_path text,
  config       jsonb not null default '{}'::jsonb,
  active       boolean not null default true,
  sort_order   integer not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create trigger platform_templates_set_updated_at
  before update on public.platform_templates
  for each row execute function public.set_updated_at();

create table public.platform_features (
  key         text primary key check (char_length(key) between 1 and 100),
  enabled     boolean not null default true,
  description text check (description is null or char_length(description) <= 500),
  updated_by  uuid references auth.users (id),
  updated_at  timestamptz not null default now()
);

create trigger platform_features_set_updated_at
  before update on public.platform_features
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 2. website_versions — immutable snapshots + draft/live split columns
-- ---------------------------------------------------------------------------
create table public.website_versions (
  id            uuid primary key default gen_random_uuid(),
  pharmacy_id   uuid not null references public.pharmacies (id) on delete cascade,
  version_no    integer not null check (version_no > 0),
  -- {template_key, template, theme, brand, display, sections, contact_sections, pages}
  snapshot      jsonb not null,
  note          text check (note is null or char_length(note) <= 500),
  -- on delete set null: pruned source versions must not block the cap-50 prune
  -- when a surviving restore row still points at them.
  restored_from uuid references public.website_versions (id) on delete set null,
  published_by  uuid references auth.users (id),
  published_at  timestamptz not null default now(),
  created_at    timestamptz not null default now(),
  unique (pharmacy_id, version_no)
);

create index website_versions_pharmacy_idx
  on public.website_versions (pharmacy_id, version_no desc);

-- Snapshots are immutable (same pattern as website_publications). Deletes are
-- NOT trigger-blocked: the publish/restore RPCs prune beyond the 50-version cap
-- as the table owner; authenticated roles get no delete/update policies.
-- The update deny has a trusted-write escape (unlike deny_row_update) because
-- the cap prune's FK on delete set null fires an UPDATE on surviving restore
-- rows (restored_from) inside the trusted RPCs.
create or replace function public.deny_version_row_update()
returns trigger
language plpgsql
as $$
begin
  if current_setting('app.trusted_write', true) = 'on' then
    return new;
  end if;
  raise exception '% is append-only', tg_table_name
    using errcode = '42501';
end;
$$;

create trigger website_versions_no_update
  before update on public.website_versions
  for each row execute function public.deny_version_row_update();

alter table public.website_settings
  add column template_key text,
  add column live_version_id uuid references public.website_versions (id),
  add column brand jsonb not null default '{}'::jsonb,
  add column display jsonb not null default '{}'::jsonb,
  add column sections jsonb not null default '{}'::jsonb;

create index website_settings_live_version_idx
  on public.website_settings (live_version_id);

-- Favicon uploads (§4.8) join the existing asset kinds.
alter table public.website_assets drop constraint website_assets_kind_check;
alter table public.website_assets
  add constraint website_assets_kind_check
  check (kind in ('logo', 'banner', 'gallery', 'favicon', 'other'));

-- ---------------------------------------------------------------------------
-- 2b. Guard: live_version_id / published_at only move through trusted RPCs
--     (extends the existing publish guard — same trigger function).
-- ---------------------------------------------------------------------------
create or replace function public.guard_website_publish()
returns trigger
language plpgsql
as $$
begin
  if current_setting('app.trusted_write', true) = 'on' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.status = 'published' then
      raise exception 'website can only be published through publish_website()'
        using errcode = '42501';
    end if;
    if new.published_at is not null or new.live_version_id is not null then
      raise exception 'publication fields can only be set through publish/restore RPCs'
        using errcode = '42501';
    end if;
    return new;
  end if;
  if new.status = 'published' and old.status is distinct from 'published' then
    raise exception 'website can only be published through publish_website()'
      using errcode = '42501';
  end if;
  if new.live_version_id is distinct from old.live_version_id then
    raise exception 'live version can only change through publish/restore RPCs'
      using errcode = '42501';
  end if;
  if new.published_at is distinct from old.published_at then
    raise exception 'published_at can only change through publish/restore RPCs'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Validation (server-side, PRD §4.8) — returns [] when the draft is valid.
--    Plain text only; fonts/sections/platforms from allowlists; hex colours;
--    https URLs for map/socials; featured ≤ 8 published tenant medicines.
-- ---------------------------------------------------------------------------
create or replace function public.validate_website_draft(p_pharmacy_id uuid)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_errors   jsonb := '[]'::jsonb;
  v_theme    jsonb;
  v_brand    jsonb;
  v_display  jsonb;
  v_sections jsonb;
  v_contact  jsonb;
  v_template text;
  v_fonts    constant text[] := array[
    'inter', 'poppins', 'roboto', 'lato', 'open-sans', 'montserrat', 'nunito', 'playfair-display'];
  v_pages_keys constant text[] := array[
    'home', 'medicines', 'about', 'pharmacist', 'licence', 'contact'];
  v_social_platforms constant text[] := array[
    'instagram', 'facebook', 'x', 'youtube', 'linkedin', 'telegram'];
  v_allow constant jsonb := jsonb_build_object(
    'home',       jsonb_build_array('banner', 'intro', 'featured', 'contact_strip', 'hours'),
    'medicines',  jsonb_build_array('search', 'filters', 'catalogue', 'disclaimer'),
    'about',      jsonb_build_array('content', 'services', 'photos'),
    'pharmacist', jsonb_build_array('profile'),
    'licence',    jsonb_build_array('fields', 'disclosures'),
    'contact',    jsonb_build_array('details', 'hours', 'map', 'socials'));
  v_hex constant text := '^#[0-9a-fA-F]{6}$';
  v_url constant text := '^https://';
  v_phone constant text := '^[+]?[0-9][0-9 ()-]{5,19}$';
  v_uuid constant text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
  v_val text;
  v_key text;
  v_item jsonb;
  v_total integer;
  v_valid integer;
  v_bad_fmt integer;
  v_seen jsonb;
begin
  select coalesce(ws.theme, '{}'::jsonb),
         coalesce(ws.brand, '{}'::jsonb),
         coalesce(ws.display, '{}'::jsonb),
         coalesce(ws.sections, '{}'::jsonb),
         coalesce(ws.contact_sections, '{}'::jsonb),
         ws.template_key
    into v_theme, v_brand, v_display, v_sections, v_contact, v_template
  from public.website_settings ws
  where ws.pharmacy_id = p_pharmacy_id;

  if not found then
    return '[]'::jsonb; -- nothing saved yet = valid empty draft
  end if;

  -- Template: must reference an existing template (active enforced by picker +
  -- save path; existence so deactivation never bricks a publish).
  if v_template is not null and v_template <> '' then
    if not exists (select 1 from public.platform_templates t where t.key = v_template) then
      v_errors := v_errors || jsonb_build_array(jsonb_build_object(
        'field', 'template_key', 'message', 'unknown template'));
    end if;
  end if;

  -- Theme (visual style)
  foreach v_val in array array[
    coalesce(v_theme->>'primary_color', ''),
    coalesce(v_theme->>'accent_color', '')] loop
    if v_val <> '' and v_val !~ v_hex then
      v_errors := v_errors || jsonb_build_array(jsonb_build_object(
        'field', 'theme.colours', 'message', 'colours must be #rrggbb hex'));
      exit;
    end if;
  end loop;
  if coalesce(v_theme->>'banner_headline', '') <> ''
     and char_length(v_theme->>'banner_headline') > 120 then
    v_errors := v_errors || jsonb_build_array(jsonb_build_object(
      'field', 'theme.banner_headline', 'message', 'banner headline must be at most 120 characters'));
  end if;
  if coalesce(v_theme->>'banner_url', '') <> ''
     and char_length(v_theme->>'banner_url') > 2000 then
    v_errors := v_errors || jsonb_build_array(jsonb_build_object(
      'field', 'theme.banner_url', 'message', 'banner url too long'));
  end if;
  v_val := coalesce(v_theme->>'font', '');
  if v_val <> '' and not (v_val = any (v_fonts)) then
    v_errors := v_errors || jsonb_build_array(jsonb_build_object(
      'field', 'theme.font', 'message', 'font must come from the preset allowlist'));
  end if;

  -- Brand
  if coalesce(v_brand->>'logo_url', '') <> ''
     and char_length(v_brand->>'logo_url') > 2000 then
    v_errors := v_errors || jsonb_build_array(jsonb_build_object(
      'field', 'brand.logo_url', 'message', 'logo url too long'));
  end if;
  if coalesce(v_brand->>'favicon_url', '') <> ''
     and char_length(v_brand->>'favicon_url') > 2000 then
    v_errors := v_errors || jsonb_build_array(jsonb_build_object(
      'field', 'brand.favicon_url', 'message', 'favicon url too long'));
  end if;
  if coalesce(v_brand->>'header_tagline', '') <> ''
     and char_length(v_brand->>'header_tagline') > 120 then
    v_errors := v_errors || jsonb_build_array(jsonb_build_object(
      'field', 'brand.header_tagline', 'message', 'tagline must be at most 120 characters'));
  end if;
  if coalesce(v_brand->>'footer_text', '') <> ''
     and char_length(v_brand->>'footer_text') > 300 then
    v_errors := v_errors || jsonb_build_array(jsonb_build_object(
      'field', 'brand.footer_text', 'message', 'footer text must be at most 300 characters'));
  end if;

  -- Display (catalogue toggles + featured picks)
  foreach v_key in array array[
    'show_images', 'show_categories', 'show_availability', 'show_stock_quantity'] loop
    if v_display ? v_key and jsonb_typeof(v_display->v_key) <> 'boolean' then
      v_errors := v_errors || jsonb_build_array(jsonb_build_object(
        'field', 'display.' || v_key, 'message', 'must be true or false'));
    end if;
  end loop;
  if v_display ? 'featured_medicine_ids' then
    if jsonb_typeof(v_display->'featured_medicine_ids') <> 'array' then
      v_errors := v_errors || jsonb_build_array(jsonb_build_object(
        'field', 'display.featured_medicine_ids', 'message', 'must be an array'));
    else
      select count(*),
             count(*) filter (where id !~ v_uuid),
             count(*) filter (where id ~ v_uuid)
        into v_total, v_bad_fmt, v_valid
      from jsonb_array_elements_text(v_display->'featured_medicine_ids') as e(id);
      if v_bad_fmt > 0 then
        v_errors := v_errors || jsonb_build_array(jsonb_build_object(
          'field', 'display.featured_medicine_ids', 'message', 'invalid medicine id'));
      end if;
      if v_total > 8 then
        v_errors := v_errors || jsonb_build_array(jsonb_build_object(
          'field', 'display.featured_medicine_ids', 'message', 'at most 8 featured medicines'));
      elsif v_bad_fmt = 0 and v_total > 0 then
        select count(*) into v_valid
        from jsonb_array_elements_text(v_display->'featured_medicine_ids') as e(id)
        join public.medicines m on m.id::text = lower(e.id)
        where m.pharmacy_id = p_pharmacy_id
          and m.status = 'published';
        if v_valid <> v_total then
          v_errors := v_errors || jsonb_build_array(jsonb_build_object(
            'field', 'display.featured_medicine_ids',
            'message', 'featured medicines must be published medicines of your pharmacy'));
        end if;
      end if;
    end if;
  end if;

  -- Sections (per-page allowlist, unique keys, sort 0..99 unique per page)
  if jsonb_typeof(v_sections) <> 'object' then
    v_errors := v_errors || jsonb_build_array(jsonb_build_object(
      'field', 'sections', 'message', 'must be an object keyed by page'));
  else
    for v_key in select jsonb_object_keys(v_sections) loop
      if not (v_key = any (v_pages_keys)) then
        v_errors := v_errors || jsonb_build_array(jsonb_build_object(
          'field', 'sections.' || v_key, 'message', 'unknown page key'));
        continue;
      end if;
      if jsonb_typeof(v_sections->v_key) <> 'array' then
        v_errors := v_errors || jsonb_build_array(jsonb_build_object(
          'field', 'sections.' || v_key, 'message', 'must be an array'));
        continue;
      end if;
      if jsonb_array_length(v_sections->v_key) > 20 then
        v_errors := v_errors || jsonb_build_array(jsonb_build_object(
          'field', 'sections.' || v_key, 'message', 'too many sections'));
        continue;
      end if;
      v_seen := '{}'::jsonb;
      for v_item in select * from jsonb_array_elements(v_sections->v_key) loop
        if jsonb_typeof(v_item) <> 'object' or jsonb_typeof(v_item->'key') <> 'string'
           or v_item->>'key' is null
           or v_item->>'key' not in (
             select jsonb_array_elements_text(v_allow->v_key)) then
          v_errors := v_errors || jsonb_build_array(jsonb_build_object(
            'field', 'sections.' || v_key, 'message', 'section key not allowed for this page'));
          continue;
        end if;
        if jsonb_typeof(v_item->'enabled') <> 'boolean' then
          v_errors := v_errors || jsonb_build_array(jsonb_build_object(
            'field', 'sections.' || v_key, 'message', 'enabled must be true or false'));
        end if;
        if jsonb_typeof(v_item->'sort') <> 'number'
           or (v_item->>'sort')::numeric < 0
           or (v_item->>'sort')::numeric > 99
           or (v_item->>'sort')::numeric <> floor((v_item->>'sort')::numeric) then
          v_errors := v_errors || jsonb_build_array(jsonb_build_object(
            'field', 'sections.' || v_key, 'message', 'sort must be an integer 0-99'));
          continue;
        end if;
        if v_seen ? (v_item->>'key') then
          v_errors := v_errors || jsonb_build_array(jsonb_build_object(
            'field', 'sections.' || v_key, 'message', 'duplicate section key'));
        end if;
        v_seen := v_seen || jsonb_build_object(v_item->>'key', true);
      end loop;
      -- unique sort values per page
      select count(*) into v_valid
      from jsonb_array_elements(v_sections->v_key) as s(item)
      where jsonb_typeof(s.item->'sort') = 'number';
      select count(distinct (s.item->>'sort')) into v_total
      from jsonb_array_elements(v_sections->v_key) as s(item)
      where jsonb_typeof(s.item->'sort') = 'number';
      if v_valid <> v_total then
        v_errors := v_errors || jsonb_build_array(jsonb_build_object(
          'field', 'sections.' || v_key, 'message', 'sort values must be unique per page'));
      end if;
    end loop;
  end if;

  -- Contact settings
  if coalesce(v_contact->>'notes', '') <> ''
     and char_length(v_contact->>'notes') > 1000 then
    v_errors := v_errors || jsonb_build_array(jsonb_build_object(
      'field', 'contact.notes', 'message', 'notes must be at most 1000 characters'));
  end if;
  foreach v_key in array array['phone', 'whatsapp'] loop
    v_val := coalesce(v_contact->>v_key, '');
    if v_val <> '' and v_val !~ v_phone then
      v_errors := v_errors || jsonb_build_array(jsonb_build_object(
        'field', 'contact.' || v_key, 'message', 'invalid phone number'));
    end if;
  end loop;
  if coalesce(v_contact->>'address', '') <> ''
     and char_length(v_contact->>'address') > 300 then
    v_errors := v_errors || jsonb_build_array(jsonb_build_object(
      'field', 'contact.address', 'message', 'address must be at most 300 characters'));
  end if;
  if coalesce(v_contact->>'hours', '') <> ''
     and char_length(v_contact->>'hours') > 500 then
    v_errors := v_errors || jsonb_build_array(jsonb_build_object(
      'field', 'contact.hours', 'message', 'hours must be at most 500 characters'));
  end if;
  v_val := coalesce(v_contact->>'map_url', '');
  if v_val <> '' and (v_val !~ v_url or char_length(v_val) > 500) then
    v_errors := v_errors || jsonb_build_array(jsonb_build_object(
      'field', 'contact.map_url', 'message', 'map link must be an https URL'));
  end if;
  if v_contact ? 'socials' then
    if jsonb_typeof(v_contact->'socials') <> 'array' then
      v_errors := v_errors || jsonb_build_array(jsonb_build_object(
        'field', 'contact.socials', 'message', 'must be an array'));
    else
      if jsonb_array_length(v_contact->'socials') > 5 then
        v_errors := v_errors || jsonb_build_array(jsonb_build_object(
          'field', 'contact.socials', 'message', 'at most 5 social links'));
      end if;
      for v_item in select * from jsonb_array_elements(v_contact->'socials') loop
        if jsonb_typeof(v_item) <> 'object'
           or not (coalesce(v_item->>'platform', '') = any (v_social_platforms)) then
          v_errors := v_errors || jsonb_build_array(jsonb_build_object(
            'field', 'contact.socials', 'message', 'invalid social platform'));
        end if;
        v_val := coalesce(v_item->>'url', '');
        if v_val = '' or v_val !~ v_url or char_length(v_val) > 500 then
          v_errors := v_errors || jsonb_build_array(jsonb_build_object(
            'field', 'contact.socials', 'message', 'social links must be https URLs'));
        end if;
      end loop;
    end if;
  end if;

  -- Pages (plain text, length caps)
  for v_key, v_val in
    select wp.page_key, wp.content::text from public.website_pages wp
    where wp.pharmacy_id = p_pharmacy_id
  loop
    v_item := v_val::jsonb;
    if jsonb_typeof(v_item) <> 'object' then
      v_errors := v_errors || jsonb_build_array(jsonb_build_object(
        'field', 'pages.' || v_key, 'message', 'content must be an object'));
      continue;
    end if;
    if coalesce(v_item->>'title', '') <> ''
       and char_length(v_item->>'title') > 100 then
      v_errors := v_errors || jsonb_build_array(jsonb_build_object(
        'field', 'pages.' || v_key || '.title', 'message', 'title must be at most 100 characters'));
    end if;
    if coalesce(v_item->>'body', '') <> ''
       and char_length(v_item->>'body') > 5000 then
      v_errors := v_errors || jsonb_build_array(jsonb_build_object(
        'field', 'pages.' || v_key || '.body', 'message', 'body must be at most 5000 characters'));
    end if;
  end loop;

  return v_errors;
end;
$$;

-- Internal helper: build the publish snapshot from the draft workspace.
create or replace function public.build_website_snapshot(p_pharmacy_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_snapshot jsonb;
begin
  select jsonb_build_object(
    'template_key', ws.template_key,
    'template', (
      select jsonb_build_object('key', t.key, 'name', t.name,
                                'config', coalesce(t.config, '{}'::jsonb))
      from public.platform_templates t where t.key = ws.template_key),
    'theme', coalesce(ws.theme, '{}'::jsonb),
    'brand', coalesce(ws.brand, '{}'::jsonb),
    'display', coalesce(ws.display, '{}'::jsonb),
    'sections', coalesce(ws.sections, '{}'::jsonb),
    'contact_sections', coalesce(ws.contact_sections, '{}'::jsonb),
    'pages', coalesce((
      select jsonb_object_agg(wp.page_key, wp.content)
      from public.website_pages wp where wp.pharmacy_id = ws.pharmacy_id),
      '{}'::jsonb))
    into v_snapshot
  from public.website_settings ws
  where ws.pharmacy_id = p_pharmacy_id;

  return coalesce(v_snapshot, '{}'::jsonb);
end;
$$;

-- validate is read-only and useful to the builder UI for live feedback.
revoke execute on function public.validate_website_draft(uuid)
  from public, anon;
revoke execute on function public.build_website_snapshot(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.validate_website_draft(uuid)
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. save_website_draft — one validated write for the whole draft workspace.
--    Writes first, then validates; any error raises → the RPC transaction
--    rolls back, so an invalid draft never persists.
-- ---------------------------------------------------------------------------
create or replace function public.save_website_draft(
  p_pharmacy_id uuid,
  p_theme jsonb default '{}'::jsonb,
  p_brand jsonb default '{}'::jsonb,
  p_display jsonb default '{}'::jsonb,
  p_sections jsonb default '{}'::jsonb,
  p_contact_sections jsonb default '{}'::jsonb,
  p_template_key text default null,
  p_pages jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_errors jsonb;
  v_key text;
begin
  if v_uid is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  if not public.is_pharmacy_owner(p_pharmacy_id) then
    raise exception 'only the pharmacy owner may edit this website'
      using errcode = '42501';
  end if;
  if jsonb_typeof(p_theme) <> 'object' or jsonb_typeof(p_brand) <> 'object'
     or jsonb_typeof(p_display) <> 'object' or jsonb_typeof(p_sections) <> 'object'
     or jsonb_typeof(p_contact_sections) <> 'object' or jsonb_typeof(p_pages) <> 'object' then
    raise exception 'invalid draft payload' using errcode = '22023';
  end if;
  -- Unknown page keys are rejected clearly (DB check constraint is the backstop).
  for v_key in select jsonb_object_keys(p_pages) loop
    if v_key not in ('home', 'medicines', 'about', 'pharmacist', 'licence', 'contact') then
      raise exception 'unknown page key: %', v_key using errcode = '22023';
    end if;
  end loop;

  insert into public.website_settings
    (pharmacy_id, theme, brand, display, sections, contact_sections, template_key)
  values
    (p_pharmacy_id, p_theme, p_brand, p_display, p_sections, p_contact_sections, nullif(p_template_key, ''))
  on conflict (pharmacy_id) do update
    set theme = excluded.theme,
        brand = excluded.brand,
        display = excluded.display,
        sections = excluded.sections,
        contact_sections = excluded.contact_sections,
        template_key = excluded.template_key;

  insert into public.website_pages (pharmacy_id, page_key, content)
  select p_pharmacy_id, k, v
  from jsonb_each(p_pages) as e(k, v)
  on conflict (pharmacy_id, page_key) do update
    set content = excluded.content;

  v_errors := public.validate_website_draft(p_pharmacy_id);
  if jsonb_array_length(v_errors) > 0 then
    raise exception 'website draft invalid: %', v_errors::text using errcode = '22023';
  end if;

  return jsonb_build_object('ok', true, 'errors', '[]'::jsonb);
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. publish_website — redefined: validate draft, snapshot into
--    website_versions (cap 50, live never pruned), re-point live_version_id,
--    then the existing publication row (slug lock + activity + notification).
-- ---------------------------------------------------------------------------
create or replace function public.publish_website(
  p_pharmacy_id uuid,
  p_note text default null
)
returns uuid
language plpgsql security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_verif public.verification_status;
  v_status public.subscription_status;
  v_trial_end timestamptz;
  v_pub_id uuid;
  v_errors jsonb;
  v_version_no integer;
  v_version_id uuid;
begin
  if v_uid is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  if not (public.is_pharmacy_owner(p_pharmacy_id) or public.is_admin()) then
    raise exception 'only the pharmacy owner may publish this website'
      using errcode = '42501';
  end if;
  if p_note is not null and char_length(p_note) > 500 then
    raise exception 'note must be at most 500 characters' using errcode = '22023';
  end if;

  select verification_status into v_verif
  from public.pharmacies
  where id = p_pharmacy_id
  for update;

  if not found then
    raise exception 'pharmacy not found' using errcode = '22023';
  end if;
  if v_verif <> 'verified' then
    raise exception 'pharmacy must be verified before publishing'
      using errcode = '22023';
  end if;

  select s.status, s.trial_end_at into v_status, v_trial_end
  from public.subscriptions s
  where s.pharmacy_id = p_pharmacy_id;

  if not found then
    raise exception 'no subscription found — contact support' using errcode = '22023';
  end if;
  if v_status not in ('trial', 'active', 'expiring_soon', 'grace')
     or (v_status = 'trial'
         and v_trial_end is not null
         and v_trial_end <= now()) then
    raise exception 'subscription is not active' using errcode = '22023';
  end if;

  -- Server-side draft validation (PRD §4.8) — nothing publishes when invalid.
  v_errors := public.validate_website_draft(p_pharmacy_id);
  if jsonb_array_length(v_errors) > 0 then
    raise exception 'website draft invalid: %', v_errors::text using errcode = '22023';
  end if;

  select coalesce(max(version_no), 0) + 1 into v_version_no
  from public.website_versions
  where pharmacy_id = p_pharmacy_id;

  insert into public.website_versions
    (pharmacy_id, version_no, snapshot, note, published_by, published_at)
  values
    (p_pharmacy_id, v_version_no,
     public.build_website_snapshot(p_pharmacy_id),
     nullif(btrim(p_note), ''), v_uid, now())
  returning id into v_version_id;

  -- Trusted window opens before the cap prune: pruning may cascade an
  -- on delete set null update onto a surviving restore row.
  perform set_config('app.trusted_write', 'on', true);

  -- Cap: keep the newest 50 per tenant; the live version (just inserted) is
  -- never eligible for pruning.
  delete from public.website_versions
  where pharmacy_id = p_pharmacy_id
    and version_no <= v_version_no - 50
    and id <> v_version_id;

  insert into public.website_settings
    (pharmacy_id, status, published_at, live_version_id)
  values
    (p_pharmacy_id, 'published', now(), v_version_id)
  on conflict (pharmacy_id) do update
    set status = 'published',
        published_at = now(),
        live_version_id = excluded.live_version_id;

  insert into public.website_publications (pharmacy_id, published_by, note)
  values (p_pharmacy_id, v_uid, nullif(btrim(p_note), ''))
  returning id into v_pub_id;

  perform set_config('app.trusted_write', 'off', true);

  insert into public.notifications (user_id, pharmacy_id, kind, title, body, link)
  select pm.user_id, p_pharmacy_id, 'website',
         'Website published',
         'Your website is now live for visitors.',
         '/owner/website'
  from public.pharmacy_members pm
  where pm.pharmacy_id = p_pharmacy_id
    and pm.role = 'owner';

  return v_pub_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. restore_website_version — append-only restore, feature-flag gated,
--    blocked while the site is suspended by an admin.
-- ---------------------------------------------------------------------------
create or replace function public.restore_website_version(p_version_id uuid)
returns uuid
language plpgsql security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_source public.website_versions%rowtype;
  v_settings public.website_settings%rowtype;
  v_flag boolean;
  v_new_no integer;
  v_new_id uuid;
begin
  if v_uid is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  select coalesce(f.enabled, false) into v_flag
  from public.platform_features f
  where f.key = 'website.version_history';
  if coalesce(v_flag, false) = false then
    raise exception 'version history is disabled on this platform'
      using errcode = '42501';
  end if;

  select * into v_source
  from public.website_versions
  where id = p_version_id;
  if not found then
    raise exception 'version not found' using errcode = '22023';
  end if;
  if not (public.is_pharmacy_owner(v_source.pharmacy_id) or public.is_admin()) then
    raise exception 'only the pharmacy owner may restore this version'
      using errcode = '42501';
  end if;

  select * into v_settings
  from public.website_settings
  where pharmacy_id = v_source.pharmacy_id
  for update;
  if not found then
    raise exception 'website not found' using errcode = '22023';
  end if;
  if v_settings.status = 'suspended' then
    raise exception 'website is suspended — contact support to restore'
      using errcode = '42501';
  end if;

  select coalesce(max(version_no), 0) + 1 into v_new_no
  from public.website_versions
  where pharmacy_id = v_source.pharmacy_id;

  insert into public.website_versions
    (pharmacy_id, version_no, snapshot, note, restored_from, published_by, published_at)
  values
    (v_source.pharmacy_id, v_new_no, v_source.snapshot,
     'Restored v' || v_source.version_no::text, v_source.id, v_uid, now())
  returning id into v_new_id;

  perform set_config('app.trusted_write', 'on', true);

  delete from public.website_versions
  where pharmacy_id = v_source.pharmacy_id
    and version_no <= v_new_no - 50
    and id <> v_new_id;

  update public.website_settings
     set status = 'published',
         published_at = now(),
         live_version_id = v_new_id
   where pharmacy_id = v_source.pharmacy_id;

  insert into public.website_publications (pharmacy_id, published_by, note)
  values (v_source.pharmacy_id, v_uid, 'Restored v' || v_source.version_no::text);

  perform set_config('app.trusted_write', 'off', true);

  insert into public.notifications (user_id, pharmacy_id, kind, title, body, link)
  select pm.user_id, v_source.pharmacy_id, 'website',
         'Website restored to version ' || v_source.version_no::text,
         'Your public website now serves the restored snapshot.',
         '/owner/website/versions'
  from public.pharmacy_members pm
  where pm.pharmacy_id = v_source.pharmacy_id
    and pm.role = 'owner';

  return v_new_id;
end;
$$;

revoke execute on function public.save_website_draft(uuid, jsonb, jsonb, jsonb, jsonb, jsonb, text, jsonb)
  from public, anon;
revoke execute on function public.restore_website_version(uuid)
  from public, anon;
grant execute on function public.save_website_draft(uuid, jsonb, jsonb, jsonb, jsonb, jsonb, text, jsonb)
  to authenticated, service_role;
grant execute on function public.restore_website_version(uuid)
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 7. RLS for the new tables
-- ---------------------------------------------------------------------------
alter table public.platform_templates enable row level security;
alter table public.platform_features enable row level security;
alter table public.website_versions enable row level security;

create policy platform_templates_select on public.platform_templates
  for select to authenticated
  using (is_admin() or active);

create policy platform_templates_admin_all on public.platform_templates
  for all to authenticated
  using (is_admin())
  with check (is_admin());

create policy platform_features_select on public.platform_features
  for select to authenticated
  using (true);

create policy platform_features_admin_all on public.platform_features
  for all to authenticated
  using (is_admin())
  with check (is_admin());

-- Read-only for members/admins; writes only ever happen inside the definer
-- RPCs (no insert/update/delete policies → PostgREST cannot write).
create policy website_versions_select on public.website_versions
  for select to authenticated
  using (is_pharmacy_member(pharmacy_id) or is_admin());

-- ---------------------------------------------------------------------------
-- 8. Seed — three starter templates + version-history feature flag
-- ---------------------------------------------------------------------------
insert into public.platform_templates (key, name, description, config, active, sort_order) values
  ('classic-care', 'Classic Care',
   'Clean blue medical look with Inter — the safe default for neighbourhood pharmacies.',
   jsonb_build_object('default_primary', '#1565c0', 'default_accent', '#00897b', 'default_font', 'inter'),
   true, 1),
  ('green-cross', 'Green Cross',
   'Fresh green palette with Poppins — bright, modern and highly legible.',
   jsonb_build_object('default_primary', '#0B6E4F', 'default_accent', '#2E7D32', 'default_font', 'poppins'),
   true, 2),
  ('urban-well', 'Urban Well',
   'Warm indigo tones with Montserrat — a contemporary clinic feel.',
   jsonb_build_object('default_primary', '#283593', 'default_accent', '#EC407A', 'default_font', 'montserrat'),
   true, 3);

insert into public.platform_features (key, enabled, description) values
  ('website.version_history', true,
   'Owners can browse published website versions and restore them (O15 / W10).');

-- ---------------------------------------------------------------------------
-- 9. Backfill — already-published sites get version 1 from their current
--    content so the live snapshot model works from day one.
-- ---------------------------------------------------------------------------
insert into public.website_versions
  (pharmacy_id, version_no, snapshot, note, published_by, published_at)
select ws.pharmacy_id, 1,
       public.build_website_snapshot(ws.pharmacy_id),
       'Backfilled at builder launch', null, coalesce(ws.published_at, now())
from public.website_settings ws
where ws.status = 'published'
  and ws.live_version_id is null;

-- live_version_id only moves through the trusted guard; the migration itself
-- runs as the trusted writer for this one backfill statement.
select set_config('app.trusted_write', 'on', true);

update public.website_settings ws
   set live_version_id = wv.id
  from public.website_versions wv
where wv.pharmacy_id = ws.pharmacy_id
  and wv.version_no = 1
  and ws.status = 'published'
  and ws.live_version_id is null;

select set_config('app.trusted_write', 'off', true);

-- ---------------------------------------------------------------------------
-- 10. Public views — read ONLY the live published snapshot (draft isolation)
-- ---------------------------------------------------------------------------
drop view if exists public.public_website_pages;

create view public.public_website_pages as
select
  p.slug as pharmacy_slug,
  pe.key as page_key,
  pe.value as content,
  wv.published_at as last_updated
from public.website_settings ws
join public.pharmacies p
  on p.id = ws.pharmacy_id
join public.website_versions wv
  on wv.id = ws.live_version_id
cross join lateral jsonb_each(coalesce(wv.snapshot -> 'pages', '{}'::jsonb)) pe
where ws.status = 'published'
  and p.verification_status = 'verified'
  and p.status = 'active';

create view public.public_website_settings as
select
  p.slug as pharmacy_slug,
  wv.snapshot -> 'template_key' as template_key,
  wv.snapshot -> 'template' as template,
  wv.snapshot -> 'theme' as theme,
  wv.snapshot -> 'brand' as brand,
  wv.snapshot -> 'display' as display,
  wv.snapshot -> 'sections' as sections,
  wv.snapshot -> 'contact_sections' as contact_sections,
  ws.published_at as published_at,
  wv.published_at as version_published_at
from public.website_settings ws
join public.pharmacies p
  on p.id = ws.pharmacy_id
join public.website_versions wv
  on wv.id = ws.live_version_id
where ws.status = 'published'
  and p.verification_status = 'verified'
  and p.status = 'active';

grant select on public.public_website_pages to anon, authenticated;
grant select on public.public_website_settings to anon, authenticated;
