# Phase 7 Report — Self-Service Website Builder

**Date:** 2026-12-29
**Status:** Builder half **complete** — all gates green. The other Phase 7 half (public website engine at `/med/{slug}`, gate **G5**) remains open — see Blockers.
**Prerequisite:** Owner-approved builder spec (`f35b7ae`: PRD §4.8/§12 + plan rewrite + decisions) and explicit build approval for Phase 7.

## What was delivered

### Spec

- `docs/PRD.md` §12 amended to match the implementation: `website_settings` ADD `brand`/`display` jsonb, snapshot key list now `{template_key, theme, brand, display, sections, contact_sections, pages}`, `save_website_draft()` row added to §12.2, restore row documents the feature-flag check + immediate re-publish, §12 header notes the implementing migration.

### Database (additive migration 10)

`supabase/migrations/20261229000010_website_builder.sql` — applies clean on `supabase db reset`.

| Object | Purpose |
| --- | --- |
| `platform_templates` | Admin template library (`key` slug, name ≤100, description ≤500, `config` jsonb defaults, `active`, `sort_order`); RLS: select = admin or active, write = admin only. Seeded `classic-care`, `green-cross`, `urban-well`. |
| `platform_features` | Feature permissions (`website.version_history` seeded ON); select = any authenticated, write = admin only. |
| `website_versions` | Immutable snapshots: `version_no` unique per tenant, `snapshot` jsonb, `note` ≤500, `restored_from` self-FK (`on delete set null`), `published_by/at`. Update blocked by `deny_version_row_update()` **with `app.trusted_write` escape** (cap-prune's FK set-null fires an UPDATE on surviving restore rows); deletes only by the pruning RPCs; select = member or admin. |
| `website_settings` ADD | `template_key`, `live_version_id`, `brand jsonb`, `display jsonb`, `sections jsonb` — the draft workspace; live site reads only `live_version_id`. |
| `website_assets.kind` | check extended with `'favicon'`. |
| `validate_website_draft(p_pharmacy_id)` | The single server validation: template exists, `#rrggbb` hex, headline ≤120, banner/logo/favicon URLs ≤2000, 8-font allowlist, tagline ≤120, footer ≤300, featured ≤8 uuids, display booleans, per-page section allowlists (≤20/page, dense unique sorts 0–99, no dup keys), phone/WhatsApp pattern, address ≤300, hours ≤500, notes ≤1000, `https` map ≤500, ≤5 socials from enum, page title ≤100 / body ≤5000. Returns ordered `{field,message}` jsonb list. Authenticated. |
| `build_website_snapshot(p_pharmacy_id)` | Assembles the 7-key snapshot (template row + theme + brand + display + sections + contact + pages); execute revoked from clients. |
| `save_website_draft(...)` | Owner-only **write-then-validate**: writes settings + 6 page rows, runs validation, rolls everything back on violation (`website draft invalid: [...]`). Never touches `live_version_id`. |
| `publish_website(p_pharmacy_id, p_note)` | Redefined: eligibility (verified + subscription) → validate → snapshot `version_no+1` → prune >50 (never live) → re-point `live_version_id` → `website_publications` + slug lock → activity + notification. |
| `restore_website_version(p_version_id)` | Feature-flag gate → ownership → append-only new version (`Restored v{n}`) → `status='published'` + `live_version_id` + publication + notification. Suspension-blocked. |
| Views `public_website_pages` / `public_website_settings` | Redefined to serve the live snapshot when published, never the draft tables. |
| Backfill | Existing published sites get version 1 inside `app.trusted_write`. |

### Frontend

| PRD | Route | File | Highlights |
| --- | --- | --- | --- |
| O8 | `/owner/website` | `src/pages/owner/WebsitePage.tsx` (rebuilt) | **Six-tab builder**: Template (radio picker, applies config palette/font defaults), Branding (logo ≤5 MB, favicon PNG ≤512 KB, colours, 8-font select, tagline ≤120, footer ≤300, compliance-disclaimer notice), Homepage (banner, headline, welcome text, featured picker ≤8 from tenant published medicines), Pages (6 × title/body with counters), Sections (per-page add/remove/enabled/sort from server allowlist), Settings (catalogue display switches + contact fields + socials ≤5). Client validation via `validateBuilderDraft()` with inline field errors; save = `save_website_draft` RPC (server error list parsed back to fields); Publish/Unpublish unchanged; suspended state locked. |
| O8 preview | embedded right panel | same file | Toggleable preview reusing `create_preview_token` + `load_preview_payload` → `WebsiteDraftView`, viewport switcher 1280/768/375 (preview only). |
| O15 | `/owner/website/versions` | `src/pages/owner/WebsiteVersionsPage.tsx` (new) | Version table (v-no, note, published-at, LIVE chip, restored-from), feature-flag + suspension awareness, Restore → confirm dialog → `restore_website_version` RPC (immediately live — dialog says so), cap-50 note. |
| O9 | `/owner/website/preview` | `WebsitePreviewPage.tsx` (extended) | Desktop 1280 / Tablet 768 / Mobile 375 viewport toggle around the shared draft view. |
| A15 | `/admin/settings` | `src/pages/AdminSettingsPage.tsx` (new) | Template CRUD (key immutable after create, `^[a-z0-9-]{3,40}$`, palette/font config, active switch), feature toggles (`website.version_history`), roles/platform-defaults section clearly deferred to Phase 8. |
| — | — | `src/lib/websiteBuilder.ts` (new) | Client mirror of server validation + shared constants (`FONT_PRESETS`, `PAGE_KEYS`, `SECTION_ALLOWLISTS`, `SOCIAL_PLATFORMS`, `VIEWPORTS`). |
| — | — | `website/WebsiteDraftView.tsx` | Reads logo from `brand.logo_url` with legacy `theme.logo_url` fallback; payload type gains `brand`/`display`. |

Routes/nav: `ownerNav` O8 retitled **Website Builder** (PRD §4.1), phases corrected to Phase 7, new `website/versions` (O15) entry + route; `adminNav` A15 phase → Phase 7, `settings` now renders `AdminSettingsPage` instead of the placeholder.

### Model decisions

- **Write-then-validate** on draft save: the DB never holds an invalid draft; publish re-validates as defence in depth — two independent gates, one shared function.
- **`deny_version_row_update` trusted-write escape**: the unconditional `deny_row_update` pattern breaks here because the cap-50 prune's `on delete set null` UPDATEs surviving `restored_from` rows inside the RPC; only `app.trusted_write='on'` (set before the deletes) may update version rows.
- **Restore is append-only and immediately live** — it sets `status='published'` + `live_version_id` and writes a publication row; the confirm dialog states this explicitly.
- **Featured products are a manual pick**, re-validated against tenant `published=true` medicines at both save and publish.
- **Logo moved to `brand.logo_url`** (PRD Branding group); load falls back to legacy `theme.logo_url` so pre-migration drafts keep rendering.
- **Viewport toggles are pure preview** — width wrappers only, never persisted.
- Template picking applies the template's `config` palette/font defaults but the draft keeps independent values afterwards.

## Tests

| Suite | Result |
| --- | --- |
| `supabase test db` — **new** `website_builder_test.sql` (plan 83): seeds, anon grants, auth/ownership denials, valid save, 11 validation rejections + rollback, draft isolation, first publish (8 snapshot keys + side effects), direct-write guards, republish, append-only + RLS client-write denial, restore (restored_from/flag/suspension), cap-50 prune incl. FK set-null regression, cross-tenant restore denial, template/feature admin-only RLS, favicon kind, anon public views, member-scoped RLS on `validate_website_draft` | **83/83 PASS** |
| `supabase test db` — onboarding (55) + RLS (52) + owner workflow (46) | **153/153 PASS** (**236 total, all green**) |
| `npm test` (vitest: prior 36 + **new** `tests/websiteBuilder.test.ts` — 30 assertions incl. font allowlist parity, limit boundaries, section allowlists per page, phone-regex parity with the server) | **66/66 PASS** |
| `npm run typecheck` / `npm run lint` | **0 errors / 0 warnings** |
| `npm run build` | ✓ (pre-existing chunk-size warning only) |
| `supabase db reset` | 10/10 migrations apply cleanly |

## Verification against plan (execution order)

1. Inspection (migrations, routes/nav, O8/O9/preview, RLS, pgTAP patterns) ✓
2. Migration 10 + mojibake fix (CP1252→UTF-8) + two guard bugs fixed ✓
3. pgTAP 83-assert suite green ✓
4. Client validation module + vitest (30 new) ✓
5. O8 rebuilt (6 tabs + embedded preview + viewport) ✓
6. O15 versions page + route/nav ✓
7. A15 admin settings + route/nav ✓
8. O9 viewport toggle ✓
9. PRD §12.1/§12.2 amendment ✓
10. Full gates: typecheck / lint / vitest 66 / build / pgTAP 236 ✓
11. This report ✓

## Notes / quirks

- **Mojibake**: migration 10 was first written CP1252-double-encoded (33 sequences); fixed via strict CP1252→UTF-8 round-trip. Lesson: `Set-Content -Encoding UTF8` in PS 5.1 adds a BOM — write files as UTF-8 no-BOM and verify with a glyph count.
- **pgTAP gotchas** (cost real debug cycles): `publish_website` stores its own note on the version row (`note='first go-live'`); `now()` is constant per transaction so `set published_at = now()` never trips a distinct-guard (use `null`); cross-tenant subselects on RLS-hidden rows fail with `22023` — tests use the security-definer helper `test_version_id(uuid)`; `(update … returning)` is invalid as a subselect; `set_config` (not `perform`) at top level; assert-count regex must match `select is|ok|throws_ok|lives_ok(`.
- **TS `helperText` spread**: `{...fieldError(...)}` after an explicit `helperText` prop triggers TS2783 — the helper now takes a base-text parameter.
- **Phone regex parity**: client and server share `^[+]?[0-9][0-9 ()-]{5,19}$` — a leading `(` is rejected by both (test asserts this).
- Preview refresh after save keeps the embedded panel honest without an effect-loop (toggle handler only).

## Blockers / follow-ups (carry-over)

1. **Phase 7 remaining — public website engine (G5)**: the six `/med/{slug}` pages still render placeholders (`publicNav`). Next: route `/med/:slug` → page components reading `public_website_pages`/`public_website_settings` (live snapshot only), medicines search + category filter, disclaimer + last-updated, public-field allowlist enforcement, responsive layout, cross-tenant URL tests (A's slug must never leak B's content). QR (O10) and preview/publish workflow already exist.
2. **Hosted schema push** — migrations 8/9/10 are local-only; needs an `sbp_…` account access token or the DB password.
3. **Client-side image optimization** (PRD §4.8 Images: banner ≤1600 px webp q≈80, logo ≤512 px, favicon ≤128 px) — uploads currently enforce size/MIME only; add resize/compress before storage.
4. **Phase 9 slice** (trial lock + O12 + Razorpay) — awaiting owner "go" + Razorpay test keys (`RAZORPAY_KEY_ID`/`RAZORPAY_KEY_SECRET`, `VITE_RAZORPAY_KEY_ID`).
5. **Trial window discrepancy** (7 vs 14 days) — still open from Phase 6, reconcile before paid launch.
