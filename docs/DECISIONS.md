# Decisions — Adaptive Business Setup

Where the spec ("Cafe Journal — Adaptive Business Setup: Research & Build Spec", 22 Nov 2026) met the existing code, these are the smallest changes made, and why.

## Phase 1 — Profile & flags (done)

| # | Decision | Why |
|---|----------|-----|
| D-01 | The spec's JSON (§13) is kept twice: `docs/businessProfile.config.json` (source of truth) and `app/js/businessProfile.config.js` (`window.BUSINESS_PROFILE = …`). A test checks that both are identical. | The app has no build step and loads plain scripts. A JSON fetch at start-up would add a network round-trip and an offline failure point. |
| D-02 | The profile lives in the café's existing settings document: `settings.profile = { preset, answers, updatedAt, updatedBy }`, `settings.features` (cached flags), `settings.taxProfile` (the spec's `tax`). | The spec's `business/{bizId}` maps onto our `cafes/{cid}/meta/settings` (Firestore). Only the owner can write it, which the existing rules already enforce. |
| D-03 | Older cafés with no profile are treated as **Family restaurant** (`casual_dining`), with their own table count and one kitchen on a screen. They are not written back until the owner runs Business setup. | The spec says to migrate to `casual_dining` or the closest match. The current app *is* a family-restaurant flow, so no screen disappears for existing users (e.g. Peda Cafe keeps tables, waiters, kitchen and bookings). |
| D-04 | `settings.tax` (one % used by the existing bill screen) is now set from the profile: food GST rate when "Regular GST", else 0. The full research tax object is in `settings.taxProfile`, and its rates come from config. | The existing bill math stays untouched. Rates stay editable, as the spec asks; confirm with a CA. |
| D-05 | The spec's 4-step signup is our 6-step signup: **Place → How you work → Tax & bills → Menu → Stock → Staff → Owner**. The old "How you work" step (currency, tables, tax %) is replaced. Currency moved to *Tax & bills*, tables come from `q_table_count`, and tax % comes from GST. | Smallest change that fits §5. |
| D-06 | "How you work" has 10 short screens instead of one question per screen (22 questions), each with a live "Your app will have" preview and a **Looks right — skip the rest** button. | Spec UX rule: "max ~12 screens". Follow-up questions (table count, hand-off, counters, kitchen device…) appear on the same screen as their parent question, only when relevant (spec `showIf`). |
| D-07 | FSSAI is required (14 digits), but the owner can tick **I'll add it later**. | The spec makes it required for bills. Blocking sign-up of someone who doesn't have the number handy would stop them trying the app. Bills print FSSAI when present. |
| D-08 | Screens hidden by flags in Phase 1: **Kitchen** (when kitchen = none), **Stock** (when stock = none), the **table grid** (when no tables; Orders becomes a counter list) and the **Reservations** tab (when bookings ≠ tables). The cashier's home becomes **Orders** when there is counter billing. Waiter and kitchen logins are only offered when those exist. | Spec §7 "Role → screens". Data is never deleted, and switching a flag back on shows everything again (acceptance test 4). |
| D-09 | The kitchen screen stays visible whenever the kitchen isn't "none", even if the owner picked "printed slip" only. | Printed kitchen slips are Phase 2. Until they exist, the screen is the only way the kitchen sees orders. |
| D-10 | "Optional" flags from `flagDefaults` (coupons, attendance, checklists, own_website) are **off** until the owner switches them on. The existing Staff → attendance screen is not tied to the new `attendance` flag. | `attendance` in the spec is a new selfie + GPS punch-in feature (Phase 3). The existing attendance register is a core Staff feature and must not disappear. |
| D-11 | Features that are switched on but not built yet show as **"· soon"** in the preview, never as working screens. Example: the cloud-kitchen aggregator inbox. | Honest feature list (spec §14.2 #7: "no promising features that don't exist"). The aggregator inbox v1 is Phase 3 in §12. |
| D-12 | Bills show GSTIN, FSSAI and "Tax Invoice" / "Bill of Supply" when set. | §10.4–10.5. Bill numbering, the optional service-charge toggle, packing charges and the CGST/SGST split are Phase 2. |
| D-13 | Menu import: paste from Excel / Google Sheets (tab or comma separated), a CSV file, or a photo of the printed menu (on-device OCR). A line without a price becomes a category heading. `.xlsx` files are asked to be saved as CSV. | §14.4 `menu_import` (Phase 1). It needs no paid AI and no upload, and it reuses the existing photo reader. |
| D-14 | Dashboard: a **Money received today** section splits takings by payment type: Cash, UPI/wallet and Card, plus any other method found on today's bills. | Owner request (22 Nov 2026). |

## Customer QR ordering (Part 2 spec, 27 Nov 2026) — done

| # | Decision | Why |
|---|----------|-----|
| D-15 | Customers write **straight to Firestore over REST** (no login, no SDK), checked field-by-field by `firestore.rules`: the place's secret QR key, QR on and not paused, the day opened, the phone inside the café (GPS distance in the rules, or today's staff code), at most one order per place every 3 s (`qrRate`, same batch), the exact fields allowed. The Cloudflare Worker is not needed. | The spec's Worker path needs a Google service-account key with full database access stored in Cloudflare. The rules can check everything that matters, and money still needs a staff tap, so the risk a Worker removes (spam) is small. App Check is used by the page only if the café switches on enforcement. |
| D-16 | **Kitchen gate** in the rules: a pay-first order reaches `released` only together with `paid`, set only by owner / manager / cashier; a pay-at-end order only by owner / manager / captain / waiter (cashier if allowed). `rel` can be written once, so the same order can never be sent twice. The bill, kitchen ticket, token and the QR order update go in **one batch** (`Cloud.pushWith`). | Spec §6, §6.2. |
| D-17 | **One UPI ID** for the whole app (`public/pay`): only the owner adds / changes it (password again, ₹1 test, bank name recorded); a change switches phone payments off until the new test, writes the change history and tells all staff. The cashier's exact-amount UPI QR uses the same ID (the old cashier-screen UPI ID moves there once). | Spec §7.0, owner request (1 Dec 2026). |
| D-18 | QR ordering opens for the day with the cash drawer (or "Open now"), and closes at day closing (`public/day`). | Suggestion 6, approved 1 Dec 2026. |
| D-19 | Customer status by **polling** (every 4 s while something is happening), not live listeners; the page is ~70 KB with no Firebase library. The QR image library loads only for "pay from another phone". | Suggestion 9: cheap phones, slow data. |
| D-20 | Customers' mobile numbers go to `qrContacts` (owner / manager only); orders keep a masked number. The owner's / manager's app links them to the bill → Guests & loyalty (points shown on the phone). Offers only when ticked. GPS coordinates are wiped from the order when staff handle it. | Spec §12.4 (DPDP). |
| D-21 | Name and mobile number are **required** for every phone order and the door waitlist (checked by the rules too); every QR guest goes into Guests & loyalty. | Owner request (1 Dec 2026), replacing suggestion 8. |
| D-23 | Alcohol: categories the owner picks (guessed from names like beer / whisky / bar until then) show **18+** and the guest must tick "I confirm I am 18 years or older" (age settable, 18–25 — check your state's legal age). Staff see "18+ confirmed" and should still check ID when in doubt. | Owner request (1 Dec 2026). |
| D-24 | Table orders need no waiter by default; staff-code screen off by default; location lock only once the café location is saved. Waitlist, table orders from phones and calls alert owner and floor staff at once. Pay-first guests see "Preparation starts once you pay". | Owner feedback (1 Dec 2026). |
| D-22 | Also built: pay-my-share at pay-at-end tables (`qrPays`, cashier confirms, shown on the bill), door waitlist QR (`qrWait` → the existing waitlist, "table ready" on the phone), takeaway pickup time, 60-second cancel, rooms (check in / out on the place), languages (English, ಕನ್ನಡ, हिन्दी), "goes well with", "same as last time", ready time, stars after the food, a built-in customer phone in the guest demo / offline version. | Suggestions 2–11, approved 1 Dec 2026. Gateway (Q4) stays later. |

## Answers assumed for §15 "Open questions" (change any time)

- Backend: **stay on Firebase** (Auth + Firestore). It already runs live.
- QR menu / online ordering page: **built** (D-15 to D-22).
- Printers: plan for **58 mm Bluetooth** first.
- Paid modules: **none for now**. Flags don't check a plan yet.
- Languages: **English first**. Kannada is next, and the question is already asked in setup.
- Pilot types to perfect first: **café, darshini / meals hotel, family restaurant**.
