# Phase 4 — Rollback Strategy (Supabase schema, RLS, storage)

**Scope:** the seven additive migrations in `supabase/migrations/` (20261229000001–000007).
**Status:** never applied to any hosted/production project — local stack only.

## Principles

1. **Additive only.** No Phase 4 migration drops or rewrites pre-existing objects; there are none (Phase 4 is the first schema).
2. **Local development:** rollback = `supabase db reset` (recreates the database from migrations) or `supabase stop --no-backup` to discard volumes entirely.
3. **Any future hosted environment (staging/production):**
   - **Before applying:** take a manual backup (`supabase db dump` / platform snapshot). All Phase 4 migrations are idempotent-safe only as a set — apply them in one reviewed batch.
   - **Rollback options, in order of preference:**
     a. **Restore from the pre-migration backup/snapshot** (preferred — also reverts data).
     b. **Ordered object drop** below (schema-only; destroys any rows in Phase 4 tables).

## Ordered drop script (schema-only rollback)

Run as superuser in reverse dependency order. **Destructive — drops data in all Phase 4 tables.**

```sql
-- 1. Views (depend on base tables)
drop view if exists public.plan_catalog;
drop view if exists public.public_licenses;
drop view if exists public.public_pharmacists;
drop view if exists public.public_website_pages;
drop view if exists public.public_medicines;
drop view if exists public.public_pharmacies;

-- 2. Tables (children before parents)
drop table if exists public.admin_permissions;
drop table if exists public.notification_preferences;
drop table if exists public.notification_templates;
drop table if exists public.website_update_events;
drop table if exists public.weekly_compliance_snapshots;
drop table if exists public.platform_settings;
drop table if exists public.admin_audit_logs;
drop table if exists public.support_messages;
drop table if exists public.support_tickets;
drop table if exists public.notifications;
drop table if exists public.activity_logs;
drop table if exists public.reminder_deliveries;
drop table if exists public.reminder_jobs;
drop table if exists public.reminder_preferences;
drop table if exists public.payment_records;
drop table if exists public.subscription_events;
drop table if exists public.subscriptions;
drop table if exists public.plan_features;
drop table if exists public.plans;
drop table if exists public.stock_update_logs;
drop table if exists public.stock_records;
drop table if exists public.medicine_batches;
drop table if exists public.medicine_images;
drop table if exists public.medicines;
drop table if exists public.medicine_categories;
drop table if exists public.website_preview_tokens;
drop table if exists public.website_publications;
drop table if exists public.website_pages;
drop table if exists public.website_settings;
drop table if exists public.website_assets;
drop table if exists public.pharmacy_documents;
drop table if exists public.pharmacy_licenses;
drop table if exists public.pharmacists;
drop table if exists public.pharmacy_profiles;
drop table if exists public.pharmacy_members;
drop table if exists public.pharmacies;
drop table if exists public.user_roles;
drop table if exists public.user_profiles;

-- 3. Functions
drop function if exists public.deny_row_update();
drop function if exists public.log_stock_update();
drop function if exists public.create_default_stock_record();
drop function if exists public.stock_records_touch();
drop function if exists public.guard_pharmacy_protected_columns();
drop function if exists public.has_admin_permission(text);
drop function if exists public.is_super_admin();
drop function if exists public.in_pharmacy_folder(text, boolean);
drop function if exists public.is_pharmacy_owner(uuid);
drop function if exists public.is_pharmacy_member(uuid);
drop function if exists public.is_admin();
drop function if exists public.lock_slug_after_publish();
drop function if exists public.enforce_slug_immutability();
drop function if exists public.set_updated_at();

-- 4. Enum types
drop type if exists public.update_event_kind;
drop type if exists public.compliance_status;
drop type if exists public.ticket_priority;
drop type if exists public.ticket_status;
drop type if exists public.notification_kind;
drop type if exists public.delivery_status;
drop type if exists public.reminder_job_status;
drop type if exists public.reminder_channel;
drop type if exists public.subscription_status;
drop type if exists public.medicine_status;
drop type if exists public.stock_mode;
drop type if exists public.dosage_form;
drop type if exists public.website_status;
drop type if exists public.member_status;
drop type if exists public.member_role;
drop type if exists public.verification_status;
drop type if exists public.pharmacy_status;
drop type if exists public.user_role;

-- 5. Storage (policies first, then buckets)
drop policy if exists documents_delete on storage.objects;
drop policy if exists documents_update on storage.objects;
drop policy if exists documents_insert on storage.objects;
drop policy if exists documents_select on storage.objects;
drop policy if exists assets_delete on storage.objects;
drop policy if exists assets_update on storage.objects;
drop policy if exists assets_insert on storage.objects;
drop policy if exists assets_public_read on storage.objects;
delete from storage.buckets where id in ('pharmacy-documents', 'pharmacy-assets');

-- 6. Revert the anon default-privilege lockdown (only if the role's
--    Supabase-standard defaults are being restored)
-- alter default privileges in schema public grant all on tables to anon;
```

## Not covered / out of scope

- `auth.users` rows (owned by Supabase Auth; not created by these migrations).
- Any data already loaded into Phase 4 tables — restore-from-backup only.
- Production DNS/deployments — none exist (Phase 12+ gate).
