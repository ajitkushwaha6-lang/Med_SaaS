# Bizo Pharma V1 — Product Requirements Document

> Spec baseline: `MASTER_PROJECT_PLAN.md` v1.0 (29 Dec 2026). Section citations like _(§4.1)_ refer to that document.
> Status: Phase 1 deliverable for gate **G0**. No code.

---

## 1. Overview and Scope

Bizo Pharma is a multi-tenant SaaS giving each pharmacy (a) a public six-page website and (b) an owner dashboard for profile, medicine catalogue and manual stock. Bizo's central team operates a separate Super Admin dashboard.

### 1.1 In scope (V1)

- Public website: Home, Medicines, About Us, Pharmacist, Licence & Details, Contact Us; stable slug URL + QR.
- Owner dashboard: profile, licence/pharmacist metadata + private documents, medicine CRUD, manual stock, optional batch/MFG/expiry, website customization, preview/publish, QR, weekly reminder prefs, subscription view, activity, support.
- Super Admin: pharmacies, owners, websites, verification, plans, subscriptions, payment records (evidence only), update monitoring, reminders, reports, notifications, support, audit, settings.
- Configurable plans: trial (7 days), 6-month, yearly, custom. Admin-configured prices.
- Weekly reminder: default enabled, Monday 10:00 Asia/Kolkata, Dashboard + Email; owner-editable; per-channel delivery logs; duplicate prevention.
- Weekly update compliance monitoring: Updated / Pending / Overdue (+3 days) / No Activity.

### 1.2 Out of scope (V1) — locked

Online ordering/cart/checkout/payment · POS/billing/customer invoices · supplier management/purchase invoices/reconciliation/returns · automatic stock deduction · full ERP/accounting/GST · AI forecasting · native apps.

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
| O8  | Website Customization   | `/owner/website`                               | Logo, banner, photos, page content, theme, contact sections                                                                |
| O9  | Website Preview         | `/owner/website/preview`                       | Secure, noindex draft preview (§4)                                                                                         |
| O10 | Website & QR            | `/owner/website/qr`                            | Public URL, QR download/share, copy link                                                                                   |
| O11 | Weekly Reminder         | `/owner/reminder`                              | Enable/weekday/time/channels (see 4.5)                                                                                     |
| O12 | Subscription & Plan     | `/owner/subscription`                          | Plan, status, dates, renewal, payment history                                                                              |
| O13 | Activity History        | `/owner/activity`                              | Tenant-scoped actor/action/timestamp list                                                                                  |
| O14 | Support                 | `/owner/support`                               | Create ticket, view responses                                                                                              |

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
| A15 | Admin Settings          | `/admin/settings`       | Roles/permissions, templates, platform defaults                                                                         |
| A16 | Pharmacy Detail         | `/admin/pharmacies/:id` | Spec §5.2 sections: identity, website, verification, catalogue counts, activity, subscription, actions                  |

### 5.1 Verification workflow (A8)

`pending → verified | rejected | update_required` — reason required for reject/update; decision + reviewer + timestamp audit-logged; owner notified (Dashboard + Email) per §8.

### 5.2 Table behavior

Server-side search/filter/sort, pagination (25/50/100), explicit empty states, destructive actions behind typed-confirmation dialogs (e.g. suspend), all metrics from real queries (§Phase 8).

---

## 6. Experience C — Public Pharmacy Website

Base path: `/:slug/*` (stable path-based slug, immutable after first publish — §15).

| Page              | Content slots                                                                                 |
| :---------------- | :-------------------------------------------------------------------------------------------- |
| Home              | Logo, hero/banner, intro, address, hours, contact shortcuts, featured medicines, last-updated |
| Medicines         | Search, category filter, published cards, availability, disclaimer, last-updated              |
| About Us          | Description, services, photos                                                                 |
| Pharmacist        | Name, qualification/registration, photo — only if verified + legally appropriate (§9)         |
| Licence & Details | Approved public licence fields + disclosures; **never** uploaded documents                    |
| Contact Us        | Address, phone, WhatsApp link, hours, map link, directions                                    |

### 6.1 Public field allowlist

Only fields with `published=true` and public visibility render (§3.2 table): name (always), brand/generic, manufacturer, strength/form, category, image, description, availability — each configurable; batch/MFG/expiry only when per-field toggle ON (default OFF).

### 6.2 Rules

- Draft/hidden/archived/unpublished products excluded from public APIs.
- Availability labelled indicative & owner-maintained; disclaimer shown (§3.1).
- No government-approval/certification claims without evidence; no prescription/diagnosis implication.
- Preview: tokenized, authenticated-or-signed link, `X-Robots-Tag: noindex`, never sitemap-listed.
- Pharmacy A slug/content must never resolve pharmacy B data (cross-tenant test, §Phase 7).

---

## 7. Workflows

### W1 — Registration / Onboarding

1. Sign up (email + password) → email verify.
2. Create pharmacy: store name → slug suggestion (editable, uniqueness-checked) → type → address → contact.
3. Trial starts automatically: 7 days (`trial_start_at`, `trial_end_at`) + welcome notification (Dashboard + Email).
4. RLS membership row created (`pharmacy_members`, role=owner).
5. Redirect O1 with guided checklist: profile → licence → first medicine → publish.

### W2 — Verification (see §5.1)

Owner submits licence metadata + pharmacist info + private docs → status `pending` → admin decision → owner notified → status surfaced on O3 and dashboard banner.

### W3 — Medicine create/edit

Spec §4.1 steps 1–9: form (§4.2) → optional image → stock mode → optional batch/toggles → Save Draft | Publish → server validation → public cache refresh on publish → activity log entry (actor, action, changed fields, ts).

### W4 — Stock update

Spec §4.2 steps 10–14: quantity/availability → confirm → snapshot + immutable log → public site reflects per publication settings.

### W5 — Preview / Publish

Draft changes saved → O9 preview via short-lived signed token (noindex) → Publish → `website_publications` row (published_at, actor) → public site updated → notification "Website published" (§8).

### W6 — Subscription lifecycle

```
signup → Trial (7d) → Active → Expiring Soon (≤7d) → [renew: Active]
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

---

## 8. RLS / Authorization Requirements per Entity (input to Phase 4)

| Table group                                         | Owner (own pharmacy)                    | Admin                  | Public                               |
| :-------------------------------------------------- | :-------------------------------------- | :--------------------- | :----------------------------------- |
| pharmacies, pharmacy_members                        | read own; update via profile rules      | R/W                    | slug + published fields only         |
| pharmacy_profiles, pharmacists                      | R/W                                     | R/W                    | published fields only                |
| pharmacy_licenses, pharmacy_documents               | R/W (metadata); docs: owner upload/read | R (verification scope) | **none**                             |
| website_settings/pages/publications                 | R/W                                     | R/W + suspend/publish  | published snapshot only              |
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
| B4  | Payment gateway provider + timeline                          | W6                         | Deferred; offline evidence only in V1                                                                |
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
| §8 RLS           | §9.2, §9.3, §10                     |
| §3 conventions   | §11, §12                            |

## 11. Gate G0 Checklist

- [x] Scope + exclusions documented (§1)
- [x] Roles and tenant rules defined (§2)
- [x] All owner/admin/public screens specified with fields, validation, states (§4–§6)
- [x] Onboarding, verification, catalogue, stock, batch, preview/publish, subscription, reminders, compliance, notifications covered (§7)
- [x] Weekly reminder default confirmed (Mon 10:00 IST, Dashboard + Email) (§4.5)
- [x] Unresolved legal/business decisions explicitly listed (§9)
- [x] No code, no migrations, no deployment
