# Phase 5 Report — Authentication, Onboarding & Verification

**Date:** 2026-12-29
**Status:** Complete — awaiting review (feeds G4 prep; no dedicated gate letter)
**Prerequisite:** G3 approved (`docs/decisions.md`), Phase 5 plan approved by owner.

## What was delivered

### Database (additive migration 8)

`supabase/migrations/20261229000008_onboarding_rpcs.sql`

| Object | Purpose |
| --- | --- |
| `create_pharmacy_with_owner(name, slug, type, display_name)` | SECURITY DEFINER: pharmacy + owner membership + profile + reminder defaults + 14-day trial subscription + profile display name + activity log — atomic. Validates auth, name/slug/type, **one active pharmacy per owner (W1)**; friendly `slug already taken` (23505). |
| `submit_verification(pharmacy_id)` | Owner-only **re-submission** after `rejected`/`update_required` → back to `pending`, clears reason, logs activity. |
| `review_verification(pharmacy_id, decision, reason)` | Admin-only: `verified`/`rejected`/`update_required`. **Verify requires ≥1 uploaded document** (evidence). Sets `verified_at/by`, activates pharmacy on verify, writes `activity_logs` + `admin_audit_logs`, notifies the owner. |
| `guard_pharmacy_protected_columns()` (updated) | D2 column guard gains an explicit `app.trusted_write` bypass used only by the definer RPCs (set on → update → set off). Direct client updates of protected columns remain blocked — regression-tested. |

**Model decisions (recorded in `docs/decisions.md`):**
- First submission is implicit: pharmacies are created with `verification_status = 'pending'` (column default; enum has no 'unsubmitted' state). `submit_verification` is the re-submission path.
- Verify is blocked without at least one `pharmacy_documents` row.
- One active pharmacy membership per user (V1).
- Trial window: 14 days until admin plans exist (B1).

### Frontend

- **`src/lib/supabase.ts`** — lazy `supabase-js` client from `VITE_SUPABASE_URL` + `VITE_SUPABASE_PUBLISHABLE_KEY`; `null` when unconfigured (dev/CI mock path preserved).
- **`src/config/env.ts`** — Supabase vars validated: required in staging/production, `https://` enforced (localhost `http://` allowed in development), JWKS derived when absent.
- **`src/auth/AuthProvider.tsx`** — real session resolution: any active `user_roles` row → `admin`; active `pharmacy_members` → `owner` (+ pharmacy id + verification status/reason); signed-in with neither → **`onboarding`**; signed out → `visitor`; Supabase unconfigured → mock session (`VITE_MOCK_ROLE`). `useRefreshSession()` re-resolves on demand.
- **Login / Signup** (`/login`, `/signup`) — email+password with validation, confirm-email messaging, display-name persistence via the self-insert RLS policy.
- **Onboarding wizard** (`/onboarding`, 4 steps) — pharmacy basics (RPC) → licence/pharmacist/contact → private document upload to `pharmacy-documents/{pharmacy_id}/…` (10 MB, MIME-checked) → review → dashboard. Guarded for both `onboarding` and `owner` roles (reload mid-flow lands on the dashboard; the create RPC is not re-runnable).
- **Verification banner** (owner shell) — `rejected`/`update_required` show the admin's reason + **Resubmit** (`submit_verification`).
- **Admin queue** (`/admin/verification`, A8) — pending list with licence/pharmacist summary, signed-URL document viewer, verify/request-changes/reject with reason, recently-decided history.
- **`RequireRole`** unchanged in shape; now fed real roles. `VITE_MOCK_ROLE` only applies when Supabase is not configured.

### Tests

| Suite | Result |
| --- | --- |
| `supabase test db` — **new** `onboarding_rpc_test.sql` (plan 55): RPC auth (anon/no-uid/non-owner/non-admin denials), one-tenant rule, slug/name validation, full create side-effects, resubmit flow, evidence-before-verify, notifications/audit/activity rows, D2 guard regression, `app.trusted_write` hygiene, function grants | **55/55 PASS** |
| `supabase test db` — existing RLS suite | **52/52 PASS** (107 total, all green) |
| `npm run test` (vitest: env Supabase validation, guards, error boundary) | **22/22 PASS** |
| `npm run typecheck` / `npm run lint` | **0 errors / 0 warnings** |
| `npm run build` | ✓ (chunk-size warning only — supabase-js added ~100 kB; code-split later if needed) |
| `supabase db reset` | 8/8 migrations apply cleanly |

## Verification against plan (8 points)

1. Client & env ✅ 2. Real auth + role resolution ✅ 3. Migration 8 RPCs ✅ 4. Owner wizard + status banner ✅ 5. Admin review screen ✅ 6. Publishable-key-only security + definer checks ✅ 7. pgTAP + vitest ✅ 8. This report ✅

## Environment notes (important for local testing)

- `.env` (git-ignored) points at the **hosted** project `ojdmezwewyhkauexdfbp`. Signup/login work against hosted Auth immediately, but **hosted schema is not pushed yet** (see blocker), so role queries degrade to `onboarding` and the create RPC will fail there until push.
- To exercise the full flow locally: set `VITE_SUPABASE_URL=http://127.0.0.1:54321` and the local publishable key from `supabase status` in `.env` (development allows localhost http by validation rules).
- Email confirmation: local stack autoconfirms; hosted follows the project's SMTP/confirmation settings. Password-reset SMTP is deferred (Phase 10 wiring).
- Admin provisioning has no UI yet (Phase 8/A15): grant `user_roles` rows via SQL for testing.

## Blockers / follow-ups

1. **Hosted schema push** — `supabase link` fails: the CLI's logged-in account owns only `Bizo_admin` + `M_Shop`, not `ojdmezwewyhkauexdfbp`. Owner chose "provide access token" but pasted project API keys instead (those cannot authorize the CLI). **Need:** an access token from dashboard.supabase.com → Account → Access Tokens (starts `sbp_`), *or* the DB password for `supabase db push --db-url`. Then: login → link → `migration list` → `db push` → re-run remote sanity checks.
2. Pending/verified status display on the owner **dashboard** → Phase 6 (O1).
3. Staff permissions beyond "sees owner shell" → Phase 8 (server-side `is_pharmacy_owner` already distinguishes).
4. Transactional emails (verification decided, confirm/reset) → Phase 10 (Resend).
5. Bundle code-splitting if the 500 kB warning matters later.

## Evidence

- Migrations: `supabase/migrations/20261229000008_onboarding_rpcs.sql` (8th file; all additive)
- Tests: `supabase/tests/onboarding_rpc_test.sql` (55), `supabase/tests/rls_cross_tenant_test.sql` (52)
- Frontend: `src/auth/AuthProvider.tsx`, `src/lib/supabase.ts`, `src/pages/{Login,Signup,Onboarding,VerificationQueue}Page.tsx`, `src/components/VerificationBanner.tsx`
- Commands run: `supabase db reset`, `supabase test db`, `npm run typecheck`, `npm run lint`, `npm run test`, `npm run build`
