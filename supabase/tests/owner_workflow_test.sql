-- ============================================================================
-- Bizo Pharma — Phase 6: owner workflow tests (G4)
-- Run: supabase test db   (pgTAP; rolls back — no data persists)
-- Covers: publish_website eligibility (verified + subscription) and guard on
-- direct status flips, slug lock, activity triggers (medicine/stock/profile/
-- publish) with qualifies_for_compliance, preview token issue/hash/expiry,
-- anonymous payload loading (no private documents), and function grants.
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

select plan(46);

-- ---------------------------------------------------------------------------
-- Fixtures (superuser)
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, aud, role, encrypted_password, email_confirmed_at, created_at, updated_at)
values
  ('66666661-0000-0000-0000-000000000001', 'wf-owner1@test.dev',  'authenticated', 'authenticated', 'x', now(), now(), now()),
  ('66666661-0000-0000-0000-000000000002', 'wf-owner2@test.dev',  'authenticated', 'authenticated', 'x', now(), now(), now()),
  ('66666661-0000-0000-0000-000000000003', 'wf-owner3@test.dev',  'authenticated', 'authenticated', 'x', now(), now(), now()),
  ('66666661-0000-0000-0000-000000000004', 'wf-outsider@test.dev','authenticated', 'authenticated', 'x', now(), now(), now()),
  ('66666661-0000-0000-0000-000000000005', 'wf-admin@test.dev',   'authenticated', 'authenticated', 'x', now(), now(), now()),
  ('66666661-0000-0000-0000-000000000006', 'wf-owner4@test.dev',  'authenticated', 'authenticated', 'x', now(), now(), now());

insert into public.user_roles (user_id, role)
values ('66666661-0000-0000-0000-000000000005', 'super_admin');

insert into public.pharmacies (id, name, slug, verification_status) values
  ('66666662-0000-0000-0000-000000000001', 'WF Verified', 'wf-verified', 'verified'),
  ('66666662-0000-0000-0000-000000000002', 'WF Pending',  'wf-pending',  'pending'),
  ('66666662-0000-0000-0000-000000000003', 'WF Expired',  'wf-expired',  'verified'),
  ('66666662-0000-0000-0000-000000000004', 'WF No Sub',   'wf-no-sub',   'verified');

insert into public.pharmacy_members (pharmacy_id, user_id, role) values
  ('66666662-0000-0000-0000-000000000001', '66666661-0000-0000-0000-000000000001', 'owner'),
  ('66666662-0000-0000-0000-000000000002', '66666661-0000-0000-0000-000000000002', 'owner'),
  ('66666662-0000-0000-0000-000000000003', '66666661-0000-0000-0000-000000000003', 'owner'),
  ('66666662-0000-0000-0000-000000000004', '66666661-0000-0000-0000-000000000006', 'owner');

-- P1/P2: trial active; P3: trial window elapsed (status not yet flipped — no
-- scheduler until Phase 10); P4: no subscription row at all.
insert into public.subscriptions (pharmacy_id, status, trial_start_at, trial_end_at) values
  ('66666662-0000-0000-0000-000000000001', 'trial', now() - interval '1 day',  now() + interval '13 days'),
  ('66666662-0000-0000-0000-000000000002', 'trial', now() - interval '1 day',  now() + interval '13 days'),
  ('66666662-0000-0000-0000-000000000003', 'trial', now() - interval '15 days', now() - interval '1 day');

insert into public.pharmacy_profiles (pharmacy_id, city)
values ('66666662-0000-0000-0000-000000000001', 'Lucknow');

-- Expired token fixtures: P1 copy is cleaned when its owner issues a token;
-- P2 copy must survive for the expiry test.
insert into public.website_preview_tokens (pharmacy_id, token_hash, expires_at) values
  ('66666662-0000-0000-0000-000000000001',
   encode(sha256(convert_to(repeat('b', 64), 'UTF8')), 'hex'), now() - interval '1 minute'),
  ('66666662-0000-0000-0000-000000000002',
   encode(sha256(convert_to(repeat('a', 64), 'UTF8')), 'hex'), now() - interval '1 minute');

-- ---------------------------------------------------------------------------
-- Function grants
-- ---------------------------------------------------------------------------
set local role anon;
select throws_ok(
  $$select public.publish_website('66666662-0000-0000-0000-000000000001')$$,
  '42501',
  'permission denied for function publish_website',
  'anon must not execute publish_website');
select throws_ok(
  $$select public.create_preview_token('66666662-0000-0000-0000-000000000001')$$,
  '42501',
  'permission denied for function create_preview_token',
  'anon must not execute create_preview_token');
select throws_ok(
  $$select public.load_preview_payload('xyz')$$,
  '22023',
  'invalid preview token',
  'anon can execute load_preview_payload (shareable preview link)');
reset role;

-- ---------------------------------------------------------------------------
-- Authentication required
-- ---------------------------------------------------------------------------
select public.test_logout();
set local role authenticated;
select throws_ok(
  $$select public.publish_website('66666662-0000-0000-0000-000000000001')$$,
  '42501',
  'authentication required');
select throws_ok(
  $$select public.create_preview_token('66666662-0000-0000-0000-000000000001')$$,
  '42501',
  'authentication required');
reset role;

-- ---------------------------------------------------------------------------
-- publish_website eligibility (PRD 4.2 server-side checks)
-- ---------------------------------------------------------------------------
select public.test_login('66666661-0000-0000-0000-000000000004');
set local role authenticated;
select throws_ok(
  $$select public.publish_website('66666662-0000-0000-0000-000000000001')$$,
  '42501',
  'only the pharmacy owner may publish this website',
  'non-member cannot publish');
reset role;
select public.test_logout();

select public.test_login('66666661-0000-0000-0000-000000000002');
set local role authenticated;
select throws_ok(
  $$select public.publish_website('66666662-0000-0000-0000-000000000002')$$,
  '22023',
  'pharmacy must be verified before publishing',
  'unverified pharmacy cannot publish');
reset role;
select public.test_logout();

select public.test_login('66666661-0000-0000-0000-000000000003');
set local role authenticated;
select throws_ok(
  $$select public.publish_website('66666662-0000-0000-0000-000000000003')$$,
  '22023',
  'subscription is not active',
  'elapsed trial cannot publish');
reset role;
select public.test_logout();

select public.test_login('66666661-0000-0000-0000-000000000006');
set local role authenticated;
select throws_ok(
  $$select public.publish_website('66666662-0000-0000-0000-000000000004')$$,
  '22023',
  'no subscription found — contact support',
  'missing subscription cannot publish');
reset role;
select public.test_logout();

select public.test_login('66666661-0000-0000-0000-000000000005');
set local role authenticated;
select throws_ok(
  $$select public.publish_website('66666662-0000-0000-0000-000000000002')$$,
  '22023',
  'pharmacy must be verified before publishing',
  'eligibility applies to admins too');
reset role;
select public.test_logout();

-- ---------------------------------------------------------------------------
-- publish_website success (owner1 → P1) + side effects
-- ---------------------------------------------------------------------------
select public.test_login('66666661-0000-0000-0000-000000000001');
set local role authenticated;
select lives_ok(
  $$select public.publish_website('66666662-0000-0000-0000-000000000001', 'first go-live')$$,
  'verified owner with active trial can publish');
reset role;

select is(
  (select status::text from public.website_settings
   where pharmacy_id = '66666662-0000-0000-0000-000000000001'),
  'published',
  'website_settings.status = published');
select ok(
  (select published_at is not null from public.website_settings
   where pharmacy_id = '66666662-0000-0000-0000-000000000001'),
  'published_at recorded');
select is(
  (select count(*) from public.website_publications
   where pharmacy_id = '66666662-0000-0000-0000-000000000001'),
  1::bigint,
  'one publication row recorded');
select is(
  (select slug_locked from public.pharmacies
   where id = '66666662-0000-0000-0000-000000000001'),
  true,
  'first publish locks the slug');
select is(
  (select count(*) from public.activity_logs
   where pharmacy_id = '66666662-0000-0000-0000-000000000001'
     and action = 'website_published'
     and qualifies_for_compliance),
  1::bigint,
  'publish appends a compliance-qualifying activity row');

-- ---------------------------------------------------------------------------
-- Guard: direct client cannot flip status to published; other updates OK
-- ---------------------------------------------------------------------------
select public.test_login('66666661-0000-0000-0000-000000000001');
set local role authenticated;
select lives_ok(
  $$update public.website_settings
       set theme = '{"primary": "#0052cc"}'::jsonb
     where pharmacy_id = '66666662-0000-0000-0000-000000000001'$$,
  'owner can edit theme while status stays published');
select lives_ok(
  $$update public.website_settings
       set status = 'draft'
     where pharmacy_id = '66666662-0000-0000-0000-000000000001'$$,
  'owner can unpublish back to draft');
select throws_ok(
  $$update public.website_settings
       set status = 'published'
     where pharmacy_id = '66666662-0000-0000-0000-000000000001'$$,
  '42501',
  'website can only be published through publish_website()',
  'direct status flip to published is blocked');

select lives_ok(
  $$select public.publish_website('66666662-0000-0000-0000-000000000001', 'republish')$$,
  'republish through the RPC succeeds');
select is(
  (select count(*) from public.website_publications
   where pharmacy_id = '66666662-0000-0000-0000-000000000001'),
  2::bigint,
  'republish appends a second publication row');
select is(
  (select slug_locked from public.pharmacies
   where id = '66666662-0000-0000-0000-000000000001'),
  true,
  'slug stays locked after republish');
reset role;
select public.test_logout();

-- ---------------------------------------------------------------------------
-- Activity triggers: medicine / stock / profile (W8 qualifying updates)
-- ---------------------------------------------------------------------------
select public.test_login('66666661-0000-0000-0000-000000000001');
set local role authenticated;

select lives_ok(
  $$insert into public.medicines (pharmacy_id, name, stock_mode)
     values ('66666662-0000-0000-0000-000000000001', 'Paracetamol 500mg', 'quantity')$$,
  'owner can create a medicine');
select is(
  (select count(*) from public.activity_logs
   where pharmacy_id = '66666662-0000-0000-0000-000000000001'
     and action = 'medicine_created'
     and qualifies_for_compliance),
  1::bigint,
  'medicine insert logs a qualifying activity row');
select is(
  (select count(*) from public.stock_records
   where pharmacy_id = '66666662-0000-0000-0000-000000000001'),
  1::bigint,
  'default stock snapshot row auto-created (D10 regression)');

update public.medicines
set name = 'Paracetamol 500 Tablet'
where pharmacy_id = '66666662-0000-0000-0000-000000000001'
  and name = 'Paracetamol 500mg';
select is(
  (select count(*) from public.activity_logs
   where pharmacy_id = '66666662-0000-0000-0000-000000000001'
     and action = 'medicine_updated'
     and qualifies_for_compliance
     and changed_fields ? 'name'),
  1::bigint,
  'medicine rename logs changed_fields with the new name');

update public.medicines
set updated_at = now()
where pharmacy_id = '66666662-0000-0000-0000-000000000001';
select is(
  (select count(*) from public.activity_logs
   where pharmacy_id = '66666662-0000-0000-0000-000000000001'
     and entity_type = 'medicine'),
  2::bigint,
  'touch-only update creates no activity noise');

update public.medicines
set status = 'published'
where pharmacy_id = '66666662-0000-0000-0000-000000000001';
select is(
  (select count(*) from public.activity_logs
   where pharmacy_id = '66666662-0000-0000-0000-000000000001'
     and action = 'medicine_published'
     and qualifies_for_compliance),
  1::bigint,
  'publish transition logged as medicine_published');

update public.stock_records
set quantity = 40
where pharmacy_id = '66666662-0000-0000-0000-000000000001';
select is(
  (select count(*) from public.activity_logs
   where pharmacy_id = '66666662-0000-0000-0000-000000000001'
     and action = 'stock_updated'
     and qualifies_for_compliance),
  1::bigint,
  'quantity change logs a qualifying stock activity row');
select is(
  (select count(*) from public.stock_update_logs
   where pharmacy_id = '66666662-0000-0000-0000-000000000001'),
  1::bigint,
  'immutable stock_update_logs row appended (W4)');

update public.stock_records
set available = false
where pharmacy_id = '66666662-0000-0000-0000-000000000001';
select is(
  (select count(*) from public.activity_logs
   where pharmacy_id = '66666662-0000-0000-0000-000000000001'
     and action = 'stock_updated'),
  2::bigint,
  'availability change logs stock activity');
select is(
  (select count(*) from public.stock_update_logs
   where pharmacy_id = '66666662-0000-0000-0000-000000000001'),
  2::bigint,
  'availability change appends stock log');

update public.stock_records
set quantity = 40, available = false
where pharmacy_id = '66666662-0000-0000-0000-000000000001';
select is(
  (select count(*) from public.activity_logs
   where pharmacy_id = '66666662-0000-0000-0000-000000000001'
     and action = 'stock_updated'),
  2::bigint,
  'no-op stock update logs nothing (activity)');
select is(
  (select count(*) from public.stock_update_logs
   where pharmacy_id = '66666662-0000-0000-0000-000000000001'),
  2::bigint,
  'no-op stock update logs nothing (stock log)');

update public.pharmacy_profiles
set about = 'Serving the neighbourhood since 1998.'
where pharmacy_id = '66666662-0000-0000-0000-000000000001';
select is(
  (select count(*) from public.activity_logs
   where pharmacy_id = '66666662-0000-0000-0000-000000000001'
     and action = 'profile_updated'
     and qualifies_for_compliance),
  1::bigint,
  'profile edit logs a qualifying activity row');

update public.pharmacy_profiles
set updated_at = now()
where pharmacy_id = '66666662-0000-0000-0000-000000000001';
select is(
  (select count(*) from public.activity_logs
   where pharmacy_id = '66666662-0000-0000-0000-000000000001'
     and action = 'profile_updated'),
  1::bigint,
  'touch-only profile update logs nothing');

-- ---------------------------------------------------------------------------
-- Preview tokens
-- ---------------------------------------------------------------------------
select public.test_login('66666661-0000-0000-0000-000000000004');
set local role authenticated;
select throws_ok(
  $$select public.create_preview_token('66666662-0000-0000-0000-000000000001')$$,
  '42501',
  'only the pharmacy owner may create preview tokens',
  'non-member cannot mint preview tokens');
reset role;
select public.test_logout();

select public.test_login('66666661-0000-0000-0000-000000000001');
set local role authenticated;
select public.create_preview_token('66666662-0000-0000-0000-000000000001') as ptok
\gset

select ok(
  :'ptok' ~ '^[0-9a-f]{64}$',
  'raw preview token is 64 hex chars');

select is(
  (select count(*) from public.website_preview_tokens
   where pharmacy_id = '66666662-0000-0000-0000-000000000001'
     and token_hash = encode(sha256(convert_to(:'ptok', 'UTF8')), 'hex')
     and expires_at > now()
     and created_by = '66666661-0000-0000-0000-000000000001'),
  1::bigint,
  'token stored as sha256 hash with expiry and creator');

select is(
  (select count(*) from public.website_preview_tokens
   where pharmacy_id = '66666662-0000-0000-0000-000000000001'
     and expires_at <= now()),
  0::bigint,
  'expired tokens for the tenant cleaned up on issue');
reset role;
select public.test_logout();

-- Anonymous viewer loads the draft payload through the shareable link
set local role anon;
select is(
  (select public.load_preview_payload(:'ptok') #>> '{pharmacy,name}'),
  'WF Verified',
  'anon payload resolves the tenant');
select ok(
  jsonb_array_length(coalesce(
    (select public.load_preview_payload(:'ptok') -> 'medicines'),
    '[]'::jsonb)) >= 1,
  'payload includes draft medicines');
select is(
  (select count(*) from jsonb_array_elements(
     (select public.load_preview_payload(:'ptok') -> 'medicines')) e
   where e -> 'medicine' ->> 'name' = 'Paracetamol 500 Tablet'),
  1::bigint,
  'payload carries the owner draft medicine');
select ok(
  not ((select public.load_preview_payload(:'ptok')) ? 'documents'),
  'payload never exposes private documents');

select throws_ok(
  $$select public.load_preview_payload('ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff')$$,
  '22023',
  'invalid preview token',
  'unknown token rejected');
select throws_ok(
  $$select public.load_preview_payload('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')$$,
  '22023',
  'preview token expired',
  'expired token rejected');
reset role;

select * from finish();
