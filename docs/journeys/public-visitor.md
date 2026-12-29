# User Journey — Public Visitor

> PRD refs: `docs/PRD.md` §6 (public site), §7 (W5 preview).
> No account, no cart, no checkout. Read-only published data only.

## J1 — Land and browse (QR or direct URL)

1. Scan QR / open `https://<domain>/:slug/` → **Home**: logo, hero, intro, address, hours, call/WhatsApp shortcuts, featured medicines, "Last updated" timestamp, availability disclaimer.
2. Navigate **Medicines** → search box (debounced), category chips, published cards only (image, name, strength/form, category, availability badge) → pagination or load-more.
3. **About Us** → description, services, photos.
4. **Pharmacist** → name, qualification/registration, photo — only when verified + legally approved (L2); hidden entirely otherwise (page shows only pharmacy info or is omitted per config).
5. **Licence & Details** → approved public licence fields + required disclosures (L1 pending verification) → **never** document images or internal notes.
6. **Contact Us** → address, phone, WhatsApp link, hours, map link, directions.

**Success criteria:** all six pages responsive (mobile/tablet/desktop); disclaimer + last-updated visible on catalogue; no dead nav links.

## J2 — Medicine search edge cases

No results → friendly empty state + "clear filters" · category with zero published products → empty state · product hidden/archived/draft after page load → next fetch excludes it (server-filtered) · out-of-stock → shown as "Out of stock (indicative)" per owner settings.

## J3 — Draft preview (owner-shared link)

Open preview URL with signed token → renders draft content with persistent "PREVIEW — not public" banner → `X-Robots-Tag: noindex`, excluded from sitemap → expired/invalid token → clear error page, no data rendered → after owner publishes (W5), the public URL serves the content without token.

## J4 — Cross-tenant safety (asserted by tests)

`/slug-a/` never returns pharmacy B data · guessing IDs in query params returns 403/404 with no payload · public API responses contain only allowlisted fields (PRD §6.1) — never: private documents, emails of owners (unless published contact), stock logs, prices/checkout, activity, subscription info.

## Never rendered (hard rules)

- Online sale, cart, checkout, price-to-purchase, order buttons (§1.2 exclusions).
- Private licence documents, internal batch/expiry unless per-field toggle ON (default OFF).
- Government approval/certification claims without evidence (§3.1).
- Prescription/diagnosis/treatment service implications (§3.1).
- Hidden, draft, archived, unpublished medicines (§3.1).

## States

Loading: page skeletons · 404 unknown slug → branded not-found with Home link · server error → friendly error + retry · images missing → placeholder.
