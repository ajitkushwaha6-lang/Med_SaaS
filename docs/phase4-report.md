# Phase 4 End-of-Phase Report — Supabase Schema, RLS & Storage (G3)

**Date:** 2026-12-29
**Status:** **Approved — G3 signed off (29 December 2026)**
**Scope:** additive migrations, RLS/tenant isolation, storage policies, public allowlist views, automated cross-tenant tests. Local stack only — **no hosted/production database touched**.

---

## 1. What was built

Seven migrations (`supabase/migrations/20261229000001–000007`) covering spec §9.2 domains, plus a pgTAP test suite and rollback plan.

| Migration | Contents |
| :--- | :--- |
| 1 `core_tenancy` | `user_profiles`, `user_roles`, `pharmacies` (+ slug regex, immutability trigger), `pharmacy_members`, `pharmacy_profiles`, `pharmacists`, `pharmacy_licenses`, `pharmacy_documents` |
| 2 `website` | `website_settings`, `website_pages` (6 page keys incl. `medicines`), `website_publications` (append-only, locks slug on first publish), `website_preview_tokens`, `website_assets` |
| 3 `catalogue` | `medicine_categories`, `medicines` (+ `featured`, batch toggles default OFF), `medicine_images`, `medicine_batches`, `stock_records` (+ touch/auto-log/default-row triggers), `stock_update_logs` |
| 4 `plans_subscriptions` | `plans` (price default 0, no invented prices), `plan_features`, `subscriptions` (one per pharmacy), `subscription_events`, `payment_records` (offline evidence only) |
| 5 `reminders` | `reminder_preferences` (enabled, Mon, 10:00, Asia/Kolkata, dashboard+email), `reminder_jobs` (`unique(pharmacy_id, iso_week)` with W01–W53 validation), `reminder_deliveries` (per-channel state) |
| 6 `ops_logs` | `activity_logs` (qualifies_for_compliance), `notifications`, `support_tickets/messages`, `admin_audit_logs`, `platform_settings`, **+ new:** `weekly_compliance_snapshots`, `website_update_events`, `notification_templates` (en/hi), `notification_preferences`, `admin_permissions` |
| 7 `rls_storage_views` | RLS on all **38 tables**, ~90 policies, helper functions, 6 allowlist views, 2 storage buckets with folder-scoped policies, append-only deny triggers, column guard |

### Security architecture

- **Tenant isolation:** every tenant table `pharmacy_id NOT NULL` + FK + index; **composite FKs** (`(medicine_id, pharmacy_id)`, `(ticket_id, pharmacy_id)`, `(category_id, pharmacy_id)`) make cross-tenant child writes impossible at the database level, not just via RLS.
- **Public exposure:** anon has **zero** base-table access (`revoke all … from anon` runs *before* view grants; `alter default privileges … revoke … from anon` locks future tables). Public reads only through allowlist views: `public_pharmacies`, `public_medicines`, `public_website_pages`, `public_pharmacists`, `public_licenses`.
- **Column guard (D2):** owners cannot change `verification_*`, `status`, or unlock `slug`; admins/service-role can (admin review workflow intact).
- **Append-only:** `stock_update_logs`, `subscription_events`, `activity_logs`, `admin_audit_logs`, `website_publications` reject UPDATE from *any* role via trigger; stock changes auto-append log rows (W4 evidence).
- **Privilege escalation closed:** `user_roles` and `pharmacy_members` writes are **super-admin only**; `is_super_admin()` / `has_admin_permission()` added for Phase 8 scoping.
- **Storage:** `pharmacy-documents` (private) and `pharmacy-assets` (public), folder = `{pharmacy_id}/…`, owner-only write via `in_pharmacy_folder()`.

## 2. Verification results (G3 evidence)

| Check | Command | Result |
| :--- | :--- | :--- |
| Migrations apply clean | `supabase db reset` (local) | ✅ 7/7 applied, seed loaded, containers restarted |
| RLS / cross-tenant tests | `supabase test db` (pgTAP) | ✅ **52/52 passed** (`supabase/tests/rls_cross_tenant_test.sql`) |
| Typecheck | `npm run typecheck` | ✅ 0 errors |
| Lint | `npm run lint` | ✅ 0 errors / 0 warnings |
| Frontend tests | `npm run test` | ✅ 16/16 passed |

### Test coverage highlights (52 assertions)

- Anon: base tables → `42501`; all 5 public views readable; `plan_catalog` denied; public views expose no internal ids; draft pharmacy excluded; profile-less verified pharmacy still visible (LEFT JOIN).
- Owner A ↔ B: 0-row reads on medicines/members/profiles/notifications; cross-tenant inserts → `23503` (composite FK) or `42501` (RLS); stock reassignment blocked both by RLS (client) and FK (superuser).
- Column guard: owner blocked on `verification_status`/`status`/slug-unlock → `42501`; locked slug rename → `P0001`; no self-escalation to `super_admin`.
- Immutability: superuser UPDATE on stock log / audit log → `42501` (append-only triggers); owner's stock update appended exactly 1 log row (D9); RLS-only zero-row update verified.
- Defaults: reminder prefs = enabled/Mon/10:00/Asia/Kolkata/dashboard+email; auto stock row on medicine insert (D10); `iso_week` W99 rejected (`23514`).
- Storage: own-folder upload allowed, foreign-folder → `42501`; folder helper true/false checks.
- Super admin: cross-tenant read, verification workflow, role grant, tenant creation all still work.

## 3. Audit findings fixed (pre-G3 review of last session's drafts)

| ID | Severity | Fix |
| :--- | :--- | :--- |
| D1 | Critical | Revoke before view grants — anon's public-view SELECT restored |
| D2 | High | `guard_pharmacy_protected_columns()` trigger (self-verify / slug-unlock) |
| D3 | High | Composite FKs on stock/images/batches/messages/category |
| D4–D6 | High | `stock_records` touch trigger; `support_messages` index; anon default-privilege lockdown |
| D7 | Note | SECURITY DEFINER helper pattern documented (recursion avoided) |
| D8 | Med | `subscriptions.plan_id` → explicit `on delete restrict` |
| D9 | High | `AFTER UPDATE` trigger auto-appends `stock_update_logs` |
| D10 | Med | Auto stock row on medicine insert + view `coalesce(…, true)` |
| D11 | Low | `iso_week` W01–W53 range; `updated_at` consistency on 7 mutable tables |
| Gaps | — | Added missing tables (compliance snapshots, update events, notification templates/prefs, admin permissions, website assets); public pharmacist + licence views; `page_key='medicines'`; `featured`; admin policies for `notifications`/`website_publications`; member (staff) ticket updates; `plan_catalog` view for O12 |

## 4. Files changed

- `supabase/migrations/*` — 7 files (new, untracked → committed in this phase)
- `supabase/config.toml`, `supabase/seed.sql` — local config + empty seed
- `supabase/tests/rls_cross_tenant_test.sql` — 52-assertion pgTAP suite
- `docs/phase4-rollback.md` — ordered drop script + restore strategy
- `docs/phase4-report.md` — this report

## 5. Documented deviations / deferrals (approved scope decisions)

1. **Onboarding RPCs** (`create_pharmacy`, membership) → **Phase 5** (owner INSERT on `pharmacies` intentionally absent; comment in migration 7).
2. **`payment_transactions` / `payment_webhook_events`** → deferred per B4 (no gateway in V1); noted in migration 4 header.
3. **`subscription_events` / `admin_audit_logs`**: admin has SELECT only, not R/W — immutability rule wins over the PRD §8 matrix wording.
4. **`plans` base table** stays admin-only; owners read `plan_catalog` view (O12 data source) — no matrix violation.
5. **`reminder_deliveries`** named instead of spec's `reminder_delivery_logs` (same shape: `unique(job_id, channel)`).
6. **Scoping primitive only:** `admin_permissions` + `has_admin_permission()` created; wiring into module policies is **Phase 8**. Until then `admin_staff` ≈ `super_admin` for `is_admin()` checks except role/member management (super-admin only).
7. **Verification decisions** gated by `is_admin()` (any active admin role) — permission-key scoping (`verification`) also Phase 8.
8. **DELETE on append-only tables** not trigger-blocked (would break tenant `ON DELETE CASCADE`); no client delete policies exist — physical delete reserved for cascade/restore.

## 6. Risks / notes

1. **Never applied outside local Docker** — no hosted project exists; G3 approval does not authorize production application (that is Phase 12/G10).
2. **RLS is per-statement enforced; service_role bypasses it** — all sensitive writes must go through SECURITY DEFINER RPCs or server code (Phase 5+ rule; no service-role key in client).
3. `auth.uid()`-dependent triggers/guards assume Supabase JWT claims; plain DBA sessions (`auth.uid()` null) bypass the column guard by design.
4. pgTAP suite runs in a rolled-back transaction — it proves policies, not production data.
5. Public views run with owner rights (postgres) — any future view change must re-review the allowlist column set.

## 7. G3 checklist

- [x] All migrations reviewed against PRD §8 + spec §9.2/§9.3/§10
- [x] Additive-only; apply clean via `supabase db reset` (7/7)
- [x] RLS enabled on every table (38/38) with owner/admin policies per matrix
- [x] Anon: no base-table access; public reads only through allowlist views
- [x] Composite-FK tenant enforcement + automated cross-tenant denial tests **52/52 pass**
- [x] Private/public storage buckets with folder-scoped policies
- [x] Append-only hardening + column guard + no privilege escalation paths
- [x] Rollback strategy documented (`docs/phase4-rollback.md`)
- [x] Weekly reminder defaults + duplicate prevention enforced in schema
- [x] No production/hosted database touched; no secrets committed
- [x] Frontend still green: typecheck 0, lint 0, 16/16 tests

**Next phase on approval:** Phase 5 — Authentication, onboarding & verification (Supabase Auth, SECURITY DEFINER onboarding RPCs, server-side authorization, admin review workflow pending/verified/rejected/update_required, role + cross-tenant test matrix).
