-- ============================================================================
-- Bizo Pharma — Phase 4, migration 7/7: RLS, helpers, public views, storage
-- PRD §8 matrix. Every tenant table: RLS enabled, owner/admin policies.
-- Public data ONLY through allowlist views (anon has no base-table access).
-- Storage: private documents bucket + public assets bucket, folder-scoped.
-- Convention: any NEW tenant table added in later migrations must repeat
--   (a) enable RLS + policies, and (b) `revoke all ... from anon`.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Helper functions (security definer; RLS evaluates them as postgres)
-- ---------------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.user_roles ur
    where ur.user_id = auth.uid()
      and ur.active
  );
$$;

create or replace function public.is_pharmacy_member(p_pharmacy_id uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.pharmacy_members pm
    where pm.pharmacy_id = p_pharmacy_id
      and pm.user_id = auth.uid()
      and pm.status = 'active'
  );
$$;

create or replace function public.is_pharmacy_owner(p_pharmacy_id uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.pharmacy_members pm
    where pm.pharmacy_id = p_pharmacy_id
      and pm.user_id = auth.uid()
      and pm.status = 'active'
      and pm.role = 'owner'
  );
$$;

-- Used by storage policies: does auth.uid() belong to the first path folder?
create or replace function public.in_pharmacy_folder(p_path text, p_owner_only boolean default false)
returns boolean
language sql stable security definer
set search_path = public, storage
as $$
  select exists (
    select 1
    from public.pharmacy_members pm
    where pm.pharmacy_id::text = (storage.foldername(p_path))[1]
      and pm.user_id = auth.uid()
      and pm.status = 'active'
      and (not p_owner_only or pm.role = 'owner')
  );
$$;

-- Super admin = role grant management + platform-destructive actions only.
-- Prevents admin_staff from escalating itself (PRD §2: no unrestricted access).
create or replace function public.is_super_admin()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.user_roles ur
    where ur.user_id = auth.uid()
      and ur.role = 'super_admin'
      and ur.active
  );
$$;

-- Scoped admin check (PRD §8 "scoped R/W"). super_admin implies every
-- permission; admin_staff needs an explicit grant. Phase 8 wires this into
-- module-level policies.
create or replace function public.has_admin_permission(p_key text)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select public.is_super_admin()
      or exists (
        select 1
        from public.admin_permissions ap
        where ap.user_id = auth.uid()
          and ap.permission_key = p_key
      );
$$;

grant execute on function public.is_admin() to authenticated, service_role;
grant execute on function public.is_pharmacy_member(uuid) to authenticated, service_role;
grant execute on function public.is_pharmacy_owner(uuid) to authenticated, service_role;
grant execute on function public.is_super_admin() to authenticated, service_role;
grant execute on function public.has_admin_permission(text) to authenticated, service_role;
grant execute on function public.in_pharmacy_folder(text, boolean) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Enable RLS on every table (service_role bypasses RLS)
-- ---------------------------------------------------------------------------
alter table public.user_profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.pharmacies enable row level security;
alter table public.pharmacy_members enable row level security;
alter table public.pharmacy_profiles enable row level security;
alter table public.pharmacists enable row level security;
alter table public.pharmacy_licenses enable row level security;
alter table public.pharmacy_documents enable row level security;
alter table public.website_settings enable row level security;
alter table public.website_pages enable row level security;
alter table public.website_publications enable row level security;
alter table public.website_preview_tokens enable row level security;
alter table public.medicine_categories enable row level security;
alter table public.medicines enable row level security;
alter table public.medicine_images enable row level security;
alter table public.medicine_batches enable row level security;
alter table public.stock_records enable row level security;
alter table public.stock_update_logs enable row level security;
alter table public.plans enable row level security;
alter table public.plan_features enable row level security;
alter table public.subscriptions enable row level security;
alter table public.subscription_events enable row level security;
alter table public.payment_records enable row level security;
alter table public.reminder_preferences enable row level security;
alter table public.reminder_jobs enable row level security;
alter table public.reminder_deliveries enable row level security;
alter table public.activity_logs enable row level security;
alter table public.notifications enable row level security;
alter table public.support_tickets enable row level security;
alter table public.support_messages enable row level security;
alter table public.admin_audit_logs enable row level security;
alter table public.platform_settings enable row level security;
alter table public.website_assets enable row level security;
alter table public.weekly_compliance_snapshots enable row level security;
alter table public.website_update_events enable row level security;
alter table public.notification_templates enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.admin_permissions enable row level security;

-- ---------------------------------------------------------------------------
-- user_profiles / user_roles
-- ---------------------------------------------------------------------------
create policy user_profiles_select on public.user_profiles
  for select to authenticated
  using (id = auth.uid() or is_admin());

create policy user_profiles_insert on public.user_profiles
  for insert to authenticated
  with check (id = auth.uid());

create policy user_profiles_update on public.user_profiles
  for update to authenticated
  using (id = auth.uid() or is_admin())
  with check (id = auth.uid() or is_admin());

create policy user_roles_select_own on public.user_roles
  for select to authenticated
  using (user_id = auth.uid() or is_admin());

-- Role grants are super-admin only (privilege-escalation guard, PRD §2)
create policy user_roles_super_admin_write on public.user_roles
  for all to authenticated
  using (is_super_admin())
  with check (is_super_admin());

-- ---------------------------------------------------------------------------
-- Pharmacies / members (client creates pharmacy + membership in Phase 5 RPC only)
-- ---------------------------------------------------------------------------
create policy pharmacies_select on public.pharmacies
  for select to authenticated
  using (is_pharmacy_member(id) or is_admin());

create policy pharmacies_update on public.pharmacies
  for update to authenticated
  using (is_pharmacy_owner(id) or is_admin())
  with check (is_pharmacy_owner(id) or is_admin());

create policy pharmacies_admin_write on public.pharmacies
  for insert to authenticated
  with check (is_admin());

create policy pharmacy_members_select on public.pharmacy_members
  for select to authenticated
  using (user_id = auth.uid() or is_pharmacy_member(pharmacy_id) or is_admin());

-- Membership writes are super-admin only for now (Phase 5 onboarding uses a
-- SECURITY DEFINER RPC; Phase 8 may scope staff-level membership management).
create policy pharmacy_members_super_admin_write on public.pharmacy_members
  for all to authenticated
  using (is_super_admin())
  with check (is_super_admin());

-- ---------------------------------------------------------------------------
-- D2: owners may never touch tenant lifecycle / verification / slug-lock
-- columns. RLS is row-level, so this needs a column guard. Service role and
-- direct DB sessions (auth.uid() null) remain unrestricted for migrations
-- and backend jobs; admins may act through the admin review workflow.
-- ---------------------------------------------------------------------------
create or replace function public.guard_pharmacy_protected_columns()
returns trigger
language plpgsql
as $$
begin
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

create trigger pharmacies_guard_protected_columns
  before update on public.pharmacies
  for each row execute function public.guard_pharmacy_protected_columns();

-- ---------------------------------------------------------------------------
-- Profile / pharmacist / licence / documents (PRD §8)
-- ---------------------------------------------------------------------------
create policy pharmacy_profiles_select on public.pharmacy_profiles
  for select to authenticated
  using (is_pharmacy_member(pharmacy_id) or is_admin());

create policy pharmacy_profiles_owner_write on public.pharmacy_profiles
  for insert to authenticated
  with check (is_pharmacy_owner(pharmacy_id));

create policy pharmacy_profiles_owner_update on public.pharmacy_profiles
  for update to authenticated
  using (is_pharmacy_owner(pharmacy_id))
  with check (is_pharmacy_owner(pharmacy_id));

create policy pharmacy_profiles_admin_write on public.pharmacy_profiles
  for all to authenticated
  using (is_admin())
  with check (is_admin());

create policy pharmacists_select on public.pharmacists
  for select to authenticated
  using (is_pharmacy_member(pharmacy_id) or is_admin());

create policy pharmacists_owner_write on public.pharmacists
  for insert to authenticated
  with check (is_pharmacy_owner(pharmacy_id));

create policy pharmacists_owner_update on public.pharmacists
  for update to authenticated
  using (is_pharmacy_owner(pharmacy_id))
  with check (is_pharmacy_owner(pharmacy_id));

create policy pharmacists_owner_delete on public.pharmacists
  for delete to authenticated
  using (is_pharmacy_owner(pharmacy_id));

create policy pharmacists_admin_write on public.pharmacists
  for all to authenticated
  using (is_admin())
  with check (is_admin());

create policy pharmacy_licenses_select on public.pharmacy_licenses
  for select to authenticated
  using (is_pharmacy_member(pharmacy_id) or is_admin());

create policy pharmacy_licenses_owner_write on public.pharmacy_licenses
  for insert to authenticated
  with check (is_pharmacy_owner(pharmacy_id));

create policy pharmacy_licenses_owner_update on public.pharmacy_licenses
  for update to authenticated
  using (is_pharmacy_owner(pharmacy_id))
  with check (is_pharmacy_owner(pharmacy_id));

create policy pharmacy_licenses_admin_read on public.pharmacy_licenses
  for select to authenticated
  using (is_admin());

create policy pharmacy_documents_select on public.pharmacy_documents
  for select to authenticated
  using (is_pharmacy_member(pharmacy_id) or is_admin());

create policy pharmacy_documents_owner_write on public.pharmacy_documents
  for insert to authenticated
  with check (is_pharmacy_owner(pharmacy_id));

create policy pharmacy_documents_owner_update on public.pharmacy_documents
  for update to authenticated
  using (is_pharmacy_owner(pharmacy_id))
  with check (is_pharmacy_owner(pharmacy_id));

create policy pharmacy_documents_owner_delete on public.pharmacy_documents
  for delete to authenticated
  using (is_pharmacy_owner(pharmacy_id));

-- ---------------------------------------------------------------------------
-- Website (owner R/W; admin R/W incl. suspend; publications immutable)
-- ---------------------------------------------------------------------------
create policy website_settings_select on public.website_settings
  for select to authenticated
  using (is_pharmacy_member(pharmacy_id) or is_admin());

create policy website_settings_owner_write on public.website_settings
  for insert to authenticated
  with check (is_pharmacy_owner(pharmacy_id));

create policy website_settings_owner_update on public.website_settings
  for update to authenticated
  using (is_pharmacy_owner(pharmacy_id))
  with check (is_pharmacy_owner(pharmacy_id));

create policy website_settings_admin_write on public.website_settings
  for all to authenticated
  using (is_admin())
  with check (is_admin());

create policy website_pages_select on public.website_pages
  for select to authenticated
  using (is_pharmacy_member(pharmacy_id) or is_admin());

create policy website_pages_owner_write on public.website_pages
  for insert to authenticated
  with check (is_pharmacy_owner(pharmacy_id));

create policy website_pages_owner_update on public.website_pages
  for update to authenticated
  using (is_pharmacy_owner(pharmacy_id))
  with check (is_pharmacy_owner(pharmacy_id));

create policy website_pages_owner_delete on public.website_pages
  for delete to authenticated
  using (is_pharmacy_owner(pharmacy_id));

create policy website_pages_admin_write on public.website_pages
  for all to authenticated
  using (is_admin())
  with check (is_admin());

create policy website_publications_select on public.website_publications
  for select to authenticated
  using (is_pharmacy_member(pharmacy_id) or is_admin());

create policy website_publications_owner_insert on public.website_publications
  for insert to authenticated
  with check (is_pharmacy_owner(pharmacy_id));

-- Admin-initiated publish/suspend also records a publication row (PRD §8)
create policy website_publications_admin_insert on public.website_publications
  for insert to authenticated
  with check (is_admin());

create policy website_preview_tokens_select on public.website_preview_tokens
  for select to authenticated
  using (is_pharmacy_member(pharmacy_id) or is_admin());

create policy website_preview_tokens_owner_write on public.website_preview_tokens
  for all to authenticated
  using (is_pharmacy_owner(pharmacy_id))
  with check (is_pharmacy_owner(pharmacy_id));

-- ---------------------------------------------------------------------------
-- Catalogue (owner R/W; admin R only per PRD §8; medicines never deleted)
-- ---------------------------------------------------------------------------
create policy medicine_categories_select on public.medicine_categories
  for select to authenticated
  using (is_pharmacy_member(pharmacy_id) or is_admin());

create policy medicine_categories_owner_write on public.medicine_categories
  for insert to authenticated
  with check (is_pharmacy_owner(pharmacy_id));

create policy medicine_categories_owner_update on public.medicine_categories
  for update to authenticated
  using (is_pharmacy_owner(pharmacy_id))
  with check (is_pharmacy_owner(pharmacy_id));

create policy medicine_categories_owner_delete on public.medicine_categories
  for delete to authenticated
  using (is_pharmacy_owner(pharmacy_id));

create policy medicines_select on public.medicines
  for select to authenticated
  using (is_pharmacy_member(pharmacy_id) or is_admin());

create policy medicines_owner_insert on public.medicines
  for insert to authenticated
  with check (is_pharmacy_owner(pharmacy_id));

create policy medicines_owner_update on public.medicines
  for update to authenticated
  using (is_pharmacy_owner(pharmacy_id))
  with check (is_pharmacy_owner(pharmacy_id));

create policy medicine_images_select on public.medicine_images
  for select to authenticated
  using (is_pharmacy_member(pharmacy_id) or is_admin());

create policy medicine_images_owner_write on public.medicine_images
  for insert to authenticated
  with check (is_pharmacy_owner(pharmacy_id));

create policy medicine_images_owner_update on public.medicine_images
  for update to authenticated
  using (is_pharmacy_owner(pharmacy_id))
  with check (is_pharmacy_owner(pharmacy_id));

create policy medicine_images_owner_delete on public.medicine_images
  for delete to authenticated
  using (is_pharmacy_owner(pharmacy_id));

create policy medicine_batches_select on public.medicine_batches
  for select to authenticated
  using (is_pharmacy_member(pharmacy_id) or is_admin());

create policy medicine_batches_owner_write on public.medicine_batches
  for insert to authenticated
  with check (is_pharmacy_owner(pharmacy_id));

create policy medicine_batches_owner_update on public.medicine_batches
  for update to authenticated
  using (is_pharmacy_owner(pharmacy_id))
  with check (is_pharmacy_owner(pharmacy_id));

create policy medicine_batches_owner_delete on public.medicine_batches
  for delete to authenticated
  using (is_pharmacy_owner(pharmacy_id));

create policy stock_records_select on public.stock_records
  for select to authenticated
  using (is_pharmacy_member(pharmacy_id) or is_admin());

create policy stock_records_owner_insert on public.stock_records
  for insert to authenticated
  with check (is_pharmacy_owner(pharmacy_id));

create policy stock_records_owner_update on public.stock_records
  for update to authenticated
  using (is_pharmacy_owner(pharmacy_id))
  with check (is_pharmacy_owner(pharmacy_id));

-- stock_update_logs: append via service role / RPC only (W4 immutability)
create policy stock_update_logs_select on public.stock_update_logs
  for select to authenticated
  using (is_pharmacy_member(pharmacy_id) or is_admin());

-- ---------------------------------------------------------------------------
-- Plans / subscriptions / payments (PRD §8)
-- ---------------------------------------------------------------------------
create policy plans_admin_all on public.plans
  for all to authenticated
  using (is_admin())
  with check (is_admin());

create policy plan_features_admin_all on public.plan_features
  for all to authenticated
  using (is_admin())
  with check (is_admin());

create policy subscriptions_select on public.subscriptions
  for select to authenticated
  using (is_pharmacy_member(pharmacy_id) or is_admin());

create policy subscriptions_admin_write on public.subscriptions
  for all to authenticated
  using (is_admin())
  with check (is_admin());

create policy subscription_events_select on public.subscription_events
  for select to authenticated
  using (is_pharmacy_member(pharmacy_id) or is_admin());

create policy payment_records_select on public.payment_records
  for select to authenticated
  using (is_pharmacy_member(pharmacy_id) or is_admin());

create policy payment_records_admin_write on public.payment_records
  for all to authenticated
  using (is_admin())
  with check (is_admin());

-- ---------------------------------------------------------------------------
-- Reminders (owner R/W prefs, R logs; admin R/W; jobs unique per iso_week)
-- ---------------------------------------------------------------------------
create policy reminder_preferences_select on public.reminder_preferences
  for select to authenticated
  using (is_pharmacy_member(pharmacy_id) or is_admin());

create policy reminder_preferences_owner_insert on public.reminder_preferences
  for insert to authenticated
  with check (is_pharmacy_owner(pharmacy_id));

create policy reminder_preferences_owner_update on public.reminder_preferences
  for update to authenticated
  using (is_pharmacy_owner(pharmacy_id))
  with check (is_pharmacy_owner(pharmacy_id));

create policy reminder_preferences_admin_write on public.reminder_preferences
  for all to authenticated
  using (is_admin())
  with check (is_admin());

create policy reminder_jobs_select on public.reminder_jobs
  for select to authenticated
  using (is_pharmacy_member(pharmacy_id) or is_admin());

create policy reminder_jobs_admin_write on public.reminder_jobs
  for all to authenticated
  using (is_admin())
  with check (is_admin());

create policy reminder_deliveries_select on public.reminder_deliveries
  for select to authenticated
  using (is_pharmacy_member(pharmacy_id) or is_admin());

create policy reminder_deliveries_admin_write on public.reminder_deliveries
  for all to authenticated
  using (is_admin())
  with check (is_admin());

-- ---------------------------------------------------------------------------
-- Activity / notifications / support / audit / settings
-- ---------------------------------------------------------------------------
-- activity_logs: append via service role / RPC only (W3/W4/W8 evidence)
create policy activity_logs_select on public.activity_logs
  for select to authenticated
  using (is_pharmacy_member(pharmacy_id) or is_admin());

create policy notifications_select on public.notifications
  for select to authenticated
  using (user_id = auth.uid() or is_admin());

create policy notifications_mark_read on public.notifications
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy notifications_admin_insert on public.notifications
  for insert to authenticated
  with check (is_admin());

-- Admin can dismiss/expire/annotate any notification (PRD §8 admin R/W)
create policy notifications_admin_update on public.notifications
  for update to authenticated
  using (is_admin())
  with check (is_admin());

create policy support_tickets_select on public.support_tickets
  for select to authenticated
  using (is_pharmacy_member(pharmacy_id) or is_admin());

create policy support_tickets_owner_insert on public.support_tickets
  for insert to authenticated
  with check (is_pharmacy_member(pharmacy_id));

-- Any active member (owner or staff) may update their pharmacy's ticket;
-- insert already allows members (PRD §8 "R/W own")
create policy support_tickets_member_update on public.support_tickets
  for update to authenticated
  using (is_pharmacy_member(pharmacy_id))
  with check (is_pharmacy_member(pharmacy_id));

create policy support_tickets_admin_write on public.support_tickets
  for all to authenticated
  using (is_admin())
  with check (is_admin());

create policy support_messages_select on public.support_messages
  for select to authenticated
  using (is_pharmacy_member(pharmacy_id) or is_admin());

create policy support_messages_owner_insert on public.support_messages
  for insert to authenticated
  with check (is_pharmacy_member(pharmacy_id) and author_user_id = auth.uid());

create policy support_messages_admin_write on public.support_messages
  for all to authenticated
  using (is_admin())
  with check (is_admin());

-- admin_audit_logs: admin read only; appends via service role (§5, A14)
create policy admin_audit_logs_admin_select on public.admin_audit_logs
  for select to authenticated
  using (is_admin());

create policy platform_settings_admin_all on public.platform_settings
  for all to authenticated
  using (is_admin())
  with check (is_admin());

-- ---------------------------------------------------------------------------
-- Website assets / compliance / notification prefs / admin permissions
-- ---------------------------------------------------------------------------
create policy website_assets_select on public.website_assets
  for select to authenticated
  using (is_pharmacy_member(pharmacy_id) or is_admin());

create policy website_assets_owner_write on public.website_assets
  for all to authenticated
  using (is_pharmacy_owner(pharmacy_id))
  with check (is_pharmacy_owner(pharmacy_id));

create policy website_assets_admin_write on public.website_assets
  for all to authenticated
  using (is_admin())
  with check (is_admin());

-- Compliance snapshots: members read own; written by scheduler/service role
create policy weekly_compliance_select on public.weekly_compliance_snapshots
  for select to authenticated
  using (is_pharmacy_member(pharmacy_id) or is_admin());

create policy weekly_compliance_admin_write on public.weekly_compliance_snapshots
  for all to authenticated
  using (is_admin())
  with check (is_admin());

-- Update events: read-only for clients (append via service role / RPC)
create policy website_update_events_select on public.website_update_events
  for select to authenticated
  using (is_pharmacy_member(pharmacy_id) or is_admin());

create policy notification_templates_admin_all on public.notification_templates
  for all to authenticated
  using (is_admin())
  with check (is_admin());

create policy notification_preferences_select_own on public.notification_preferences
  for select to authenticated
  using (user_id = auth.uid());

create policy notification_preferences_upsert_own on public.notification_preferences
  for insert to authenticated
  with check (user_id = auth.uid());

create policy notification_preferences_update_own on public.notification_preferences
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy notification_preferences_admin_all on public.notification_preferences
  for all to authenticated
  using (is_admin())
  with check (is_admin());

-- Scoped admin grants: read by admins (own grants visible via user_roles),
-- managed by super admins only
create policy admin_permissions_select on public.admin_permissions
  for select to authenticated
  using (is_admin());

create policy admin_permissions_super_admin_write on public.admin_permissions
  for all to authenticated
  using (is_super_admin())
  with check (is_super_admin());

-- ---------------------------------------------------------------------------
-- Immutability hardening: append-only tables reject UPDATE from ANY role,
-- including service_role. Physical DELETE is reserved for tenant cascade
-- cleanup and restore operations (no client delete policies exist).
-- ---------------------------------------------------------------------------
create or replace function public.deny_row_update()
returns trigger
language plpgsql
as $$
begin
  raise exception '% is append-only', tg_table_name
    using errcode = '42501';
end;
$$;

create trigger stock_update_logs_no_update
  before update on public.stock_update_logs
  for each row execute function public.deny_row_update();

create trigger subscription_events_no_update
  before update on public.subscription_events
  for each row execute function public.deny_row_update();

create trigger activity_logs_no_update
  before update on public.activity_logs
  for each row execute function public.deny_row_update();

create trigger admin_audit_logs_no_update
  before update on public.admin_audit_logs
  for each row execute function public.deny_row_update();

create trigger website_publications_no_update
  before update on public.website_publications
  for each row execute function public.deny_row_update();

-- ---------------------------------------------------------------------------
-- Public allowlist views (anon-visible). Views run as owner (postgres) and
-- filter explicitly: published website + verified pharmacy + public toggles.
-- Only slug-based public fields — no internal ids, no verification internals.
-- ---------------------------------------------------------------------------
create view public.public_pharmacies as
select
  p.name,
  p.slug,
  p.pharmacy_type,
  pr.logo_path,
  pr.banner_path,
  case when pr.public_address then pr.address_line end as address_line,
  case when pr.public_address then pr.city end as city,
  case when pr.public_address then pr.state end as state,
  case when pr.public_address then pr.pincode end as pincode,
  case when pr.public_phone then pr.phone end as phone,
  case when pr.public_whatsapp then pr.whatsapp end as whatsapp,
  case when pr.public_hours then pr.hours end as hours,
  case when pr.public_map then pr.map_link end as map_link,
  case when pr.public_about then pr.about end as about,
  ws.published_at as website_published_at,
  ws.updated_at as last_updated
from public.pharmacies p
join public.website_settings ws
  on ws.pharmacy_id = p.id and ws.status = 'published'
left join public.pharmacy_profiles pr
  on pr.pharmacy_id = p.id
where p.verification_status = 'verified'
  and p.status = 'active';

create view public.public_medicines as
select
  p.slug as pharmacy_slug,
  m.name,
  m.brand_generic,
  m.manufacturer,
  m.strength,
  m.dosage_form,
  c.name as category,
  m.description,
  m.image_path,
  m.featured,
  case when m.stock_mode = 'quantity' then sr.quantity end as quantity,
  case
    when m.stock_mode = 'quantity' then coalesce(sr.quantity, 0) > 0
    -- No stock row yet = default available (D10)
    else coalesce(sr.available, true)
  end as in_stock,
  -- Per-field batch display honours default-OFF toggles (§15 / L3)
  case when m.show_batch then b.batch_no end as batch_no,
  case when m.show_mfg then b.mfg_date end as mfg_date,
  case when m.show_expiry then b.expiry_date end as expiry_date,
  m.updated_at as last_updated
from public.medicines m
join public.pharmacies p
  on p.id = m.pharmacy_id
join public.website_settings ws
  on ws.pharmacy_id = p.id and ws.status = 'published'
left join public.medicine_categories c
  on c.id = m.category_id
left join public.stock_records sr
  on sr.medicine_id = m.id
left join lateral (
  select mb.batch_no, mb.mfg_date, mb.expiry_date
  from public.medicine_batches mb
  where mb.medicine_id = m.id
  order by mb.expiry_date asc nulls last, mb.created_at
  limit 1
) b on true
where m.status = 'published'
  and p.verification_status = 'verified'
  and p.status = 'active';

create view public.public_website_pages as
select
  p.slug as pharmacy_slug,
  wp.page_key,
  wp.content,
  wp.updated_at as last_updated
from public.website_pages wp
join public.pharmacies p
  on p.id = wp.pharmacy_id
join public.website_settings ws
  on ws.pharmacy_id = p.id and ws.status = 'published'
where p.verification_status = 'verified'
  and p.status = 'active';

-- Pharmacist page: only rows the owner explicitly made public (L2 pending,
-- public_display defaults to false in migration 1)
create view public.public_pharmacists as
select
  p.slug as pharmacy_slug,
  ph.name,
  ph.qualification,
  ph.registration_no,
  ph.photo_path,
  ph.updated_at as last_updated
from public.pharmacists ph
join public.pharmacies p
  on p.id = ph.pharmacy_id
join public.website_settings ws
  on ws.pharmacy_id = p.id and ws.status = 'published'
where ph.public_display
  and p.verification_status = 'verified'
  and p.status = 'active';

-- Licence & Details page: field-by-field opt-in via public_field_visibility
-- jsonb (empty object default = nothing public until L1 legal review decides)
create view public.public_licenses as
select
  p.slug as pharmacy_slug,
  case when l.public_field_visibility ? 'licence_no'     then l.licence_no end     as licence_no,
  case when l.public_field_visibility ? 'licence_type'   then l.licence_type end   as licence_type,
  case when l.public_field_visibility ? 'issued_by'      then l.issued_by end      as issued_by,
  case when l.public_field_visibility ? 'issue_date'     then l.issue_date end     as issue_date,
  case when l.public_field_visibility ? 'expiry_date'    then l.expiry_date end    as expiry_date,
  case when l.public_field_visibility ? 'state'          then l.state end          as state,
  l.updated_at as last_updated
from public.pharmacy_licenses l
join public.pharmacies p
  on p.id = l.pharmacy_id
join public.website_settings ws
  on ws.pharmacy_id = p.id and ws.status = 'published'
where p.verification_status = 'verified'
  and p.status = 'active'
  and l.public_field_visibility <> '{}'::jsonb;

-- Owner/admin plan catalogue for O12 Subscription & Plan screen (base
-- `plans` table stays admin-only per PRD §8; this view exposes active plans)
create view public.plan_catalog as
select
  p.id,
  p.name,
  p.duration_days,
  p.price,
  p.currency,
  p.product_limit,
  p.trial_eligible,
  p.trial_days,
  coalesce(
    jsonb_agg(
      jsonb_build_object('feature', f.feature_key, 'enabled', f.enabled)
      order by f.feature_key
    ) filter (where f.id is not null),
    '[]'::jsonb
  ) as features
from public.plans p
left join public.plan_features f on f.plan_id = p.id
where p.active
group by p.id;

-- ORDER MATTERS (D1 fix): revoke anon's base-table access FIRST, then grant
-- the allowlist views. `all tables in schema` includes views, so granting
-- before revoking would strip anon's public-view access again.
revoke all on all tables in schema public from anon;

grant select on public.public_pharmacies to anon, authenticated;
grant select on public.public_medicines to anon, authenticated;
grant select on public.public_website_pages to anon, authenticated;
grant select on public.public_pharmacists to anon, authenticated;
grant select on public.public_licenses to anon, authenticated;
grant select on public.plan_catalog to authenticated;

-- D6: future tables created by this role are never anon-readable by default.
-- (authenticated/service_role keep Supabase's standard default grants)
alter default privileges in schema public revoke all on tables from anon;

-- ---------------------------------------------------------------------------
-- Storage buckets + policies ({pharmacy_id}/... folder convention)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('pharmacy-assets', 'pharmacy-assets', true, 5242880,
   array['image/png', 'image/jpeg', 'image/webp']),
  ('pharmacy-documents', 'pharmacy-documents', false, 10485760,
   array['application/pdf', 'image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

-- Private licence/identity documents: owner up/downloads, admin reads.
create policy documents_select on storage.objects
  for select to authenticated
  using (bucket_id = 'pharmacy-documents'
         and (is_admin() or in_pharmacy_folder(name)));

create policy documents_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'pharmacy-documents'
              and (is_admin() or in_pharmacy_folder(name, true)));

create policy documents_update on storage.objects
  for update to authenticated
  using (bucket_id = 'pharmacy-documents'
         and (is_admin() or in_pharmacy_folder(name, true)))
  with check (bucket_id = 'pharmacy-documents'
              and (is_admin() or in_pharmacy_folder(name, true)));

create policy documents_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'pharmacy-documents'
         and (is_admin() or in_pharmacy_folder(name, true)));

-- Public assets (logos, banners, medicine images): world-readable, owner-writable.
create policy assets_public_read on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'pharmacy-assets');

create policy assets_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'pharmacy-assets'
              and (is_admin() or in_pharmacy_folder(name, true)));

create policy assets_update on storage.objects
  for update to authenticated
  using (bucket_id = 'pharmacy-assets'
         and (is_admin() or in_pharmacy_folder(name, true)))
  with check (bucket_id = 'pharmacy-assets'
              and (is_admin() or in_pharmacy_folder(name, true)));

create policy assets_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'pharmacy-assets'
         and (is_admin() or in_pharmacy_folder(name, true)));
