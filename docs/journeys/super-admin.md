# User Journey — Bizo Super Admin

> PRD refs: `docs/PRD.md` §5 (A1–A17), §7 (W2, W6, W7, W8).
> Roles: `super_admin` (all) and scoped `admin_staff` (assigned modules only). Every mutation: server-side authorization + `admin_audit_logs` entry.

## J1 — Morning overview

Login (MFA-ready, Phase 5) → A1 Overview → real counts only: total pharmacies, live/draft sites, trials running, active subscriptions, expiring ≤7 days, pending verification queue size, weekly compliance buckets (Updated/Pending/Overdue/No Activity) → click-through to any bucket's filtered list → empty state when count = 0 (never fabricated metrics).

## J2 — Verification review (A8 → A17)

1. Open A8 queue, filter by status `pending`, paginate.
2. Open pharmacy: licence metadata, pharmacist info, private documents (private bucket, signed short-lived URLs, access audit-logged).
3. Decide: **Approve** | **Reject** (reason required) | **Request changes** (reason required).
4. Confirm dialog → server-side decision → status update + `admin_audit_logs` row (actor, pharmacy, decision, reason, ts).
5. Owner notified (Dashboard + Email, W9).
6. History visible in A17 verification section.

**States:** loading skeleton; no-pending empty state; document fetch error → retry; already-decided (concurrency) → "Updated by another admin" refresh.

## J3 — Pharmacy detail actions (A17)

Sections per spec §5.2: identity, website (URL/status/publish time/preview/QR), verification, catalogue counts, activity + weekly compliance, subscription.
Actions (each confirm-gated + audited): edit permitted metadata, request correction, suspend/reactivate website, assign plan, open support ticket.
**Never:** edit owner's medicine/stock data directly; no impersonation in V1.

## J4 — Plan management (A5)

Create/edit plan: name, duration type (trial/6mo/yearly/custom), duration value, price, currency, feature flags, product limit (unset = unlimited during pilot), trial eligibility, active toggle → save → audit. Plans not hard-coded (§9.3).

## J5 — Subscription administration (A6)

Select pharmacy → assign plan / activate-or-extend trial / renew / change plan / suspend / reactivate → confirm dialog (destructive ones typed) → server computes `start_at`/`end_at` → immutable `subscription_events` row → owner notification per W9 → visible in A7 payment records as offline evidence if applicable ("Recorded by Bizo", never fabricated as gateway success).

**States:** no-subscription empty; concurrent-change conflict → reload; grace-period display matches confirmed 7-day rule (dashboard full, site live).

## J6 — Update monitoring (A9)

Report per spec §7.4 fields: pharmacy, owner, reminder prefs, last product/stock/profile/publish times, cycle start/end, reminder sent/failures, compliance status, days overdue, qualifying event count.
Filters: status, reminder disabled, delivery failed, plan, location. Export CSV (A11). Row click → A17.

## J7 — Reminder operations (A10)

List upcoming jobs + past deliveries (per-channel queued/sent/delivered/failed + provider id) → failure detail → **Retry** (safe, idempotent, logged) → manual retry audit row. Duplicate `(pharmacy_id, iso_week)` prevented at DB level.

## J8 — Notifications & announcements (A12)

Compose announcement → select audience (all / filtered owners) → channels (dashboard/email) → send → delivery status list → failure review. Templates managed in A15 (EN/HI).

## J9 — Support (A13)

Queue → assign → respond → prioritize → close → reopen policy → all actions audited.

## J10 — Audit review (A14)

Filter by actor, action type, pharmacy, date → read-only detail (who/what/when/fields) → export. No edit/delete of audit rows.

## J11 — Admin staff scoping

Staff login → only assigned sections in nav → server denies unassigned section APIs (403) → attempt logged. Super admin manages roles in A15.

## Global admin states

Loading skeletons · permission-denied 403 for unscoped modules · conflict/retry on concurrent edits · confirmation dialogs on all destructive actions · pagination 25/50/100 everywhere · empty states with counts = 0.
