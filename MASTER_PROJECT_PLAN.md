# BIZO PHARMA — Version 1.0 Master Product Specification, Architecture & Antigravity Build Guide

> _A lightweight, multi-tenant Pharmacy Website & Basic Stock Management SaaS_
>
> Prepared for phased implementation using Google Antigravity AI
>
> **Scope baseline:** Three separate experiences — Bizo Super Admin, Pharmacy Owner Dashboard, and Customer-facing Pharmacy Website
>
> _Confidential working document • Version 1.0 • 29 December 2026_

---

## Document Control

| Item                     | Decision                                                                                       |
| :----------------------- | :--------------------------------------------------------------------------------------------- |
| Product                  | Bizo Pharma                                                                                    |
| Version                  | 1.0 — baseline specification                                                                   |
| Date                     | 29 December 2026                                                                               |
| Product category         | Multi-tenant Pharmacy Website & Basic Stock Management SaaS                                    |
| Primary market           | India; initial pharmacy onboarding in Uttar Pradesh                                            |
| Build approach           | Google Antigravity: Plan → Design → Approve → Build → Test → Verify                            |
| Primary architecture     | One shared platform and codebase; tenant-isolated pharmacy data and individual public websites |
| Current scope exclusions | No online sale, checkout, purchase workflow, POS, billing, supplier management or full ERP     |
| Important separation     | Bizo Pharma must remain separate from existing Bizo Mobi Shop and SalonHub projects            |

### How to use this document

- Treat Sections 1–12 as the approved Version 1 product baseline.
- Use Section 13 as the phase-by-phase execution plan in Antigravity.
- Run the prompts one phase at a time. Do not ask Antigravity to build the entire product in one instruction.
- Do not deploy, run production migrations, change DNS, activate payments or alter existing Bizo projects without explicit owner approval.
- Regulatory disclosure fields must be confirmed against the applicable signed government order and/or competent Drug Inspector before being represented as mandatory.

---

## 1. Product Vision and Scope

Bizo Pharma gives each pharmacy a simple professional website and an owner dashboard to maintain pharmacy information, medicine listings and manually maintained stock/availability. Bizo's central team manages all pharmacy tenants, websites, plans, trials, subscriptions, reminders and platform reports through a separate Super Admin dashboard.

### 1.1 Three independent experiences

| Experience                 | Primary users                                  | Purpose                                                                                                                                                |
| :------------------------- | :--------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bizo Super Admin Dashboard | Bizo platform owner and authorised admin staff | Manage all pharmacies, owners, websites, plans, subscriptions, verification, reminders, reports and audit logs.                                        |
| Pharmacy Owner Dashboard   | Each pharmacy owner and permitted staff        | Manage one pharmacy's profile, medicines, manual stock, website settings, preview/publish, QR code, reminder preferences and subscription information. |
| Public Pharmacy Website    | Customers and visitors                         | View published pharmacy information and published medicine catalogue; contact the pharmacy. No online sale or checkout.                                |

### 1.2 Explicitly in scope for V1

- 10-15 page responsive public pharmacy website template: Home, Medicines, About Us, Pharmacist, Licence & Details, Contact Us.
- Unique public URL per pharmacy and QR code generation.
- Owner login and tenant-specific dashboard.
- Pharmacy profile and public content management.
- Medicine catalogue with add, edit, archive/hide, publish/unpublish and optional product images.
- Manual stock quantity and availability updates; no automatic deduction.
- Optional batch number, manufacturing date and expiry date fields with separate internal/public visibility controls, subject to legal review.
- Draft, preview and publish workflow.
- Super Admin pharmacy, website, owner, subscription, plan, reminder, notification and reporting modules.
- Trial, six-month, annual and configurable custom subscription durations.
- Weekly reminder preference: enabled, Monday, 10:00 IST, Dashboard + Email.
- Activity logs and weekly update compliance monitoring.

### 1.3 Explicitly out of scope for V1

- Online medicine ordering, cart, checkout, payment collection or delivery.
- POS, billing, invoices to customers or sales transaction processing.
- Supplier management, purchase invoice processing, purchase reconciliation and supplier returns.
- Automatic stock deduction from sales or purchase intake.
- Full pharmacy ERP, accounting or GST accounting.
- AI purchase forecasting and automated supplier integrations.
- Native Android/iOS apps (responsive web/PWA may be considered separately).

---

## 2. Roles, Permissions and Tenant Rules

| Role                                  | Access                                                                                                                                                                                    |
| :------------------------------------ | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Super Admin                           | Platform-wide access to pharmacy records, plan configuration, subscription administration, verification, reports, notifications and audit views. Sensitive actions require audit logging. |
| Admin Staff                           | Permission-limited access such as support, verification, subscription view or report access. No unrestricted super-admin privileges.                                                      |
| Pharmacy Owner                        | Full management of their own pharmacy profile, catalogue, stock, website, reminders and subscription view. Cannot access other pharmacies.                                                |
| Pharmacy Staff (future/optional V1.1) | Only the specific modules and actions assigned by the owner.                                                                                                                              |
| Public Visitor                        | Read-only access to published public website content only.                                                                                                                                |

### 2.1 Non-negotiable tenant isolation

- Every pharmacy-owned record must carry a `pharmacy_id`/`tenant_id`.
- Supabase Row Level Security (RLS) must enforce tenant access on the server/database, not only in the UI.
- Owner A must never read or modify Owner B's profile, medicines, stock, uploads, reminders or activity.
- Public routes must expose only approved published fields; never expose private licence documents, private contact data or internal audit details.
- Admin access must be role-based and audited. Support impersonation, if ever added, must be time-limited, consent-controlled and fully logged.

---

## 3. Public Pharmacy Website Specification

| Page              | Required content and behaviour                                                                                                                        |
| :---------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Home              | Pharmacy name/logo, hero/banner, short introduction, address, opening hours, contact shortcuts, selected featured medicines and last-updated context. |
| Medicines         | Search, categories, published product cards, availability status and optional public fields. No cart, price checkout or order flow.                   |
| About Us          | Store description, services and pharmacy photos.                                                                                                      |
| Pharmacist        | Public pharmacist name, qualification/registration details and photo only where verified and legally appropriate.                                     |
| Licence & Details | Approved public licence information and required disclosures. Do not expose uploaded private documents.                                               |
| Contact Us        | Address, phone, WhatsApp link, opening hours, map link and directions.                                                                                |

### 3.1 Public catalogue behaviour

- Only products with `published=true` and a public visibility state may appear.
- Hidden, archived, draft or unpublished products must not be returned by public APIs.
- Out-of-stock status may be shown; public availability must be labelled as indicative and owner-maintained.
- Show a last-updated timestamp and an availability disclaimer.
- Do not claim government approval, certification or regulatory compliance without evidence.
- Medicine information must not imply that the website is a prescription, diagnosis or treatment service.

### 3.2 Public medicine fields

| Field                    | Required?           | Public display                                                     |
| :----------------------- | :------------------ | :----------------------------------------------------------------- |
| Medicine name            | Yes                 | Yes                                                                |
| Brand/generic name       | Recommended         | Configurable                                                       |
| Manufacturer             | Recommended         | Configurable; verify legal requirements                            |
| Strength and dosage form | Recommended         | Yes where supplied                                                 |
| Category                 | Recommended         | Yes                                                                |
| Product image            | Optional            | Yes if uploaded and permitted                                      |
| Description              | Optional            | Yes                                                                |
| Stock status/quantity    | Owner setting       | Configurable                                                       |
| Batch number             | Optional data field | Off by default; only show if owner enables and legally appropriate |
| MFG date                 | Optional data field | Off by default; only show if legally appropriate                   |
| Expiry date              | Optional data field | Off by default; only show if legally appropriate                   |

---

## 4. Pharmacy Owner Dashboard Specification

| Menu                    | Owner capabilities                                                                                                 | Key controls                                                       |
| :---------------------- | :----------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------- |
| Dashboard Overview      | See website status, product totals, available/out-of-stock counts, last update, reminder and subscription summary. | Cards, recent activity, action shortcuts.                          |
| My Pharmacy Profile     | Edit store name, logo, address, phone, WhatsApp, hours, map, about, pharmacy type and permitted public details.    | Save draft; submit verification changes.                           |
| Licence & Pharmacist    | Enter licence metadata and pharmacist information; upload supporting documents privately where needed.             | Pending/verified/rejected/update required states; private storage. |
| Manage Medicines        | Add, edit, search, categorise, archive, hide, publish/unpublish medicines.                                         | Draft/published status; validation; image upload.                  |
| Stock Management        | Manually update quantity or available/out-of-stock status.                                                         | No sale deduction, purchase entry or invoice workflow.             |
| Batch & Expiry Settings | Optionally enter batch number, MFG date and expiry date; manage public visibility separately.                      | Keep internal data distinct from public display settings.          |
| Website Builder      | Self-service builder: template & branding (logo, favicon, colours, preset fonts, header/footer), homepage & six-page editors, section visibility/order, catalogue display settings, contact settings; draft workspace, publish, version history/restore. | Draft edits never change the live site until Publish; no arbitrary HTML/JS/CSS; server-validated allowlists (PRD §4.8).      |
| Website Preview      | View the customer-facing website as draft before publishing, with desktop/tablet/mobile viewport toggle.                                       | Preview token must be secure and not indexable.                    |
| Website & QR            | View public URL, download/share QR and copy website link.                                                          | QR points only to the pharmacy's stable public URL.                |
| Weekly Reminder         | Enable/disable reminder; select weekday, time and notification channel.                                            | Default Monday, 10:00 IST, Dashboard + Email.                      |
| Subscription & Plan     | View current plan, status, start/end date, renewal details and payment history.                                    | Payment action only when gateway flow is enabled.                  |
| Activity History        | See who changed product/stock/profile, what changed and when.                                                      | Owner-visible relevant activity only.                              |
| Support                 | Create support requests and view responses.                                                                        | Ticket status and history.                                         |

### 4.1 Medicine create/edit workflow

1. Owner opens Manage Medicines and selects Add Medicine.
2. Owner enters required product information and optional details.
3. Owner may add an image and category.
4. Owner enters manual stock quantity or chooses Available/Out of Stock.
5. Owner optionally enters batch/MFG/expiry fields.
6. Owner chooses which optional fields may be shown publicly, subject to regulatory rules.
7. Owner saves as Draft or publishes immediately if permitted.
8. Published changes appear on the public website after server-side validation/cache refresh.
9. System records actor, pharmacy, action, timestamp and relevant changed fields.

### 4.2 Stock update workflow

10. Open Stock Management or a medicine detail page.
11. Enter the new quantity or select availability status.
12. Confirm the update.
13. System stores the current stock value and an immutable stock-update event (previous value, new value, actor, timestamp).
14. Public website reflects the new published availability according to the pharmacy's publication settings.

---

## 5. Bizo Super Admin Dashboard Specification

### 5.1 Main navigation

| Admin section           | Capabilities                                                                                                                              |
| :---------------------- | :---------------------------------------------------------------------------------------------------------------------------------------- |
| Overview                | Total pharmacies, live websites, trials, active subscriptions, expiries, pending verification and weekly update status.                   |
| Pharmacy Management     | Search/filter all pharmacies; view profile, owner, pharmacy type, location, registration date and status.                                 |
| Website Management      | View live/draft/suspended/unpublished websites; preview public website; publish/suspend according to permission and policy.               |
| Owner Management        | View owner accounts, login/access status, reset/disable access through secure workflows and review account history.                       |
| Plan Management         | Create/edit plan name, duration, price, currency, feature entitlements, product limits, trial eligibility and active/inactive state.      |
| Subscription Management | Assign plan, activate/extend trial, view start/end dates, renew, change plan, suspend/reactivate and view history.                        |
| Payment Records         | View verified gateway events, payment references, amount, status, refunds/adjustments if supported; do not fabricate successful payments. |
| Pharmacy Verification   | Review licence/pharmacist metadata and private supporting documents; approve/reject/request changes with reason.                          |
| Update Monitoring       | View last product/stock/profile update, weekly due date, compliance status and update event details.                                      |
| Reminder Management     | View reminder preferences, upcoming jobs, delivery status, failures and retry controls.                                                   |
| Reports & Analytics     | Export pharmacy, subscription, update compliance, website status and onboarding reports.                                                  |
| Notifications           | Send targeted announcements and operational notifications; review delivery status.                                                        |
| Support Tickets         | Assign, respond, prioritise and close support tickets.                                                                                    |
| Audit Logs              | Review sensitive admin actions, subscription changes, verification decisions and support actions.                                         |
| Admin Settings          | Admin roles, permissions, notification templates, platform defaults and system configuration.                                             |

### 5.2 Pharmacy detail page

- Identity: pharmacy ID, store name, pharmacy type, address, owner and contact.
- Website: URL, publication status, last published timestamp, preview link and QR.
- Verification: licence/pharmacist review status and action history.
- Catalogue: total, published, hidden, archived and out-of-stock product counts.
- Activity: last product update, last stock update, last profile update and weekly compliance.
- Subscription: current plan, status, trial dates, paid validity, renewal date and payment history.
- Admin actions: edit permitted metadata, request correction, suspend/reactivate, assign plan and open support ticket; all sensitive actions audited.

---

## 6. Subscription and Trial Management

Subscription architecture is part of V1, while the live payment gateway may be enabled in a later approved phase. Plan definitions must be configurable rather than hard-coded.

| Plan type  | Proposed behaviour                                                                                                    |
| :--------- | :-------------------------------------------------------------------------------------------------------------------- |
| Free Trial | Configurable number of days; store trial start/end; show remaining days; prevent repeated trial abuse through policy. |
| 6 Months   | Six-month validity from verified activation date, with explicit start and end timestamps.                             |
| Yearly     | Twelve-month validity from verified activation date.                                                                  |
| Custom     | Admin-configurable duration, price and feature limits.                                                                |

### 6.1 Subscription statuses

| Status          | Meaning                                                    |
| :-------------- | :--------------------------------------------------------- |
| Trial           | Trial period currently running.                            |
| Active          | Paid or authorised subscription is currently valid.        |
| Expiring Soon   | Subscription is within configured renewal reminder window. |
| Payment Pending | Payment initiated or awaiting verified confirmation.       |
| Expired         | Validity has ended.                                        |
| Cancelled       | Subscription cancelled under policy.                       |
| Suspended       | Access restricted by authorised admin action.              |

### 6.2 Subscription data and controls

- Store `plan_id`, `pharmacy_id`, `status`, `start_at`, `end_at`, `trial_start_at`, `trial_end_at`, `renewal_at` and created/updated timestamps.
- Store payment reference, provider, amount, currency, verified status and provider event ID where gateway is used.
- Maintain immutable subscription event history for activation, renewal, extension, plan change, cancellation and suspension.
- Define grace-period behaviour explicitly. During grace period, decide which owner functions remain available and whether public site stays live.
- Never activate a paid subscription from an unverified client-side success screen. Verify server-side gateway signature/webhook or authorised offline payment evidence.
- Use idempotency for payment webhooks and subscription activation to prevent duplicate extension.

### 6.3 Suggested expiry notifications

| Timing                 | Notification                            |
| :--------------------- | :-------------------------------------- |
| 7 days before expiry   | Renewal reminder                        |
| 3 days before expiry   | Upcoming expiry reminder                |
| On expiry              | Plan expired; explain available actions |
| During grace period    | Grace period ending reminder            |
| After verified renewal | Plan renewed confirmation               |

---

## 7. Weekly Reminder and Update Compliance

### 7.1 Confirmed default owner reminder configuration

| Setting       | Confirmed value          |
| :------------ | :----------------------- |
| Enabled       | `true`                   |
| Preferred day | Monday                   |
| Time          | 10:00 AM                 |
| Timezone      | `Asia/Kolkata` (IST)     |
| Channel       | Both — Dashboard + Email |
| Frequency     | Weekly                   |

This is the default proposed configuration for new owners. Each owner may change or disable their own reminder. The platform must store the selected weekday, local time, IANA timezone, enabled flag and channel preferences.

### 7.2 Reminder lifecycle

15. Owner preference is saved in `reminder_preferences`.
16. Scheduler calculates the next due time using the stored timezone and weekday.
17. At due time, create a reminder job and send an in-app notification plus email when both channels are enabled.
18. Store each channel's queued/sent/delivered/failed state and provider message reference where available.
19. Do not create duplicate reminders for the same pharmacy and weekly cycle.
20. Owner updates one or more qualifying products/stock records; activity event is stored.
21. Compliance report evaluates the pharmacy against its configured weekly cycle and due/grace rules.
22. Admin can review failures and retry where safe; manual retries must also be logged.

### 7.3 What counts as a qualifying update?

A meaningful change to a product listing, product publication state, stock quantity/availability, or designated pharmacy public information can count. Login, page view, opening the dashboard or changing an unrelated preference must not count. The precise qualifying event list should be configurable and documented.

| Compliance status | Definition                                                                                          |
| :---------------- | :-------------------------------------------------------------------------------------------------- |
| Updated           | At least one qualifying event occurred in the current weekly cycle.                                 |
| Pending           | The reminder/due date has arrived but no qualifying update is recorded yet.                         |
| Overdue           | The configured deadline plus grace interval has passed without a qualifying update.                 |
| No Activity       | No qualifying update has ever been recorded or the pharmacy has not yet completed its first update. |

### 7.4 Update monitoring report fields

- Pharmacy ID/name, owner, pharmacy type and website URL.
- Preferred reminder day/time and enabled channels.
- Last product update, last stock update, last profile update and last publish.
- Current weekly cycle start/end, reminder sent status and delivery failures.
- Compliance status, days overdue and qualifying event count.
- Filters: updated, pending, overdue, no activity, reminder disabled, delivery failed, plan and location.

---

## 8. Notifications

| Trigger                                     | Audience         | Channel                                         |
| :------------------------------------------ | :--------------- | :---------------------------------------------- |
| Welcome / account created                   | Owner            | Dashboard + Email                               |
| Trial started / trial ending                | Owner            | Dashboard + Email                               |
| Subscription activated / renewed / expired  | Owner            | Dashboard + Email                               |
| Weekly update due                           | Owner            | Dashboard + Email (confirmed default)           |
| Weekly update overdue                       | Owner            | Dashboard + Email, according to reminder policy |
| Verification required / rejected / approved | Owner            | Dashboard + Email                               |
| Website published / suspended               | Owner            | Dashboard + Email                               |
| Platform announcement                       | Selected owners  | Admin-selected channels                         |
| Reminder delivery failure                   | Admin/operations | Admin dashboard alert                           |

Email and WhatsApp providers must be selected and connected explicitly. WhatsApp is not part of the confirmed default reminder channel. Notification templates should support Hindi and English, with language preference configurable.

---

## 9. Data Model and Architecture

### 9.1 Recommended technical baseline

| Layer         | Recommendation                                                                                                       |
| :------------ | :------------------------------------------------------------------------------------------------------------------- |
| Frontend      | React + TypeScript + Vite; responsive, mobile-first UI.                                                              |
| UI system     | MUI 6 (consistent with existing preference) or a single approved design system; avoid mixing systems without reason. |
| Backend       | Supabase Auth, PostgreSQL, Storage and Edge Functions where appropriate.                                             |
| Hosting       | Vercel for frontend; Supabase managed backend.                                                                       |
| DNS           | Hostinger-managed domain/DNS, configured only after environment approval.                                            |
| Scheduling    | Reliable scheduled backend job/cron for weekly reminders and subscription notices; use idempotent job processing.    |
| Email         | Approved transactional email provider; provider credentials stored as secrets.                                       |
| QR            | Server/client QR generation for stable public pharmacy URL.                                                          |
| Observability | Structured logs, error tracking, job delivery logs and admin audit trail.                                            |

### 9.2 Logical tables

| Domain              | Suggested tables                                                              |
| :------------------ | :---------------------------------------------------------------------------- |
| Identity & tenancy  | `users`, `user_roles`, `pharmacies`, `pharmacy_members`                       |
| Pharmacy profile    | `pharmacy_profiles`, `pharmacy_licenses`, `pharmacists`, `pharmacy_documents` |
| Website             | `website_settings`, `website_pages`, `website_publications`, `website_assets`, `website_versions`, `platform_templates`, `platform_features` |
| Catalogue           | `medicine_categories`, `medicines`, `medicine_images`                         |
| Stock/batch         | `stock_records`, `medicine_batches`, `stock_update_logs`                      |
| Plans/subscriptions | `plans`, `plan_features`, `subscriptions`, `subscription_events`              |
| Payments            | `payment_transactions`, `payment_records`, `payment_webhook_events`           |
| Reminders           | `reminder_preferences`, `reminder_jobs`, `reminder_delivery_logs`             |
| Activity/compliance | `activity_logs`, `website_update_events`, `weekly_compliance_snapshots`       |
| Notifications       | `notifications`, `notification_templates`, `notification_preferences`         |
| Support/admin       | `support_tickets`, `admin_roles`, `admin_permissions`, `admin_audit_logs`     |

### 9.3 Important data design notes

- Use UUID primary keys and foreign keys; use `created_at`/`updated_at` timestamps consistently.
- Store timestamps in UTC and render in `Asia/Kolkata` or the owner's configured timezone.
- Use a stable pharmacy slug with uniqueness constraints; avoid changing public URLs on ordinary profile edits.
- Separate current stock snapshot from immutable stock update history.
- Batch/expiry fields may be optional in V1; do not create purchase/supplier workflows yet.
- Separate public fields from private fields; never expose private documents through public queries.
- Use soft delete/archive for medicines when history must be preserved.
- Use pagination and indexes for catalogue, admin tables and activity reports.
- Do not hard-code subscription prices, trial durations or product limits.

---

## 10. Security, Privacy and Regulatory Controls

- Enable and test RLS on every tenant-owned table before real customer onboarding.
- Use least-privilege roles; no service-role key in browser/client code.
- Keep Supabase secrets and email-provider keys in secure environment variables.
- Validate uploads by type, size and access policy; store licence documents privately.
- Use server-side authorization for admin actions and subscription state changes.
- Maintain audit logs for admin changes, verification decisions, subscription overrides and publication controls.
- Add rate limits and abuse protection to login, public search and notification endpoints.
- Back up database and define recovery procedures before production launch.
- Confirm all state-specific pharmacy website disclosures with the signed applicable order or competent authority; do not treat an unverified secondary report as definitive legal advice.
- Public visibility toggles must not disable any legally required internal record keeping or mandatory disclosure.

---

## 11. UX and Operational Rules

- Owner dashboard must be mobile-first and usable by a non-technical shop owner.
- Keep the owner home screen focused on four things: website status, products, stock, and reminders.
- Use clear statuses and plain language; avoid accounting/ERP terminology in V1.
- Provide save-draft and preview before publish.
- Confirm destructive actions such as delete/archive and provide undo where practical.
- Show last-updated timestamp on the public catalogue and owner dashboard.
- Do not show fake sales, orders, revenue or purchase metrics because those workflows do not exist.
- Provide an empty state with a guided first-product setup for new pharmacies.
- Provide demo mode with unmistakable DEMO/SAMPLE DATA labels; never reuse demo licence, pharmacist or stock details as real records.

---

## 12. QA Acceptance Criteria

| Area              | Must-pass acceptance criteria                                                                           |
| :---------------- | :------------------------------------------------------------------------------------------------------ |
| Authentication    | Owner can access only their tenant; unauthorised access is denied server-side.                          |
| Tenant isolation  | Cross-tenant read/write tests fail safely for every tenant-owned table and storage path.                |
| Owner profile     | Owner can save, preview and submit permitted profile changes.                                           |
| Catalogue         | Owner can add/edit/hide/publish products; public site shows only published products.                    |
| Stock             | Manual stock updates persist and create actor/timestamp history; no automatic deduction occurs.         |
| Batch/expiry      | Optional values validate correctly; public display follows visibility settings and legal configuration. |
| Public website    | All six pages are responsive; public pages do not expose private documents or internal fields.          |
| Preview/publish   | Draft preview is protected; publish updates public content and records a timestamp.                     |
| Website builder   | Owner edits (template, branding, homepage/pages/sections, catalogue display, contact) stay draft-only until Publish; validation rejects HTML/JS, unsafe URLs, non-allowlisted fonts/sections and oversized files. |
| Version history   | Every publish snapshots immutably (`version_no+1`, cap 50, live never pruned); restore is append-only (`restored_from`); cross-tenant version access denied. |
| Templates/admin   | Admin can deactivate a template (owner picker updates), toggle feature flags server-enforced, and suspend publication; all audited. |
| Public rendering  | Public pages serve only the live version snapshot; QR/URL unchanged across design changes, publishes and restores.       |
| QR/URL            | QR resolves to the correct stable pharmacy URL.                                                         |
| Subscription      | Trial and paid status calculations use server-side timestamps; plan changes are audited.                |
| Payments          | If gateway enabled, webhook verification and idempotency tests pass before live mode.                   |
| Reminders         | Monday 10:00 IST default is scheduled correctly; owner preferences can be changed/disabled.             |
| Notifications     | Dashboard and email status are logged independently; duplicate reminder prevention works.               |
| Compliance report | Meaningful product/stock update changes weekly status; login alone does not.                            |
| Admin             | Role permissions, pharmacy search, plan/subscription actions and audit logs work.                       |
| Performance       | Pagination, indexes and realistic load tests are completed before scale claims.                         |
| Recovery          | Backup and restore procedure is tested.                                                                 |

---

## 13. Antigravity — Step-by-Step Build Process

Use Antigravity as a controlled engineering assistant. Start with a clean, dedicated Bizo Pharma repository. Do not reuse or modify Mobi Shop or SalonHub repositories, Supabase projects, environment files or deployments.

### 13.1 Before opening Antigravity

23. Create a dedicated repository/folder, for example `bizo-pharma` (choose the actual local path yourself).
24. Create a project brief folder containing this document and a README.
25. Create separate development, staging and production environment plans; do not use production credentials in local development.
26. Create a dedicated Supabase project for Bizo Pharma only after deciding project region and ownership.
27. Create a new Vercel project for Bizo Pharma; do not connect existing Mobi Shop/SalonHub deployment projects.
28. Configure Git branches: `main` (protected), `develop`, and short-lived feature branches.
29. Add `.env.example` with variable names only; never commit secrets.
30. Record decisions in `docs/decisions/` and keep a phase checklist.

### 13.2 Antigravity working rules — paste first

#### MASTER PROJECT INSTRUCTION

```text
You are the senior product architect, security engineer, UX designer and full-stack implementation agent for Bizo Pharma V1.

PRODUCT: A lightweight multi-tenant Pharmacy Website & Basic Stock Management SaaS for India.

THREE SEPARATE EXPERIENCES:
1) Bizo Super Admin Dashboard — platform-wide pharmacy, owner, website, verification, plans, subscriptions, reminders, notifications, reports and audit management.
2) Pharmacy Owner Dashboard — one tenant's profile, medicines, manual stock, optional batch/expiry data, website customization, preview/publish, QR, weekly reminder and subscription view.
3) Public Pharmacy Website — six pages: Home, Medicines, About Us, Pharmacist, Licence & Details, Contact Us. Read-only public information. No online sale, cart, checkout, purchase, POS or billing.

CONFIRMED WEEKLY REMINDER DEFAULT:
enabled=true; Monday; 10:00 AM; timezone Asia/Kolkata; channel Dashboard + Email. Owner may change/disable it. Track delivery independently and prevent duplicate weekly reminders.

V1 EXCLUDES:
Supplier management, purchase invoices, reconciliation, supplier returns, POS, billing, online ordering/payment, automatic stock deduction and full ERP.

ENGINEERING RULES:
- Work only in the dedicated Bizo Pharma repository and dedicated Bizo Pharma infrastructure.
- Never access, modify, deploy to or reuse Mobi Shop or SalonHub projects, databases, credentials or DNS.
- Start every phase with inspection and a written plan. Do not modify files until the user approves the plan for that phase.
- No production DB mutation, production deployment, DNS change, live payment activation or destructive command without explicit approval.
- Use additive migrations, migration review, backup and rollback plan.
- Enforce Supabase RLS and tenant isolation server-side on every tenant-owned resource.
- Never expose service-role keys or secrets in client code or Git.
- Do not invent legal requirements. Mark regulatory assumptions for verification against the signed applicable order/competent authority.
- Keep public data separate from private licence documents and internal stock data.
- Use TypeScript, consistent UI design system, mobile-first responsive UX, accessible forms, pagination and audit logs.
- Do not invent sales, revenue, purchase or billing features.
- At the end of each phase report files changed, tests, risks, migration/deployment impact and exact next approval required.
- Do not proceed to the next phase until the current phase passes its gate.
```

### 13.3 Phase execution prompts

#### PHASE 0 — READ-ONLY REPOSITORY AND ENVIRONMENT AUDIT

```text
Perform a READ-ONLY discovery audit of this dedicated Bizo Pharma repository and its current environment. Do not create, edit, delete, install, migrate, deploy or change settings. Identify existing code, framework, dependencies, routing, auth, database integration, tests, environment variable names (never reveal values), deployment configuration and security risks. Compare findings against the Bizo Pharma V1 specification. Return: (1) repository map, (2) current-state architecture, (3) gaps, (4) risks, (5) recommended architecture, (6) phased implementation plan, (7) commands that would be needed later but do not run them. Confirm that no Mobi Shop or SalonHub resources are referenced.
```

#### PHASE 1 — PRODUCT REQUIREMENTS AND UX FLOWS

```text
Using the approved Bizo Pharma V1 specification, create a detailed PRD and role-based user journeys for Super Admin, Pharmacy Owner and Public Visitor. Define every page, screen, form, field, validation, empty state, loading state, error state, permissions and navigation. Include registration/onboarding, pharmacy verification, product create/edit, manual stock update, batch/expiry optional fields, preview/publish, subscription lifecycle, weekly reminder preference (Monday 10:00 IST, Dashboard + Email default), compliance reports and notifications. Do not implement code. Identify unresolved legal/business decisions explicitly.
```

#### PHASE 2 — UI DESIGN SYSTEM AND SCREEN PROTOTYPES

```text
Design a consistent mobile-first UI system for Bizo Pharma. Produce responsive layouts for: (A) Super Admin dashboard and all admin modules, (B) Pharmacy Owner dashboard and all owner modules, (C) six-page public pharmacy website. Use a single approved design system. Include desktop/tablet/mobile layouts, navigation, tables, filters, cards, dialogs, forms, status labels, accessibility and realistic DEMO-labelled sample data. No backend integration or production changes. Review all screens against the PRD before requesting approval.
```

#### PHASE 3 — PROJECT FOUNDATION AND APPLICATION SKELETON

```text
After approval, implement the dedicated Bizo Pharma project foundation only. Configure React + TypeScript + Vite, selected UI system, routing, linting, formatting, test framework, environment validation, error boundaries and app shells for Super Admin, Owner and Public Website. Add .env.example with placeholders only. Add route guards as UI scaffolding, not as a substitute for backend authorization. Do not connect production services. Run typecheck, lint, unit tests and build; report results.
```

#### PHASE 4 — SUPABASE SCHEMA, RLS AND STORAGE

```text
Design and implement reviewed, additive Supabase migrations for users/roles, pharmacies, pharmacy_members, profile, licence metadata/private documents, website settings/pages/publications, medicines/categories/images, stock records/update logs, plans/features, subscriptions/events, payment records placeholder, reminder preferences/jobs/delivery logs, activity/update events, notifications, support tickets and admin audit logs. Include constraints, indexes, foreign keys, timestamps and tenant_id/pharmacy_id. Enable RLS and write automated cross-tenant denial tests. Create private storage policies for licence documents and suitable image storage. Do not run migrations against production. Provide migration SQL, rollback strategy and test report for approval.
```

#### PHASE 5 — AUTHENTICATION, ONBOARDING AND VERIFICATION

```text
Implement secure authentication and role-based onboarding for Super Admin, Owner and authorised admin staff. Owner onboarding: create account, create pharmacy tenant, enter pharmacy profile/type, submit licence/pharmacist information and private documents, and see verification status. Implement server-side authorization and RLS. Prevent owners from joining or accessing another tenant without explicit membership. Add admin review workflow: pending, verified, rejected, update required. Keep regulatory fields configurable and do not assert unverified legal requirements. Test all role and cross-tenant cases.
```

#### PHASE 6 — OWNER DASHBOARD AND CATALOGUE

```text
Implement the Pharmacy Owner Dashboard: overview, profile, licence/pharmacist information, manage medicines, manual stock management, batch/expiry settings, website customization, preview, QR/URL, weekly reminder preferences, subscription view, activity history and support. Medicine operations: create, edit, archive/hide, draft/publish, image upload, category, brand/generic, manufacturer, strength, dosage form, description, availability and optional batch/MFG/expiry. Stock updates are manual only and create immutable audit events. Test mobile UX and tenant permissions. Do not add purchase, supplier, sales, POS or automatic deduction.
```

#### PHASE 7 — PUBLIC WEBSITE ENGINE + SELF-SERVICE BUILDER

```text
Build the tenant-aware public website engine with six pages: Home, Medicines, About Us, Pharmacist, Licence & Details, Contact Us. Use stable /med/{slug} URLs, responsive rendering, search/category filtering and QR generation. Public APIs must return only published and explicitly public fields. Never expose private documents, hidden products, internal stock logs or owner-only data. Display availability disclaimer and last-updated timestamp. Add secure non-indexable draft preview and controlled publish workflow. Verify pharmacy A's URL cannot expose pharmacy B's content.

Fold in the self-service website builder (PRD §4.8, §12): predefined platform templates managed by Super Admin; branding (logo, favicon, brand colours, 8-font preset allowlist, header/footer with mandatory compliance disclaimer); homepage editor (banner, headline, welcome, manual featured products ≤8); six-page title/body editors; per-page section visibility/order from a server allowlist; catalogue display toggles (images/categories/availability/stock quantity — batch/MFG/expiry stay on O7 per-medicine toggles, default OFF); contact settings with validated phone/WhatsApp/map/social URLs; desktop/tablet/mobile preview. O8 edits write a draft workspace; Publish validates server-side, snapshots an immutable website_versions row (cap 50 per tenant), re-points live_version_id and records website_publications + slug lock; O15 lists versions with append-only restore. Public views serve only the live snapshot — draft edits never go live. No arbitrary HTML/JS/CSS; plain-text content only; client-side image optimization before upload. All mutations definer-RPC + RLS; admin manages templates, feature flags and publication status with audit.
```

#### PHASE 8 — SUPER ADMIN PLATFORM DASHBOARD

```text
Implement Super Admin dashboard and permission-limited admin staff roles. Include platform overview, pharmacy management, website management, owner management, verification, plan management, subscription management, payment records, update monitoring, reminder management, reports, notifications, support tickets, audit logs and settings. Add search, filters, pagination, detail pages and safe action confirmations. All sensitive actions must be server-authorized and audit logged. Avoid displaying invented metrics; all cards must use real database queries and explicit empty states.
```

#### PHASE 9 — PLANS, TRIALS AND SUBSCRIPTION LIFECYCLE

```text
Implement configurable plans and subscription lifecycle. Support trial, six-month, yearly and custom duration; configurable price, features and product limits. Track trial/paid start and end dates, status, renewal date, payment references and immutable subscription events. Implement expiring/expired states and configurable grace-period policy. If payment gateway is not yet approved, keep payment activation disabled and support clearly labelled admin-recorded offline payment evidence. If gateway is added later, require server-side signature/webhook verification, idempotency and test-mode validation. Never activate a paid plan from a client-only success message.
```

#### PHASE 10 — WEEKLY REMINDERS AND COMPLIANCE

```text
Implement reminder_preferences with enabled flag, preferred weekday, local time, IANA timezone and channel preferences. New owner default: enabled=true, Monday, 10:00, Asia/Kolkata, Dashboard + Email. Owners may edit/disable. Implement scheduled jobs, duplicate prevention, retries, delivery logs and dashboard/email notification templates. Track qualifying product/stock/profile updates separately from logins or page views. Build admin weekly compliance report with Updated, Pending, Overdue and No Activity states. Make deadline/grace rules configurable and document the chosen policy. Test timezone scheduling and missed/failed delivery behaviour.
```

#### PHASE 11 — QA, SECURITY AND PERFORMANCE

```text
Run end-to-end QA for all three experiences. Test auth, role permissions, tenant isolation, RLS, storage policies, public field exposure, catalogue CRUD, manual stock logs, batch/expiry display, preview/publish, QR, plan/trial lifecycle, reminders, email delivery logs, compliance reports and admin audit logs. Test mobile/tablet/desktop, accessibility, pagination, input validation, rate limiting, backup/restore and failure states. Run realistic load tests before making scale claims. Fix P0/P1 issues and produce a traceable test report. Do not deploy production.
```

#### PHASE 12 — STAGING DEPLOYMENT AND PILOT

```text
Prepare a staging-only deployment plan for the dedicated Bizo Pharma project. Verify environment variables, Supabase staging project, migrations, storage, email provider, scheduler, DNS preview and monitoring. Deploy only after explicit approval. Onboard one clearly labelled demo pharmacy first, then a small pilot group. Ensure demo licence/pharmacist/stock data cannot be mistaken for real records. Collect owner feedback and fix pilot blockers. Do not enable live payments or public production DNS without separate approval.
```

#### PHASE 13 — PRODUCTION READINESS AND LAUNCH GATE

```text
Prepare a production readiness report, not an automatic deployment. Include security review, RLS evidence, tenant isolation results, legal disclosure sign-off, privacy terms, backup/restore evidence, monitoring, incident response, email deliverability, scheduler reliability, subscription policy, support process, domain/DNS plan, rollback plan and unresolved risks. Provide GO / CONDITIONAL GO / NO-GO recommendation. Wait for explicit written owner approval before production migration, DNS changes, live payment activation or launch.
```

---

## 14. Antigravity Phase Gate Checklist

| Gate                | Required evidence before proceeding                                            |
| :------------------ | :----------------------------------------------------------------------------- |
| G0 — Scope          | PRD, exclusions, user roles and open decisions approved.                       |
| G1 — UX             | Three experiences and all critical screens reviewed and approved.              |
| G2 — Foundation     | Clean build, lint, typecheck, tests and environment separation.                |
| G3 — Data/security  | Migrations reviewed, RLS tests pass, storage policies verified.                |
| G4 — Owner workflow | Profile, medicine, stock, batch/expiry, preview and publish pass.              |
| G5 — Public site    | Six pages, public field filtering, stable URL and QR pass.                     |
| G6 — Admin          | Pharmacy, verification, plans, subscriptions, reports and audit pass.          |
| G7 — Reminder       | Monday 10:00 IST default, owner preference, delivery logs and compliance pass. |
| G8 — QA             | No open P0/P1, tenant isolation and restore tests pass.                        |
| G9 — Pilot          | Staging verified, demo clearly labelled, pilot feedback reviewed.              |
| G10 — Production    | Legal/security/operations sign-offs and explicit owner approval.               |

---

## 15. Decisions to Confirm Before Build

| Decision                    | Recommended starting point                                               | Status                     |
| :-------------------------- | :----------------------------------------------------------------------- | :------------------------- |
| Trial duration              | 15 days                                                                  | Owner confirmation pending |
| Grace period after expiry   | 7 days; define site and dashboard access behaviour                       | Owner confirmation pending |
| Weekly overdue threshold    | 3 days after the configured weekly deadline                              | Owner confirmation pending |
| Product listing limit       | No fixed limit during initial pilot; measure usage, then add plan limits | Owner confirmation pending |
| Weekly reminder             | Monday, 10:00 IST, Dashboard + Email, enabled                            | Confirmed default          |
| Public batch/expiry display | Off by default; per-field toggle subject to legal validation             | Recommended                |
| Plan prices                 | Not decided; admin-configurable                                          | Pending                    |
| Email provider              | Choose after deliverability/price review                                 | Pending                    |
| Public URL pattern          | Use stable path-based slug initially; custom domains later               | Recommended                |
| Hospital pharmacy extras    | Only enable fields after confirming applicable regulatory requirements   | Pending legal review       |

---

## 16. Launch Readiness Checklist

- [ ] Dedicated Bizo Pharma repository and infrastructure confirmed.
- [ ] Product scope and all three experiences approved.
- [ ] Legal/regulatory disclosures verified by signed applicable source/competent authority.
- [ ] Terms, privacy policy, disclaimers and support contact prepared.
- [ ] RLS and tenant isolation tests pass.
- [ ] Owner cannot access another pharmacy's data.
- [ ] Public website exposes only intended published data.
- [ ] Private licence documents remain private.
- [ ] Subscription state and payment evidence are server-verified.
- [ ] Weekly reminder scheduler and delivery monitoring pass.
- [ ] Backups and restore procedure tested.
- [ ] Monitoring, error reporting and incident response ready.
- [ ] Demo data is visibly labelled and cannot be confused with real pharmacy records.
- [ ] Pilot sign-off received.
- [ ] Production deployment, DNS and live payment changes separately approved.

---

## 17. Final Implementation Instruction

Build Bizo Pharma as a clean, modular, multi-tenant SaaS product. Keep the public pharmacy website lightweight and separate from the owner dashboard and Super Admin dashboard. Version 1 must focus on pharmacy information, medicine catalogue, manual stock updates, optional batch/expiry information, publication, subscription administration, weekly reminders and update reporting. Do not expand the scope into a full pharmacy ERP.

The confirmed weekly reminder default is enabled, every Monday at 10:00 AM Asia/Kolkata, through Dashboard + Email. Owner-level changes must be supported and logged.

All development must proceed phase by phase in Antigravity with explicit approval gates. No production mutation, DNS change, live payment activation or modification of Mobi Shop/SalonHub infrastructure is permitted without separate explicit approval.
