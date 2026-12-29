-- ============================================================================
-- Bizo Pharma — Phase 5: onboarding & verification RPC tests
-- Run: supabase test db   (pgTAP; rolls back — no data persists)
-- Covers: create_pharmacy_with_owner / submit_verification / review_verification
-- auth checks, one-tenant rule, evidence-before-verify, D2 guard regression,
-- app.trusted_write hygiene, and function grants (never anon).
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

select plan(55);

-- ---------------------------------------------------------------------------
-- Fixtures (superuser)
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, aud, role, encrypted_password, email_confirmed_at, created_at, updated_at)
values
  ('11111111-0000-0000-0000-000000000001', 'onb-owner@test.dev',  'authenticated', 'authenticated', 'x', now(), now(), now()),
  ('11111111-0000-0000-0000-000000000002', 'onb-owner2@test.dev', 'authenticated', 'authenticated', 'x', now(), now(), now()),
  ('11111111-0000-0000-0000-000000000003', 'onb-admin@test.dev',  'authenticated', 'authenticated', 'x', now(), now(), now()),
  ('11111111-0000-0000-0000-000000000004', 'onb-other@test.dev',  'authenticated', 'authenticated', 'x', now(), now(), now()),
  ('11111111-0000-0000-0000-000000000005', 'onb-staff@test.dev',  'authenticated', 'authenticated', 'x', now(), now(), now()),
  ('11111111-0000-0000-0000-000000000006', 'onb-slug@test.dev',   'authenticated', 'authenticated', 'x', now(), now(), now());

insert into public.user_roles (user_id, role)
values ('11111111-0000-0000-0000-000000000003', 'super_admin');

-- B: rejected (resubmit flow), C: pending without docs, D: pending with docs later
insert into public.pharmacies (id, name, slug, verification_status, verification_reason) values
  ('22222222-0000-0000-0000-00000000000b', 'Rejected Pharmacy', 'rejected-pharmacy', 'rejected', 'Documents unclear'),
  ('22222222-0000-0000-0000-00000000000c', 'Pending Pharmacy',  'pending-pharmacy',  'pending',  null),
  ('22222222-0000-0000-0000-00000000000d', 'Reviewed Pharmacy',  'reviewed-pharmacy', 'pending',  null);

insert into public.pharmacy_members (pharmacy_id, user_id, role) values
  ('22222222-0000-0000-0000-00000000000b', '11111111-0000-0000-0000-000000000002', 'owner'),
  ('22222222-0000-0000-0000-00000000000c', '11111111-0000-0000-0000-000000000004', 'owner'),
  ('22222222-0000-0000-0000-00000000000d', '11111111-0000-0000-0000-000000000002', 'owner');

-- ---------------------------------------------------------------------------
-- create_pharmacy_with_owner
-- ---------------------------------------------------------------------------
set local role anon;
select throws_ok(
  $$select public.create_pharmacy_with_owner('Anon Pharmacy', 'anon-pharmacy', 'retail', '')$$,
  '42501',
  'permission denied for function create_pharmacy_with_owner',
  'anon must not execute the onboarding RPC');
reset role;

select public.test_logout();
set local role authenticated;
select throws_ok(
  $$select public.create_pharmacy_with_owner('No User Pharmacy', 'no-user-pharmacy', 'retail', '')$$,
  '42501',
  'authentication required');
reset role;

select public.test_login('11111111-0000-0000-0000-000000000001');
set local role authenticated;
select lives_ok(
  $$select public.create_pharmacy_with_owner('Test Pharmacy', 'test-pharmacy', 'retail', 'Test Owner')$$,
  'owner can create pharmacy + membership atomically');
reset role;
select public.test_logout();

select is(
  (select slug from public.pharmacies where name = 'Test Pharmacy'),
  'test-pharmacy',
  'pharmacy row created with requested slug');
select is(
  (select count(*) from public.pharmacy_members m
   join public.pharmacies p on p.id = m.pharmacy_id
   where p.slug = 'test-pharmacy'
     and m.user_id = '11111111-0000-0000-0000-000000000001'
     and m.role = 'owner' and m.status = 'active'),
  1::bigint,
  'owner membership created');
select is(
  (select count(*) from public.pharmacy_profiles pr
   join public.pharmacies p on p.id = pr.pharmacy_id
   where p.slug = 'test-pharmacy'),
  1::bigint,
  'pharmacy profile row created');
select is(
  (select count(*) from public.reminder_preferences rp
   join public.pharmacies p on p.id = rp.pharmacy_id
   where p.slug = 'test-pharmacy'),
  1::bigint,
  'reminder preferences defaults created');
select is(
  (select count(*) from public.subscriptions s
   join public.pharmacies p on p.id = s.pharmacy_id
   where p.slug = 'test-pharmacy'
     and s.status = 'trial'
     and s.trial_start_at is not null
     and s.trial_end_at > s.trial_start_at),
  1::bigint,
  'trial subscription row with window created');
select is(
  (select display_name from public.user_profiles
   where id = '11111111-0000-0000-0000-000000000001'),
  'Test Owner',
  'display name persisted on profile');
select is(
  (select count(*) from public.activity_logs a
   join public.pharmacies p on p.id = a.pharmacy_id
   where p.slug = 'test-pharmacy' and a.action = 'pharmacy_created'),
  1::bigint,
  'pharmacy_created activity logged');
select is(
  (select verification_status from public.pharmacies where slug = 'test-pharmacy'),
  'pending'::public.verification_status,
  'new pharmacy starts pending verification (first submission implicit)');
select is(
  (select status from public.pharmacies where slug = 'test-pharmacy'),
  'draft'::public.pharmacy_status,
  'new pharmacy starts as draft (activates on verify)');

-- One active pharmacy per owner (W1)
select public.test_login('11111111-0000-0000-0000-000000000001');
set local role authenticated;
select throws_ok(
  $$select public.create_pharmacy_with_owner('Second Pharmacy', 'second-pharmacy', 'retail', '')$$,
  '42501',
  'user already belongs to a pharmacy',
  'one-tenant rule: owner cannot create a second pharmacy');
reset role;
select public.test_logout();

-- Staff membership also blocks creation
insert into public.pharmacy_members (pharmacy_id, user_id, role)
select id, '11111111-0000-0000-0000-000000000005', 'owner'
from public.pharmacies where slug = 'test-pharmacy';
update public.pharmacy_members set role = 'staff'
where user_id = '11111111-0000-0000-0000-000000000005';

select public.test_login('11111111-0000-0000-0000-000000000005');
set local role authenticated;
select throws_ok(
  $$select public.create_pharmacy_with_owner('Staff Pharmacy', 'staff-pharmacy', 'retail', '')$$,
  '42501',
  'user already belongs to a pharmacy',
  'active staff membership blocks a second tenant too');
reset role;
select public.test_logout();

select public.test_login('11111111-0000-0000-0000-000000000006');
set local role authenticated;
select throws_ok(
  $$select public.create_pharmacy_with_owner('Slug Test Pharmacy', 'Bad_Slug', 'retail', '')$$,
  '22023',
  'slug must be lowercase letters, digits and single hyphens');
select throws_ok(
  $$select public.create_pharmacy_with_owner('Slug Test Pharmacy', 'test-pharmacy', 'retail', '')$$,
  '23505',
  'slug already taken',
  'duplicate slug rejected with unique violation');
select throws_ok(
  $$select public.create_pharmacy_with_owner('X', 'valid-slug', 'retail', '')$$,
  '22023',
  'pharmacy name must be 2-200 characters');
reset role;
select public.test_logout();

-- ---------------------------------------------------------------------------
-- submit_verification (re-submission after rejected / update_required)
-- ---------------------------------------------------------------------------
select public.test_login('11111111-0000-0000-0000-000000000001');
set local role authenticated;
select throws_ok(
  $$select public.submit_verification('22222222-0000-0000-0000-00000000000b')$$,
  '42501',
  'only the pharmacy owner may submit for verification',
  'non-owner cannot resubmit a foreign pharmacy');
reset role;
select public.test_logout();

select public.test_logout();
set local role authenticated;
select throws_ok(
  $$select public.submit_verification('22222222-0000-0000-0000-00000000000b')$$,
  '42501',
  'authentication required');
reset role;

select public.test_login('11111111-0000-0000-0000-000000000002');
set local role authenticated;
select lives_ok(
  $$select public.submit_verification('22222222-0000-0000-0000-00000000000b')$$,
  'owner can resubmit a rejected pharmacy');
reset role;
select public.test_logout();

select is(
  (select verification_status from public.pharmacies
   where id = '22222222-0000-0000-0000-00000000000b'),
  'pending'::public.verification_status,
  'resubmission moves pharmacy back to pending');
select is(
  (select verification_reason from public.pharmacies
   where id = '22222222-0000-0000-0000-00000000000b'),
  null,
  'resubmission clears the previous reason');
select is(
  (select count(*) from public.activity_logs
   where pharmacy_id = '22222222-0000-0000-0000-00000000000b'
     and action = 'verification_submitted'),
  1::bigint,
  'verification_submitted activity logged');

select public.test_login('11111111-0000-0000-0000-000000000002');
set local role authenticated;
select throws_ok(
  $$select public.submit_verification('22222222-0000-0000-0000-00000000000b')$$,
  '22023',
  'pharmacy is not awaiting owner changes',
  'resubmit only valid from rejected / update_required');
reset role;
select public.test_logout();

-- ---------------------------------------------------------------------------
-- review_verification (admin workflow)
-- ---------------------------------------------------------------------------
select public.test_login('11111111-0000-0000-0000-000000000001');
set local role authenticated;
select throws_ok(
  $$select public.review_verification('22222222-0000-0000-0000-00000000000c', 'rejected', 'nope')$$,
  '42501',
  'admin role required',
  'non-admin cannot review verification');
reset role;
select public.test_logout();

set local role anon;
select throws_ok(
  $$select public.review_verification('22222222-0000-0000-0000-00000000000c', 'verified', null)$$,
  '42501',
  'permission denied for function review_verification',
  'anon must not execute the review RPC');
reset role;

select public.test_login('11111111-0000-0000-0000-000000000003');
set local role authenticated;
select throws_ok(
  $$select public.review_verification('22222222-0000-0000-0000-00000000000c', 'verified', null)$$,
  '22023',
  'cannot verify without at least one uploaded document',
  'evidence required before verify');
select throws_ok(
  $$select public.review_verification('22222222-0000-0000-0000-00000000000c', 'rejected', null)$$,
  '22023',
  'a reason is required for rejected / update_required');
select lives_ok(
  $$select public.review_verification('22222222-0000-0000-0000-00000000000c', 'rejected', 'Licence expired')$$,
  'admin can reject with a reason');
reset role;
select public.test_logout();

select is(
  (select verification_status from public.pharmacies
   where id = '22222222-0000-0000-0000-00000000000c'),
  'rejected'::public.verification_status,
  'reject decision persisted');
select is(
  (select verification_reason from public.pharmacies
   where id = '22222222-0000-0000-0000-00000000000c'),
  'Licence expired',
  'reject reason persisted');
select is(
  (select count(*) from public.notifications
   where user_id = '11111111-0000-0000-0000-000000000004'
     and pharmacy_id = '22222222-0000-0000-0000-00000000000c'
     and kind = 'verification'),
  1::bigint,
  'owner notified of the decision');
select is(
  (select count(*) from public.admin_audit_logs
   where pharmacy_id = '22222222-0000-0000-0000-00000000000c'
     and action = 'verification_rejected'),
  1::bigint,
  'admin audit row written');
select is(
  (select count(*) from public.activity_logs
   where pharmacy_id = '22222222-0000-0000-0000-00000000000c'
     and action = 'verification_rejected'),
  1::bigint,
  'activity row written');

select public.test_login('11111111-0000-0000-0000-000000000004');
set local role authenticated;
select lives_ok(
  $$select public.submit_verification('22222222-0000-0000-0000-00000000000c')$$,
  'rejected owner can resubmit after fixing issues');
reset role;
select public.test_logout();

select is(
  (select verification_status from public.pharmacies
   where id = '22222222-0000-0000-0000-00000000000c'),
  'pending'::public.verification_status,
  'resubmit returns pharmacy to the queue');
select is(
  (select verification_reason from public.pharmacies
   where id = '22222222-0000-0000-0000-00000000000c'),
  null,
  'reason cleared on resubmit');

insert into public.pharmacy_documents (pharmacy_id, kind, storage_path, mime_type, size_bytes, original_name)
values ('22222222-0000-0000-0000-00000000000d', 'licence',
        '22222222-0000-0000-0000-00000000000d/licence-test.pdf',
        'application/pdf', 1024, 'licence.pdf');

select public.test_login('11111111-0000-0000-0000-000000000003');
set local role authenticated;
select lives_ok(
  $$select public.review_verification('22222222-0000-0000-0000-00000000000d', 'verified', null)$$,
  'admin can verify once a document exists');
reset role;
select public.test_logout();

select is(
  (select verification_status from public.pharmacies
   where id = '22222222-0000-0000-0000-00000000000d'),
  'verified'::public.verification_status,
  'verify decision persisted');
select is(
  (select status from public.pharmacies
   where id = '22222222-0000-0000-0000-00000000000d'),
  'active'::public.pharmacy_status,
  'verified pharmacy is activated');
select isnt(
  (select verified_at from public.pharmacies
   where id = '22222222-0000-0000-0000-00000000000d'),
  null,
  'verified_at stamped');
select is(
  (select verified_by from public.pharmacies
   where id = '22222222-0000-0000-0000-00000000000d'),
  '11111111-0000-0000-0000-000000000003'::uuid,
  'verified_by records the reviewing admin');
select is(
  (select count(*) from public.notifications
   where user_id = '11111111-0000-0000-0000-000000000002'
     and pharmacy_id = '22222222-0000-0000-0000-00000000000d'
     and kind = 'verification'),
  1::bigint,
  'owner notified of verification');

select public.test_login('11111111-0000-0000-0000-000000000003');
set local role authenticated;
select throws_ok(
  $$select public.review_verification('22222222-0000-0000-0000-00000000000d', 'verified', null)$$,
  '22023',
  'only pharmacies pending review can be decided',
  'already-decided pharmacy cannot be reviewed again');
select throws_ok(
  $$select public.review_verification('22222222-0000-0000-0000-00000000000c', 'banana', 'x')$$,
  '22023',
  'decision must be verified, rejected or update_required');
reset role;
select public.test_logout();

-- ---------------------------------------------------------------------------
-- D2 guard regression: direct client updates of protected columns stay blocked
-- (app.trusted_write is reset by every RPC, so this runs with the guard active)
-- ---------------------------------------------------------------------------
select public.test_login('11111111-0000-0000-0000-000000000001');
set local role authenticated;
select throws_ok(
  $$update public.pharmacies set verification_status = 'verified'
    where slug = 'test-pharmacy'$$,
  '42501',
  'protected pharmacy columns can only be changed by admins',
  'D2: direct owner update of verification_status still blocked');
select lives_ok(
  $$update public.pharmacies set name = 'Test Pharmacy Renamed'
    where slug = 'test-pharmacy'$$,
  'D2: owner may still edit unprotected columns');
reset role;
select public.test_logout();

select public.test_login('11111111-0000-0000-0000-000000000003');
set local role authenticated;
select lives_ok(
  $$update public.pharmacies set verification_reason = 'admin note'
    where slug = 'test-pharmacy'$$,
  'D2: admin verification workflow may change protected columns');
reset role;
select public.test_logout();

-- ---------------------------------------------------------------------------
-- Hygiene + grants
-- ---------------------------------------------------------------------------
select is(
  coalesce(current_setting('app.trusted_write', true), 'off'),
  'off',
  'app.trusted_write reset after RPC calls');
select is(
  has_function_privilege('anon', 'public.create_pharmacy_with_owner(text,text,text,text)', 'execute'),
  false,
  'anon cannot execute create_pharmacy_with_owner');
select is(
  has_function_privilege('anon', 'public.submit_verification(uuid)', 'execute'),
  false,
  'anon cannot execute submit_verification');
select is(
  has_function_privilege('anon', 'public.review_verification(uuid,text,text)', 'execute'),
  false,
  'anon cannot execute review_verification');
select is(
  has_function_privilege('authenticated', 'public.create_pharmacy_with_owner(text,text,text,text)', 'execute'),
  true,
  'authenticated can execute create_pharmacy_with_owner');
select is(
  has_function_privilege('authenticated', 'public.submit_verification(uuid)', 'execute'),
  true,
  'authenticated can execute submit_verification');
select is(
  has_function_privilege('authenticated', 'public.review_verification(uuid,text,text)', 'execute'),
  true,
  'authenticated can execute review_verification');

select * from finish();

rollback;
