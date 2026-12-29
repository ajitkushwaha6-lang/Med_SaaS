# `/med` Marketing Landing Page — End-of-Slice Report

**Date:** 29 December 2026
**Route:** `/med` (`bizo.in/med` in production) · Root `/` redirects here
**Status:** Built, tested, pushed — awaiting owner review

## 1. Scope & decisions

Owner-requested screen **outside the PRD** (the PRD only specifies the six shop pages). Four owner decisions locked this session:

| Decision | Value |
| :--- | :--- |
| URL scheme | `/med` landing + `/med/{slug}` shop sites (Phase 7); `/` → `/med` redirect; supersedes `/:slug/` |
| Sequencing | Landing first; the Phase 9 plan (trial lock + O12 + Razorpay) stays queued for separate approval |
| Plans data | Static marketing copy (`landingPlans.ts`), no DB dependency |
| Design | Stitch-first; hand-coded fallback used (see §2) |

## 2. Stitch design attempt (fallback used)

- `stitch_generate_screen_from_text` against project `11207057406799451173` with design system `assets/b464660b7c7443cca6e4e7438987261b` (green "Shivam Medical Store (DEMO)" system) **timed out** (MCP `-32001`).
- Polled `list_screens` 4× over ~6 minutes — no screen created. Generation abandoned per tool guidance.
- Built the page directly with the existing `publicTheme` (green `#0B6E4F`), matching the Phase 2 public-shop visual language. A Stitch design can still be generated later for comparison.

## 3. What was built

| File | Purpose |
| :--- | :--- |
| `src/pages/med/MedLandingPage.tsx` | Self-contained landing (own sticky header + footer, Bizo branding — does **not** reuse the shop-branded `PublicShell`). Sections: hero with browser mock ("Example: your shop on Bizo"), 6 feature cards, "Why your pharmacy needs a website" band, 3 plan cards, 4-step how-it-works, final CTA band, footer with disclaimer. Header mirrors `PublicShell` auth actions (Login/Start free trial for visitors; Dashboard/Sign out otherwise) |
| `src/pages/med/landingPlans.ts` | Pure static plan data: Starter ₹499/6 months, Yearly ₹899/year (POPULAR), Custom "Contact us"; all CTAs → `/signup` |
| `src/routes/index.tsx` | `/med` route; root index → `<Navigate to="/med" replace>`; the `publicNav` Home placeholder removed from root (other Phase 7 placeholders untouched) |
| `index.html` | Title → "Bizo Pharma — Your Pharmacy's Own Website"; meta description added; `scroll-behavior: smooth` for anchor nav. `robots: noindex` kept (whole-app demo flag; revisit in Phase 12) |
| `tests/landingPlans.test.ts` | 5 assertions: 3 unique plans, ₹499/₹899 values, exactly one popular, Custom has no rupee price, CTA/feature shape |

**Conversion flow:** every plan/CTA button → `/signup` (register first, subscribe after login — payment wiring arrives with the queued Phase 9 slice).

## 4. Gate evidence

| Gate | Result |
| :--- | :--- |
| `npm run typecheck` | 0 errors |
| `npm run lint` | 0 errors, 0 warnings |
| `npm test` (vitest) | **36/36** (31 existing + 5 new; `guards.test.tsx` updated: `/` now expects the landing) |
| `npm run build` | ✓ (pre-existing >500 kB chunk warning only) |
| `supabase test db` (pgTAP) | **153/153 PASS** — no migration in this slice, no drift |
| Dev-server smoke | `GET /med` → 200; `GET /` → 200 (client-side redirect, covered by guards test) |

## 5. Notes & handoffs

1. **Price sync:** landing prices (₹499/₹899) are placeholders — the Phase 9 plans seed must use the same values until admin plan management (A5) lands.
2. **Phase 7 handoff:** shop pages will be built at `/med/:slug/*`; the segment `med` must be reserved (never resolvable as a slug). PRD §6 `/:slug/*` line superseded via decisions.md (PRD itself untouched).
3. **Demo branding:** `/login`, `/signup` still render inside the demo shop shell ("Shivam Medical Store" header) — pre-existing Phase 7 item, unchanged here.
4. **Footer link "Contact":** omitted — no contact target exists yet (no Bizo contact page); added when one exists.
5. **Phase 9 queued:** trial lock (14 d + 7 d grace → lock), O12 subscription page, Razorpay test-mode (server-side signature/webhook, idempotent activation), plans seed — plan already drafted and owner-answered; awaiting "go".
