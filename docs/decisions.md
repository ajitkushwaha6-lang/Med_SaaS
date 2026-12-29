# Bizo Pharma — Decisions Log

> Source: spec §15. Owner-confirmed decisions supersede spec recommendations.
> Format for future entries: `ID | date | decision | decided by | impact`

## Resolved (29 December 2026)

### Gates & infrastructure

| Decision                    | Value                                                                                            | Status                        |
| :-------------------------- | :----------------------------------------------------------------------------------------------- | :---------------------------- |
| G2 — Phase 3 foundation     | Clean build, lint 0/0, typecheck 0, 16/16 tests, env separation re-verified 29 Dec 2026           | **Approved** — proceed to Phase 4 |
| G3 — Phase 4 data/security  | 7/7 migrations clean (local `db reset`), RLS 38/38 tables, 52/52 cross-tenant tests, rollback plan | **Approved** — proceed to Phase 5 |
| Supabase project connection | Hosted project `ojdmezwewyhkauexdfbp` (keys in git-ignored `.env`, names in `.env.example`); schema push pending access token or DB password | Connected 29 Dec 2026 |
| Phase 5 — auth/onboarding/verification | Migration 8 (3 RPCs + guard bypass), real auth sessions, owner wizard, admin review queue; 107/107 pgTAP, 22/22 vitest, typecheck/lint/build clean | Complete — awaiting review (`docs/phase5-report.md`) |
| Phase 5 model decisions     | First verification submission implicit at creation; `submit_verification` = re-submission only; verify requires ≥1 document; one active pharmacy per owner (W1); 14-day trial until plans exist (B1) | Per approved Phase 5 plan |
| Phase 6 — owner dashboard & catalogue | Migration 9 (activity triggers, publish guard + `publish_website`, hashed 24 h preview token RPCs), O1–O10/O13/O14 pages, dynamic shell name, QR dep; 153/153 pgTAP (46 new), 31/31 vitest, typecheck/lint/build clean | Complete — awaiting **G4** (`docs/phase6-report.md`) |
| Phase 6 model decisions     | Website publishes only via `publish_website()` (verified + subscription eligibility, transition-only guard); preview tokens hash-only/24 h/public-allowlist payload; touch-only updates log no activity; batch/MFG/expiry public toggles default OFF | Per approved Phase 6 plan |

### Product decisions (owner-confirmed)

| Decision                    | Value                                                                                            | Status                        |
| :-------------------------- | :----------------------------------------------------------------------------------------------- | :---------------------------- |
| Trial duration              | **7 days** (overrides spec's suggested 15)                                                       | Confirmed                     |
| Grace period after expiry   | **7 days; owner dashboard fully functional, public site stays live**                             | Confirmed                     |
| Weekly overdue threshold    | **3 days after the configured weekly deadline**                                                  | Confirmed                     |
| Product listing limit       | **No fixed limit during pilot; measure usage, add plan limits later**                            | Confirmed                     |
| Weekly reminder             | Monday, 10:00 AM, Asia/Kolkata, Dashboard + Email, enabled                                       | Confirmed default (spec §7.1) |
| Public batch/expiry display | **Off by default; per-field owner toggle, subject to legal validation (L3)**                     | Confirmed                     |
| Email provider              | **Resend** (transactional; secrets server-side only)                                             | Confirmed                     |
| Public URL pattern          | **Stable path-based slug** (`/:slug/`); custom domains later; slug immutable after first publish | Confirmed                     |

## Still open

| Decision                          | Recommended path                                                        | Status             |
| :-------------------------------- | :---------------------------------------------------------------------- | :----------------- |
| Plan prices                       | Admin-configurable in Plan Management; decide values before paid launch | Pending — Phase 9  |
| Hospital pharmacy extra fields    | Off until regulatory confirmation                                       | Pending legal (L4) |
| State-specific public disclosures | Verify with signed applicable order / competent Drug Inspector          | Pending legal (L1) |
| Pharmacist public display rules   | Legal review before enabling on public page                             | Pending legal (L2) |
| Trial-abuse prevention policy     | Decide per-email vs per-domain limits                                   | Pending owner (B2) |
| Trial window discrepancy          | Owner decision says **7 days**; migration 8 grants **14** — align code to the owner decision before paid launch | Pending — Phase 9 (B1) |
| WhatsApp channel                  | Not in V1 default reminder; consider post-pilot                         | Deferred (B3)      |
| Payment gateway                   | Not activated in V1; offline admin-recorded evidence only               | Deferred (B4)      |

## Reminder default (locked)

```
enabled = true
weekday = Monday
time = 10:00
timezone = Asia/Kolkata
channels = dashboard + email
duplicate prevention = one reminder per (pharmacy_id, iso_week)
```
