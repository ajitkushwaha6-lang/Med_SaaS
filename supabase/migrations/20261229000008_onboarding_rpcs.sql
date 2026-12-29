-- ============================================================================
-- Bizo Pharma — Phase 5, migration 8/8: onboarding & verification RPCs
-- SECURITY DEFINER flows so owners can create their tenant (RLS blocks direct
-- pharmacy/member inserts) and admins can review verification.
-- First submission is implicit: pharmacies are created with verification
-- 'pending' (column default). submit_verification() is the RE-submission path
-- after 'rejected' / 'update_required'.
-- Additive only. Guard gets an explicit trusted-write bypass (app.trusted_write)
-- so definer RPCs may change protected columns while direct client updates
-- remain blocked (D2).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- D2 guard: allow trusted definer RPCs (transaction-scoped GUC), keep blocking
-- direct authenticated client updates of protected columns.
-- ---------------------------------------------------------------------------
create or replace function public.guard_pharmacy_protected_columns()
returns trigger
language plpgsql
as $$
begin
  -- Set by SECURITY DEFINER onboarding/verification RPCs for this transaction.
  if current_setting('app.trusted_write', true) = 'on' then
    return new;
  end if;

  if auth.uid() is not null
     and not public.is_admin()
     and (
       new.verification_status is distinct from old.verification_status
       or new.verification_reason is distinct from old.verification_reason
       or new.verified_at       is distinct from old.verified_at
       or new.verified_by       is distinct from old.verified_by
       or new.status            is distinct from old.status
       -- Locking the slug is always safe (publish trigger does it); unlocking is not
       or (new.slug_locked is distinct from old.slug_locked and new.slug_locked = false)
     ) then
    raise exception 'protected pharmacy columns can only be changed by admins'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Onboarding: create pharmacy + owner membership + defaults, atomically.
-- One active pharmacy per owner account in V1 (W1: owner creates own profile).
-- ---------------------------------------------------------------------------
create or replace function public.create_pharmacy_with_owner(
  p_name text,
  p_slug text,
  p_pharmacy_type text default 'retail',
  p_display_name text default ''
)
returns uuid
language plpgsql security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_pharmacy_id uuid;
begin
  if v_uid is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  if p_name is null or char_length(btrim(p_name)) not between 2 and 200 then
    raise exception 'pharmacy name must be 2-200 characters' using errcode = '22023';
  end if;
  if p_slug is null or p_slug !~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' then
    raise exception 'slug must be lowercase letters, digits and single hyphens'
      using errcode = '22023';
  end if;
  if p_pharmacy_type not in ('retail', 'hospital', 'clinic', 'other') then
    raise exception 'invalid pharmacy type' using errcode = '22023';
  end if;

  if exists (
    select 1 from public.pharmacy_members pm
    where pm.user_id = v_uid and pm.status = 'active'
  ) then
    raise exception 'user already belongs to a pharmacy' using errcode = '42501';
  end if;

  begin
    insert into public.pharmacies (name, slug, pharmacy_type)
    values (btrim(p_name), p_slug, p_pharmacy_type)
    returning id into v_pharmacy_id;
  exception when unique_violation then
    raise exception 'slug already taken' using errcode = '23505';
  end;

  insert into public.pharmacy_members (pharmacy_id, user_id, role, status)
  values (v_pharmacy_id, v_uid, 'owner', 'active');

  insert into public.pharmacy_profiles (pharmacy_id)
  values (v_pharmacy_id);

  insert into public.reminder_preferences (pharmacy_id)
  values (v_pharmacy_id);

  -- Trial until plans are seeded (B1); 14-day default window in V1.
  insert into public.subscriptions (pharmacy_id, status, trial_start_at, trial_end_at)
  values (v_pharmacy_id, 'trial', now(), now() + interval '14 days');

  if p_display_name is not null and btrim(p_display_name) <> '' then
    insert into public.user_profiles (id, display_name)
    values (v_uid, btrim(p_display_name))
    on conflict (id) do update
      set display_name = excluded.display_name
      where public.user_profiles.display_name = '';
  end if;

  insert into public.activity_logs
    (pharmacy_id, actor_user_id, action, entity_type, entity_id, changed_fields)
  values
    (v_pharmacy_id, v_uid, 'pharmacy_created', 'pharmacy', v_pharmacy_id,
     jsonb_build_object('name', btrim(p_name), 'slug', p_slug));

  return v_pharmacy_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Re-submission after rejected / update_required (owner only).
-- ---------------------------------------------------------------------------
create or replace function public.submit_verification(p_pharmacy_id uuid)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  if not public.is_pharmacy_owner(p_pharmacy_id) then
    raise exception 'only the pharmacy owner may submit for verification'
      using errcode = '42501';
  end if;

  perform set_config('app.trusted_write', 'on', true);

  update public.pharmacies
  set verification_status = 'pending',
      verification_reason = null
  where id = p_pharmacy_id
    and verification_status in ('rejected', 'update_required');

  if not found then
    perform set_config('app.trusted_write', 'off', true);
    raise exception 'pharmacy is not awaiting owner changes'
      using errcode = '22023';
  end if;

  perform set_config('app.trusted_write', 'off', true);

  insert into public.activity_logs
    (pharmacy_id, actor_user_id, action, entity_type, entity_id, changed_fields)
  values
    (p_pharmacy_id, auth.uid(), 'verification_submitted', 'pharmacy', p_pharmacy_id,
     jsonb_build_object('verification_status', 'pending'));
end;
$$;

-- ---------------------------------------------------------------------------
-- Admin review: verified / rejected / update_required (admin only).
-- 'verified' requires at least one uploaded private document (evidence).
-- ---------------------------------------------------------------------------
create or replace function public.review_verification(
  p_pharmacy_id uuid,
  p_decision text,
  p_reason text default null
)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_current public.verification_status;
  v_owner uuid;
  v_title text;
  v_body text;
begin
  if auth.uid() is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  if not public.is_admin() then
    raise exception 'admin role required' using errcode = '42501';
  end if;
  if p_decision not in ('verified', 'rejected', 'update_required') then
    raise exception 'decision must be verified, rejected or update_required'
      using errcode = '22023';
  end if;
  if p_decision in ('rejected', 'update_required')
     and (p_reason is null or char_length(btrim(p_reason)) = 0) then
    raise exception 'a reason is required for rejected / update_required'
      using errcode = '22023';
  end if;
  if p_reason is not null and char_length(p_reason) > 1000 then
    raise exception 'reason must be at most 1000 characters' using errcode = '22023';
  end if;

  select verification_status into v_current
  from public.pharmacies
  where id = p_pharmacy_id
  for update;

  if not found then
    raise exception 'pharmacy not found' using errcode = '22023';
  end if;
  if v_current <> 'pending' then
    raise exception 'only pharmacies pending review can be decided'
      using errcode = '22023';
  end if;
  if p_decision = 'verified'
     and not exists (
       select 1 from public.pharmacy_documents d where d.pharmacy_id = p_pharmacy_id
     ) then
    raise exception 'cannot verify without at least one uploaded document'
      using errcode = '22023';
  end if;

  select pm.user_id into v_owner
  from public.pharmacy_members pm
  where pm.pharmacy_id = p_pharmacy_id
    and pm.role = 'owner'
    and pm.status = 'active'
  limit 1;

  perform set_config('app.trusted_write', 'on', true);

  update public.pharmacies
  set verification_status = p_decision::public.verification_status,
      verification_reason = case when p_decision = 'verified' then null else btrim(p_reason) end,
      verified_at = case when p_decision = 'verified' then now() else null end,
      verified_by = auth.uid(),
      status = case when p_decision = 'verified' then 'active' else status end
  where id = p_pharmacy_id;

  perform set_config('app.trusted_write', 'off', true);

  insert into public.activity_logs
    (pharmacy_id, actor_user_id, action, entity_type, entity_id, changed_fields,
     qualifies_for_compliance)
  values
    (p_pharmacy_id, auth.uid(), 'verification_' || p_decision, 'pharmacy', p_pharmacy_id,
     jsonb_build_object('verification_status', p_decision, 'reason', p_reason),
     false);

  insert into public.admin_audit_logs
    (actor_user_id, action, entity_type, entity_id, pharmacy_id, reason, changed_fields)
  values
    (auth.uid(), 'verification_' || p_decision, 'pharmacy', p_pharmacy_id, p_pharmacy_id,
     p_reason, jsonb_build_object('verification_status', p_decision));

  if v_owner is not null then
    case p_decision
      when 'verified' then
        v_title := 'Pharmacy verified';
        v_body := 'Your pharmacy has been verified and is ready to go live.';
      when 'rejected' then
        v_title := 'Verification rejected';
        v_body := 'Your verification was rejected: ' || coalesce(btrim(p_reason), '');
      else
        v_title := 'Changes required';
        v_body := 'Please update your submission: ' || coalesce(btrim(p_reason), '');
    end case;

    insert into public.notifications (user_id, pharmacy_id, kind, title, body, link)
    values (v_owner, p_pharmacy_id, 'verification', v_title, v_body, '/owner');
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants: authenticated only; never anon/public.
-- ---------------------------------------------------------------------------
revoke execute on function public.create_pharmacy_with_owner(text, text, text, text)
  from public, anon;
revoke execute on function public.submit_verification(uuid) from public, anon;
revoke execute on function public.review_verification(uuid, text, text)
  from public, anon;

grant execute on function public.create_pharmacy_with_owner(text, text, text, text)
  to authenticated, service_role;
grant execute on function public.submit_verification(uuid) to authenticated, service_role;
grant execute on function public.review_verification(uuid, text, text)
  to authenticated, service_role;
