# Bizo Pharma V1 — Product Requirements Document

> Spec baseline: `MASTER_PROJECT_PLAN.md` v1.0 (29 Dec 2026). Section citations like _(§4.1)_ refer to that document.
> Status: Phase 1 deliverable for gate **G0**. No code.

---

## 1. Overview and Scope

Bizo Pharma is a multi-tenant SaaS giving each pharmacy (a) a public six-page website and (b) an owner dashboard for profile, medicine catalogue and manual stock. Bizo's central team operates a separate Super Admin dashboard.

### 1.1 In scope (V1)

- Public website: Home, Medicines, About Us, Pharmacist, Licence & Details, Contact Us; stable slug URL + QR.
- **Self-service website builder:** predefined pharmacy templates, branding (logo, favicon, brand colours, preset fonts, header/footer), homepage & six-page editors, section visibility/order, catalogue display settings, contact settings, responsive preview, draft→publish with immutable version history + restore, stable QR; Super Admin manages templates, feature permissions and publication status. No arbitrary HTML/JS/CSS (owner-extended spec, 29 Dec 2026).
- Owner dashboard: profile, licence/pharmacist metadata + private documents, medicine CRUD, manual stock, optional batch/MFG/expiry, website customization, preview/publish, QR, weekly reminder prefs, subscription view, activity, support.
- Super Admin: pharmacies, owners, websites, verification, plans, subscriptions, payment records (evidence only), update monitoring, reminders, reports, notifications, support, audit, settings.
- Configurable plans: trial (14 days), 6-month, yearly, custom. Admin-configured prices.
- Weekly reminder: default enabled, Monday 10:00 Asia/Kolkata, Dashboard + Email; owner-editable; per-channel delivery logs; duplicate prevention.
- Weekly update compliance monitoring: Updated / Pending / Overdue (+3 days) / No Activity.

### 1.2 Out of scope (V1) — locked

Online ordering/cart/checkout/payment · POS/billing/customer invoices · supplier management/purchase invoices/reconciliation/returns · automatic stock deduction · full ERP/accounting/GST · AI forecasting · native apps · **arbitrary HTML/JavaScript/unsafe CSS injection on public pages**.

### 1.3 Experiences

| Experience               | Users                   | Notes                         |
| :----------------------- | :---------------------- | :---------------------------- |
| Super Admin Dashboard    | Bizo owner, admin staff | Platform-wide, audited        |
| Pharmacy Owner Dashboard | Pharmacy owners         | One tenant only               |
| Public Pharmacy Website  | Visitors                | Read-only published data only |

---

## 2. Roles and Permissions

| Role           | Access                                                                                     |
| :------------- | :----------------------------------------------------------------------------------------- |
| Super Admin    | Everything platform-wide; sensitive actions audit-logged                                   |
| Admin Staff    | Scoped modules (support, verification, subscription view, reports); no unrestricted access |
| Pharmacy Owner | Full management of own pharmacy only                                                       |
| Pharmacy Staff | Deferred to V1.1                                                                           |
| Public Visitor | Published website content only                                                             |

### 2.1 Tenant isolation (non-negotiable)

- Every tenant-owned row carries `pharmacy_id`; RLS enforces access server-side (§2.1).
- Owner A can never read/write Owner B data (profile, medicines, stock, uploads, reminders, activity).
- Public routes return only published, explicitly public fields; never private licence documents, private contact data, internal logs.
- Admin actions role-gated server-side and audit-logged.

---

## 3. Global UX Conventions

- **Mobile-first**, single design system (MUI 6), accessible forms (labels, error text, focus order, 44px targets).
- **States**: every list/screen defines loading (skeleton), empty (guided CTA where actionable), error (retry), permission-denied (403 explanation).
- **Timestamps**: stored UTC; rendered Asia/Kolkata (owner-configurable later).
- **Pagination**: 25 default, options 50/100 on all tables.
- **Destructive actions**: confirmation dialog; archive preferred over delete; undo toast where practical (§11).
- **DEMO data**: unmistakable `DEMO`/`SAMPLE DATA` badges; never reused as real records.
- **Status vocabulary**: plain language, no ERP/accounting terms (§11).
- **No fake metrics**: no sales/revenue/order cards (§11).
- **Audit**: sensitive actions record actor, pharmacy, action, changed fields, timestamp.

---

## 4. Experience A — Pharmacy Owner Dashboard

Base path: `/owner/*`. Guard: authenticated + `pharmacy_members` membership (UI scaffold only; real enforcement = RLS).

### 4.1 Screen inventory

| #   | Screen                  | Route                                          | Purpose                                                                                                                    |
| :-- | :---------------------- | :--------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------- |
| O1  | Dashboard Overview      | `/owner`                                       | Website status, product totals, available/out-of-stock, last update, reminder + subscription summary, recent activity (§4) |
| O2  | My Pharmacy Profile     | `/owner/profile`                               | Store name, logo, address, phone, WhatsApp, hours, map link, about, pharmacy type, public details                          |
| O3  | Licence & Pharmacist    | `/owner/licence`                               | Licence metadata, pharmacist info, private document upload, verification status                                            |
| O4  | Manage Medicines        | `/owner/medicines`                             | List, search, filter, add/edit, archive/hide, publish/unpublish                                                            |
| O5  | Medicine Form           | `/owner/medicines/new`, `/owner/medicines/:id` | Create/edit medicine (see 4.2)                                                                                             |
| O6  | Stock Management        | `/owner/stock`                                 | Bulk/manual quantity and availability updates                                                                              |
| O7  | Batch & Expiry Settings | `/owner/medicines/:id/batch`                   | Optional batch/MFG/expiry + per-field public toggles                                                                       |
| O8  | Website Builder          | `/owner/website`                               | Tabbed builder: Template & branding, Homepage, Pages, Sections & order, Catalogue display, Contact settings; embedded viewport switcher (see §4.8)                                    |
| O9  | Website Preview          | `/owner/website/preview`                       | Secure, noindex draft preview with viewport toggle (desktop 1280 / tablet 768 / mobile 375) (§4)                                                                 |
| O10 | Website & QR             | `/owner/website/qr`                            | Public URL, QR download/share, copy link — stable across design changes                                                                                                               |
| O11 | Weekly Reminder          | `/owner/reminder`                              | Enable/weekday/time/channels (see 4.5)                                                                                                                                                |
| O12 | Subscription & Plan      | `/owner/subscription`                          | Plan, status, dates, renewal, payment history                                                                                                                                         |
| O13 | Activity History         | `/owner/activity`                              | Tenant-scoped actor/action/timestamp list                                                                                                                                             |
| O14 | Support                  | `/owner/support`                               | Create ticket, view responses                                                                                                                                                         |
| O15 | Website Version History  | `/owner/website/versions`                      | Published version list (no, date, note, restored-from), snapshot summary, Restore behind typed confirmation (see §4.8, W10)                                                            |

### 4.2 Medicine form — fields and validation (O5)

| Field                | Required | Validation                                    |
| :------------------- | :------- | :-------------------------------------------- |
| Medicine name        | Yes      | ≤ 200 chars                                   |
| Brand/generic name   | No       | ≤ 200 chars                                   |
| Manufacturer         | No       | ≤ 200 chars                                   |
| Strength             | No       | ≤ 50 chars                                    |
| Dosage form          | No       | select (tablet/syrup/capsule/injection/other) |
| Category             | No       | select/create from tenant categories          |
| Description          | No       | ≤ 2000 chars                                  |
| Product image        | No       | png/jpeg/webp, ≤ 5 MB                         |
| Stock mode           | Yes      | quantity (int ≥ 0) OR available/out-of-stock  |
| Batch / MFG / Expiry | No       | expiry > mfg; MFG ≤ today; see 4.3            |
| Save action          | Yes      | `Save Draft` or `Publish`                     |

Publish eligibility: verification state and subscription state checked server-side (§4.1 step 7).

### 4.3 Batch & expiry (O7)

- Fields optional; stored as internal data by default.
- Three independent public toggles: show batch / show MFG / show expiry — **default OFF** (§15, subject to legal validation — see §9).
- Public website never renders a field whose toggle is off.

### 4.4 Stock update (O6 / O5)

1. Enter new quantity or availability → confirm.
2. System stores snapshot + immutable `stock_update_log` (prev, new, actor, timestamp) (§4.2).
3. No automatic deduction ever; no purchase/supplier flows.

### 4.5 Weekly Reminder (O11)

| Setting  | Default           | Options                   |
| :------- | :---------------- | :------------------------ |
| Enabled  | `true`            | toggle                    |
| Weekday  | Monday            | Sunday–Saturday           |
| Time     | 10:00             | 00:00–23:30, 30-min steps |
| Timezone | `Asia/Kolkata`    | fixed in V1               |
| Channels | Dashboard + Email | either/both               |

Owner changes and disables are logged. Delivery tracked per channel independently (queued/sent/delivered/failed + provider message id). Duplicate prevention: at most one reminder per `(pharmacy_id, iso_week)`.

### 4.6 Subscription (O12)

Read-only for owner in V1. Shows plan name, status (§6.1), trial start/end, days remaining, grace-period banner if applicable, admin-recorded offline payment entries (clearly labelled; no gateway checkout).

### 4.7 Empty/loading/error highlights

- **O1**: first-run guided empty state → "Add your first medicine" (§11).
- **O4**: empty → CTA to O5; search no-match → clear-filters CTA.
- **O9**: preview token invalid/expired → "Request new preview link".
- **O12**: no subscription row → contact-support state (never fake checkout).
- **O15**: no published version yet → "Publish your website first" CTA to O8.

### 4.8 Website builder — fields & validation (O8/O15)

All validation below is **server-enforced** at save and again at publish; client validation is UX only. Content fields are plain text — HTML/JS never accepted or rendered.

| Group            | Fields                                                             | Validation                                                                                                                                                                                                                 |
| :--------------- | :----------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Template         | template picker                                                    | only `platform_templates` rows with `active=true`; stored as a draft field                                                                                                                                                 |
| Branding         | logo, favicon, brand colours, fonts, header tagline, footer text   | logo png/jpeg/webp ≤5 MB; favicon png ≤512 KB; colours `#rrggbb` hex (2–4); **fonts from preset allowlist of 8** (Inter, Poppins, Roboto, Lato, Open Sans, Montserrat, Nunito, Playfair Display); tagline ≤120; footer ≤300; **compliance disclaimer always rendered, not toggleable** |
| Homepage         | banner image, headline, welcome text, featured products            | banner png/jpeg/webp ≤5 MB; headline ≤120; welcome ≤1000 plain text; **featured = manual pick, max 8** — tenant medicines with `published=true`, re-validated server-side at publish                                          |
| Pages            | 6 page keys (home, medicines, about, pharmacist, licence, contact) | title ≤100; body plain text ≤5000                                                                                                                                                                                          |
| Sections         | per-page section key + enabled + sort                              | keys only from a server allowlist per page; sort = dense integers; unknown keys rejected                                                                                                                                   |
| Catalogue display | show images / categories / availability / stock quantity           | booleans; **batch/MFG/expiry remain O7 per-medicine toggles (default OFF, L3)** — builder may force-hide site-wide, never force-show                                                                                        |
| Contact          | phone, WhatsApp, address, hours, map URL, social links             | phone/WhatsApp pattern-checked; address ≤300; hours ≤500; map must be `https` Google Maps URL; ≤5 socials from platform enum + `https` URL                                                                                   |
| Images           | all uploads                                                        | client-side resize/compress before upload (banner ≤1600 px wide webp q≈80, logo ≤512 px, favicon ≤128 px); storage MIME/size policies apply                                                                                  |
| Viewports        | preview toggle                                                     | desktop 1280 / tablet 768 / mobile 375 in O8 and O9 — preview only, never affects published output                                                                                                                          |

Draft/publish model: O8 edits write to the **draft workspace** (`website_settings.theme/brand/sections/contact_sections` + `website_pages.content`); the live public site keeps serving the last published snapshot until Publish succeeds (§7 W5). Version history (O15) lists immutable snapshots; restore is append-only (§7 W10).

---

## 5. Experience B — Super Admin Dashboard

Base path: `/admin/*`. Guard: `user_roles` = super_admin | scoped admin staff. Every mutating action server-authorized + `admin_audit_logs`.

| #   | Section                 | Route                   | Key capabilities                                                                                                        |
| :-- | :---------------------- | :---------------------- | :---------------------------------------------------------------------------------------------------------------------- |
| A1  | Overview                | `/admin`                | Real counts: pharmacies, live sites, trials, active subs, expiring ≤7d, pending verification, weekly compliance buckets |
| A2  | Pharmacy Management     | `/admin/pharmacies`     | Search/filter (name, type, location, status); list + detail (A17)                                                       |
| A3  | Website Management      | `/admin/websites`       | Live/draft/suspended; preview; publish/suspend                                                                          |
| A4  | Owner Management        | `/admin/owners`         | Accounts, access status, secure reset/disable, history                                                                  |
| A5  | Plan Management         | `/admin/plans`          | CRUD name, duration, price, currency, features, limits, trial eligibility, active                                       |
| A6  | Subscription Management | `/admin/subscriptions`  | Assign plan, activate/extend trial, renew, change, suspend/reactivate, history                                          |
| A7  | Payment Records         | `/admin/payments`       | Verified evidence only: reference, amount, status; label offline-recorded; never fabricate successes                    |
| A8  | Pharmacy Verification   | `/admin/verification`   | Queue → review licence/pharmacist metadata + private docs → approve/reject/request-changes + reason                     |
| A9  | Update Monitoring       | `/admin/monitoring`     | Fields per §7.4; filters: status, reminder disabled, delivery failed, plan, location                                    |
| A10 | Reminder Management     | `/admin/reminders`      | Preferences, upcoming jobs, per-channel delivery, failures, safe retry (logged)                                         |
| A11 | Reports                 | `/admin/reports`        | CSV export: pharmacies, subscriptions, compliance, website status, onboarding                                           |
| A12 | Notifications           | `/admin/notifications`  | Targeted announcements, delivery status                                                                                 |
| A13 | Support Tickets         | `/admin/support`        | Assign, respond, prioritize, close                                                                                      |
| A14 | Audit Logs              | `/admin/audit`          | Sensitive actions, subscription changes, verification decisions                                                         |
| A15 | Admin Settings          | `/admin/settings`       | Roles/permissions, website template CRUD, feature-permission toggles, platform defaults                               |
| A16 | Pharmacy Detail         | `/admin/pharmacies/:id` | Spec §5.2 sections: identity, website, verification, catalogue counts, activity, subscription, actions                  |

### 5.1 Verification workflow (A8)

`pending → verified | rejected | update_required` — reason required for reject/update; decision + reviewer + timestamp audit-logged; owner notified (Dashboard + Email) per §8.

### 5.2 Table behavior

Server-side search/filter/sort, pagination (25/50/100), explicit empty states, destructive actions behind typed-confirmation dialogs (e.g. suspend), all metrics from real queries (§Phase 8).

---

## 6. Experience C — Public Pharmacy Website

Base path: `/med/{slug}` (stable path-based slug, immutable after first publish — §15; root `/` redirects to `/med`).

| Page              | Content slots                                                                                 |
| :---------------- | :-------------------------------------------------------------------------------------------- |
| Home              | Logo, hero/banner, intro, address, hours, contact shortcuts, featured medicines, last-updated |
| Medicines         | Search, category filter, published cards, availability, disclaimer, last-updated              |
| About Us          | Description, services, photos                                                                 |
| Pharmacist        | Name, qualification/registration, photo — only if verified + legally appropriate (§9)         |
| Licence & Details | Approved public licence fields + disclosures; **never** uploaded documents                    |
| Contact Us        | Address, phone, WhatsApp link, hours, map link, directions                                    |
| Global (site-wide) | Template, brand colours/fonts, favicon, header/footer, section order, featured products — rendered from the **live published version snapshot** only |

### 6.1 Public field allowlist

Only fields with `published=true` and public visibility render (§3.2 table): name (always), brand/generic, manufacturer, strength/form, category, image, description, availability — each configurable; batch/MFG/expiry only when per-field toggle ON (default OFF).

### 6.2 Rules

- Draft/hidden/archived/unpublished products excluded from public APIs.
- Availability labelled indicative & owner-maintained; disclaimer shown (§3.1).
- No government-approval/certification claims without evidence; no prescription/diagnosis implication.
- Preview: tokenized, authenticated-or-signed link, `X-Robots-Tag: noindex`, never sitemap-listed.
- Pharmacy A slug/content must never resolve pharmacy B data (cross-tenant test, §Phase 7).
- Public pages render **only the live published version** (`website_versions` snapshot); draft edits are never publicly visible; published versions are immutable.
- Fonts/sections/URLs/social platforms come only from server allowlists; plain-text content — no arbitrary HTML/JS/CSS ever accepted or rendered.

---

## 7. Workflows

### W1 — Registration / Onboarding

1. Sign up (email + password) → email verify.
2. Create pharmacy: store name → slug suggestion (editable, uniqueness-checked) → type → address → contact.
3. Trial starts automatically: 14 days (`trial_start_at`, `trial_end_at`) + welcome notification (Dashboard + Email).
4. RLS membership row created (`pharmacy_members`, role=owner).
5. Redirect O1 with guided checklist: profile → licence → first medicine → publish.

### W2 — Verification (see §5.1)

Owner submits licence metadata + pharmacist info + private docs → status `pending` → admin decision → owner notified → status surfaced on O3 and dashboard banner.

### W3 — Medicine create/edit

Spec §4.1 steps 1–9: form (§4.2) → optional image → stock mode → optional batch/toggles → Save Draft | Publish → server validation → public cache refresh on publish → activity log entry (actor, action, changed fields, ts).

### W4 — Stock update

Spec §4.2 steps 10–14: quantity/availability → confirm → snapshot + immutable log → public site reflects per publication settings.

### W5 — Draft → Preview → Publish (website)

1. O8 edits save to the **draft workspace** (`website_settings.theme/brand/sections/contact_sections` + `website_pages.content`) — the live public site keeps serving the last published snapshot, unchanged.
2. O9 preview via short-lived signed token (noindex), viewport toggle — always renders the **draft**.
3. Publish → server re-validates every draft field (§4.8 allowlists/lengths/patterns/featured ids) → snapshot into `website_versions` (`version_no+1`, immutable, prune beyond 50 per tenant, never the live one) → re-point `website_settings.live_version_id` → `website_publications` row (published_at, actor) + slug lock → public site serves the new snapshot.
4. Notification "Website published" (§8). Validation failure → inline field errors, nothing published, live site untouched.

### W6 — Subscription lifecycle

```
signup → Trial (14d) → Active → Expiring Soon (≤7d) → [renew: Active]
                                   ↓ grace (7d): dashboard full, public site LIVE
                                 Expired → (grace end) → access restricted, site suspended
Admin: Suspended / Cancelled / Payment Pending (admin-recorded offline evidence)
```

- Statuses per §6.1; timestamps server-computed.
- Immutable `subscription_events` for activate/extend/change/suspend/renew.
- Notifications at −7d, −3d, on expiry, during grace, after renewal (§6.3).
- **Never** activate paid plan from client-only success (§6.2). No live gateway in V1.

### W7 — Weekly reminder lifecycle

1. Preference row (§4.5 defaults for new owners).
2. Scheduler computes next fire in `Asia/Kolkata` from stored weekday/time.
3. At fire: create job for `(pharmacy_id, iso_week)` — unique constraint prevents duplicates.
4. Per-channel delivery rows: dashboard notification + Resend email, independent states.
5. Failure → retry policy → admin alert (§8); manual retries logged.

### W8 — Compliance evaluation

- **Qualifying updates** (configurable list): medicine create/edit, publish-state change, stock quantity/availability change, designated public profile info change.
- **Not qualifying**: login, page view, dashboard open, unrelated preference change.
- Cycle = owner's weekly window anchored to reminder day/time.
- Status: `updated` (≥1 qualifying event) | `pending` (due reached, none) | `overdue` (due + 3d, none) | `no_activity` (never any).

### W9 — Notification matrix (§8 × Resend)

| Trigger                                             | Audience        | Channels          |
| :-------------------------------------------------- | :-------------- | :---------------- |
| Welcome / trial started / trial ending              | Owner           | Dashboard + Email |
| Subscription activated / renewed / expired / grace  | Owner           | Dashboard + Email |
| Weekly due / overdue                                | Owner           | Dashboard + Email |
| Verification pending-decision / rejected / approved | Owner           | Dashboard + Email |
| Website published / suspended                       | Owner           | Dashboard + Email |
| Platform announcement                               | Selected owners | Admin-selected    |
| Reminder delivery failure                           | Admin           | Admin alert       |

Templates: English + Hindi; language preference configurable. Email provider: **Resend** (secrets server-side only).

### W10 — Website version restore

1. O15 lists this tenant's published versions (`version_no`, published_at, note, restored_from) — newest first, RLS-scoped.
2. Owner selects a version → snapshot summary (template, page titles, section order) → **typed confirmation** ("restore").
3. Server `restore_website_version` RPC (definer, service-side): validates the version belongs to the tenant → appends a **new** version row (`restored_from` = source, note "Restored v{n}") → re-points `live_version_id` → public site immediately serves the restored snapshot. History is append-only; the source version is never mutated or deleted.
4. Activity log entry + notification "Website restored to version {n}" (§8). Admin sees it in A14 audit.

---

## 8. RLS / Authorization Requirements per Entity (input to Phase 4)

| Table group                                         | Owner (own pharmacy)                    | Admin                  | Public                               |
| :-------------------------------------------------- | :-------------------------------------- | :--------------------- | :----------------------------------- |
| pharmacies, pharmacy_members                        | read own; update via profile rules      | R/W                    | slug + published fields only         |
| pharmacy_profiles, pharmacists                      | R/W                                     | R/W                    | published fields only                |
| pharmacy_licenses, pharmacy_documents               | R/W (metadata); docs: owner upload/read | R (verification scope) | **none**                             |
| website_settings/pages/publications                 | R/W (draft workspace)                    | R/W + suspend/publish  | **live version snapshot only**       |
| website_versions                                     | R (own, append-only via RPC)             | R/W                    | **none** (exposed only via live views) |
| platform_templates                                   | R (active only)                          | R/W                    | active name/preview/config           |
| platform_features                                    | R (authenticated, gates builder UI)      | R/W                    | none                                 |
| medicines, medicine_categories, medicine_images     | R/W                                     | R                      | `published=true` + public flags only |
| stock_records, medicine_batches                     | R/W                                     | R                      | availability only (per settings)     |
| stock_update_logs, activity_logs                    | R (own)                                 | R                      | **none**                             |
| plans, plan_features                                | none                                    | R/W                    | none                                 |
| subscriptions, subscription_events, payment_records | R (own)                                 | R/W                    | none                                 |
| reminder_preferences/jobs/delivery_logs             | R/W prefs; R logs (own)                 | R/W                    | none                                 |
| notifications                                       | R (own)                                 | R/W                    | none                                 |
| support_tickets                                     | R/W own                                 | R/W                    | none                                 |
| admin_roles/permissions, admin_audit_logs           | none                                    | scoped R/W             | none                                 |

Every tenant table: `pharmacy_id uuid not null`, FK, index, RLS enabled with owner/admin policies tested by automated cross-tenant denial tests.

---

## 9. Unresolved Legal / Business Decisions

| #   | Decision                                                     | Impact                     | Status                                                                                               |
| :-- | :----------------------------------------------------------- | :------------------------- | :--------------------------------------------------------------------------------------------------- |
| L1  | State-specific mandatory website disclosures (UP initial)    | Public Licence page fields | **Must verify against signed applicable order / competent Drug Inspector before labeling mandatory** |
| L2  | Public display of pharmacist name/qualification/registration | Pharmacist page            | Pending legal review                                                                                 |
| L3  | Public batch/MFG/expiry display legality per field           | O7 toggles (default OFF)   | Pending legal review                                                                                 |
| L4  | Hospital pharmacy extra fields                               | Schema flags               | Pending legal review; off until confirmed                                                            |
| B1  | Plan prices                                                  | A5, O12                    | Pending — admin-configurable, Phase 9                                                                |
| B2  | Trial-abuse prevention policy (per-email? per-domain?)       | W1                         | Pending owner decision                                                                               |
| B3  | WhatsApp as notification channel                             | W9                         | Not in V1 default; later opt-in                                                                      |
| B4  | Payment gateway provider + timeline                          | W6                         | **Approved 29 Dec 2026: Razorpay test-mode (server-verified), Phase 9 queued**; offline evidence only until then       |
| B5  | Grace-period renewal reminder copy/timing                    | W6                         | Draft in §6.3; confirm                                                                               |

---

## 10. Traceability to Spec

| PRD section      | Spec sections                       |
| :--------------- | :---------------------------------- |
| §2 Roles         | §2, §2.1                            |
| §4 Owner screens | §4, §4.1, §4.2                      |
| §5 Admin screens | §5.1, §5.2                          |
| §6 Public site   | §3, §3.1, §3.2                      |
| §7 W1–W9         | §6, §6.1–6.3, §7, §7.1–7.4, §8, §15 |
| §4.8 / §7 W5–W10 | Owner-extended builder spec (29 Dec 2026)      |
| §8 RLS           | §9.2, §9.3, §10                     |
| §3 conventions   | §11, §12                            |

## 11. Gate G0 Checklist

- [x] Scope + exclusions documented (§1)
- [x] Roles and tenant rules defined (§2)
- [x] All owner/admin/public screens specified with fields, validation, states (§4–§6)
- [x] Onboarding, verification, catalogue, stock, batch, preview/publish, subscription, reminders, compliance, notifications covered (§7)
- [x] Weekly reminder default confirmed (Mon 10:00 IST, Dashboard + Email) (§4.5)
- [x] Unresolved legal/business decisions explicitly listed (§9)
- [x] Self-service builder screens, field validation, draft/publish + restore flows specified (§4.8, §7 W5/W10)
- [x] Website builder data design documented (§12)
- [x] No code, no migrations, no deployment

---

## 12. Website Builder — Data Design (owner-extended spec, 29 Dec 2026)

Design input for Phase 7 (builder folded into Phase 7). **Implemented** in migration `20261229000010_website_builder.sql` + pgTAP suite `supabase/tests/website_builder_test.sql` (Phase 7, 29 Dec 2026).

### 12.1 Schema changes

| Object | Change | Purpose |
| :-- | :-- | :-- |
| `platform_templates` | **NEW** — `key` unique (slug format), `name` ≤100, `description` ≤500, `preview_path` (storage), `config jsonb` (default palette/fonts/section preset, schema-validated), `active` bool, `sort_order` int, timestamps | Admin-managed template library; owners pick only `active` rows; public site may render name/preview/config of active templates |
| `platform_features` | **NEW** — `key` pk (e.g. `website.version_history`), `enabled` bool, `description`, `updated_by`, `updated_at` | Super Admin feature permissions; builder reads to gate UI; server must also enforce at RPC level |
| `website_versions` | **NEW** — `pharmacy_id` FK, `version_no` int (unique per tenant), `snapshot jsonb` = `{template_key, theme, brand, display, sections, contact_sections, pages}`, `note` ≤500, `restored_from` uuid self-FK, `published_by`, `published_at`, `created_at`; **immutable** (no-update trigger, same pattern as `website_publications`); insert **only** via definer RPC | Version history (#10): immutable snapshots; restore appends a new row (`restored_from` set); prune to last **50** per tenant, never the live one |
| `website_settings` | **ADD** `template_key`, `live_version_id → website_versions`, `brand jsonb` (logo/favicon/tagline/footer), `display jsonb` (catalogue toggles + `featured_medicine_ids`), **ADD** `sections jsonb` (page → `[{key, enabled, sort}]`, allowlist-validated). Existing `theme` / `contact_sections` + `website_pages.content` become the **draft workspace** (no physical rename) | Draft/live split (#9): draft writes never touch the live snapshot; `live_version_id` is the single source the public views read |
| `website_assets.kind` | **EXTEND** check → `('logo','banner','gallery','favicon','other')` | Favicon storage |
| Public views (`public_website_pages`, new `public_website_settings`) | **REDEFINE** to read the `live_version_id` snapshot when `status='published'` (and `published_at <= now()`), never the draft tables | Draft isolation is enforced at the read path, not just the UI |
| Storage (`pharmacy-assets`) | Favicon folder under existing `{pharmacy_id}/...` policies; no new bucket | Reuse existing folder-scoped policies |

### 12.2 RPCs

| RPC | Type | Behaviour |
| :-- | :-- | :-- |
| `save_website_draft(p_pharmacy_id, p_theme, p_brand, p_display, p_sections, p_contact_sections, p_template_key, p_pages)` | definer, **NEW** | Owner-only draft write (settings + 6 page rows) → run `validate_website_draft()` → abort + roll back on any violation (`website draft invalid: [...]` field/message list). Never touches `live_version_id` or the live site |
| `publish_website()` | definer, redefined | Validate draft (§4.8 lengths/hex/URL/font/section allowlists/featured ids ≤8 published tenant medicines) → insert `website_versions` snapshot (`version_no+1`) → prune >50 (never live) → set `live_version_id` → existing `website_publications` row + slug lock → activity + notification. Any validation failure aborts atomically — live site untouched |
| `restore_website_version(p_version_id)` | definer, **NEW** | Feature-flag check (`website.version_history`) → tenant ownership check → append new version (`restored_from` = source, note "Restored v{n}") → re-point `live_version_id` → set `status='published'` + publication row + activity + notification. Append-only; source never mutated/deleted |

### 12.3 Safety invariants (no arbitrary HTML/JS/CSS)

- Every jsonb field has explicit server-side schema checks inside `publish_website` (and on draft save): text length caps, `#rrggbb` hex, `https` URL patterns, font keys from the 8-font preset allowlist, section keys from per-page allowlists, social platforms from a fixed enum.
- Content fields render as **plain text** — no HTML renderer anywhere in the public path.
- Images: client-side resize/compress before upload (banner ≤1600 px webp q≈80, logo ≤512 px, favicon ≤128 px) + existing storage MIME/size policies.
- Preview remains tokenized + `noindex`; public reads only the live snapshot; cross-tenant version/template access denied by RLS + RPC checks (§8).
- Feature flags are enforced server-side (RPC), not only hidden in the UI.
