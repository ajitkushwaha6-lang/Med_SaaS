-- ============================================================================
-- Bizo Pharma — Phase 4: automated cross-tenant denial + RLS evidence tests
-- Run: supabase test db   (pgTAP; rolls back — no data persists)
-- Covers PRD §8 matrix, spec §2.1 tenant isolation, append-only hardening,
-- column guard (D2), composite-FK tenant checks (D3), anon view allowlist (D1).
-- ============================================================================

begin;

create extension if not exists pgtap with schema extensions;
set search_path = extensions, public;

-- ---------------------------------------------------------------------------
-- Test helpers (rolled back with the transaction)
-- ---------------------------------------------------------------------------
create or replace function public.test_login(p_uid uuid)
returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
end;
$$;

create or replace function public.test_logout()
returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claim.role', '', true);
  perform set_config('request.jwt.claims', '', true);
end;
$$;

select plan(52);

-- ---------------------------------------------------------------------------
-- Fixtures (superuser)
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, aud, role, encrypted_password, email_confirmed_at, created_at, updated_at)
values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'owner-a@test.dev', 'authenticated', 'authenticated', 'x', now(), now(), now()),
  ('aaaaaaaa-0000-0000-0000-000000000002', 'owner-b@test.dev', 'authenticated', 'authenticated', 'x', now(), now(), now()),
  ('aaaaaaaa-0000-0000-0000-000000000003', 'super@test.dev',   'authenticated', 'authenticated', 'x', now(), now(), now());

insert into public.user_roles (user_id, role)
values ('aaaaaaaa-0000-0000-0000-000000000003', 'super_admin');

insert into public.pharmacies (id, name, slug, status, verification_status, slug_locked)
values
  ('bbbbbbbb-0000-0000-0000-00000000000a', 'Alpha Pharmacy', 'alpha-pharmacy', 'active', 'verified', true),
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'Beta Pharmacy',  'beta-pharmacy',  'active', 'verified', false),
  -- verified + published but NO profile row (LEFT JOIN regression check)
  ('bbbbbbbb-0000-0000-0000-00000000000c', 'Gamma Pharmacy', 'gamma-pharmacy', 'active', 'verified', false),
  -- excluded from public views by status
  ('bbbbbbbb-0000-0000-0000-00000000000d', 'Delta Pharmacy', 'delta-pharmacy', 'draft',  'verified', false);

insert into public.pharmacy_members (pharmacy_id, user_id, role) values
  ('bbbbbbbb-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'owner'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'aaaaaaaa-0000-0000-0000-000000000002', 'owner');

insert into public.pharmacy_profiles (pharmacy_id, city) values
  ('bbbbbbbb-0000-0000-0000-00000000000a', 'Lucknow'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'Kanpur');

-- Fixtures write published status directly; the Phase 6 publish guard only
-- allows that through the trusted publish_website() RPC.
select set_config('app.trusted_write', 'on', true);
insert into public.website_settings (pharmacy_id, status) values
  ('bbbbbbbb-0000-0000-0000-00000000000a', 'published'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'published'),
  ('bbbbbbbb-0000-0000-0000-00000000000c', 'published'),
  ('bbbbbbbb-0000-0000-0000-00000000000d', 'published');
select set_config('app.trusted_write', 'off', true);

insert into public.medicine_categories (id, pharmacy_id, name) values
  ('cccccccc-0000-0000-0000-00000000000a', 'bbbbbbbb-0000-0000-0000-00000000000a', 'Analgesics'),
  ('cccccccc-0000-0000-0000-00000000000b', 'bbbbbbbb-0000-0000-0000-00000000000b', 'Antibiotics');

insert into public.medicines (id, pharmacy_id, category_id, name, status) values
  ('dddddddd-0000-0000-0000-00000000000a', 'bbbbbbbb-0000-0000-0000-00000000000a', 'cccccccc-0000-0000-0000-00000000000a', 'Paracetamol 500mg', 'published'),
  ('dddddddd-0000-0000-0000-00000000000b', 'bbbbbbbb-0000-0000-0000-00000000000b', 'cccccccc-0000-0000-0000-00000000000b', 'Azithromycin 500mg', 'published');

insert into public.stock_update_logs (pharmacy_id, medicine_id, prev_quantity, new_quantity, prev_available, new_available)
values ('bbbbbbbb-0000-0000-0000-00000000000b', 'dddddddd-0000-0000-0000-00000000000b', 5, 3, true, true);

insert into public.support_tickets (id, pharmacy_id, subject)
values ('eeeeeeee-0000-0000-0000-00000000000b', 'bbbbbbbb-0000-0000-0000-00000000000b', 'Beta support request');

insert into public.admin_audit_logs (actor_user_id, action, entity_type)
values ('aaaaaaaa-0000-0000-0000-000000000003', 'seed_test', 'pharmacy');

insert into public.notifications (user_id, pharmacy_id, kind, title, body) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-00000000000a', 'info', 'A notice', 'body'),
  ('aaaaaaaa-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-00000000000b', 'info', 'B notice', 'body');

insert into public.plans (name, duration_days) values ('Pilot Plan', 7);

insert into public.reminder_preferences (pharmacy_id)
values ('bbbbbbbb-0000-0000-0000-00000000000a');

-- ---------------------------------------------------------------------------
-- ANON: no base-table access; allowlist views only (D1 ordering regression)
-- ---------------------------------------------------------------------------
set local role anon;

-- throws_ok 2-arg form: (sql, errcode)
select throws_ok($$select count(*) from public.medicines$$, '42501');
select throws_ok($$select count(*) from public.pharmacy_documents$$, '42501');
select lives_ok($$select count(*) from public.public_pharmacies$$);
select lives_ok($$select count(*) from public.public_medicines$$);
select lives_ok($$select count(*) from public.public_website_pages$$);
select lives_ok($$select count(*) from public.public_pharmacists$$);
select lives_ok($$select count(*) from public.public_licenses$$);
select throws_ok($$select count(*) from public.plan_catalog$$, '42501');
select is(
  (select count(*) from public.public_pharmacies),
  3::bigint,
  'public view: verified+published only; draft excluded; profile-less pharmacy still visible');
select hasnt_column('public', 'public_pharmacies', 'id',
  'public view does not expose internal pharmacy id');
select hasnt_column('public', 'public_pharmacies', 'verified_at',
  'public view does not expose verification internals');
select hasnt_column('public', 'public_medicines', 'id',
  'public view does not expose internal medicine id');
select has_column('public', 'public_medicines', 'featured',
  'public view exposes featured flag for the home page');

reset role;

-- ---------------------------------------------------------------------------
-- OWNER A: cross-tenant denial, column guard, escalation guards
-- ---------------------------------------------------------------------------
select public.test_login('aaaaaaaa-0000-0000-0000-000000000001');
set local role authenticated;

select is(
  (select count(*) from public.medicines
    where pharmacy_id = 'bbbbbbbb-0000-0000-0000-00000000000a'),
  1::bigint, 'owner A sees own medicines');
select is(
  (select count(*) from public.medicines
    where pharmacy_id = 'bbbbbbbb-0000-0000-0000-00000000000b'),
  0::bigint, 'owner A sees no medicines of pharmacy B');
select is(
  (select count(*) from public.pharmacy_members
    where pharmacy_id = 'bbbbbbbb-0000-0000-0000-00000000000b'),
  0::bigint, 'owner A sees no membership rows of pharmacy B');
select is(
  (select count(*) from public.pharmacy_profiles
    where pharmacy_id = 'bbbbbbbb-0000-0000-0000-00000000000b'),
  0::bigint, 'owner A sees no profile of pharmacy B');

select throws_ok(
  $$update public.stock_records set pharmacy_id = 'bbbbbbbb-0000-0000-0000-00000000000b'
    where medicine_id = 'dddddddd-0000-0000-0000-00000000000a'$$, '42501');
select throws_ok(
  $$insert into public.medicine_images (medicine_id, pharmacy_id, storage_path)
    values ('dddddddd-0000-0000-0000-00000000000b',
            'bbbbbbbb-0000-0000-0000-00000000000a', 'x.png')$$, '23503');
select throws_ok(
  $$insert into public.medicines (pharmacy_id, category_id, name)
    values ('bbbbbbbb-0000-0000-0000-00000000000a',
            'cccccccc-0000-0000-0000-00000000000b', 'Sneaky')$$, '23503');
select throws_ok(
  $$insert into public.support_messages (ticket_id, pharmacy_id, author_user_id, body)
    values ('eeeeeeee-0000-0000-0000-00000000000b',
            'bbbbbbbb-0000-0000-0000-00000000000a',
            'aaaaaaaa-0000-0000-0000-000000000001', 'hi')$$, '23503');
select throws_ok(
  $$insert into public.support_messages (ticket_id, pharmacy_id, author_user_id, body)
    values ('eeeeeeee-0000-0000-0000-00000000000b',
            'bbbbbbbb-0000-0000-0000-00000000000b',
            'aaaaaaaa-0000-0000-0000-000000000001', 'hi')$$, '42501');
select throws_ok(
  $$update public.pharmacies set verification_status = 'pending'
    where id = 'bbbbbbbb-0000-0000-0000-00000000000a'$$, '42501');
select throws_ok(
  $$update public.pharmacies set status = 'suspended'
    where id = 'bbbbbbbb-0000-0000-0000-00000000000a'$$, '42501');
select throws_ok(
  $$update public.pharmacies set slug_locked = false
    where id = 'bbbbbbbb-0000-0000-0000-00000000000a'$$, '42501');
select throws_ok(
  $$update public.pharmacies set slug = 'hacked-pharmacy'
    where id = 'bbbbbbbb-0000-0000-0000-00000000000a'$$, 'P0001');
select throws_ok(
  $$insert into public.user_roles (user_id, role)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'super_admin')$$, '42501');
select throws_ok(
  $$insert into public.stock_update_logs (pharmacy_id, medicine_id, new_quantity)
    values ('bbbbbbbb-0000-0000-0000-00000000000a',
            'dddddddd-0000-0000-0000-00000000000a', 1)$$, '42501');
-- RLS with no UPDATE policy = silent zero-row update (not an exception)
select lives_ok(
  $$update public.stock_update_logs set new_quantity = 99$$);
select throws_ok(
  $$insert into public.reminder_jobs (pharmacy_id, iso_week, scheduled_for)
    values ('bbbbbbbb-0000-0000-0000-00000000000a', '2027-W01', now())$$, '42501');

select is(
  (select count(*) from public.plans), 0::bigint,
  'PRD §8: owner has no base-table access to plans');
select ok(
  (select count(*) from public.plan_catalog) > 0,
  'O12 screen: owner can read the active plan catalogue view');
select is(
  (select count(*) from public.notifications
    where user_id = 'aaaaaaaa-0000-0000-0000-000000000001'),
  1::bigint, 'owner A sees own notifications');
select is(
  (select count(*) from public.notifications
    where user_id = 'aaaaaaaa-0000-0000-0000-000000000002'),
  0::bigint, 'owner A sees no notifications of owner B');

select lives_ok(
  $$update public.stock_records set quantity = 42
    where medicine_id = 'dddddddd-0000-0000-0000-00000000000a'$$,
  'owner A can update own stock');
select lives_ok(
  $$insert into storage.objects (bucket_id, name)
    values ('pharmacy-documents',
            'bbbbbbbb-0000-0000-0000-00000000000a/licence.pdf')$$,
  'owner A can upload into own pharmacy folder');
select throws_ok(
  $$insert into storage.objects (bucket_id, name)
    values ('pharmacy-documents',
            'bbbbbbbb-0000-0000-0000-00000000000b/licence.pdf')$$, '42501');
select is(
  public.in_pharmacy_folder(
    'bbbbbbbb-0000-0000-0000-00000000000a/licence.pdf', true),
  true, 'folder helper accepts own pharmacy path');
select is(
  public.in_pharmacy_folder(
    'bbbbbbbb-0000-0000-0000-00000000000b/licence.pdf', true),
  false, 'folder helper rejects foreign pharmacy path');

reset role;
select public.test_logout();

-- ---------------------------------------------------------------------------
-- SUPERUSER asserts: side effects, FK proof, append-only, constraints
-- ---------------------------------------------------------------------------
select is(
  (select count(*) from public.stock_update_logs
    where medicine_id = 'dddddddd-0000-0000-0000-00000000000a'),
  1::bigint, 'D9: stock update by owner appended exactly one immutable log row');
select is(
  (select new_quantity from public.stock_update_logs
    where medicine_id = 'dddddddd-0000-0000-0000-00000000000b'),
  3, 'owner A RLS update on B stock log changed zero rows');
select is(
  (select quantity from public.stock_records
    where medicine_id = 'dddddddd-0000-0000-0000-00000000000b'),
  null::integer, 'owner A update on B stock snapshot affected zero rows');
select throws_ok(
  $$update public.stock_records set pharmacy_id = 'bbbbbbbb-0000-0000-0000-00000000000b'
    where medicine_id = 'dddddddd-0000-0000-0000-00000000000a'$$, '23503');
select throws_ok(
  $$update public.stock_update_logs set new_quantity = 99$$, '42501');
select throws_ok(
  $$update public.admin_audit_logs set action = 'tampered'$$, '42501');
select throws_ok(
  $$insert into public.reminder_jobs (pharmacy_id, iso_week, scheduled_for)
    values ('bbbbbbbb-0000-0000-0000-00000000000a', '2026-W99', now())$$, '23514');
select is(
  (select count(*) from public.stock_records
    where medicine_id = 'dddddddd-0000-0000-0000-00000000000a'),
  1::bigint, 'D10: medicine insert auto-created its stock snapshot row');
select ok(
  (select enabled and weekday = 1 and local_time = '10:00:00'
          and timezone = 'Asia/Kolkata' and channel_dashboard and channel_email
   from public.reminder_preferences
   where pharmacy_id = 'bbbbbbbb-0000-0000-0000-00000000000a'),
  'reminder defaults: enabled, Monday, 10:00, Asia/Kolkata, dashboard+email');

-- ---------------------------------------------------------------------------
-- SUPER ADMIN: legitimate privileged actions still work
-- ---------------------------------------------------------------------------
select public.test_login('aaaaaaaa-0000-0000-0000-000000000003');
set local role authenticated;

select is(
  (select count(*) from public.medicines
    where pharmacy_id = 'bbbbbbbb-0000-0000-0000-00000000000b'),
  1::bigint, 'super admin reads pharmacy B catalogue');
select lives_ok(
  $$update public.pharmacies set verification_status = 'update_required',
       verification_reason = 'document mismatch'
    where id = 'bbbbbbbb-0000-0000-0000-00000000000b'$$,
  'D2: admin verification workflow may change protected columns');
select lives_ok(
  $$insert into public.user_roles (user_id, role)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'admin_staff')$$,
  'super admin can grant admin_staff role');
select lives_ok(
  $$insert into public.pharmacies (name, slug)
    values ('Epsilon Pharmacy', 'epsilon-pharmacy')$$,
  'super admin can create a new tenant');

reset role;
select public.test_logout();

select * from finish();

rollback;
