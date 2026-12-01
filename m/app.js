'use strict';
/* =========================================================
   Cafe Journal — customer page. A guest scans the QR on a table / counter / room / the door:
   menu with live prices → cart → pay at the counter, or pay by UPI on this phone (straight to the café's
   own account) → live tracking with the token. Pay-at-end tables: the waiter checks the table with the
   code on this phone; later rounds go straight in; ask for the bill; pay the whole bill or just your share.
   Also: call waiter / water / cutlery / bill, join the door waitlist, stars after the food.
   No login, no app. Works only inside the café (GPS or today's staff code). No personal data in the link.
   Talks to the café's database directly (Firestore REST, checked by firestore.rules), or — in the
   café app's built-in demo phone — to the app itself.
   ========================================================= */
(function () {
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const H = new URLSearchParams(location.hash.slice(1));
  const CID = (H.get('c') || '').trim(), KEY = (H.get('k') || '').trim(), DEMO = H.get('demo') === '1';
  const CFG = window.FIREBASE_CONFIG || {};
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isPhone = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);

  /* ---------------- words (English · ಕನ್ನಡ · हिन्दी) ---------------- */
  const T = {
    en: { adult: 'I confirm I am {a} years or older (alcohol)', adult_need: 'Please confirm your age to order alcohol.', need_name: 'Please type your name.', need_mobile: 'Please type your 10-digit mobile number.', prep_counter: '👨‍🍳 Preparation starts once you pay at the counter.', prep_upi: '👨‍🍳 Preparation starts once your payment is confirmed.', prep_started: '✅ Payment received — preparation has started!', bill_pay: 'View bill & pay', bill_now: 'Your table bill', upi_off: 'Paying by UPI on your phone isn\'t switched on by the café yet. Please pay the waiter or at the counter.', sending: 'Sending to the kitchen…', next_auto: 'Your order goes straight to the kitchen. Pay at the end.', menu: 'Menu', search: 'Search dishes', veg: 'Veg only', popular: 'Popular', add: 'Add', view_cart: 'View order', items: 'items', your_order: 'Your order', place: 'Send order', pay_upi: 'Pay {a} by UPI now', pay_counter: 'Pay at counter', parcel: 'Parcel (take away)', name: 'Your name', mobile: 'Mobile number', mobile_opt: 'Mobile number (optional)', offers: 'Send me offers from {c} on WhatsApp', mob_note: 'We use your number only to send this order\'s bill and updates.', subtotal: 'Subtotal', packing: 'Packing charge', tax: 'Tax', roundoff: 'Round off', total: 'Total', next_prepaid: 'The kitchen starts when you pay.', next_post: 'A staff member will come and confirm your order.', show_counter: 'Show this code at the counter', counter_note: 'Your order goes to the kitchen once you pay. Valid {m} min.', code_note: 'Show this code to the waiter', waiting_staff: 'Your waiter will confirm in a moment.', paid_q: 'After paying, tap “I\'ve paid”', ive_paid: 'I\'ve paid', utr: 'UPI reference (12 digits, optional)', checking: 'Checking your payment…', not_rec: 'We couldn\'t find your payment. Please pay at the counter.', t5: 'If money left your account, your bank returns it automatically within 5 days (RBI rule). You can also raise it in your UPI app → Help.', placed: 'Order placed', confirmed: 'Confirmed', paid: 'Paid', preparing: 'Preparing', ready: 'Ready!', served: 'Served', collected: 'Collected', add_more: 'Add more items', call_waiter: 'Call waiter', water: 'Water', cutlery: 'Cutlery', ask_bill: 'Ask for bill', my_bill: 'Table bill', token: 'Token', rate: 'How was it?', thanks: 'Thank you!', cancel: 'Cancel order', closed: 'Closed right now', opens: 'Opens at {h}', paused: 'Ordering by phone is paused. Please ask staff.', off: 'Ordering by phone isn\'t available right now. Please ask staff.', expired_qr: 'This QR code is no longer valid. Please ask staff.', allow_loc: 'Allow location so we know you\'re at {c}', allow_btn: 'Allow & open menu', loc_why: 'We use it once to check you\'re inside. It is not stored.', staff_code: 'Ask staff for today\'s code', enter_code: 'Enter today\'s code', too_far: 'This menu works only inside {c}.', low_acc: 'Your location isn\'t clear. Turn on precise location or step near the entrance.', denied: 'Please allow location — or ask staff for today\'s code.', try_again: 'Try again', ask_waiter: 'Ask your waiter', finished: 'Finished today', sent: 'Sent — someone is coming.', already: 'Already asked — someone is coming.', rejected: 'Your order wasn\'t confirmed. Please call a waiter.', expired: 'Order expired — nothing was made. Please order again.', cancelled: 'Order cancelled.', eta: 'About {m} min', same_again: 'Same as last time', goes_well: 'Goes well with', note: 'Instructions', pay_full: 'Pay full bill {a}', pay_share: 'Pay my items {a}', pay_staff: 'Pay the waiter or at the counter', bill_settled: 'Bill settled — thank you!', no_bill: 'No bill yet.', your_app_shows: 'Your UPI app will show: {b}', thats: 'That\'s {c}\'s account.', open_app: 'Open UPI app', other_phone: 'Pay from another phone (QR)', pickup: 'Pickup time', now: 'As soon as ready', waitlist: 'Join the waitlist', guests: 'How many people?', join: 'Join', on_list: 'You\'re on the waitlist', keep_open: 'Keep this page open — it shows when your table is ready.', table_ready: 'Your table is ready! Please come to the entrance.', seated: 'Welcome! Enjoy your meal.', points: 'You have {p} points', pay_check: 'Check the name says {c} before paying.', bill_asked: 'Bill asked — the waiter is coming.', share_wait: 'Payment sent for checking…', share_ok: 'Payment received ✓', none_left: 'Nothing to pay.', back: 'Back', no_items: 'Nothing here.', err: 'Couldn\'t send. Check the internet and try again, or call a waiter.', menu_only: 'Your waiter will take the order.', room_out: 'This room isn\'t checked in. Please call the front desk.', demo: 'Demo phone — location check skipped.', min_left: 'You can cancel for {s} more seconds.', more_ord: 'Earlier orders' },
    kn: { adult: 'ನನಗೆ {a} ವರ್ಷ ಅಥವಾ ಹೆಚ್ಚು ಎಂದು ಖಚಿತಪಡಿಸುತ್ತೇನೆ (ಮದ್ಯ)', adult_need: 'ಮದ್ಯ ಆರ್ಡರ್ ಮಾಡಲು ವಯಸ್ಸು ಖಚಿತಪಡಿಸಿ.', need_name: 'ದಯವಿಟ್ಟು ನಿಮ್ಮ ಹೆಸರು ಬರೆಯಿರಿ.', need_mobile: 'ದಯವಿಟ್ಟು 10 ಅಂಕೆಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ಬರೆಯಿರಿ.', prep_counter: '👨‍🍳 ಕೌಂಟರ್‌ನಲ್ಲಿ ಪಾವತಿಸಿದ ತಕ್ಷಣ ತಯಾರಿ ಶುರುವಾಗುತ್ತದೆ.', prep_upi: '👨‍🍳 ಪಾವತಿ ಖಚಿತವಾದ ತಕ್ಷಣ ತಯಾರಿ ಶುರುವಾಗುತ್ತದೆ.', prep_started: '✅ ಪಾವತಿ ಸಿಕ್ಕಿದೆ — ತಯಾರಿ ಶುರುವಾಗಿದೆ!', bill_pay: 'ಬಿಲ್ ನೋಡಿ ಮತ್ತು ಪಾವತಿಸಿ', bill_now: 'ನಿಮ್ಮ ಟೇಬಲ್ ಬಿಲ್', upi_off: 'ಫೋನ್‌ನಲ್ಲಿ UPI ಪಾವತಿ ಇನ್ನೂ ಆನ್ ಆಗಿಲ್ಲ. ವೇಟರ್ ಅಥವಾ ಕೌಂಟರ್‌ನಲ್ಲಿ ಪಾವತಿಸಿ.', sending: 'ಅಡುಗೆಮನೆಗೆ ಕಳುಹಿಸಲಾಗುತ್ತಿದೆ…', next_auto: 'ನಿಮ್ಮ ಆರ್ಡರ್ ನೇರವಾಗಿ ಅಡುಗೆಮನೆಗೆ ಹೋಗುತ್ತದೆ. ಕೊನೆಗೆ ಪಾವತಿಸಿ.', menu: 'ಮೆನು', search: 'ತಿಂಡಿ ಹುಡುಕಿ', veg: 'ಸಸ್ಯಾಹಾರ ಮಾತ್ರ', popular: 'ಜನಪ್ರಿಯ', add: 'ಸೇರಿಸಿ', view_cart: 'ಆರ್ಡರ್ ನೋಡಿ', items: 'ಐಟಂ', your_order: 'ನಿಮ್ಮ ಆರ್ಡರ್', place: 'ಆರ್ಡರ್ ಕಳುಹಿಸಿ', pay_upi: '{a} ಈಗ UPI ಮೂಲಕ ಪಾವತಿಸಿ', pay_counter: 'ಕೌಂಟರ್‌ನಲ್ಲಿ ಪಾವತಿಸಿ', parcel: 'ಪಾರ್ಸೆಲ್', name: 'ನಿಮ್ಮ ಹೆಸರು', mobile: 'ಮೊಬೈಲ್ ಸಂಖ್ಯೆ', mobile_opt: 'ಮೊಬೈಲ್ ಸಂಖ್ಯೆ (ಐಚ್ಛಿಕ)', offers: '{c} ಆಫರ್‌ಗಳನ್ನು WhatsApp ನಲ್ಲಿ ಕಳುಹಿಸಿ', mob_note: 'ಈ ಆರ್ಡರ್ ಬಿಲ್ ಮತ್ತು ಮಾಹಿತಿಗೆ ಮಾತ್ರ ನಿಮ್ಮ ಸಂಖ್ಯೆ ಬಳಸುತ್ತೇವೆ.', subtotal: 'ಉಪಮೊತ್ತ', packing: 'ಪ್ಯಾಕಿಂಗ್ ಶುಲ್ಕ', tax: 'ತೆರಿಗೆ', roundoff: 'ರೌಂಡ್ ಆಫ್', total: 'ಒಟ್ಟು', next_prepaid: 'ನೀವು ಪಾವತಿಸಿದ ನಂತರ ಅಡುಗೆ ಶುರು.', next_post: 'ಸಿಬ್ಬಂದಿ ಬಂದು ಆರ್ಡರ್ ಖಚಿತಪಡಿಸುತ್ತಾರೆ.', show_counter: 'ಈ ಕೋಡ್ ಕೌಂಟರ್‌ನಲ್ಲಿ ತೋರಿಸಿ', counter_note: 'ಪಾವತಿಸಿದ ನಂತರ ಆರ್ಡರ್ ಅಡುಗೆಮನೆಗೆ ಹೋಗುತ್ತದೆ. {m} ನಿಮಿಷ ಮಾನ್ಯ.', code_note: 'ಈ ಕೋಡ್ ವೇಟರ್‌ಗೆ ತೋರಿಸಿ', waiting_staff: 'ವೇಟರ್ ಸ್ವಲ್ಪದರಲ್ಲೇ ಖಚಿತಪಡಿಸುತ್ತಾರೆ.', paid_q: 'ಪಾವತಿಸಿದ ನಂತರ “ಪಾವತಿಸಿದ್ದೇನೆ” ಒತ್ತಿ', ive_paid: 'ಪಾವತಿಸಿದ್ದೇನೆ', utr: 'UPI ರೆಫರೆನ್ಸ್ (12 ಅಂಕೆ, ಐಚ್ಛಿಕ)', checking: 'ನಿಮ್ಮ ಪಾವತಿ ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ…', not_rec: 'ನಿಮ್ಮ ಪಾವತಿ ಸಿಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಕೌಂಟರ್‌ನಲ್ಲಿ ಪಾವತಿಸಿ.', t5: 'ಹಣ ಖಾತೆಯಿಂದ ಕಡಿತವಾಗಿದ್ದರೆ 5 ದಿನದಲ್ಲಿ ಬ್ಯಾಂಕ್ ಹಿಂದಿರುಗಿಸುತ್ತದೆ (RBI ನಿಯಮ).', placed: 'ಆರ್ಡರ್ ಆಯಿತು', confirmed: 'ಖಚಿತವಾಯಿತು', paid: 'ಪಾವತಿ ಆಯಿತು', preparing: 'ತಯಾರಾಗುತ್ತಿದೆ', ready: 'ಸಿದ್ಧ!', served: 'ಬಡಿಸಲಾಗಿದೆ', collected: 'ಪಡೆದುಕೊಂಡಿದ್ದೀರಿ', add_more: 'ಇನ್ನಷ್ಟು ಸೇರಿಸಿ', call_waiter: 'ವೇಟರ್ ಕರೆಯಿರಿ', water: 'ನೀರು', cutlery: 'ಚಮಚ', ask_bill: 'ಬಿಲ್ ಕೇಳಿ', my_bill: 'ಟೇಬಲ್ ಬಿಲ್', token: 'ಟೋಕನ್', rate: 'ಹೇಗಿತ್ತು?', thanks: 'ಧನ್ಯವಾದಗಳು!', cancel: 'ಆರ್ಡರ್ ರದ್ದು', closed: 'ಈಗ ಮುಚ್ಚಿದೆ', opens: '{h} ಕ್ಕೆ ತೆರೆಯುತ್ತದೆ', paused: 'ಫೋನ್ ಆರ್ಡರ್ ತಾತ್ಕಾಲಿಕವಾಗಿ ನಿಲ್ಲಿಸಲಾಗಿದೆ. ಸಿಬ್ಬಂದಿಯನ್ನು ಕೇಳಿ.', off: 'ಫೋನ್ ಆರ್ಡರ್ ಈಗ ಲಭ್ಯವಿಲ್ಲ. ಸಿಬ್ಬಂದಿಯನ್ನು ಕೇಳಿ.', expired_qr: 'ಈ QR ಕೋಡ್ ಈಗ ಮಾನ್ಯವಲ್ಲ. ಸಿಬ್ಬಂದಿಯನ್ನು ಕೇಳಿ.', allow_loc: '{c} ಒಳಗೆ ಇದ್ದೀರಿ ಎಂದು ತಿಳಿಯಲು ಲೊಕೇಶನ್ ಅನುಮತಿಸಿ', allow_btn: 'ಅನುಮತಿಸಿ, ಮೆನು ತೆರೆಯಿರಿ', loc_why: 'ಒಮ್ಮೆ ಮಾತ್ರ ಪರಿಶೀಲನೆಗೆ ಬಳಸುತ್ತೇವೆ. ಉಳಿಸುವುದಿಲ್ಲ.', staff_code: 'ಇಂದಿನ ಕೋಡ್ ಸಿಬ್ಬಂದಿಯಿಂದ ಕೇಳಿ', enter_code: 'ಇಂದಿನ ಕೋಡ್ ನಮೂದಿಸಿ', too_far: 'ಈ ಮೆನು {c} ಒಳಗೆ ಮಾತ್ರ ಕೆಲಸ ಮಾಡುತ್ತದೆ.', low_acc: 'ನಿಮ್ಮ ಲೊಕೇಶನ್ ಸ್ಪಷ್ಟವಾಗಿಲ್ಲ. ನಿಖರ ಲೊಕೇಶನ್ ಆನ್ ಮಾಡಿ.', denied: 'ಲೊಕೇಶನ್ ಅನುಮತಿಸಿ — ಅಥವಾ ಇಂದಿನ ಕೋಡ್ ಕೇಳಿ.', try_again: 'ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ', ask_waiter: 'ವೇಟರ್‌ರನ್ನು ಕೇಳಿ', finished: 'ಇಂದು ಮುಗಿದಿದೆ', sent: 'ಕಳುಹಿಸಲಾಗಿದೆ — ಯಾರಾದರೂ ಬರುತ್ತಾರೆ.', already: 'ಈಗಾಗಲೇ ಕೇಳಿದ್ದೀರಿ — ಬರುತ್ತಿದ್ದಾರೆ.', rejected: 'ನಿಮ್ಮ ಆರ್ಡರ್ ಖಚಿತವಾಗಲಿಲ್ಲ. ವೇಟರ್ ಕರೆಯಿರಿ.', expired: 'ಆರ್ಡರ್ ಅವಧಿ ಮುಗಿದಿದೆ. ಮತ್ತೆ ಆರ್ಡರ್ ಮಾಡಿ.', cancelled: 'ಆರ್ಡರ್ ರದ್ದಾಗಿದೆ.', eta: 'ಸುಮಾರು {m} ನಿಮಿಷ', same_again: 'ಕಳೆದ ಬಾರಿಯಂತೆ', goes_well: 'ಇದರ ಜೊತೆ ಚೆನ್ನಾಗಿರುತ್ತದೆ', note: 'ಸೂಚನೆ', pay_full: 'ಪೂರ್ತಿ ಬಿಲ್ {a} ಪಾವತಿಸಿ', pay_share: 'ನನ್ನ ಐಟಂ {a} ಪಾವತಿಸಿ', pay_staff: 'ವೇಟರ್ ಅಥವಾ ಕೌಂಟರ್‌ನಲ್ಲಿ ಪಾವತಿಸಿ', bill_settled: 'ಬಿಲ್ ಪಾವತಿಯಾಗಿದೆ — ಧನ್ಯವಾದಗಳು!', no_bill: 'ಇನ್ನೂ ಬಿಲ್ ಇಲ್ಲ.', your_app_shows: 'ನಿಮ್ಮ UPI ಆ್ಯಪ್ ತೋರಿಸುವ ಹೆಸರು: {b}', thats: 'ಅದು {c} ಖಾತೆ.', open_app: 'UPI ಆ್ಯಪ್ ತೆರೆಯಿರಿ', other_phone: 'ಇನ್ನೊಂದು ಫೋನ್‌ನಿಂದ ಪಾವತಿ (QR)', pickup: 'ಪಿಕಪ್ ಸಮಯ', now: 'ಸಿದ್ಧವಾದ ತಕ್ಷಣ', waitlist: 'ಕಾಯುವ ಪಟ್ಟಿಗೆ ಸೇರಿ', guests: 'ಎಷ್ಟು ಜನ?', join: 'ಸೇರಿ', on_list: 'ನೀವು ಕಾಯುವ ಪಟ್ಟಿಯಲ್ಲಿದ್ದೀರಿ', keep_open: 'ಈ ಪುಟ ತೆರೆದಿಡಿ — ಟೇಬಲ್ ಸಿದ್ಧವಾದಾಗ ತೋರಿಸುತ್ತದೆ.', table_ready: 'ನಿಮ್ಮ ಟೇಬಲ್ ಸಿದ್ಧ! ಪ್ರವೇಶದ್ವಾರಕ್ಕೆ ಬನ್ನಿ.', seated: 'ಸ್ವಾಗತ! ಊಟ ಆನಂದಿಸಿ.', points: 'ನಿಮ್ಮ ಬಳಿ {p} ಪಾಯಿಂಟ್‌ಗಳಿವೆ', pay_check: 'ಪಾವತಿಸುವ ಮೊದಲು ಹೆಸರು {c} ಎಂದು ಪರಿಶೀಲಿಸಿ.', bill_asked: 'ಬಿಲ್ ಕೇಳಲಾಗಿದೆ — ವೇಟರ್ ಬರುತ್ತಿದ್ದಾರೆ.', share_wait: 'ಪಾವತಿ ಪರಿಶೀಲನೆಗೆ ಕಳುಹಿಸಲಾಗಿದೆ…', share_ok: 'ಪಾವತಿ ಸಿಕ್ಕಿದೆ ✓', none_left: 'ಪಾವತಿಸಲು ಏನೂ ಇಲ್ಲ.', back: 'ಹಿಂದೆ', no_items: 'ಏನೂ ಇಲ್ಲ.', err: 'ಕಳುಹಿಸಲು ಆಗಲಿಲ್ಲ. ಇಂಟರ್ನೆಟ್ ಪರಿಶೀಲಿಸಿ ಅಥವಾ ವೇಟರ್ ಕರೆಯಿರಿ.', menu_only: 'ವೇಟರ್ ಆರ್ಡರ್ ತೆಗೆದುಕೊಳ್ಳುತ್ತಾರೆ.', room_out: 'ಈ ಕೊಠಡಿ ಚೆಕ್-ಇನ್ ಆಗಿಲ್ಲ. ಫ್ರಂಟ್ ಡೆಸ್ಕ್ ಕರೆಯಿರಿ.', demo: 'ಡೆಮೊ ಫೋನ್ — ಲೊಕೇಶನ್ ಪರಿಶೀಲನೆ ಇಲ್ಲ.', min_left: 'ಇನ್ನೂ {s} ಸೆಕೆಂಡ್ ರದ್ದು ಮಾಡಬಹುದು.', more_ord: 'ಹಿಂದಿನ ಆರ್ಡರ್‌ಗಳು' },
    hi: { adult: 'मैं पुष्टि करता/करती हूँ कि मेरी उम्र {a} साल या उससे ज़्यादा है (शराब)', adult_need: 'शराब ऑर्डर करने के लिए उम्र की पुष्टि करें।', need_name: 'कृपया अपना नाम लिखें।', need_mobile: 'कृपया 10 अंकों का मोबाइल नंबर लिखें।', prep_counter: '👨‍🍳 काउंटर पर भुगतान होते ही तैयारी शुरू होगी।', prep_upi: '👨‍🍳 भुगतान कन्फ़र्म होते ही तैयारी शुरू होगी।', prep_started: '✅ भुगतान मिला — तैयारी शुरू हो गई!', bill_pay: 'बिल देखें और भुगतान करें', bill_now: 'आपकी टेबल का बिल', upi_off: 'फ़ोन से UPI भुगतान अभी चालू नहीं है। वेटर या काउंटर पर भुगतान करें।', sending: 'किचन भेजा जा रहा है…', next_auto: 'आपका ऑर्डर सीधे किचन जाएगा। भुगतान आख़िर में।', menu: 'मेनू', search: 'डिश खोजें', veg: 'सिर्फ़ वेज', popular: 'लोकप्रिय', add: 'जोड़ें', view_cart: 'ऑर्डर देखें', items: 'आइटम', your_order: 'आपका ऑर्डर', place: 'ऑर्डर भेजें', pay_upi: '{a} अभी UPI से दें', pay_counter: 'काउंटर पर भुगतान', parcel: 'पार्सल', name: 'आपका नाम', mobile: 'मोबाइल नंबर', mobile_opt: 'मोबाइल नंबर (वैकल्पिक)', offers: '{c} के ऑफ़र WhatsApp पर भेजें', mob_note: 'हम आपका नंबर सिर्फ़ इस ऑर्डर का बिल और अपडेट भेजने के लिए लेते हैं।', subtotal: 'उप-योग', packing: 'पैकिंग चार्ज', tax: 'टैक्स', roundoff: 'राउंड ऑफ़', total: 'कुल', next_prepaid: 'भुगतान के बाद किचन शुरू करेगा।', next_post: 'स्टाफ़ आकर आपका ऑर्डर कन्फ़र्म करेगा।', show_counter: 'यह कोड काउंटर पर दिखाएँ', counter_note: 'भुगतान के बाद ऑर्डर किचन जाएगा। {m} मिनट तक मान्य।', code_note: 'यह कोड वेटर को दिखाएँ', waiting_staff: 'वेटर अभी कन्फ़र्म करेंगे।', paid_q: 'भुगतान के बाद “मैंने भुगतान किया” दबाएँ', ive_paid: 'मैंने भुगतान किया', utr: 'UPI रेफ़रेंस (12 अंक, वैकल्पिक)', checking: 'आपका भुगतान जाँचा जा रहा है…', not_rec: 'आपका भुगतान नहीं मिला। कृपया काउंटर पर भुगतान करें।', t5: 'अगर पैसा कट गया है तो बैंक 5 दिन में अपने-आप लौटाएगा (RBI नियम)।', placed: 'ऑर्डर हो गया', confirmed: 'कन्फ़र्म', paid: 'भुगतान हुआ', preparing: 'बन रहा है', ready: 'तैयार!', served: 'परोसा गया', collected: 'ले लिया', add_more: 'और जोड़ें', call_waiter: 'वेटर बुलाएँ', water: 'पानी', cutlery: 'चम्मच', ask_bill: 'बिल माँगें', my_bill: 'टेबल बिल', token: 'टोकन', rate: 'कैसा लगा?', thanks: 'धन्यवाद!', cancel: 'ऑर्डर रद्द करें', closed: 'अभी बंद है', opens: '{h} बजे खुलेगा', paused: 'फ़ोन से ऑर्डर अभी रुका है। स्टाफ़ से पूछें।', off: 'फ़ोन से ऑर्डर अभी उपलब्ध नहीं। स्टाफ़ से पूछें।', expired_qr: 'यह QR कोड अब मान्य नहीं है। स्टाफ़ से पूछें।', allow_loc: '{c} के अंदर होने की पुष्टि के लिए लोकेशन दें', allow_btn: 'अनुमति दें, मेनू खोलें', loc_why: 'सिर्फ़ एक बार जाँच के लिए। सेव नहीं होता।', staff_code: 'आज का कोड स्टाफ़ से पूछें', enter_code: 'आज का कोड डालें', too_far: 'यह मेनू सिर्फ़ {c} के अंदर चलता है।', low_acc: 'लोकेशन साफ़ नहीं है। सटीक लोकेशन चालू करें।', denied: 'लोकेशन की अनुमति दें — या आज का कोड पूछें।', try_again: 'फिर कोशिश करें', ask_waiter: 'वेटर से कहें', finished: 'आज ख़त्म', sent: 'भेज दिया — कोई आ रहा है।', already: 'पहले ही भेजा — कोई आ रहा है।', rejected: 'आपका ऑर्डर कन्फ़र्म नहीं हुआ। वेटर बुलाएँ।', expired: 'ऑर्डर की समय-सीमा ख़त्म। फिर से ऑर्डर करें।', cancelled: 'ऑर्डर रद्द हुआ।', eta: 'लगभग {m} मिनट', same_again: 'पिछली बार जैसा', goes_well: 'इसके साथ अच्छा', note: 'निर्देश', pay_full: 'पूरा बिल {a} दें', pay_share: 'मेरे आइटम {a} दें', pay_staff: 'वेटर या काउंटर पर भुगतान', bill_settled: 'बिल चुका दिया — धन्यवाद!', no_bill: 'अभी कोई बिल नहीं।', your_app_shows: 'आपका UPI ऐप यह नाम दिखाएगा: {b}', thats: 'यह {c} का खाता है।', open_app: 'UPI ऐप खोलें', other_phone: 'दूसरे फ़ोन से भुगतान (QR)', pickup: 'पिकअप समय', now: 'तैयार होते ही', waitlist: 'वेटलिस्ट में जुड़ें', guests: 'कितने लोग?', join: 'जुड़ें', on_list: 'आप वेटलिस्ट में हैं', keep_open: 'यह पेज खुला रखें — टेबल तैयार होने पर दिखेगा।', table_ready: 'आपकी टेबल तैयार है! प्रवेश द्वार पर आएँ।', seated: 'स्वागत है! भोजन का आनंद लें।', points: 'आपके {p} पॉइंट हैं', pay_check: 'भुगतान से पहले नाम {c} है, यह देख लें।', bill_asked: 'बिल माँगा — वेटर आ रहे हैं।', share_wait: 'भुगतान जाँच के लिए भेजा…', share_ok: 'भुगतान मिला ✓', none_left: 'कुछ बाक़ी नहीं।', back: 'वापस', no_items: 'कुछ नहीं।', err: 'भेजा नहीं जा सका। इंटरनेट जाँचें या वेटर बुलाएँ।', menu_only: 'वेटर ऑर्डर लेंगे।', room_out: 'यह कमरा चेक-इन नहीं है। फ़्रंट डेस्क को बुलाएँ।', demo: 'डेमो फ़ोन — लोकेशन जाँच नहीं।', min_left: '{s} सेकंड तक रद्द कर सकते हैं।', more_ord: 'पिछले ऑर्डर' },
  };
  const store = (() => { try { const k = `cjm.${CID}.${KEY}`; return { get: () => JSON.parse(localStorage.getItem(k) || '{}'), set: (v) => localStorage.setItem(k, JSON.stringify(v)) }; } catch (e) { return { get: () => ({}), set: () => {} }; } })();
  const mem = Object.assign({ orders: [], lang: '', cart: {}, notes: {} }, (() => { try { return store.get(); } catch (e) { return {}; } })());
  const keep = () => { try { store.set({ orders: mem.orders.slice(-12), lang: mem.lang, name: mem.name, phone: mem.phone, last: mem.last, waits: mem.waits, pays: mem.pays }); } catch (e) { /* private mode */ } };
  let LANG = mem.lang || ((navigator.language || '').startsWith('kn') ? 'kn' : (navigator.language || '').startsWith('hi') ? 'hi' : 'en');
  const t = (k, v = {}) => String((T[LANG] && T[LANG][k]) || T.en[k] || k).replace(/\{(\w+)\}/g, (_, x) => (v[x] ?? ''));
  const dev = (() => { try { let d = localStorage.getItem('cjm.dev'); if (!d) { d = rid(16); localStorage.setItem('cjm.dev', d); } return d; } catch (e) { return 'x'; } })();
  function rid(n) { const c = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'; const a = new Uint8Array(n); crypto.getRandomValues(a); return Array.from(a, (x) => c[x % c.length]).join(''); }
  function toast(msg) { const e = $('#m-toast'); e.textContent = msg; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 2800); }
  function beep() { try { const ctx = beep.c || (beep.c = new (window.AudioContext || window.webkitAudioContext)()); [0, .22, .44].forEach((s) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = 880; g.gain.setValueAtTime(.0001, ctx.currentTime + s); g.gain.exponentialRampToValueAtTime(.25, ctx.currentTime + s + .02); g.gain.exponentialRampToValueAtTime(.0001, ctx.currentTime + s + .18); o.connect(g).connect(ctx.destination); o.start(ctx.currentTime + s); o.stop(ctx.currentTime + s + .2); }); } catch (e) { /* no audio */ } try { navigator.vibrate && navigator.vibrate([300, 120, 300, 120, 300]); } catch (e) { /* ignore */ } }

  /* ---------------- database ---------------- */
  // Firestore REST values
  const toFs = (v) => {
    if (v === null || v === undefined) return { nullValue: null };
    if (typeof v === 'boolean') return { booleanValue: v };
    if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
    if (typeof v === 'string') return { stringValue: v };
    if (Array.isArray(v)) return { arrayValue: { values: v.map(toFs) } };
    return { mapValue: { fields: Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, toFs(x)])) } };
  };
  const fromFs = (v) => {
    if (!v) return null;
    if ('stringValue' in v) return v.stringValue; if ('integerValue' in v) return Number(v.integerValue); if ('doubleValue' in v) return v.doubleValue;
    if ('booleanValue' in v) return v.booleanValue; if ('nullValue' in v) return null; if ('timestampValue' in v) return Date.parse(v.timestampValue);
    if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromFs);
    if ('mapValue' in v) return Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, fromFs(x)]));
    return null;
  };
  const BASE = window.FIREBASE_EMULATOR ? 'http://127.0.0.1:8080/v1' : 'https://firestore.googleapis.com/v1';
  const DB = `projects/${CFG.projectId}/databases/(default)/documents`;
  const docName = (path) => `${DB}/cafes/${CID}/${path}`;
  let appCheck = null;
  async function getAppCheck() {
    // only used if the café switches on App Check enforcement for the database
    const site = window.APPCHECK_SITE_KEY; if (!site || window.FIREBASE_EMULATOR) return null;
    if (appCheck && appCheck.until > Date.now()) return appCheck.token;
    await new Promise((res, rej) => { const s = document.createElement('script'); s.src = `https://www.google.com/recaptcha/enterprise.js?render=${encodeURIComponent(site)}`; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
    const tok = await new Promise((res) => window.grecaptcha.enterprise.ready(() => window.grecaptcha.enterprise.execute(site, { action: 'fire_app_check' }).then(res)));
    const r = await fetch(`https://content-firebaseappcheck.googleapis.com/v1/projects/${CFG.projectId}/apps/${CFG.appId}:exchangeRecaptchaEnterpriseToken?key=${CFG.apiKey}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ recaptchaEnterpriseToken: tok }) });
    const j = await r.json(); if (!j.token) return null;
    appCheck = { token: j.token, until: Date.now() + (parseInt(j.ttl, 10) || 3600) * 900 };
    return j.token;
  }
  async function rest(url, opt = {}, again = true) {
    const headers = { ...(opt.headers || {}) };
    if (appCheck) headers['X-Firebase-AppCheck'] = appCheck.token;
    const r = await fetch(url, { ...opt, headers, cache: 'no-store', referrerPolicy: 'no-referrer' });
    if ((r.status === 401 || r.status === 403) && again && !appCheck) {
      const body = await r.clone().text();
      if (/app ?check/i.test(body)) { try { if (await getAppCheck()) return rest(url, opt, false); } catch (e) { /* fall through */ } }
    }
    return r;
  }
  const RestDB = {
    async get(path) {
      const r = await rest(`${BASE}/${docName(path)}?key=${CFG.apiKey}`);
      if (r.status === 404) return null;
      if (!r.ok) throw Object.assign(new Error('read'), { code: r.status });
      const j = await r.json(); return fromFs({ mapValue: { fields: j.fields || {} } });
    },
    async commit(writes) {
      const out = writes.map((w) => {
        const now = Object.keys(w.data).filter((k) => w.data[k] === '__now');
        const data = Object.fromEntries(Object.entries(w.data).filter(([k]) => !now.includes(k)));
        const fs = { update: { name: docName(w.path), fields: toFs(data).mapValue.fields } };
        if (w.op === 'create') fs.currentDocument = { exists: false };
        if (w.op === 'update') { fs.currentDocument = { exists: true }; fs.updateMask = { fieldPaths: Object.keys(w.data) }; }
        if (w.op === 'merge') fs.updateMask = { fieldPaths: Object.keys(w.data) };
        if (now.length) fs.updateTransforms = now.map((f) => ({ fieldPath: f, setToServerValue: 'REQUEST_TIME' }));
        return fs;
      });
      const r = await rest(`${BASE}/${DB}:commit?key=${CFG.apiKey}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ writes: out }) });
      if (!r.ok) throw Object.assign(new Error('write'), { code: r.status });
      return true;
    },
  };
  // the café app's built-in demo phone: the app answers instead of the database
  const pend = {};
  window.addEventListener('message', (e) => { if (e.origin === location.origin && e.data && e.data.cj === 'qr-r' && pend[e.data.rid]) { pend[e.data.rid](e.data); delete pend[e.data.rid]; } });
  const ask = (m) => new Promise((res, rej) => { const id = rid(8); pend[id] = (d) => (d.error ? rej(Object.assign(new Error(d.error), { code: 403, why: d.error })) : res(d)); window.parent.postMessage({ cj: 'qr', rid: id, ...m }, location.origin); setTimeout(() => { if (pend[id]) { delete pend[id]; rej(new Error('timeout')); } }, 5000); });
  const BridgeDB = { get: async (path) => (await ask({ op: 'get', path })).doc, commit: async (writes) => { await ask({ op: 'commit', writes }); return true; } };
  const db = DEMO && window.parent !== window ? BridgeDB : RestDB;

  /* ---------------- state ---------------- */
  const S = { scr: 'load', cfg: null, day: null, menu: null, avail: null, pay: null, place: null, fix: null, scode: '', cat: '', q: '', veg: false, busy: false, err: '' };
  const money = (n) => { const m = S.menu || {}; const d = Number.isFinite(m.dec) ? m.dec : 0; return `${m.sym || '₹'}${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d })}`; };
  const r2 = (n) => Math.round(n * 100) / 100;
  const shown = (n) => { const d = Number.isFinite(S.menu?.dec) ? S.menu.dec : 0; const f = 10 ** d; return Math.round(n * f) / f; };
  const mode = () => S.place?.mode || 'view';
  const prepaid = () => ['cpre', 'tpre', 'take'].includes(mode());
  const noCheck = () => (S.cfg?.check || (S.cfg?.every ? 'every' : 'none')) === 'none';
  const postpaid = () => ['tpost', 'room'].includes(mode());
  const atTable = () => ['tpre', 'tpost', 'room'].includes(mode());
  const isOpen = () => { const d = S.day || {}; return d.openMs > 0 && Date.now() < d.openMs + 20 * 3600e3 && (d.closeMs || 0) <= d.openMs; };
  const outSet = () => new Set(S.avail?.out || []);
  const item = (id) => (S.menu?.items || []).find((x) => x.id === id);
  const canOrder = (it) => it && !it.s && !outSet().has(it.id);
  const cartList = () => Object.entries(mem.cart).filter(([id, q]) => q > 0 && item(id)).map(([id, q]) => ({ it: item(id), q, note: mem.notes[id] || '' }));
  const cartCount = () => cartList().reduce((a, x) => a + x.q, 0);
  function totals(lines, parcel) {
    const m = S.menu || {};
    const sub = r2(lines.reduce((a, l) => a + l.q * l.it.p, 0));
    const n = lines.reduce((a, l) => a + l.q, 0);
    const packing = parcel && m.packing ? r2(m.perItem ? m.packing * n : m.packing) : 0;
    const tax = r2((sub * (Number(m.tax) || 0)) / 100);
    const total = r2(sub + tax + packing);
    return { sub, tax, packing, total, shown: shown(total) };
  }
  function rows(tt) {
    const m = S.menu || {}; const out = [[t('subtotal'), tt.sub]];
    if (tt.packing) out.push([t('packing'), tt.packing]);
    if (tt.tax) { if (m.split) { const h = r2(tt.tax / 2); out.push([`CGST (${m.tax / 2}%)`, h], [`SGST (${m.tax / 2}%)`, r2(tt.tax - h)]); } else out.push([`${t('tax')} (${m.tax}%)`, tt.tax]); }
    const ro = r2(tt.shown - tt.total); if (ro) out.push([t('roundoff'), ro]);
    return out;
  }

  /* ---------------- location ---------------- */
  function metres(a, b) { const R = 6371000, r = (d) => (d * Math.PI) / 180; const dLat = r(b.lat - a.lat), dLng = r(b.lng - a.lng); const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLng / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); }
  function verdict(fix) {
    const g = S.cfg?.geo; if (!g) return { ok: false, why: 'nogeo' };
    if (!fix) return { ok: false, why: 'denied' };
    if (fix.acc > 500) return { ok: false, why: 'low_acc' };
    const d = metres(g, fix); return d <= g.r + Math.min(fix.acc, 100) ? { ok: true, d } : { ok: false, why: 'too_far', d };
  }
  function locate() {
    return new Promise((res) => {
      if (!navigator.geolocation) return res(null);
      navigator.geolocation.getCurrentPosition((p) => res({ lat: Math.round(p.coords.latitude * 1e6) / 1e6, lng: Math.round(p.coords.longitude * 1e6) / 1e6, acc: Math.round(p.coords.accuracy), at: Date.now() }), () => res(null), { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 });
    });
  }
  /** The proof sent with every order / call: GPS (checked again if older than 10 min) or today's staff code */
  async function proof() {
    if (DEMO) return { via: 'gps', gps: { lat: 0, lng: 0, acc: 1 } };
    if (!S.cfg?.locOn || !S.cfg?.geo) return { via: 'none' };   // the café hasn't switched the location lock on
    if (S.scode) return { via: 'code', scode: S.scode };
    if (!S.fix || Date.now() - S.fix.at > 10 * 60000) S.fix = await locate();
    const v = verdict(S.fix);
    if (!v.ok) { S.scr = 'where'; S.err = v.why; draw(); throw Object.assign(new Error('where'), { where: true }); }
    return { via: 'gps', gps: { lat: S.fix.lat, lng: S.fix.lng, acc: Math.max(1, Math.min(500, S.fix.acc)) } };
  }

  /* ---------------- start ---------------- */
  async function boot() {
    if (!CID || !KEY || (!CFG.apiKey && !DEMO)) { S.scr = 'bad'; return draw(); }
    try {
      const [cfg, place, menu, avail, pay, day] = await Promise.all(['public/qr', `qrPub/${KEY}`, 'public/menu', 'public/avail', 'public/pay', 'public/day'].map((p) => db.get(p).catch((e) => (p === `qrPub/${KEY}` ? Promise.reject(e) : null))));
      Object.assign(S, { cfg: cfg || {}, place, menu: menu || { items: [], cats: [] }, avail, pay, day });
    } catch (e) { S.scr = 'neterr'; return draw(); }
    if (S.cfg.accent) document.documentElement.style.setProperty('--accent', S.cfg.accent);
    document.title = `${S.cfg.name || 'Menu'} · ${S.place?.label || ''}`;
    if (!S.place || !S.place.on) { S.scr = 'bad'; return draw(); }
    if (!S.cfg.on) { S.scr = 'off'; return draw(); }
    if (mode() === 'wait') { S.scr = (mem.waits || []).length ? 'waitst' : 'wait'; }
    else if (mem.orders.length && !location.hash.includes('fresh')) S.scr = 'track';
    else S.scr = 'menu';
    // strict location lock: nothing opens outside (or ask for today's staff code)
    if (!DEMO && S.cfg.locOn && S.cfg.geo) {
      S.fix = await locate(); const v = verdict(S.fix);
      if (!v.ok) { S.next = S.scr; S.scr = 'where'; S.err = v.why; }
    }
    draw(); poll();
  }

  /* ---------------- screens ---------------- */
  const head = () => `<header class="m-head"><div class="m-brand"><h1>${esc(S.cfg?.name || '')}</h1><small><span class="m-place">${esc(S.place?.label || '')}</span></small></div>
    <div class="m-lang" role="group" aria-label="Language">${['en', 'kn', 'hi'].map((l) => `<button data-a="lang" data-l="${l}" class="${LANG === l ? 'on' : ''}" aria-pressed="${LANG === l}">${{ en: 'EN', kn: 'ಕ', hi: 'हि' }[l]}</button>`).join('')}</div></header>${DEMO ? `<p class="note sm">${esc(t('demo'))}</p>` : ''}`;
  const dietDot = (it) => (it.d ? `<i class="diet ${esc(it.d)}" aria-label="${esc(it.d)}"></i>` : '');
  const thumb = (it) => (it.t && /^data:image\/(webp|jpeg|png);base64,/.test(it.t) ? `<img src="${esc(it.t)}" alt="" loading="lazy">` : `<span class="ph" aria-hidden="true">${esc((it.n || '?')[0])}</span>`);
  function stepper(it) {
    const q = mem.cart[it.id] || 0;
    if (!canOrder(it)) return `<span class="sm muted">${esc(it.s ? t('ask_waiter') : t('finished'))}</span>`;
    if (mode() === 'view') return '';
    return q ? `<span class="step"><button data-a="dec" data-id="${esc(it.id)}" aria-label="−">−</button><b>${q}</b><button data-a="inc" data-id="${esc(it.id)}" aria-label="+">+</button></span>` : `<button class="add" data-a="inc" data-id="${esc(it.id)}">${esc(t('add'))}</button>`;
  }
  function menuScreen() {
    const m = S.menu || { items: [] };
    const q = S.q.trim().toLowerCase();
    let list = m.items.filter((it) => (!S.veg || it.d === 'veg' || (!it.d)) && (!q || it.n.toLowerCase().includes(q)));
    if (S.cat === '★') list = list.filter((it) => it.pop);
    else if (S.cat) list = list.filter((it) => it.c === S.cat);
    const cats = [...new Set(list.map((it) => it.c))];
    const closed = !isOpen() || S.cfg.paused;
    const last = (mem.last || []).filter((x) => item(x.id) && canOrder(item(x.id)));
    const n = cartCount(), tt = totals(cartList(), mode() === 'take');
    return `${head()}
      ${closed ? `<div class="note warn">${esc(S.cfg.paused ? t('paused') : t('closed'))}${!S.cfg.paused && S.cfg.open != null ? ` · ${esc(t('opens', { h: `${S.cfg.open}:00` }))}` : ''}</div>` : ''}
      ${mode() === 'view' ? `<p class="note">${esc(t('menu_only'))}</p>` : `<p class="muted sm">${esc(prepaid() ? t('next_prepaid') : noCheck() ? t('next_auto') : t('next_post'))}${S.avail?.eta ? ` · ${esc(t('eta', { m: S.avail.eta }))}` : ''}</p>`}
      ${last.length && !n && mode() !== 'view' ? `<button class="btn block" data-a="again">↻ ${esc(t('same_again'))} · ${esc(last.map((x) => `${x.q}× ${item(x.id).n}`).join(', ').slice(0, 60))}</button>` : ''}
      <div class="m-tools"><input type="search" data-i="q" value="${esc(S.q)}" placeholder="${esc(t('search'))}" aria-label="${esc(t('search'))}"><button class="m-veg ${S.veg ? 'on' : ''}" data-a="veg" aria-pressed="${S.veg}"><i class="diet veg"></i>${esc(t('veg'))}</button></div>
      <nav class="m-cats" aria-label="${esc(t('menu'))}"><button class="${!S.cat ? 'on' : ''}" data-a="cat" data-c="">${esc(t('menu'))}</button>${m.items.some((x) => x.pop) ? `<button class="${S.cat === '★' ? 'on' : ''}" data-a="cat" data-c="★">★ ${esc(t('popular'))}</button>` : ''}${(m.cats || []).map((c) => `<button class="${S.cat === c ? 'on' : ''}" data-a="cat" data-c="${esc(c)}">${esc(c)}</button>`).join('')}</nav>
      ${cats.map((c) => `<h2 class="m-sec">${esc(c)}</h2>${list.filter((it) => it.c === c).map((it) => `<div class="item ${canOrder(it) ? '' : 'off'}">${thumb(it)}<div><div class="nm">${dietDot(it)}${esc(it.n)}${it.pop ? `<span class="tag">★</span>` : ''}${it.a ? `<span class="tag">18+</span>` : ''}</div><div class="pr">${money(it.p)}</div></div>${stepper(it)}</div>`).join('')}`).join('') || `<p class="muted">${esc(t('no_items'))}</p>`}
      ${callsHtml()}
      ${mem.orders.length ? `<p class="center"><button class="link" data-a="go" data-s="track">${esc(t('more_ord'))} →</button></p>` : ''}
      ${postpaid() && mem.orders.length && !n ? `<div class="bar"><div><button class="btn primary" data-a="go" data-s="bill">${esc(t('bill_pay'))}</button></div></div>` : ''}
      ${n && !closed && mode() !== 'view' ? `<div class="bar"><div><button class="btn primary" data-a="go" data-s="cart">${esc(t('view_cart'))} · ${n} ${esc(t('items'))} · ${money(tt.shown)}</button></div></div>` : ''}`;
  }
  function callsHtml() {
    if (!atTable() && mode() !== 'view') return '';
    return `<section class="card"><div class="calls">${[['waiter', 'call_waiter'], ['water', 'water'], ['cutlery', 'cutlery'], ...(postpaid() || mode() === 'view' ? [['bill', 'ask_bill']] : [])].map(([k, w]) => `<button class="btn" data-a="call" data-t="${k}">${esc(t(w))}</button>`).join('')}</div>
      ${postpaid() ? `<button class="link" data-a="go" data-s="bill">${esc(t('my_bill'))} →</button>` : ''}</section>`;
  }
    function cartScreen() {
    const lines = cartList();
    if (!lines.length) { S.scr = 'menu'; return menuScreen(); }
    const parcel = mode() === 'take' || !!S.parcel;
    const tt = totals(lines, parcel);
    const have = new Set(lines.map((l) => l.it.id));
    const sug = [...new Set(lines.flatMap((l) => l.it.pair || []))].filter((id) => !have.has(id) && canOrder(item(id))).slice(0, 3).map(item);
    const upi = prepaid() && S.cfg.upiOn && S.pay?.ok && S.pay?.vpa;
    const slots = []; if ((parcel) && S.cfg.pickupOn) { const d = new Date(); d.setSeconds(0, 0); d.setMinutes(Math.ceil((d.getMinutes() + 20) / 15) * 15); for (let i = 0; i < 12; i++) { slots.push(new Date(d)); d.setMinutes(d.getMinutes() + 15); } }
    return `${head()}<button class="link" data-a="go" data-s="menu">← ${esc(t('back'))}</button>
      <section class="card"><h2>${esc(t('your_order'))}</h2>
        ${lines.map((l) => `<div class="item"><div></div><div><div class="nm">${dietDot(l.it)}${esc(l.it.n)}</div><div class="pr">${money(l.it.p * l.q)}</div>
          <div class="chips">${['Less spicy', 'No onion', 'No garlic', 'Jain', 'Less sugar'].map((c) => `<button class="chip ${(mem.notes[l.it.id] || '').includes(c) ? 'on' : ''}" data-a="note" data-id="${esc(l.it.id)}" data-n="${esc(c)}">${esc(c)}</button>`).join('')}</div></div>${stepper(l.it)}</div>`).join('')}
        ${sug.length ? `<p class="sm muted">${esc(t('goes_well'))}</p><div class="chips">${sug.map((it) => `<button class="chip" data-a="inc" data-id="${esc(it.id)}">+ ${esc(it.n)} · ${money(it.p)}</button>`).join('')}</div>` : ''}
      </section>
      <form class="card" data-f="order" autocomplete="on">
        ${['cpre', 'tpre'].includes(mode()) ? `<label class="check"><input type="checkbox" name="parcel" data-a="parcel" ${S.parcel ? 'checked' : ''}><span>${esc(t('parcel'))}</span></label>` : ''}
        ${slots.length ? `<label class="field"><span>${esc(t('pickup'))}</span><select name="pick"><option value="">${esc(t('now'))}</option>${slots.map((d) => `<option value="${d.getTime()}">${d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</option>`).join('')}</select></label>` : ''}
        <label class="field"><span>${esc(t('name'))}</span><input name="name" maxlength="30" required value="${esc(mem.name || '')}" autocomplete="given-name"></label>
        <label class="field"><span>${esc(t('mobile'))}</span><input name="phone" type="tel" inputmode="numeric" maxlength="10" pattern="[6-9][0-9]{9}" required value="${esc(mem.phone || '')}" autocomplete="tel-national"></label>
        <p class="sm muted">${esc(t('mob_note'))}</p>
        <label class="check"><input type="checkbox" name="offers"><span class="sm">${esc(t('offers', { c: S.cfg.name || '' }))}</span></label>
        ${lines.some((l) => l.it.a) ? `<label class="check adult"><input type="checkbox" name="adult" required><span><b>🔞 ${esc(t('adult', { a: S.cfg.minAge || 18 }))}</b></span></label>` : ''}
        ${rows(tt).map(([k, v]) => `<div class="line sm"><span>${esc(k)}</span><span>${money(v)}</span></div>`).join('')}
        <div class="line total"><span>${esc(t('total'))}</span><span>${money(tt.shown)}</span></div>
        <p class="sm muted">${esc(prepaid() ? t('next_prepaid') : noCheck() ? t('next_auto') : t('next_post'))}</p>
        ${S.err ? `<p class="neg">${esc(S.err)}</p>` : ''}
        <div class="stack">${prepaid() ? `${upi ? `<button class="btn primary block" name="how" value="upi" ${S.busy ? 'disabled' : ''}>${esc(t('pay_upi', { a: money(tt.shown) }))}</button>` : ''}<button class="btn ${upi ? '' : 'primary'} block" name="how" value="counter" ${S.busy ? 'disabled' : ''}>${esc(t('pay_counter'))}</button>`
          : `<button class="btn primary block" name="how" value="later" ${S.busy ? 'disabled' : ''}>${esc(t('place'))}</button>`}</div>
      </form>`;
  }
  function whereScreen() {
    const why = S.err;
    const msg = why === 'too_far' ? t('too_far', { c: S.cfg.name }) : why === 'low_acc' ? t('low_acc') : why === 'denied' ? t('denied') : why === 'nogeo' ? t('staff_code') : t('allow_loc', { c: S.cfg.name });
    return `${head()}<section class="card stack"><h2>${esc(t('allow_loc', { c: S.cfg.name || '' }))}</h2><p class="muted sm">${esc(t('loc_why'))}</p>
      ${why ? `<p class="note ${why === 'too_far' ? 'bad' : 'warn'}">${esc(msg)}</p>` : ''}
      ${S.cfg.geo ? `<button class="btn primary block" data-a="locate">${esc(why ? t('try_again') : t('allow_btn'))}</button>` : ''}
      ${S.cfg.codeOn === true ? `<form data-f="code" class="stack" autocomplete="off"><label class="field"><span>${esc(t('enter_code'))}</span><input name="code" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" required></label><button class="btn block">${esc(t('staff_code'))} →</button></form>` : ''}
    </section>`;
  }
  /* --------- my orders: pay, code, tracking --------- */
  const myOrders = () => mem.orders.map((o) => S.ord?.[o.id] ? { ...o, ...S.ord[o.id] } : o).reverse();
  function stepsFor(o) {
    const pre = ['cpre', 'tpre', 'take'].includes(o.mode);
    const relOk = o.os === 'released';
    const st = o.kst || 'new';
    const s = [[t('placed'), true], [pre ? t('paid') : t('confirmed'), relOk], [t('preparing'), relOk && ['cooking', 'ready', 'served'].includes(st)], [t('ready'), relOk && ['ready', 'served'].includes(st)], [o.mode === 'cpre' || o.mode === 'take' ? t('collected') : t('served'), relOk && st === 'served']];
    const nowI = s.findIndex(([, d]) => !d);
    return `<ol class="track">${s.map(([w, d], i) => `<li class="${d ? 'done' : i === nowI ? 'now' : ''}"><i>${d ? '✓' : i + 1}</i>${esc(w)}</li>`).join('')}</ol>`;
  }
  function upiLinks(amount, note) {
    const p = S.pay || {};
    const q = `pa=${encodeURIComponent(p.vpa)}&pn=${encodeURIComponent(p.pn || S.cfg.name || '')}&am=${Number(amount).toFixed(2)}&cu=INR&tn=${encodeURIComponent(String(note).slice(0, 50))}`;
    return { any: `upi://pay?${q}`, gpay: `gpay://upi/pay?${q}`, phonepe: `phonepe://pay?${q}`, paytm: `paytmmp://pay?${q}` };
  }
  function payBox(amount, note, after) {
    const L = upiLinks(amount, note), p = S.pay || {};
    return `<div class="stack"><p class="center"><b style="font-size:1.6rem">${money(amount)}</b></p>
      ${p.bank ? `<p class="trust">🔒 <span>${esc(t('your_app_shows', { b: p.bank }))} ${esc(t('thats', { c: S.cfg.name }))}</span></p>` : `<p class="trust">🔒 <span>${esc(t('pay_check', { c: S.cfg.name }))}</span></p>`}
      ${isIOS ? `<a class="btn primary block" href="${esc(L.gpay)}">Google Pay</a><a class="btn block" href="${esc(L.phonepe)}">PhonePe</a><a class="btn block" href="${esc(L.paytm)}">Paytm</a>`
      : `<a class="btn primary block" href="${esc(L.any)}">${esc(t('open_app'))}</a>`}
      <button class="link" data-a="showqr" data-l="${esc(L.any)}">${esc(t('other_phone'))}</button><div id="qrbox"></div>
      <p class="sm muted">${esc(t('paid_q'))}</p>${after}</div>`;
  }
  function orderCard(o, first) {
    const pre = ['cpre', 'tpre', 'take'].includes(o.mode);
    let body = '';
    const age = Date.now() - (o.at || o.t0 || 0);
    if (o.os === 'rejected') body = `<p class="note bad">${esc(t('rejected'))}</p>`;
    else if (o.os === 'expired') body = `<p class="note warn">${esc(t('expired'))}</p>`;
    else if (o.os === 'cancelled') body = `<p class="note">${esc(t('cancelled'))}</p>`;
    else if (o.ps === 'not_received') body = `<p class="note bad">${esc(t('not_rec'))}</p><p class="sm muted">${esc(t('t5'))}</p><p class="big-code">${esc(o.code)}</p><p class="center muted sm">${esc(t('show_counter'))}</p>`;
    else if (o.os === 'released') {
      body = `${pre && o.kst !== 'ready' && o.kst !== 'served' ? `<p class="note ok"><b>${esc(t('prep_started'))}</b></p>` : ''}${o.tok ? `<div class="token ${o.kst === 'ready' ? 'ready-flash' : ''}"><small>${esc(t('token'))}</small><b>${esc(o.tok)}</b></div>` : ''}${stepsFor(o)}
        ${o.kst === 'ready' ? `<p class="note ok"><b>${esc(t('ready'))}</b></p>` : S.avail?.eta && o.kst !== 'served' ? `<p class="muted sm">${esc(t('eta', { m: S.avail.eta }))}</p>` : ''}
        ${o.pts ? `<p class="sm">⭐ ${esc(t('points', { p: o.pts }))}</p>` : ''}
        ${(o.kst === 'served' || o.kst === 'ready' || age > 20 * 60000) && !o.fb ? `<div class="stack"><p class="center"><b>${esc(t('rate'))}</b></p><div class="stars">${[1, 2, 3, 4, 5].map((n) => `<button data-a="star" data-id="${esc(o.id)}" data-n="${n}" aria-label="${n}">★</button>`).join('')}</div></div>` : o.fb ? `<p class="center">${'★'.repeat(o.fb.s)} ${esc(t('thanks'))}</p>` : ''}`;
    } else if (pre && o.pay === 'upi' && o.ps === 'unpaid') {
      body = `<p class="note warn"><b>${esc(t('prep_upi'))}</b></p>` + payBox(o.total, `${S.cfg.name || ''} ${o.code}`, `<form data-f="claim" class="stack"><input type="hidden" name="id" value="${esc(o.id)}"><label class="field"><span>${esc(t('utr'))}</span><input name="utr" inputmode="numeric" maxlength="12" pattern="[0-9]{0,12}"></label><button class="btn ok block">${esc(t('ive_paid'))}</button></form>
        <button class="link" data-a="tocounter" data-id="${esc(o.id)}">${esc(t('pay_counter'))}</button>`);
    } else if (pre && o.ps === 'claimed') body = `<p class="note warn"><b>${esc(t('prep_upi'))}</b></p><div class="m-load" style="min-height:0"><span class="spin"></span><p>${esc(t('checking'))}</p></div><p class="big-code">${esc(o.code)}</p>`;
    else if (pre) body = `<p class="note warn"><b>${esc(t('prep_counter'))}</b></p><p class="center"><b>${esc(t('show_counter'))}</b></p><p class="big-code">${esc(o.code)}</p><p class="center"><b>${money(o.total)}</b> · ${esc(o.lbl)}</p><p class="center muted sm">${esc(t('counter_note', { m: S.cfg.holdMin || 15 }))}</p>`;
    else if ((S.cfg.check || (S.cfg.every ? 'every' : 'none')) === 'none') body = `<div class="m-load" style="min-height:0"><span class="spin"></span><p>${esc(t('sending'))}</p></div>`;
    else body = `<p class="center"><b>${esc(t('code_note'))}</b></p><p class="big-code">${esc(o.code)}</p><p class="center muted sm">${esc(t('waiting_staff'))}</p>`;
    const canCancel = ['placed', 'await'].includes(o.os) && ['unpaid', 'later'].includes(o.ps) && age < 58000;
    return `<section class="card ${first ? '' : 'sm'}"><div class="row"><b>${esc(o.lbl)}</b><span class="muted sm">${new Date(o.at || o.t0).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span></div>
      <p class="sm muted">${(o.items || []).map((i) => `${i.q}× ${esc(i.n)}`).join(', ')}</p>${body}
      ${canCancel ? `<p class="center"><button class="link" data-a="cancel" data-id="${esc(o.id)}">${esc(t('cancel'))}</button><br><small class="muted">${esc(t('min_left', { s: Math.max(1, Math.round((58000 - age) / 1000)) }))}</small></p>` : ''}</section>`;
  }
  function trackScreen() {
    const list = myOrders();
    if (!list.length) { S.scr = 'menu'; return menuScreen(); }
    const b = S.bill;
    const billCard = postpaid() && b && b.items && b.items.length ? `<section class="card"><div class="row"><b>${esc(t('bill_now'))}</b><b style="font-size:1.3rem">${money(b.total - (b.paid || 0))}</b></div>
      <button class="btn primary block" data-a="go" data-s="bill" style="margin-top:10px">${esc(t('bill_pay'))}</button></section>` : '';
    return `${head()}${billCard}${list.slice(0, 6).map((o, i) => orderCard(o, i === 0)).join('')}
      ${mode() !== 'wait' ? `<button class="btn block" data-a="go" data-s="menu">+ ${esc(t('add_more'))}</button>` : ''}${callsHtml()}`;
  }
  /* --------- pay-at-end bill on the phone --------- */
  function billScreen() {
    const b = S.bill;
    const mine = myOrders().filter((o) => o.os === 'released' && ['tpost', 'room'].includes(o.mode));
    let body;
    if (S.payNow) body = payBox(S.payNow.amt, `${S.cfg.name || ''} ${S.place.label}`, `<form data-f="paybill" class="stack"><label class="field"><span>${esc(t('utr'))}</span><input name="utr" inputmode="numeric" maxlength="12" pattern="[0-9]{0,12}"></label><button class="btn ok block">${esc(t('ive_paid'))}</button></form><button class="link" data-a="paycancel">${esc(t('back'))}</button>`);
    else if (!b || !b.items || !b.items.length) body = `<p class="note ${mine.length ? 'ok' : ''}">${esc(mine.length ? t('bill_settled') : b && b.occ === false ? t('room_out') : t('no_bill'))}</p>`;
    else {
      const mySub = mine.reduce((a, o) => a + (o.items || []).reduce((x, i) => x + i.q * (item(i.i)?.p ?? i.p), 0), 0);
      const sub = b.items.reduce((a, i) => a + i.q * i.p, 0) || 1;
      const myShare = shown(Math.min(b.total - (b.paid || 0), (mySub * b.total) / sub));
      const left = shown(Math.max(0, b.total - (b.paid || 0)));
      const pays = (mem.pays || []).map((y) => ({ ...y, ...(S.pays?.[y.id] || {}) }));
      body = `${b.items.map((i) => `<div class="line sm"><span>${i.q} × ${esc(i.n)}</span><span>${money(i.q * i.p)}</span></div>`).join('')}
        ${(b.rows || []).filter((r) => r.k !== 'Subtotal').map((r) => `<div class="line sm"><span>${esc(r.k)}</span><span>${money(r.v)}</span></div>`).join('')}
        <div class="line total"><span>${esc(t('total'))}</span><span>${money(b.total)}</span></div>
        ${b.paid ? `<div class="line pos"><span>${esc(t('share_ok'))}</span><span>−${money(b.paid)}</span></div>` : ''}
        ${pays.filter((y) => y.st === 'claimed').map((y) => `<p class="note">${esc(t('share_wait'))} ${money(y.amt)}</p>`).join('')}
        ${pays.filter((y) => y.st === 'no').map((y) => `<p class="note bad">${esc(t('not_rec'))} (${money(y.amt)})</p>`).join('')}
        ${b.asked ? `<p class="note">${esc(t('bill_asked'))}</p>` : ''}
        <div class="stack">${left <= 0 ? `<p class="note ok">${esc(t('none_left'))}</p>` : `${S.cfg.upiOn && S.pay?.ok ? `<button class="btn primary block" data-a="paybill" data-amt="${left}">${esc(t('pay_full', { a: money(left) }))}</button>${myShare > 0 && myShare < left - 0.5 ? `<button class="btn block" data-a="paybill" data-amt="${myShare}" data-share="1">${esc(t('pay_share', { a: money(myShare) }))}</button>` : ''}` : ''}
          ${S.cfg.upiOn && S.pay?.ok ? '' : `<p class="note warn">${esc(t('upi_off'))}</p>`}
          ${b.asked ? '' : `<button class="btn block" data-a="call" data-t="bill">${esc(t('ask_bill'))}</button>`}<p class="sm muted center">${esc(t('pay_staff'))}</p>`}</div>`;
    }
    return `${head()}<button class="link" data-a="go" data-s="track">← ${esc(t('back'))}</button><section class="card"><h2>${esc(t('my_bill'))} · ${esc(S.place.label)}</h2>${body}</section>`;
  }
  /* --------- door waitlist --------- */
  function waitScreen() {
    return `${head()}<form class="card" data-f="wait" autocomplete="on"><h2>${esc(t('waitlist'))}</h2>
      <label class="field"><span>${esc(t('name').replace(/\s*\(.*\)/, ''))}</span><input name="name" required maxlength="30" value="${esc(mem.name || '')}" autocomplete="given-name"></label>
      <label class="field"><span>${esc(t('guests'))}</span><input name="n" type="number" min="1" max="50" value="2" required></label>
      <label class="field"><span>${esc(t('mobile'))}</span><input name="phone" type="tel" inputmode="numeric" maxlength="10" pattern="[6-9][0-9]{9}" required value="${esc(mem.phone || '')}" autocomplete="tel-national"></label>
      ${S.err ? `<p class="neg">${esc(S.err)}</p>` : ''}<button class="btn primary block" ${S.busy ? 'disabled' : ''}>${esc(t('join'))}</button></form>`;
  }
  function waitStatus() {
    const w = (mem.waits || []).map((x) => ({ ...x, ...(S.wait?.[x.id] || {}) })).slice(-1)[0];
    if (!w) { S.scr = 'wait'; return waitScreen(); }
    const st = w.st || 'waiting';
    return `${head()}<section class="card center stack">${st === 'called' ? `<p class="note ok ready-flash"><b>${esc(t('table_ready'))}</b></p>` : st === 'seated' ? `<p class="note ok">${esc(t('seated'))}${w.tbl ? ` · ${esc(w.tbl)}` : ''}</p>` : st === 'left' ? `<p class="note">${esc(t('cancelled'))}</p>`
      : `<h2>${esc(t('on_list'))}</h2><p><b>${esc(w.name)}</b> · ${esc(w.n)}</p><p class="muted">${esc(t('keep_open'))}</p><span class="spin" style="margin:auto"></span>`}
      ${['seated', 'left'].includes(st) ? `<button class="btn block" data-a="rewait">${esc(t('waitlist'))}</button>` : ''}</section>`;
  }
  function msgScreen(text, extra = '') { return `${S.cfg ? head() : ''}<section class="card center stack" style="margin-top:20vh"><p>${esc(text)}</p>${extra}</section>`; }
  /** Typed values survive a redraw (cart changes, live updates) */
  function snapForms() {
    const out = {};
    document.querySelectorAll('#m form[data-f]').forEach((f) => { [...f.elements].forEach((el) => { if (!el.name || el.type === 'submit' || el.name === 'parcel') return; out[`${f.dataset.f}:${el.name}`] = el.type === 'checkbox' ? el.checked : el.value; }); });
    return out;
  }
  function restoreForms(v) {
    document.querySelectorAll('#m form[data-f]').forEach((f) => { [...f.elements].forEach((el) => { const k = `${f.dataset.f}:${el.name}`; if (!(k in v)) return; if (el.type === 'checkbox') el.checked = !!v[k]; else if (el.type !== 'hidden') el.value = v[k]; }); });
  }
  function draw() {
    const el = $('#m'); const keepQ = document.activeElement?.dataset?.i === 'q';
    const kept = snapForms();
    const s = S.scr;
    el.innerHTML = s === 'bad' ? msgScreen(t('expired_qr')) : s === 'neterr' ? msgScreen(t('err'), `<button class="btn primary" data-a="reload">${esc(t('try_again'))}</button>`)
      : s === 'off' ? msgScreen(t('off')) : s === 'where' ? whereScreen() : s === 'cart' ? cartScreen() : s === 'track' ? trackScreen() : s === 'bill' ? billScreen()
      : s === 'wait' ? waitScreen() : s === 'waitst' ? waitStatus() : menuScreen();
    document.documentElement.lang = LANG;
    restoreForms(kept);
    if (keepQ) { const i = $('[data-i=q]'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }
  }

  /* ---------------- live updates (polling — light for cheap phones) ---------------- */
  let pollT = null, lastKst = {};
  async function poll() {
    clearTimeout(pollT);
    if (document.hidden) { pollT = setTimeout(poll, 8000); return; }
    let active = false;
    try {
      if (S.scr === 'track' || S.scr === 'bill' || S.scr === 'menu') {
        S.ord = S.ord || {};
        const live = mem.orders.filter((o) => Date.now() - (o.t0 || 0) < 6 * 3600e3).slice(-4);
        await Promise.all(live.map(async (o) => { const d = await db.get(`qrOrders/${o.id}`).catch(() => null); if (d) { S.ord[o.id] = d; if (!['released', 'rejected', 'expired', 'cancelled'].includes(d.os) || (d.os === 'released' && d.kst !== 'served')) active = true; if (d.kst === 'ready' && lastKst[o.id] && lastKst[o.id] !== 'ready') beep();
          if (d.os === 'released' && lastKst['os' + o.id] && lastKst['os' + o.id] !== 'released' && ['cpre', 'tpre', 'take'].includes(d.mode)) { beep(); toast(t('prep_started')); }
          lastKst[o.id] = d.kst; lastKst['os' + o.id] = d.os; } }));
      }
      if (S.scr === 'track' && postpaid()) S.bill = await db.get(`qrBill/${KEY}`).catch(() => S.bill);
      if (S.scr === 'bill' && postpaid()) {
        S.bill = await db.get(`qrBill/${KEY}`).catch(() => S.bill);
        S.pays = S.pays || {};
        await Promise.all((mem.pays || []).slice(-3).map(async (y) => { const d = await db.get(`qrPays/${y.id}`).catch(() => null); if (d) S.pays[y.id] = d; }));
        active = true;
      }
      if (S.scr === 'waitst') {
        S.wait = S.wait || {};
        await Promise.all((mem.waits || []).slice(-1).map(async (w) => { const d = await db.get(`qrWait/${w.id}`).catch(() => null); if (d) { if (d.st === 'called' && S.wait[w.id]?.st !== 'called') beep(); S.wait[w.id] = d; } }));
        active = true;
      }
      if (S.scr === 'menu' && Math.random() < 0.25) S.avail = await db.get('public/avail').catch(() => S.avail);
    } catch (e) { /* offline for a moment */ }
    const typing = document.activeElement && ['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName);
    if (!typing && ['track', 'bill', 'waitst'].includes(S.scr)) draw();
    pollT = setTimeout(poll, active ? 4000 : 12000);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });

  /* ---------------- writing ---------------- */
  const rateWrite = (f) => ({ op: 'merge', path: `qrRate/${S.place.pid}`, data: { [f]: '__now' } });
  async function send(writes, retry = true) {
    try { await db.commit(writes); return true; } catch (e) {
      if (retry && (e.code === 403 || e.code === 400)) { await new Promise((r) => setTimeout(r, 3600)); return send(writes, false); }
      throw e;
    }
  }
  async function placeOrder(how, fd) {
    const lines = cartList(); if (!lines.length) return;
    const parcel = mode() === 'take' || fd.get('parcel') === 'on';
    const tt = totals(lines, parcel);
    const phone = String(fd.get('phone') || '').replace(/\D/g, '').slice(-10);
    const name = String(fd.get('name') || '').trim().slice(0, 30);
    if (!name) { S.err = t('need_name'); return draw(); }
    if (!/^[6-9]\d{9}$/.test(phone)) { S.err = t('need_mobile'); return draw(); }
    const adult = lines.some((l) => l.it.a);
    if (adult && fd.get('adult') !== 'on') { S.err = t('adult_need'); return draw(); }
    let pr; try { pr = await proof(); } catch (e) { return; }
    const id = rid(24), code = String(1000 + (crypto.getRandomValues(new Uint16Array(1))[0] % 9000));
    const pay = prepaid() ? how : 'later';
    const doc = { k: KEY, p: S.place.pid, lbl: S.place.label, mode: mode(), pay, items: lines.map((l) => ({ i: l.it.id, n: l.it.n, q: l.q, p: l.it.p, ...(l.note ? { note: l.note.slice(0, 120) } : {}) })),
      sub: tt.sub, tax: tt.tax, total: tt.shown, code, ...(name ? { name } : {}), ...(phone ? { ph: `${phone.slice(0, 2)}*****${phone.slice(-3)}` } : {}), ...(parcel ? { parcel: true } : {}),
      ...(fd.get('pick') ? { pick: Number(fd.get('pick')) } : {}), ...(adult ? { adult: true } : {}), ...pr, at: '__now', os: prepaid() ? 'placed' : 'await', ps: prepaid() ? 'unpaid' : 'later', dev, lang: LANG };
    const writes = [rateWrite('o'), { op: 'create', path: `qrOrders/${id}`, data: doc }];
    if (phone) writes.push({ op: 'create', path: `qrContacts/${id}`, data: { ph: phone, name, offers: fd.get('offers') === 'on', at: '__now' } });
    S.busy = true; S.err = ''; draw();
    try { await send(writes); } catch (e) { S.busy = false; S.err = e.why === 'room' ? t('room_out') : e.why === 'closed' ? t('closed') : t('err'); return draw(); }
    S.busy = false;
    mem.last = lines.map((l) => ({ id: l.it.id, q: l.q }));
    mem.orders.push({ id, t0: Date.now(), mode: mode(), lbl: S.place.label, code, total: tt.shown, pay, items: doc.items, os: doc.os, ps: doc.ps });
    mem.cart = {}; mem.notes = {}; mem.name = name; mem.phone = phone; S.parcel = false; keep();
    S.ord = S.ord || {}; S.scr = 'track'; draw(); window.scrollTo(0, 0); poll();
  }
  async function update(id, data) {
    try { await send([{ op: 'update', path: `qrOrders/${id}`, data }], false); S.ord = S.ord || {}; S.ord[id] = { ...(S.ord[id] || {}), ...data }; return true; } catch (e) { toast(t('err')); return false; }
  }
  async function call(type) {
    let pr; try { pr = await proof(); } catch (e) { return; }
    try { await send([rateWrite('c'), { op: 'create', path: `qrCalls/${rid(20)}`, data: { k: KEY, p: S.place.pid, lbl: S.place.label, type, at: '__now', st: 'open', dev, ...pr } }], false); toast(t('sent')); }
    catch (e) { toast(e.code === 403 ? t('already') : t('err')); }
  }

  /** QR as one solid shape with a white border (separate squares leave seams cameras can't read) */
  function qrSvg(text) {
    const Z = window.ZXing; const m = new Z.QRCodeWriter().encode(text, Z.BarcodeFormat.QR_CODE, 1, 1, new Map([[Z.EncodeHintType.MARGIN, 0]]));
    const n = m.getWidth(), q = 4, all = n + 2 * q; let d = '';
    for (let y = 0; y < n; y++) { let x = 0; while (x < n) { if (!m.get(x, y)) { x++; continue; } let w = 1; while (x + w < n && m.get(x + w, y)) w++; d += `M${x + q} ${y + q}h${w}v1h-${w}z`; x += w; } }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${all} ${all}" width="220" height="220" shape-rendering="crispEdges" role="img" aria-label="QR"><rect width="${all}" height="${all}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
  }

  /* ---------------- taps ---------------- */
  document.addEventListener('click', async (e) => {
    const hb = e.target.closest('button[name=how]'); if (hb) S.how = hb.value;
    const b = e.target.closest('[data-a]'); if (!b) return;
    const a = b.dataset.a;
    if (a === 'lang') { LANG = b.dataset.l; mem.lang = LANG; keep(); return draw(); }
    if (a === 'inc' || a === 'dec') { const id = b.dataset.id; const it = item(id); if (!canOrder(it)) return; const n = (mem.cart[id] || 0) + (a === 'inc' ? 1 : -1); const max = S.cfg.maxItems || 30; if (a === 'inc' && cartCount() >= max) return toast(`Max ${max}`); if (n <= 0) { delete mem.cart[id]; delete mem.notes[id]; } else mem.cart[id] = n; return draw(); }
    if (a === 'veg') { S.veg = !S.veg; return draw(); }
    if (a === 'cat') { S.cat = b.dataset.c; draw(); return window.scrollTo({ top: 0 }); }
    if (a === 'go') { S.scr = b.dataset.s; S.err = ''; draw(); window.scrollTo(0, 0); if (S.scr === 'bill') { const [bl, cf, py] = await Promise.all([db.get(`qrBill/${KEY}`).catch(() => null), db.get('public/qr').catch(() => S.cfg), db.get('public/pay').catch(() => S.pay)]); S.bill = bl; if (cf) S.cfg = cf; if (py) S.pay = py; draw(); } poll(); return; }
    if (a === 'again') { (mem.last || []).forEach((x) => { if (canOrder(item(x.id))) mem.cart[x.id] = x.q; }); S.scr = 'cart'; return draw(); }
    if (a === 'note') { const id = b.dataset.id, n = b.dataset.n; const parts = (mem.notes[id] || '').split(', ').filter(Boolean); mem.notes[id] = (parts.includes(n) ? parts.filter((x) => x !== n) : [...parts, n]).join(', '); return draw(); }
    if (a === 'parcel') { S.parcel = b.checked; return draw(); }
    if (a === 'locate') { b.disabled = true; S.fix = await locate(); const v = verdict(S.fix); if (v.ok) { S.err = ''; S.scr = S.next || 'menu'; } else S.err = v.why; return draw(); }
    if (a === 'call') return call(b.dataset.t);
    if (a === 'cancel') { if (await update(b.dataset.id, { os: 'cancelled' })) draw(); return; }
    if (a === 'tocounter') { if (await update(b.dataset.id, { pay: 'counter' })) { const o = mem.orders.find((x) => x.id === b.dataset.id); if (o) o.pay = 'counter'; keep(); draw(); } return; }
    if (a === 'star') { const n = Number(b.dataset.n); if (await update(b.dataset.id, { fb: { s: n, t: '' } })) { toast(t('thanks')); draw(); } return; }
    if (a === 'showqr') {
      const box = $('#qrbox'); if (!box) return;
      try { if (!window.ZXing) await new Promise((res, rej) => { const s = document.createElement('script'); s.src = '../app/vendor/zxing.min.js'; s.onload = res; s.onerror = rej; document.head.appendChild(s); }); box.innerHTML = `<div class="qr-box">${qrSvg(b.dataset.l)}</div>`; } catch (err) { box.textContent = t('err'); }
      return;
    }
    if (a === 'paybill') { S.payNow = { amt: Number(b.dataset.amt), share: b.dataset.share === '1' }; return draw(); }
    if (a === 'paycancel') { S.payNow = null; return draw(); }
    if (a === 'rewait') { S.scr = 'wait'; return draw(); }
    if (a === 'reload') { location.reload(); }
  });
  document.addEventListener('input', (e) => { if (e.target.dataset.i === 'q') { S.q = e.target.value; draw(); } });
  document.addEventListener('submit', async (e) => {
    const f = e.target.closest('[data-f]'); if (!f) return; e.preventDefault();
    const fd = new FormData(f); const kind = f.dataset.f;
    if (kind === 'order') return placeOrder(e.submitter?.value || S.how || 'counter', fd);
    if (kind === 'code') { S.scode = String(fd.get('code') || '').trim(); S.err = ''; S.scr = S.next && S.next !== 'where' ? S.next : 'menu'; return draw(); }
    if (kind === 'claim') { const id = fd.get('id'); if (await update(id, { ps: 'claimed', utr: String(fd.get('utr') || '').replace(/\D/g, '').slice(0, 12) })) draw(); return; }
    if (kind === 'paybill') {
      let pr; try { pr = await proof(); } catch (err) { return; }
      const id = rid(20);
      try { await send([rateWrite('c'), { op: 'create', path: `qrPays/${id}`, data: { k: KEY, p: S.place.pid, lbl: S.place.label, amt: S.payNow.amt, utr: String(fd.get('utr') || '').replace(/\D/g, '').slice(0, 12), share: !!S.payNow.share, at: '__now', st: 'claimed', dev, ...pr } }]); }
      catch (err) { return toast(t('err')); }
      mem.pays = [...(mem.pays || []), { id, amt: S.payNow.amt, st: 'claimed' }]; keep(); S.payNow = null; toast(t('share_wait')); draw(); poll(); return;
    }
    if (kind === 'wait') {
      const name = String(fd.get('name') || '').trim().slice(0, 30); const n = Math.max(1, Math.min(50, parseInt(fd.get('n'), 10) || 1));
      const phone = String(fd.get('phone') || '').replace(/\D/g, '').slice(-10);
      if (!name) { S.err = t('need_name'); return draw(); }
      if (!/^[6-9]\d{9}$/.test(phone)) { S.err = t('need_mobile'); return draw(); }
      let pr; try { pr = await proof(); } catch (err) { return; }
      const id = rid(20); S.busy = true; draw();
      try { await send([rateWrite('w'), { op: 'create', path: `qrWait/${id}`, data: { k: KEY, p: S.place.pid, name, n, ph: phone, at: '__now', st: 'waiting', dev, ...pr } }]); }
      catch (err) { S.busy = false; S.err = t('err'); return draw(); }
      S.busy = false; mem.name = name; mem.phone = phone; mem.waits = [...(mem.waits || []), { id, name, n }]; keep(); S.scr = 'waitst'; draw(); poll();
    }
  });
  boot();
})();
