-- ============================================================================
-- Bizo Pharma — Phase 6, migration 9: owner workflow (G4)
-- 1) activity_logs writers (SECURITY DEFINER triggers): medicine / stock /
--    profile updates and website publish append immutable activity rows with
--    qualifies_for_compliance per W8 (product/stock/profile/publish qualify).
-- 2) publish_website(): server-side eligibility (verified + active
--    subscription per PRD 4.2), records publication (slug-lock trigger fires).
--    Direct client transitions of website_settings.status to 'published' are
--    blocked unless written through the trusted RPC (app.trusted_write).
-- 3) create_preview_token() / load_preview_payload(): hashed, expiring
--    preview tokens so a shareable draft link works for anonymous viewers
--    without exposing private documents (PRD 6.2, O9).
-- Additive only.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Helper: changed columns between two jsonb rows (excludes updated_at so
-- touch-only updates never create activity noise).
-- ---------------------------------------------------------------------------
create or replace function public.diff_fields(p_old jsonb, p_new jsonb)
returns jsonb
language sql
immutable
as $$
  select coalesce(
    jsonb_object_agg(k.key, p_new -> k.key),
    '{}'::jsonb
  )
  from jsonb_object_keys(p_old) as k(key)
  where k.key <> 'updated_at'
    and (p_old -> k.key) is distinct from (p_new -> k.key);
$$;

-- ---------------------------------------------------------------------------
-- Activity writers (SECURITY DEFINER: activity_logs has no client insert
-- policy — same pattern as log_stock_update).
-- ---------------------------------------------------------------------------
create or replace function public.log_medicine_activity()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_fields jsonb;
begin
  if tg_op = 'INSERT' then
    insert into public.activity_logs
      (pharmacy_id, actor_user_id, action, entity_type, entity_id,
       changed_fields, qualifies_for_compliance)
    values
      (new.pharmacy_id, auth.uid(), 'medicine_created', 'medicine', new.id,
       jsonb_build_object('name', new.name), true);
    return new;
  end if;

  v_fields := public.diff_fields(to_jsonb(old), to_jsonb(new));
  if v_fields = '{}'::jsonb then
    return new;
  end if;

  insert into public.activity_logs
    (pharmacy_id, actor_user_id, action, entity_type, entity_id,
     changed_fields, qualifies_for_compliance)
  values
    (new.pharmacy_id, auth.uid(),
     case
       when old.status is distinct from new.status and new.status = 'published'
         then 'medicine_published'
       when old.status is distinct from new.status and old.status = 'published'
         then 'medicine_unpublished'
       else 'medicine_updated'
     end,
     'medicine', new.id, v_fields, true);
  return new;
end;
$$;

create trigger medicines_log_activity
  after insert or update on public.medicines
  for each row execute function public.log_medicine_activity();

create or replace function public.log_stock_activity()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  if new.quantity is distinct from old.quantity
     or new.available is distinct from old.available then
    insert into public.activity_logs
      (pharmacy_id, actor_user_id, action, entity_type, entity_id,
       changed_fields, qualifies_for_compliance)
    values
      (new.pharmacy_id, coalesce(new.updated_by, auth.uid()), 'stock_updated',
       'medicine', new.medicine_id,
       jsonb_build_object(
         'prev_quantity', old.quantity,   'new_quantity', new.quantity,
         'prev_available', old.available, 'new_available', new.available),
       true);
  end if;
  return new;
end;
$$;

create trigger stock_records_log_activity
  after update on public.stock_records
  for each row execute function public.log_stock_activity();

create or replace function public.log_profile_activity()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_fields jsonb;
begin
  v_fields := public.diff_fields(to_jsonb(old), to_jsonb(new));
  if v_fields = '{}'::jsonb then
    return new;
  end if;

  insert into public.activity_logs
    (pharmacy_id, actor_user_id, action, entity_type, entity_id,
     changed_fields, qualifies_for_compliance)
  values
    (new.pharmacy_id, auth.uid(), 'profile_updated', 'pharmacy_profile',
     new.pharmacy_id, v_fields, true);
  return new;
end;
$$;

create trigger pharmacy_profiles_log_activity
  after update on public.pharmacy_profiles
  for each row execute function public.log_profile_activity();

create or replace function public.log_website_publish()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  insert into public.activity_logs
    (pharmacy_id, actor_user_id, action, entity_type, entity_id,
     changed_fields, qualifies_for_compliance)
  values
    (new.pharmacy_id, coalesce(new.published_by, auth.uid()),
     'website_published', 'website', new.id,
     jsonb_build_object('published_at', new.published_at,
                        'note', new.note), true);
  return new;
end;
$$;

create trigger website_publications_log_activity
  after insert on public.website_publications
  for each row execute function public.log_website_publish();

-- ---------------------------------------------------------------------------
-- Publish guard: status may only become 'published' through the trusted
-- publish_website() RPC (server-side verification + subscription eligibility).
-- ---------------------------------------------------------------------------
create or replace function public.guard_website_publish()
returns trigger
language plpgsql
as $$
begin
  if current_setting('app.trusted_write', true) = 'on' then
    return new;
  end if;
  if tg_op = 'INSERT' and new.status = 'published' then
    raise exception 'website can only be published through publish_website()'
      using errcode = '42501';
  end if;
  if tg_op = 'UPDATE'
     and new.status = 'published'
     and old.status is distinct from 'published' then
    raise exception 'website can only be published through publish_website()'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger website_settings_guard_publish
  before insert or update on public.website_settings
  for each row execute function public.guard_website_publish();

-- ---------------------------------------------------------------------------
-- publish_website: PRD 4.1 step 7 / 4.2 — verification + subscription state
-- checked server-side; publication row locks the slug (existing trigger).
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
    raise exception 'no subscription found — contact support'
      using errcode = '22023';
  end if;
  if v_status not in ('trial', 'active', 'expiring_soon', 'grace')
     or (v_status = 'trial'
         and v_trial_end is not null
         and v_trial_end <= now()) then
    raise exception 'subscription is not active' using errcode = '22023';
  end if;

  perform set_config('app.trusted_write', 'on', true);

  insert into public.website_settings (pharmacy_id, status, published_at)
  values (p_pharmacy_id, 'published', now())
  on conflict (pharmacy_id) do update
    set status = 'published',
        published_at = now();

  insert into public.website_publications (pharmacy_id, published_by, note)
  values (p_pharmacy_id, v_uid, nullif(btrim(p_note), ''))
  returning id into v_pub_id;

  perform set_config('app.trusted_write', 'off', true);

  return v_pub_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Preview tokens (O9): raw token returned once; only sha256 hash stored.
-- 24h expiry; expired tokens for the tenant are cleaned up on issue.
-- ---------------------------------------------------------------------------
create or replace function public.create_preview_token(p_pharmacy_id uuid)
returns text
language plpgsql security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_raw text;
begin
  if v_uid is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  if not (public.is_pharmacy_owner(p_pharmacy_id) or public.is_admin()) then
    raise exception 'only the pharmacy owner may create preview tokens'
      using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.pharmacies where id = p_pharmacy_id
  ) then
    raise exception 'pharmacy not found' using errcode = '22023';
  end if;

  delete from public.website_preview_tokens
  where pharmacy_id = p_pharmacy_id
    and expires_at <= now();

  v_raw := encode(extensions.gen_random_bytes(32), 'hex');

  insert into public.website_preview_tokens
    (pharmacy_id, token_hash, expires_at, created_by)
  values
    (p_pharmacy_id,
     encode(sha256(convert_to(v_raw, 'UTF8')), 'hex'),
     now() + interval '24 hours',
     v_uid);

  return v_raw;
end;
$$;

-- ---------------------------------------------------------------------------
-- load_preview_payload: token → draft content for the shareable preview link.
-- Callable by anon (the viewer need not have an account). Returns only
-- public-safe draft data — never pharmacy_documents / private evidence.
-- ---------------------------------------------------------------------------
create or replace function public.load_preview_payload(p_token text)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  v_hash text;
  v_id uuid;
  v_pharmacy_id uuid;
  v_expires timestamptz;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid preview token' using errcode = '22023';
  end if;

  v_hash := encode(sha256(convert_to(p_token, 'UTF8')), 'hex');

  select t.id, t.pharmacy_id, t.expires_at
  into v_id, v_pharmacy_id, v_expires
  from public.website_preview_tokens t
  where t.token_hash = v_hash;

  if not found then
    raise exception 'invalid preview token' using errcode = '22023';
  end if;
  if v_expires <= now() then
    raise exception 'preview token expired' using errcode = '22023';
  end if;

  update public.website_preview_tokens
  set used_at = coalesce(used_at, now())
  where id = v_id;

  return jsonb_build_object(
    'pharmacy', (
      select jsonb_build_object(
        'id', p.id, 'name', p.name, 'slug', p.slug,
        'pharmacy_type', p.pharmacy_type,
        'verification_status', p.verification_status)
      from public.pharmacies p where p.id = v_pharmacy_id),
    'settings', (
      select to_jsonb(ws)
      from public.website_settings ws where ws.pharmacy_id = v_pharmacy_id),
    'pages', coalesce((
      select jsonb_object_agg(wp.page_key, wp.content)
      from public.website_pages wp where wp.pharmacy_id = v_pharmacy_id),
      '{}'::jsonb),
    'profile', (
      select to_jsonb(pp)
      from public.pharmacy_profiles pp where pp.pharmacy_id = v_pharmacy_id),
    'pharmacists', coalesce((
      select jsonb_agg(to_jsonb(ph))
      from public.pharmacists ph where ph.pharmacy_id = v_pharmacy_id),
      '[]'::jsonb),
    'licences', coalesce((
      select jsonb_agg(to_jsonb(l))
      from public.pharmacy_licenses l where l.pharmacy_id = v_pharmacy_id),
      '[]'::jsonb),
    'categories', coalesce((
      select jsonb_agg(to_jsonb(c))
      from public.medicine_categories c where c.pharmacy_id = v_pharmacy_id),
      '[]'::jsonb),
    'medicines', coalesce((
      select jsonb_agg(jsonb_build_object(
        'medicine', to_jsonb(m),
        'stock', (select to_jsonb(sr)
                  from public.stock_records sr where sr.medicine_id = m.id),
        'batches', coalesce((
          select jsonb_agg(to_jsonb(b))
          from public.medicine_batches b where b.medicine_id = m.id),
          '[]'::jsonb)))
      from public.medicines m
      where m.pharmacy_id = v_pharmacy_id
        and m.status <> 'archived'),
      '[]'::jsonb)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants: publish/token RPCs authenticated-only; payload anon-capable
-- (shareable preview link). Never executable by public role.
-- ---------------------------------------------------------------------------
revoke execute on function public.publish_website(uuid, text) from public, anon;
revoke execute on function public.create_preview_token(uuid) from public, anon;
revoke execute on function public.load_preview_payload(text) from public, anon;

grant execute on function public.publish_website(uuid, text)
  to authenticated, service_role;
grant execute on function public.create_preview_token(uuid)
  to authenticated, service_role;
grant execute on function public.load_preview_payload(text)
  to anon, authenticated, service_role;
