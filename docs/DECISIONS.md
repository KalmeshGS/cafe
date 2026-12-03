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

## Owner requests (3 Dec 2026) — done

| # | Decision | Why |
|---|----------|-----|
| D-25 | Cash drawer: the morning opening cash and the closing count are **locked once saved** (app + rules). Owner, manager and cashier open it; billing shows a reminder until it is counted. | Owner request. |
| D-26 | Owner dashboard: **Your features** (what is on) and one-tap **add** for built features (QR, tokens, bookings, credit, loyalty…). It only updates the business-setup answers; nothing is deleted. | Owner request. |
| D-27 | A dish cancelled after the kitchen started (captain / cashier / manager / owner), or a whole bill cancelled with cooking / ready food, goes to **Leftover food** (`leftovers`): free to staff, give away, **sell at 50%** (a new counter bill) or throw away. Each choice is in the leakage records. | Owner request. |
| D-28 | Today's expenses on the dashboard open the list with **where each came from** (by hand, vendor bill, stock purchase, salary, repair) and who added it (new entries carry `by` / `at`). | Owner request. |
| D-29 | Held items can be sent **automatically after 5–30 min** (`o.fireAt`); any open staff phone sends them when the time is up. | Owner request. |
| D-30 | My work: an **automatic day report** from the app (check-in/out, bills, tables, tickets, cleaning, tasks, drawer) + extra work typed by hand, **sent to the owner** (`workRep`). **Done for the day** sends the report and **logs the person out**; logging in again that day shows only "Ask to keep working" until the owner / manager allows it (only the owner for a manager). | Owner request. |
| D-31 | **Staff can use the app only at the café** (owner sets the location in Team & access; owner anywhere). Opening the app there checks them in automatically. Client-side check (the rules can't see a phone's location). | Owner request. |
| D-32 | Attendance: the manager can't change what someone recorded themselves (check-in / approved leave) or their own; manager edits only today / yesterday (rules); every change goes to the change history. | Owner request. |
| D-33 | Kitchen TV shows **every** kitchen order (tables and parcels too), not only tokens. | Owner request. |
| D-34 | The owner can **edit a paid bill** (items, discount, payment) with a reason; the change is kept on the bill and in the leakage records. | Owner request. |
| D-35 | **Dish codes** (101, 102… per category, or typed): on the order screen type a code (`101`, or `101x2`) + Enter to add — for slips written on paper. | Owner request. |

| D-36 | **POS** screen (cashier starts there; owner / manager next to Orders): floor with table number + Enter jump, + Parcel, area filters, status colours (free / running / not sent / bill printed / settled today); order screen with categories + counts, dish tiles with codes, quick box (`101`, `2*101`, name, `/ note`), waiter, guests, tax lines, **KOT F4 · Print bill F8 · Settle F9**, Esc back. Uses the same bills, kitchen tickets and rules as the rest of the app. | Owner request with a reference layout (3 Dec 2026); our own design. |

## Answers assumed for §15 "Open questions" (change any time)

- Backend: **stay on Firebase** (Auth + Firestore). It already runs live.
- QR menu / online ordering page: **built** (D-15 to D-22).
- Printers: plan for **58 mm Bluetooth** first.
- Paid modules: **none for now**. Flags don't check a plan yet.
- Languages: **English first**. Kannada is next, and the question is already asked in setup.
- Pilot types to perfect first: **café, darshini / meals hotel, family restaurant**.
