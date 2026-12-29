# User Journey — Pharmacy Owner

> PRD refs: `docs/PRD.md` §4 (screens O1–O14), §7 (W1–W7).
> Role: owner of exactly one pharmacy. All data tenant-scoped via RLS.

## J1 — First-run onboarding (signup → published site)

| Step | Action                                                                        | Screen            | States / notes                                                                |
| :--- | :---------------------------------------------------------------------------- | :---------------- | :---------------------------------------------------------------------------- |
| 1    | Visit app → Sign up (email, password, confirm)                                | Auth              | Error: weak password, duplicate email (generic message, no enumeration)       |
| 2    | Verify email link                                                             | Auth              | Expired/invalid link → resend option                                          |
| 3    | Create pharmacy: store name, slug suggestion (editable), type, address, phone | Onboarding wizard | Loading: slug availability check; Error: slug taken → suggestions             |
| 4    | Trial starts (7 days); welcome notification                                   | —                 | Dashboard + Email (W6, W9)                                                    |
| 5    | Land O1 with guided checklist: Profile → Licence → First medicine → Publish   | O1                | Empty state: "Add your first medicine" CTA (§11)                              |
| 6    | Complete O2 profile (draft-save anytime)                                      | O2                | Validation: phone, hours; error: upload fail retry                            |
| 7    | O3: licence metadata + pharmacist info + private document upload              | O3                | Upload ≤10 MB PDF/JPG; status → `pending`                                     |
| 8    | O5: add first medicine → Save Draft → Publish                                 | O5                | Validation per PRD §4.2; publish blocked if verification/subscription forbids |
| 9    | O8/O9: customize site → preview (signed, noindex) → Publish                   | O8/O9             | Preview expired → request new link                                            |
| 10   | O10: copy URL, download QR                                                    | O10               | QR encodes stable `/:slug/` only                                              |

**Success:** public site live; checklist complete; activity log has entries.
**Errors:** permission-denied if session lacks membership (RLS) → 403 explanation.

## J2 — Daily stock update

O6 (or O5 detail) → enter quantity/availability → confirm → snapshot + immutable `stock_update_log` → toast "Saved" → public availability reflects settings → activity event qualifies for weekly compliance (W8).

## J3 — Manage catalogue

O4 list (search, category, status filters, pagination 25/50/100) → open O5 edit → change fields → Save Draft | Update | Publish → hide/archive (confirm dialog; archive preferred; undo toast) → activity logged.

## J4 — Batch/expiry with public toggles

O7 → enter batch/MFG/expiry (validated: expiry > mfg, mfg ≤ today) → all three public toggles OFF by default → enable e.g. expiry only if permitted (L3 legal flag) → public site renders only enabled fields.

## J5 — Weekly reminder preferences

O11 → defaults shown (Mon 10:00 IST, Dashboard+Email) → change weekday/time/channels or disable → save → preference + change logged → future jobs computed from stored values; delivery states visible after each send.

## J6 — Subscription view

O12 → plan name, status (Trial with days remaining / Active / Expiring Soon / Grace banner / Expired), start/end dates, offline payment entries labelled "Recorded by Bizo" → no checkout, no payment form → need renewal → Support (J8).

## J7 — Verification outcome

O3 banner: `pending` → notification (Dashboard + Email) on `verified` / `rejected` / `update_required` (+reason) → rejected/update → fix fields → resubmit → status back to `pending`.

## J8 — Support

O14 → new ticket (subject, message) → submit → list with status (`open/in_progress/resolved`) → reply thread → closed → activity/audit as applicable.

## J9 — Activity history

O13 → tenant-only list: actor, action, target, changed fields, timestamp → pagination → filter by action type (if provided) → no cross-tenant rows possible (RLS).

## Global owner states

- **Loading:** skeleton cards/lists.
- **Empty:** guided CTA per screen (O1 checklist, O4 first-product, O14 no-tickets).
- **Error:** inline field errors + retry on load failures.
- **Permission denied:** any non-member session → 403, no data leak.
- **Subscription expired past grace:** read-only banner + Support CTA; dashboard functional until grace end per confirmed decision.
