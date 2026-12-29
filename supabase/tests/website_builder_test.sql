-- ============================================================================
-- Bizo Pharma — Phase 7: self-service website builder tests (PRD 4.8 / 12)
-- Run: supabase test db   (pgTAP; rolls back — no data persists)
-- Covers: platform template/feature seeds + RLS, draft RPC grants and
-- authentication/ownership checks, server-side draft validation (allowlists,
-- lengths, featured picks, section/page shapes) with write-then-validate
-- rollback, draft/live split (draft edits never touch the live snapshot or
-- the public views), publish snapshot shape (8 keys), guard on direct
-- live_version_id/published_at/status writes, version append-only + client
-- RLS, restore (append-only restored_from, feature flag, suspension block),
-- the 50-version cap prune (live never pruned, FK set-null cascade), favicon
-- asset kind, anon public views, and validate() RLS scoping.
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

-- One valid full draft (theme/brand/display/sections/contact/6 pages) for the
-- happy-path saves; p_headline drives the draft-isolation scenario.
create or replace function public.test_save_valid_draft(p_headline text)
returns text
language plpgsql
as $$
declare
  v_ok text;
begin
  select public.save_website_draft(
    '77777772-0000-0000-0000-000000000001',
    jsonb_build_object('primary_color', '#1565c0', 'accent_color', '#00897b',
                       'font', 'inter', 'banner_headline', p_headline),
    '{"header_tagline": "Your neighbourhood pharmacy"}'::jsonb,
    '{"show_images": true, "show_categories": true, "show_availability": true,
      "featured_medicine_ids": ["77777773-0000-0000-0000-000000000001",
                                 "77777773-0000-0000-0000-000000000002"]}'::jsonb,
    '{"home": [{"key": "banner", "enabled": true, "sort": 0},
               {"key": "intro", "enabled": true, "sort": 1}],
      "contact": [{"key": "details", "enabled": true, "sort": 0}]}'::jsonb,
    '{"phone": "+91 9876543210", "map_url": "https://maps.example.com/builder-one"}'::jsonb,
    'classic-care',
    '{"home": {"title": "Home", "body": "Welcome"},
      "medicines": {"title": "Medicines", "body": "Catalogue"},
      "about": {"title": "About", "body": "About us"},
      "pharmacist": {"title": "Pharmacist", "body": "Our pharmacist"},
      "licence": {"title": "Licence", "body": "Licence details"},
      "contact": {"title": "Contact", "body": "Contact us"}}'::jsonb
  ) ->> 'ok' into v_ok;
  return v_ok;
end;
$$;

-- Definer helper so cross-tenant restore tests receive a real version id
-- (the caller's own RLS would otherwise hide the row and fail earlier with
-- "version not found" instead of the ownership denial under test).
create or replace function public.test_version_id(p_pharmacy_id uuid)
returns uuid
language sql security definer
set search_path = public
as $$
  select id from public.website_versions
  where pharmacy_id = p_pharmacy_id
  order by version_no
  limit 1;
$$;

select plan(83);

-- ---------------------------------------------------------------------------
-- Fixtures (superuser)
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, aud, role, encrypted_password, email_confirmed_at, created_at, updated_at)
values
  ('77777771-0000-0000-0000-000000000001', 'wb-owner1@test.dev',   'authenticated', 'authenticated', 'x', now(), now(), now()),
  ('77777771-0000-0000-0000-000000000002', 'wb-owner2@test.dev',   'authenticated', 'authenticated', 'x', now(), now(), now()),
  ('77777771-0000-0000-0000-000000000003', 'wb-outsider@test.dev', 'authenticated', 'authenticated', 'x', now(), now(), now()),
  ('77777771-0000-0000-0000-000000000004', 'wb-admin@test.dev',    'authenticated', 'authenticated', 'x', now(), now(), now());

insert into public.user_roles (user_id, role)
values ('77777771-0000-0000-0000-000000000004', 'super_admin');

insert into public.pharmacies (id, name, slug, status, verification_status) values
  ('77777772-0000-0000-0000-000000000001', 'Builder One', 'builder-one', 'active', 'verified'),
  ('77777772-0000-0000-0000-000000000002', 'Builder Two', 'builder-two', 'active', 'verified');

insert into public.pharmacy_members (pharmacy_id, user_id, role) values
  ('77777772-0000-0000-0000-000000000001', '77777771-0000-0000-0000-000000000001', 'owner'),
  ('77777772-0000-0000-0000-000000000002', '77777771-0000-0000-0000-000000000002', 'owner');

insert into public.subscriptions (pharmacy_id, status, trial_start_at, trial_end_at) values
  ('77777772-0000-0000-0000-000000000001', 'trial', now() - interval '1 day', now() + interval '13 days'),
  ('77777772-0000-0000-0000-000000000002', 'trial', now() - interval '1 day', now() + interval '13 days');

insert into public.medicines (id, pharmacy_id, name, status) values
  ('77777773-0000-0000-0000-000000000001', '77777772-0000-0000-0000-000000000001', 'Paracetamol 500mg',   'published'),
  ('77777773-0000-0000-0000-000000000002', '77777772-0000-0000-0000-000000000001', 'Azithromycin 500mg',  'published'),
  ('77777773-0000-0000-0000-000000000003', '77777772-0000-0000-0000-000000000001', 'Cetirizine 10mg',     'published'),
  ('77777773-0000-0000-0000-000000000004', '77777772-0000-0000-0000-000000000001', 'Draft Medicine',      'draft'),
  ('77777773-0000-0000-0000-000000000005', '77777772-0000-0000-0000-000000000002', 'Other Pharmacy Med',  'published');

-- ---------------------------------------------------------------------------
-- 1. Seeds (A15 starter library + O15 feature flag)
-- ---------------------------------------------------------------------------
select is(
  (select count(*) from public.platform_templates),
  3::bigint,
  'three starter templates seeded');
select is(
  (select count(*) from public.platform_features
   where key = 'website.version_history' and enabled),
  1::bigint,
  'version history feature seeded enabled');

-- ---------------------------------------------------------------------------
-- 2. Grants: anon cannot touch draft/restore/validate RPCs
-- ---------------------------------------------------------------------------
set local role anon;
select throws_ok(
  $$select public.save_website_draft('77777772-0000-0000-0000-000000000001')$$,
  '42501',
  'permission denied for function save_website_draft',
  'anon must not execute save_website_draft');
select throws_ok(
  $$select public.restore_website_version('00000000-0000-0000-0000-000000000000')$$,
  '42501',
  'permission denied for function restore_website_version',
  'anon must not execute restore_website_version');
select throws_ok(
  $$select public.validate_website_draft('77777772-0000-0000-0000-000000000001')$$,
  '42501',
  'permission denied for function validate_website_draft',
  'anon must not execute validate_website_draft');
reset role;

-- ---------------------------------------------------------------------------
-- 3. Authentication required
-- ---------------------------------------------------------------------------
select public.test_logout();
set local role authenticated;
select throws_ok(
  $$select public.save_website_draft('77777772-0000-0000-0000-000000000001')$$,
  '42501',
  'authentication required',
  'save_website_draft requires a session');
select throws_ok(
  $$select public.restore_website_version('00000000-0000-0000-0000-000000000000')$$,
  '42501',
  'authentication required',
  'restore_website_version requires a session');
reset role;

-- ---------------------------------------------------------------------------
-- 4. Ownership: outsider cannot save tenant 1's draft
-- ---------------------------------------------------------------------------
select public.test_logout();
select public.test_login('77777771-0000-0000-0000-000000000003');
set local role authenticated;
select throws_ok(
  $$select public.save_website_draft('77777772-0000-0000-0000-000000000001')$$,
  '42501',
  'only the pharmacy owner may edit this website',
  'non-owner cannot save the draft');
reset role;

-- ---------------------------------------------------------------------------
-- 5. Valid draft save persists the whole workspace
-- ---------------------------------------------------------------------------
select public.test_logout();
select public.test_login('77777771-0000-0000-0000-000000000001');
set local role authenticated;
select is(
  public.test_save_valid_draft('Live Headline'),
  'true',
  'owner saves a valid draft (settings + 6 pages)');
select is(
  (select theme->>'primary_color' from public.website_settings
   where pharmacy_id = '77777772-0000-0000-0000-000000000001'),
  '#1565c0',
  'draft theme persisted');

-- ---------------------------------------------------------------------------
-- 6. Server-side validation rejects bad drafts (write-then-validate rollback)
-- ---------------------------------------------------------------------------
select throws_ok(
  $$select public.save_website_draft(p_pharmacy_id => '77777772-0000-0000-0000-000000000001',
                                     p_theme => '{"font": "comic-sans"}'::jsonb)$$,
  '22023',
  'website draft invalid: [{"field": "theme.font", "message": "font must come from the preset allowlist"}]',
  'non-preset font rejected');
select throws_ok(
  $$select public.save_website_draft(p_pharmacy_id => '77777772-0000-0000-0000-000000000001',
                                     p_theme => '{"primary_color": "red"}'::jsonb)$$,
  '22023',
  'website draft invalid: [{"field": "theme.colours", "message": "colours must be #rrggbb hex"}]',
  'non-hex colour rejected');
select throws_ok(
  $$select public.save_website_draft(
       p_pharmacy_id => '77777772-0000-0000-0000-000000000001',
       p_display => (select jsonb_build_object('featured_medicine_ids',
                        jsonb_agg('77777773-0000-0000-0000-000000000001'::text))
                     from generate_series(1, 9)))$$,
  '22023',
  'website draft invalid: [{"field": "display.featured_medicine_ids", "message": "at most 8 featured medicines"}]',
  'more than 8 featured medicines rejected');
select throws_ok(
  $$select public.save_website_draft(
       p_pharmacy_id => '77777772-0000-0000-0000-000000000001',
       p_display => '{"featured_medicine_ids": ["77777773-0000-0000-0000-000000000005"]}'::jsonb)$$,
  '22023',
  'website draft invalid: [{"field": "display.featured_medicine_ids", "message": "featured medicines must be published medicines of your pharmacy"}]',
  'cross-tenant featured medicine rejected');
select throws_ok(
  $$select public.save_website_draft(
       p_pharmacy_id => '77777772-0000-0000-0000-000000000001',
       p_display => '{"featured_medicine_ids": ["77777773-0000-0000-0000-000000000004"]}'::jsonb)$$,
  '22023',
  'website draft invalid: [{"field": "display.featured_medicine_ids", "message": "featured medicines must be published medicines of your pharmacy"}]',
  'unpublished featured medicine rejected');
select throws_ok(
  $$select public.save_website_draft(
       p_pharmacy_id => '77777772-0000-0000-0000-000000000001',
       p_sections => '{"home": [{"key": "hero", "enabled": true, "sort": 0}]}'::jsonb)$$,
  '22023',
  'website draft invalid: [{"field": "sections.home", "message": "section key not allowed for this page"}]',
  'section key outside the page allowlist rejected');
select throws_ok(
  $$select public.save_website_draft(
       p_pharmacy_id => '77777772-0000-0000-0000-000000000001',
       p_contact_sections => '{"map_url": "http://example.com/map"}'::jsonb)$$,
  '22023',
  'website draft invalid: [{"field": "contact.map_url", "message": "map link must be an https URL"}]',
  'non-https map link rejected');
select throws_ok(
  $$select public.save_website_draft(
       p_pharmacy_id => '77777772-0000-0000-0000-000000000001',
       p_pages => jsonb_build_object('home',
                   jsonb_build_object('body', repeat('a', 5001))))$$,
  '22023',
  'website draft invalid: [{"field": "pages.home.body", "message": "body must be at most 5000 characters"}]',
  'page body over 5000 chars rejected');
select throws_ok(
  $$select public.save_website_draft(
       p_pharmacy_id => '77777772-0000-0000-0000-000000000001',
       p_contact_sections =>
         '{"socials": [{"platform": "tiktok", "url": "https://example.com/a"}]}'::jsonb)$$,
  '22023',
  'website draft invalid: [{"field": "contact.socials", "message": "invalid social platform"}]',
  'social platform outside the allowlist rejected');
select throws_ok(
  $$select public.save_website_draft(
       p_pharmacy_id => '77777772-0000-0000-0000-000000000001',
       p_pages => '{"faq": {"title": "FAQ"}}'::jsonb)$$,
  '22023',
  'unknown page key: faq',
  'unknown page key rejected clearly');
select throws_ok(
  $$select public.save_website_draft(
       p_pharmacy_id => '77777772-0000-0000-0000-000000000001',
       p_sections => '{"home": [{"key": "banner", "enabled": true, "sort": 0},
                                {"key": "intro", "enabled": true, "sort": 0}]}'::jsonb)$$,
  '22023',
  'website draft invalid: [{"field": "sections.home", "message": "sort values must be unique per page"}]',
  'duplicate section sort rejected');
select is(
  (select theme->>'primary_color' from public.website_settings
   where pharmacy_id = '77777772-0000-0000-0000-000000000001'),
  '#1565c0',
  'invalid saves roll back — valid draft untouched');

-- ---------------------------------------------------------------------------
-- 7. Draft isolation before first publish: nothing public yet
-- ---------------------------------------------------------------------------
select is(
  (select count(*) from public.public_website_pages),
  0::bigint,
  'no public pages before the first publish');

-- ---------------------------------------------------------------------------
-- 8. First publish: snapshot version 1 + side effects
-- ---------------------------------------------------------------------------
select ok(
  (select public.publish_website('77777772-0000-0000-0000-000000000001', 'first go-live') is not null),
  'verified owner with active trial can publish');
select is(
  (select count(*) from public.website_versions
   where pharmacy_id = '77777772-0000-0000-0000-000000000001'),
  1::bigint,
  'first publish creates version 1');
select is(
  (select version_no from public.website_versions
   where pharmacy_id = '77777772-0000-0000-0000-000000000001'),
  1,
  'version numbering starts at 1');
select is(
  (select count(distinct k)
   from public.website_versions wv
   cross join lateral jsonb_object_keys(wv.snapshot) k
   where wv.pharmacy_id = '77777772-0000-0000-0000-000000000001'),
  8::bigint,
  'snapshot carries all 8 keys');
select is(
  (select snapshot->'template'->>'key' from public.website_versions
   where pharmacy_id = '77777772-0000-0000-0000-000000000001'),
  'classic-care',
  'template config embedded in the snapshot');
select ok(
  (select live_version_id is not null from public.website_settings
   where pharmacy_id = '77777772-0000-0000-0000-000000000001'),
  'live_version_id points at version 1');
select is(
  (select status::text from public.website_settings
   where pharmacy_id = '77777772-0000-0000-0000-000000000001'),
  'published',
  'website_settings.status = published');
select is(
  (select count(*) from public.website_publications
   where pharmacy_id = '77777772-0000-0000-0000-000000000001'),
  1::bigint,
  'one publication row recorded');
select is(
  (select count(*) from public.notifications
   where pharmacy_id = '77777772-0000-0000-0000-000000000001' and kind = 'website'),
  1::bigint,
  'publish notification created');

-- ---------------------------------------------------------------------------
-- 9. Draft edits never touch the live snapshot or the public views
-- ---------------------------------------------------------------------------
select is(
  public.test_save_valid_draft('Draft Headline'),
  'true',
  'owner saves a second draft while the site is live');
select is(
  (select theme->>'banner_headline' from public.website_settings
   where pharmacy_id = '77777772-0000-0000-0000-000000000001'),
  'Draft Headline',
  'draft workspace updated');
select is(
  (select wv.snapshot->'theme'->>'banner_headline'
   from public.website_settings ws
   join public.website_versions wv on wv.id = ws.live_version_id
   where ws.pharmacy_id = '77777772-0000-0000-0000-000000000001'),
  'Live Headline',
  'live snapshot untouched by the draft edit');
select is(
  (select theme->>'banner_headline' from public.public_website_settings
   where pharmacy_slug = 'builder-one'),
  'Live Headline',
  'public settings view serves the live snapshot');
select is(
  (select count(*) from public.public_website_pages
   where pharmacy_slug = 'builder-one'),
  6::bigint,
  'public pages view serves all six snapshot pages');

-- ---------------------------------------------------------------------------
-- 10. Guard: publication fields only move through the RPCs
-- ---------------------------------------------------------------------------
select lives_ok(
  $$update public.website_settings
       set theme = theme || '{"primary_color": "#00695c"}'::jsonb
     where pharmacy_id = '77777772-0000-0000-0000-000000000001'$$,
  'owner can edit the draft while the site stays published');
select throws_ok(
  $$update public.website_settings
       set live_version_id = null
     where pharmacy_id = '77777772-0000-0000-0000-000000000001'$$,
  '42501',
  'live version can only change through publish/restore RPCs',
  'direct live_version_id write blocked');
select throws_ok(
  $$update public.website_settings
       set published_at = null
     where pharmacy_id = '77777772-0000-0000-0000-000000000001'$$,
  '42501',
  'published_at can only change through publish/restore RPCs',
  'direct published_at write blocked');
select lives_ok(
  $$update public.website_settings
       set status = 'draft'
     where pharmacy_id = '77777772-0000-0000-0000-000000000001'$$,
  'owner can unpublish back to draft');
select throws_ok(
  $$update public.website_settings
       set status = 'published'
     where pharmacy_id = '77777772-0000-0000-0000-000000000001'$$,
  '42501',
  'website can only be published through publish_website()',
  'direct status flip to published blocked');

-- ---------------------------------------------------------------------------
-- 11. Republish serves the latest draft (version 2)
-- ---------------------------------------------------------------------------
select lives_ok(
  $$select public.publish_website('77777772-0000-0000-0000-000000000001', 'republish')$$,
  'republish through the RPC succeeds');
select is(
  (select count(*) from public.website_versions
   where pharmacy_id = '77777772-0000-0000-0000-000000000001'),
  2::bigint,
  'republish appends version 2');
select is(
  (select theme->>'banner_headline' from public.public_website_settings
   where pharmacy_slug = 'builder-one'),
  'Draft Headline',
  'public view flips to the new snapshot on republish');

-- ---------------------------------------------------------------------------
-- 12. Versions are append-only; clients cannot write them at all
-- ---------------------------------------------------------------------------
reset role;
select throws_ok(
  $$update public.website_versions set note = 'hax'
     where pharmacy_id = '77777772-0000-0000-0000-000000000001'$$,
  '42501',
  'website_versions is append-only',
  'update trigger blocks version edits even for superuser');
select public.test_logout();
select public.test_login('77777771-0000-0000-0000-000000000001');
set local role authenticated;
select lives_ok(
  $$update public.website_versions set note = 'hax'
     where pharmacy_id = '77777772-0000-0000-0000-000000000001'$$,
  'client update attempt runs');
select is(
  (select note from public.website_versions
   where pharmacy_id = '77777772-0000-0000-0000-000000000001' and version_no = 1),
  'first go-live',
  'client update changes nothing (no update policy)');
select throws_ok(
  $$insert into public.website_versions (pharmacy_id, version_no, snapshot)
     values ('77777772-0000-0000-0000-000000000001', 999, '{}'::jsonb)$$,
  '42501',
  'new row violates row-level security policy for table "website_versions"',
  'client insert blocked by RLS');

-- ---------------------------------------------------------------------------
-- 13. Restore: append-only with restored_from, public view reverts
-- ---------------------------------------------------------------------------
select lives_ok(
  $$select public.restore_website_version(
       (select id from public.website_versions
        where pharmacy_id = '77777772-0000-0000-0000-000000000001' and version_no = 1))$$,
  'owner can restore version 1');
select is(
  (select count(*) from public.website_versions
   where pharmacy_id = '77777772-0000-0000-0000-000000000001'),
  3::bigint,
  'restore appends a new version (no overwrite)');
select is(
  (select max(version_no) from public.website_versions
   where pharmacy_id = '77777772-0000-0000-0000-000000000001'),
  3,
  'restored snapshot becomes version 3');
select ok(
  (select restored_from is not null from public.website_versions
   where pharmacy_id = '77777772-0000-0000-0000-000000000001' and version_no = 3),
  'restore row records restored_from');
select is(
  (select note from public.website_versions
   where pharmacy_id = '77777772-0000-0000-0000-000000000001' and version_no = 3),
  'Restored v1',
  'restore note names the source version');
select ok(
  (select ws.live_version_id = wv.id
   from public.website_settings ws
   join public.website_versions wv
     on wv.pharmacy_id = ws.pharmacy_id and wv.version_no = 3
   where ws.pharmacy_id = '77777772-0000-0000-0000-000000000001'),
  'live pointer re-pointed to the restored version');
select is(
  (select theme->>'banner_headline' from public.public_website_settings
   where pharmacy_slug = 'builder-one'),
  'Live Headline',
  'public site serves the restored snapshot');
select is(
  (select count(*) from public.website_publications
   where pharmacy_id = '77777772-0000-0000-0000-000000000001'),
  3::bigint,
  'restore appends a publication row');

-- ---------------------------------------------------------------------------
-- 14. Restore gated by the website.version_history feature flag
-- ---------------------------------------------------------------------------
reset role;
update public.platform_features set enabled = false
where key = 'website.version_history';
select public.test_logout();
select public.test_login('77777771-0000-0000-0000-000000000001');
set local role authenticated;
select throws_ok(
  $$select public.restore_website_version(
       (select id from public.website_versions
        where pharmacy_id = '77777772-0000-0000-0000-000000000001' and version_no = 1))$$,
  '42501',
  'version history is disabled on this platform',
  'restore blocked while the feature flag is off');
reset role;
update public.platform_features set enabled = true
where key = 'website.version_history';

-- ---------------------------------------------------------------------------
-- 15. Restore blocked while an admin has suspended the site
-- ---------------------------------------------------------------------------
update public.website_settings set status = 'suspended'
where pharmacy_id = '77777772-0000-0000-0000-000000000001';
select public.test_logout();
select public.test_login('77777771-0000-0000-0000-000000000001');
set local role authenticated;
select throws_ok(
  $$select public.restore_website_version(
       (select id from public.website_versions
        where pharmacy_id = '77777772-0000-0000-0000-000000000001' and version_no = 1))$$,
  '42501',
  'website is suspended — contact support to restore',
  'restore blocked while suspended');
reset role;
update public.website_settings set status = 'draft'
where pharmacy_id = '77777772-0000-0000-0000-000000000001';

-- ---------------------------------------------------------------------------
-- 16. Version cap: newest 50 kept, live never pruned, FK cascade safe
-- ---------------------------------------------------------------------------
select public.test_logout();
select public.test_login('77777771-0000-0000-0000-000000000001');
set local role authenticated;
do $$
begin
  for i in 1..47 loop
    perform public.publish_website('77777772-0000-0000-0000-000000000001', 'cap fill');
  end loop;
end $$;
select is(
  (select count(*) from public.website_versions
   where pharmacy_id = '77777772-0000-0000-0000-000000000001'),
  50::bigint,
  'fills to exactly 50 versions without pruning');
select is(
  (select max(version_no) from public.website_versions
   where pharmacy_id = '77777772-0000-0000-0000-000000000001'),
  50,
  'newest version is 50 before crossing the cap');
select lives_ok(
  $$select public.publish_website('77777772-0000-0000-0000-000000000001', 'crosses the cap')$$,
  'publishing past the cap succeeds');
select is(
  (select count(*) from public.website_versions
   where pharmacy_id = '77777772-0000-0000-0000-000000000001'),
  50::bigint,
  'prune keeps exactly the newest 50');
select is(
  (select min(version_no) from public.website_versions
   where pharmacy_id = '77777772-0000-0000-0000-000000000001'),
  2,
  'oldest version (v1) was pruned');
select ok(
  (select restored_from is null from public.website_versions
   where pharmacy_id = '77777772-0000-0000-0000-000000000001' and version_no = 3),
  'FK on delete set null cleared the pruned source pointer (trusted write)');
select ok(
  (select ws.live_version_id = wv.id
   from public.website_settings ws
   join public.website_versions wv
     on wv.pharmacy_id = ws.pharmacy_id
    and wv.version_no = (select max(version_no) from public.website_versions
                         where pharmacy_id = ws.pharmacy_id)
   where ws.pharmacy_id = '77777772-0000-0000-0000-000000000001'),
  'live version survives the prune');

-- ---------------------------------------------------------------------------
-- 17. Cross-tenant restore denial + tenant-scoped reads
-- ---------------------------------------------------------------------------
reset role;
select public.test_logout();
select public.test_login('77777771-0000-0000-0000-000000000002');
set local role authenticated;
select lives_ok(
  $$select public.publish_website('77777772-0000-0000-0000-000000000002', 'tenant two')$$,
  'owner2 can publish their own site');
reset role;
select public.test_logout();
select public.test_login('77777771-0000-0000-0000-000000000003');
set local role authenticated;
select throws_ok(
  $$select public.restore_website_version(
       public.test_version_id('77777772-0000-0000-0000-000000000002'))$$,
  '42501',
  'only the pharmacy owner may restore this version',
  'outsider cannot restore a foreign version');
reset role;
select public.test_logout();
select public.test_login('77777771-0000-0000-0000-000000000001');
set local role authenticated;
select throws_ok(
  $$select public.restore_website_version(
       public.test_version_id('77777772-0000-0000-0000-000000000002'))$$,
  '42501',
  'only the pharmacy owner may restore this version',
  'owner of another tenant cannot restore');
select is(
  (select count(*) from public.website_versions),
  50::bigint,
  'RLS scopes version reads to the own tenant (tenant 2 hidden)');

-- ---------------------------------------------------------------------------
-- 18. Template library + feature toggles are admin-only (A15)
-- ---------------------------------------------------------------------------
reset role;
update public.platform_templates set active = false
where key = 'urban-well';
select public.test_logout();
select public.test_login('77777771-0000-0000-0000-000000000001');
set local role authenticated;
select is(
  (select count(*) from public.platform_templates),
  2::bigint,
  'inactive templates hidden from owners');
reset role;
select public.test_logout();
select public.test_login('77777771-0000-0000-0000-000000000004');
set local role authenticated;
select is(
  (select count(*) from public.platform_templates),
  3::bigint,
  'admins see every template');
select lives_ok(
  $$update public.platform_templates
       set description = 'Updated by admin'
     where key = 'urban-well'$$,
  'admin can edit a template');
select is(
  (select description from public.platform_templates where key = 'urban-well'),
  'Updated by admin',
  'admin template edit persisted');
reset role;
update public.platform_templates set active = true
where key = 'urban-well';
select public.test_logout();
select public.test_login('77777771-0000-0000-0000-000000000001');
set local role authenticated;
update public.platform_templates set description = 'hax'
where key = 'urban-well';
select is(
  (select description from public.platform_templates where key = 'urban-well'),
  'Updated by admin',
  'owner template write silently blocked by RLS');
update public.platform_features set enabled = false
where key = 'website.version_history';
select is(
  (select enabled from public.platform_features
   where key = 'website.version_history'),
  true,
  'owner feature-flag write silently blocked by RLS');

-- ---------------------------------------------------------------------------
-- 19. Favicon asset kind (PRD 4.8) + kind allowlist backstop
-- ---------------------------------------------------------------------------
select lives_ok(
  $$insert into public.website_assets (pharmacy_id, kind, storage_path)
     values ('77777772-0000-0000-0000-000000000001', 'favicon', 'favicons/test.png')$$,
  'favicon assets accepted');
select throws_ok(
  $$insert into public.website_assets (pharmacy_id, kind, storage_path)
     values ('77777772-0000-0000-0000-000000000001', 'script', 'evil.js')$$,
  '23514',
  'new row for relation "website_assets" violates check constraint "website_assets_kind_check"',
  'unknown asset kind rejected');

-- ---------------------------------------------------------------------------
-- 20. Anon reads only the live snapshot through the public views
-- ---------------------------------------------------------------------------
reset role;
select public.test_logout();
set local role anon;
select is(
  (select count(*) from public.public_website_pages
   where pharmacy_slug = 'builder-one'),
  6::bigint,
  'anon reads six live pages');
select is(
  (select count(*) from public.public_website_settings
   where pharmacy_slug = 'builder-one'),
  1::bigint,
  'anon reads live settings');
reset role;

-- ---------------------------------------------------------------------------
-- 21. validate() is member-scoped: owners see their errors, strangers do not
-- ---------------------------------------------------------------------------
update public.website_settings
   set theme = '{"font": "comic-sans"}'::jsonb
where pharmacy_id = '77777772-0000-0000-0000-000000000002';
select public.test_logout();
select public.test_login('77777771-0000-0000-0000-000000000001');
set local role authenticated;
select is(
  (select jsonb_array_length(
          public.validate_website_draft('77777772-0000-0000-0000-000000000001'))),
  0,
  'current draft passes validation');
reset role;
select public.test_logout();
select public.test_login('77777771-0000-0000-0000-000000000002');
set local role authenticated;
select is(
  (select jsonb_array_length(
          public.validate_website_draft('77777772-0000-0000-0000-000000000002'))),
  1,
  'owner sees their own draft errors');
reset role;
select public.test_logout();
select public.test_login('77777771-0000-0000-0000-000000000003');
set local role authenticated;
select is(
  (select jsonb_array_length(
          public.validate_website_draft('77777772-0000-0000-0000-000000000002'))),
  0,
  'RLS hides foreign draft errors from strangers');
reset role;

select * from finish();
