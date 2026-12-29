# Phase 6 Report — Owner Dashboard & Catalogue

**Date:** 2026-12-29
**Status:** Complete — awaiting **G4** review (owner dashboard & catalogue gate)
**Prerequisite:** Phase 6 plan approved by owner; GitHub remote connected (`origin` → `ajitkushwaha6-lang/Med_SaaS`).

## What was delivered

### Database (additive migration 9)

`supabase/migrations/20261229000009_owner_workflow.sql`

| Object | Purpose |
| --- | --- |
| `diff_fields(jsonb, jsonb)` | Changed-column helper; excludes `updated_at` so touch-only updates never create activity noise. |
| `log_medicine_activity()` / `log_stock_activity()` / `log_profile_activity()` / `log_website_publish()` | SECURITY DEFINER triggers (client has no insert policy on `activity_logs`): `medicine_created/updated/published/unpublished`, `stock_updated`, `profile_updated`, `website_published` — all `qualifies_for_compliance = true`. |
| `guard_website_publish()` | BEFORE INSERT OR UPDATE on `website_settings`: blocks **transitions** to `status = 'published'` unless `app.trusted_write` is on — publish must go through the RPC. Updates that keep an already-published status (e.g. theme edits) are allowed. |
| `publish_website(p_pharmacy_id, p_note) returns uuid` | Owner/admin only (errcode 42501 otherwise); server-side eligibility: `verification_status = 'verified'` **and** subscription in `('trial','active','expiring_soon','grace')` with trial not elapsed (errcode 22023: `pharmacy must be verified before publishing` / `subscription is not active` / `no subscription found — contact support`). Upserts settings to `published` inside `app.trusted_write`, inserts `website_publications` (slug-lock trigger fires), returns the publication id. |
| `create_preview_token(p_pharmacy_id) returns text` | Raw 64-hex returned **once**; only `sha256` hash stored; 24 h expiry; expired rows for the tenant are cleaned on issue. Authenticated + service_role only. |
| `load_preview_payload(p_token) returns jsonb` | Anon-callable. Validates format/expiry (22023), marks used, returns public-safe draft data only: pharmacy, settings, pages, profile, pharmacists, licences (incl. `public_field_visibility`), categories, medicines + stock + batches (non-archived). **Never** returns `pharmacy_documents`. |

### Frontend (O1–O10, O13, O14)

| PRD | Route | File | Highlights |
| --- | --- | --- | --- |
| O1 | `/owner` | `src/pages/owner/DashboardPage.tsx` (`MedicinesDashboard`) | Website status chip, medicine/out-of-stock/last-update/subscription cards, weekly reminder summary (`local_time` column), recent activity with compliance chips, first-run empty state → Add first medicine. |
| O2 | `/owner/profile` | `ProfilePage.tsx` | Name/type via `pharmacies`; full `pharmacy_profiles` form (address, contact, hours as jsonb string[], about, 6 public-visibility switches); insert-or-update. |
| O3 | `/owner/licence` | `LicencePage.tsx` | Licence metadata upsert, pharmacist upsert (`public_display`), private document upload/list/signed-URL view/delete (`kind` = `licence`/`pharmacist_id`), verification status chip + rejected/update-required alerts. |
| O4 | `/owner/medicines` | `MedicinesPage.tsx` | Search/status/category filters (page reset moved into handlers), status action buttons (publish/unpublish/hide), archive confirm dialog, empty state, TablePagination. |
| O5 | `/owner/medicines/new`, `/owner/medicines/:id` | `MedicineFormPage.tsx` + pure `medicineForm.ts` | Create/edit with client validation (DB-length limits, dosage form allowlist, quantity rules), category create-on-demand, image upload to `pharmacy-assets/{pharmacy_id}/…` (5 MB, png/jpeg/webp), `stock_records` sync, Save/Publish, link to batch page. |
| O6 | `/owner/stock` | `StockPage.tsx` | Quantity/availability updates with confirm dialogs, recent `stock_update_logs` table, manual-only Alert (no auto-deduction). |
| O7 | `/owner/medicines/:id/batch` | `BatchPage.tsx` | batch_no/mfg/expiry with date-order validation; 3 public display toggles **default OFF**. |
| O8 | `/owner/website` | `WebsitePage.tsx` | Branding (primary/accent colour, headline, logo/banner upload), contact sections notes, 6 page-content editors; Save = `website_settings` + `website_pages` upserts; **Publish** → `publish_website` RPC (disabled until verified), **Unpublish** → direct `status = 'draft'`. |
| O9 | `/owner/website/preview` + public `/preview/:token` | `WebsitePreviewPage.tsx`, `website/PreviewPublicPage.tsx`, shared `website/WebsiteDraftView.tsx` | Token generate/copy/open + inline draft render; public page loads payload as anon, sets `<meta name="robots" content="noindex">`, expired/invalid → “Request new preview link”. |
| O10 | `/owner/website/qr` | `WebsiteQrPage.tsx` | Public URL (`origin/{slug}`), copy/share buttons, client-side QR PNG (new deps `qrcode` + `@types/qrcode`, 320 px), draft-state hint linking to O8. |
| O13 | `/owner/activity` | `ActivityPage.tsx` | Read-only `activity_logs` list (500 latest), search, compliance-only toggle (persisted in localStorage), action labels, pagination. |
| O14 | `/owner/support` | `SupportPage.tsx` | Ticket list + create dialog (subject ≥ 3 chars, priority, first message), thread view with admin/owner bubbles, reply box (disabled when closed). Uses existing owner RLS insert policies. |

Also: **`OwnerShell.tsx`** now shows the real pharmacy name (falls back to display name → “My Pharmacy”) instead of the hardcoded demo string; routes for O11/O12 remain placeholders (Phases 10/9).

### Model decisions

- Website publish is only possible through `publish_website()` — direct status flips are rejected by the guard (transition-only, so theme edits on a live site keep working).
- Preview tokens: hash-only at rest, 24 h, single-use marking, tenant-scoped cleanup on re-issue; the payload is an explicit public allowlist (documents excluded by construction).
- Activity logging is trigger-based and silent on touch-only updates (no `updated_at`-only noise); `stock_records` write-through keeps the dashboard’s out-of-stock numbers honest.
- Licence document `kind` values follow the Phase 1 check constraint: `licence | pharmacist_id | other`.

## Tests

| Suite | Result |
| --- | --- |
| `supabase test db` — **new** `owner_workflow_test.sql` (plan 46): RPC auth, eligibility branches (4 failures), publish success + side effects, guard transitions incl. republish, slug lock, activity triggers (incl. touch-only silence + stock regression), token hash/expiry/cleanup, anon payload (name, medicines, no documents), malformed/expired token | **46/46 PASS** |
| `supabase test db` — onboarding (55) + cross-tenant RLS (52) | **107/107 PASS** (153 total, all green) |
| `npm test` (vitest: env, guards, error boundary, **new** `medicineForm.test.ts` — 9 assertions on `validateMedicineForm`/`validateImageFile`) | **31/31 PASS** |
| `npm run typecheck` / `npm run lint` | **0 errors / 0 warnings** |
| `npm run build` | ✓ (pre-existing chunk-size warning only) |
| `supabase db reset` | 9/9 migrations apply cleanly |
| Dev server smoke | `localhost:5173` → HTTP 200, HMR clean |

## Verification against plan (execution order)

1. Dev server started (background, `dev-server.log`) ✓
2. Migration 9 + 46-test pgTAP suite green ✓
3. Catalogue pages O4–O7 ✓
4. Profile/licence/dashboard O1–O3 ✓
5. Website O8–O10 + activity O13 + support O14 + routes + dynamic shell name ✓
6. Full test gate (153 pgTAP / 31 vitest / typecheck / lint / build) ✓
7. This report ✓
8. G4 evidence — **profile ✓, medicine ✓, stock ✓, batch/expiry ✓, preview ✓, publish ✓** (server-enforced eligibility + guard + anon payload tests)

## Notes / quirks

- **`react-hooks/set-state-in-effect`**: the new recommended rule flags component-scope loaders called as `void load()` from an effect (even async ones). Loaders stay reusable; effects call them through an effect-local async wrapper — `void (async () => { await load(); })();` — which the rule accepts and which defers state updates out of the effect’s synchronous pass. Filter resets in O4 moved from an effect into the change handlers.
- `Date.now()` in the dashboard’s trial-days card moved into `fetchDashboard` (render purity rule).
- Guards test updated for the dynamic shell name (“My Pharmacy” fallback under the mock session).

## Blockers / follow-ups (carry-over)

1. **Hosted schema push** — still needs an `sbp_…` account access token or the DB password (project API keys cannot authorize the CLI). Migration 9 is local-only until then.
2. **Trial window discrepancy** — owner decision says **7 days**; migration 8 grants **14**. Reconcile before paid launch (flagged for Phase 9 / B1).
3. Public slug site (`/:slug/*`) rendering is **Phase 7** — O10’s URL and O9’s payload are ready for it.
4. Reminder (O11) → Phase 10; subscription view (O12) → Phase 9; both remain placeholders.

## Evidence

- Migrations: `supabase/migrations/20261229000009_owner_workflow.sql` (9th file; all additive)
- Tests: `supabase/tests/owner_workflow_test.sql` (46), `supabase/tests/rls_cross_tenant_test.sql` (52, fixture wrapped in `app.trusted_write`), `tests/medicineForm.test.ts` (9)
- Frontend: `src/pages/owner/*` (12 files), `src/pages/website/{WebsiteDraftView,PreviewPublicPage}.tsx`, `src/routes/index.tsx`, `src/shells/OwnerShell.tsx`
- Commands run: `supabase db reset`, `supabase test db`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`
