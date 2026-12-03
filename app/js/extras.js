'use strict';
/* =========================================================
   Owner requests (3 Dec 2026)
   1. Cash drawer: the morning opening cash is locked once saved (owner, manager, cashier).
   2. Owner sees the features the café has, and can add more in one tap.
   3. Cancelled dishes that were already cooking / ready → "Leftover food": give free to staff,
      give away free, sell at 50% off, or throw away.
   4. Dashboard: tap "Today's expenses" to see each entry and where it came from.
   5. Held items (next course): send them to the kitchen automatically after a set time.
   6. My work: an automatic report of the day (+ extra work typed by hand), sent to the owner;
      after "Done for the day" the app is locked until the owner / manager allows more work.
   7. Staff log in only at the café (owner from anywhere); automatic check-in on arrival;
      the manager can't change attendance someone recorded themselves, and every change is logged.
   8. (tokens.js) the kitchen TV shows every order, not only token orders.
   9. Owner can edit a bill after it is paid (logged).
   10. Dish codes: search or add a dish by its code ("12" or "12x3" + Enter) — for slips on paper.
   ========================================================= */

const meName2 = () => Session.user()?.name || ROLES[Session.role()]?.label || '';
const isOwnerX = () => Session.role() === 'owner';
const isMgrX = () => ['owner', 'manager'].includes(Session.role());

/* ======================= 1. cash drawer lock ======================= */
{
  const baseOpen = Forms.drawerOpen;
  Forms.drawerOpen = function (fd, form) {
    if (drawerOf(dayKey())?.open) { closeSheet(); return toast('The opening cash for today is already saved and locked.'); }
    return baseOpen.call(this, fd, form);
  };
  const baseSheet = drawerSheet;
  // eslint-disable-next-line no-global-assign
  drawerSheet = function () {
    const html = baseSheet(); const d = drawerOf(dayKey());
    if (!d?.open) return html;
    return html.replace('<div class="line-row ', `<p class="sm drawer-lock">${icon('lock')} Opening cash ${money(d.open.amt)} saved by ${esc(d.open.by || '')} at ${esc(fmtTime(d.open.at))} — locked, it can't be changed.</p><div class="line-row `);
  };
}
/** Billing / dashboard: remind to count the opening cash first thing */
function drawerNudge() {
  if (typeof canDrawer !== 'function' || !canDrawer() || drawerOf(dayKey())?.open) return '';
  return `<div class="banner warn">${icon('cash')}<span><b>Count the opening cash</b> before the first bill — once saved it is locked for the day.</span>${btn('Cash drawer', 'drawerOpenSheet', { cls: 'primary sm' })}</div>`;
}

/* ======================= 2. features (owner) ======================= */
const ADD_FEATURE = {
  Tables: (a) => { a.q_eat_where = [...new Set([...(a.q_eat_where || []), 'tables'])]; if (!(Number(a.q_table_count?.count) > 0)) a.q_table_count = { ...(a.q_table_count || {}), count: 6 }; },
  'Waiter phones': (a) => { ADD_FEATURE.Tables(a); a.q_order_by = [...new Set([...(a.q_order_by || []), 'waiter'])]; },
  'Fast counter billing': (a) => { a.q_order_by = [...new Set([...(a.q_order_by || []), 'counter'])]; },
  'Parcels / takeaway': (a) => { a.q_eat_where = [...new Set([...(a.q_eat_where || []), 'takeaway'])]; },
  'Kitchen screen': (a) => { if (!a.q_kitchen || a.q_kitchen === 'none') a.q_kitchen = 'single'; a.q_kitchen_device = 'kds'; },
  'Table bookings': (a) => { ADD_FEATURE.Tables(a); a.q_bookings = [...new Set([...(a.q_bookings || []).filter((x) => x !== 'none'), 'tables'])]; },
  'Pay-first orders': (a) => { a.q_pay_when = [...new Set([...(a.q_pay_when || []), 'prepaid'])]; },
  'Token numbers': (a) => { ADD_FEATURE['Pay-first orders'](a); a.q_handoff = 'token'; },
  'Token TV screen': (a) => { ADD_FEATURE['Token numbers'](a); a.q_devices = [...new Set([...(a.q_devices || []), 'tv'])]; },
  'Running bills (pay at the end)': (a) => { a.q_pay_when = [...new Set([...(a.q_pay_when || []), 'postpaid'])]; },
  'QR self-ordering': (a) => { a.q_order_by = [...new Set([...(a.q_order_by || []), 'qr'])]; },
  'Credit (khata)': (a) => { a.q_regulars = [...new Set([...(a.q_regulars || []).filter((x) => x !== 'none'), 'credit'])]; },
  'Rewards (loyalty points)': (a) => { a.q_regulars = [...new Set([...(a.q_regulars || []).filter((x) => x !== 'none'), 'loyalty'])]; },
  'Recipe stock (auto-reduces)': (a) => { a.q_stock = 'recipe'; },
};
const without = (arr, ...v) => (arr || []).filter((x) => !v.includes(x));
const REMOVE_FEATURE = {
  Tables: (a) => { a.q_eat_where = without(a.q_eat_where, 'tables'); a.q_bookings = without(a.q_bookings, 'tables'); },
  'Waiter phones': (a) => { a.q_order_by = without(a.q_order_by, 'waiter'); if (!(a.q_order_by || []).length) a.q_order_by = ['counter']; },
  'Fast counter billing': (a) => { a.q_order_by = without(a.q_order_by, 'counter'); if (!(a.q_order_by || []).length) a.q_order_by = ['waiter']; },
  'Parcels / takeaway': (a) => { a.q_eat_where = without(a.q_eat_where, 'takeaway', 'standing'); },
  'Kitchen screen': (a) => { a.q_kitchen = 'none'; },
  'Separate kitchen counters (station screens)': (a) => { if (a.q_kitchen === 'multi') a.q_kitchen = 'single'; },
  'Table bookings': (a) => { a.q_bookings = without(a.q_bookings, 'tables'); if (!(a.q_bookings || []).length) a.q_bookings = ['none']; },
  'Pay-first orders': (a) => { a.q_pay_when = without(a.q_pay_when, 'prepaid'); if (!(a.q_pay_when || []).length) a.q_pay_when = ['postpaid']; },
  'Token numbers': (a) => { a.q_handoff = 'name'; },
  'Call by name': (a) => { a.q_handoff = 'token'; },
  'Token TV screen': (a) => { a.q_devices = without(a.q_devices, 'tv'); },
  'Running bills (pay at the end)': (a) => { a.q_pay_when = without(a.q_pay_when, 'postpaid', 'room'); if (!(a.q_pay_when || []).length) a.q_pay_when = ['prepaid']; },
  'QR self-ordering': (a) => { a.q_order_by = without(a.q_order_by, 'qr'); if (!(a.q_order_by || []).length) a.q_order_by = ['counter']; },
  'Credit (khata)': (a) => { a.q_regulars = without(a.q_regulars, 'credit'); a.q_pay_when = without(a.q_pay_when, 'account'); if (!(a.q_regulars || []).length) a.q_regulars = ['none']; },
  'Rewards (loyalty points)': (a) => { a.q_regulars = without(a.q_regulars, 'loyalty'); if (!(a.q_regulars || []).length) a.q_regulars = ['none']; },
  'Recipe stock (auto-reduces)': (a) => { a.q_stock = 'purchases'; },
  'Stock & purchases': (a) => { a.q_stock = 'none'; },
};
ADD_FEATURE['Stock & purchases'] = (a) => { if (!a.q_stock || a.q_stock === 'none') a.q_stock = 'purchases'; };
ADD_FEATURE['Separate kitchen counters (station screens)'] = (a) => { a.q_kitchen = 'multi'; if (!(a.q_stations || []).length) a.q_stations = ['Kitchen', 'Bar']; a.q_kitchen_device = a.q_kitchen_device || 'kds'; };
ADD_FEATURE['Call by name'] = (a) => { ADD_FEATURE['Pay-first orders'](a); a.q_handoff = 'name'; };
const ALWAYS_ON = 'Billing, expenses, vendors, staff & reports';
/** What each service does (shown in the picker) */
const SERVICE_INFO = {
  Tables: ['grid', 'Seat guests at tables, see free / running tables'],
  'Waiter phones': ['phone', 'Waiters take orders on their own phones'],
  'Fast counter billing': ['receipt', 'Quick bills at the counter'],
  'Parcels / takeaway': ['box', 'Parcel orders with packing charge'],
  'Kitchen screen': ['flame', 'Orders appear on a kitchen tablet / TV'],
  'Table bookings': ['calendar', 'Take reservations for tables'],
  'Pay-first orders': ['cash', 'Customers pay before the food is made'],
  'Token numbers': ['grid', 'Each paid order gets a token number'],
  'Token TV screen': ['eye', 'A TV shows tokens / orders being prepared and ready'],
  'Running bills (pay at the end)': ['clipboard', 'Keep adding to a table bill, pay at the end'],
  'QR self-ordering': ['phone', 'Guests scan a QR, order and pay from their phone'],
  'Credit (khata)': ['book', 'Regular customers pay later'],
  'Rewards (loyalty points)': ['star', 'Points on every bill for returning guests'],
  'Recipe stock (auto-reduces)': ['box', 'Stock goes down by recipe when food is served'],
  'Stock & purchases': ['box', 'Stock items, purchases and low-stock alerts'],
  'Separate kitchen counters (station screens)': ['flame', 'Each counter (bar, tandoor…) gets its own screen'],
  'Call by name': ['users', 'Call the customer by name when ready'],
  [ALWAYS_ON]: ['check', 'Always part of your app'],
};
const svcState = () => { const f = features(); const have = featureList(f).filter((x) => x.built); const on = new Set(have.map((x) => x.label)); return { have, on, can: Object.keys(ADD_FEATURE).filter((l) => !on.has(l)) }; };
/** The service picker: every service with an on / off tick — add new ones, untick what you don't want */
function servicesPicker() {
  const { on } = svcState();
  const all = [...new Set([...Object.keys(ADD_FEATURE), ...[...on].filter((l) => REMOVE_FEATURE[l]), ...on])].filter((l) => l !== ALWAYS_ON && (ADD_FEATURE[l] || REMOVE_FEATURE[l] || on.has(l)));
  const tile = (l) => { const isOn = on.has(l); const fixed = isOn ? !REMOVE_FEATURE[l] : !ADD_FEATURE[l];
    return `<label class="svc ${isOn ? 'is-on' : ''} ${fixed ? 'fixed' : ''}"><input type="checkbox" name="svc" value="${esc(l)}" ${isOn ? 'checked' : ''} ${fixed ? 'disabled' : ''}><span class="svc-ic">${icon(SERVICE_INFO[l]?.[0] || 'check')}</span><span><b>${esc(l)}</b><small>${esc(SERVICE_INFO[l]?.[1] || '')}</small></span><em class="svc-tag">${fixed ? 'Set in business setup' : `<span class="on-t">${icon('check')} On</span><span class="off-t">${icon('plus')} Add</span>`}</em></label>`; };
  const onList = all.filter((l) => on.has(l)), offList = all.filter((l) => !on.has(l));
  return `<form class="form svc-pick" data-form="svcPick">
    <input type="hidden" name="was" value="${esc(JSON.stringify(onList))}">
    ${offList.length ? `<p class="eyebrow">You can add</p><div class="svc-grid">${offList.map(tile).join('')}</div>` : ''}
    <p class="eyebrow">In your app now · untick to remove</p><div class="svc-grid">${onList.map(tile).join('')}
      <div class="svc is-on fixed"><span class="svc-ic">${icon('check')}</span><span><b>${esc(ALWAYS_ON)}</b><small>Always part of your app</small></span><em class="svc-tag">Always on</em></div></div>
    <p class="muted sm">${icon('lock')} Removing a service only hides its screens — bills, stock and other records are kept. Tick it again any time and everything is back.</p>
    <div class="form-actions">${S.settings.servicesPicked ? '<span></span>' : btn('Not now', 'svcLater', { cls: 'ghost' })}<button class="btn primary" type="submit">${icon('check')}<span>Save my services</span></button></div>
  </form>`;
}
function featuresCard() {
  if (!isOwnerX() || typeof features !== 'function') return '';
  const { have, can } = svcState();
  // first time: a welcome card with the picker, open
  if (!S.settings.servicesPicked) return `<section class="card svc-card"><p class="eyebrow">Welcome</p><h2>Choose the services you want</h2>
    <p class="muted">Ticked = in your app. Tick what your café needs, untick what you don't.</p>${servicesPicker()}</section>`;
  let seen = ''; try { seen = localStorage.getItem(`cj.featSeen.${(typeof Cloud !== 'undefined' && Cloud.cid) || 'local'}`) || ''; } catch (e) { /* ignore */ }
  const openIt = seen !== dayKey();
  return `<details class="card feat-card" ${openIt ? 'open' : ''} data-feat-card><summary>${eyebrow('Your features')} <small class="muted">${have.length} on${can.length ? ` · ${can.length} more you can add` : ''}</small></summary>
    <div class="chip-row">${have.map((x) => `<span class="chip sm on">${icon('check')} ${esc(x.label)}</span>`).join('')}</div>
    ${can.length ? `<p class="muted sm">Add more — your screens update at once, nothing is deleted:</p><div class="chip-row">${can.map((l) => `<button type="button" class="chip sm" data-act="featAdd" data-l="${esc(l)}">${icon('plus')} ${esc(l)}</button>`).join('')}</div>` : ''}
    <div class="btn-row tight">${btn('Change services', 'svcOpen', { cls: 'primary sm', ic: 'edit' })}${btn('All business settings', 'bizSetup', { cls: 'ghost sm', ic: 'edit' })}</div></details>`;
}
/** Add and remove services (removing only hides — no data is deleted) */
function applyServices(add, remove) {
  const prof = profileOf(); const a = JSON.parse(JSON.stringify(prof.answers));
  const rem = remove.filter((l) => REMOVE_FEATURE[l]); const ad = add.filter((l) => ADD_FEATURE[l]);
  rem.forEach((l) => REMOVE_FEATURE[l](a));
  ad.forEach((l) => ADD_FEATURE[l](a));
  if (rem.length || ad.length) {
    const ps = profileSettings(a, meName2());
    Object.assign(S.settings, { profile: ps.profile, features: ps.features, taxProfile: ps.taxProfile });
    if (ps.features.tables && !(Number(S.settings.tables) > 0) && !(S.settings.areas || []).length) S.settings.tables = ps.tables || 6;
    if (typeof logChange === 'function') { if (ad.length) logChange('Business setup', 'Services added', '', ad.join(', ')); if (rem.length) logChange('Business setup', 'Services removed', rem.join(', '), ''); }
  }
  return { ad, rem };
}
const addServices = (labels) => applyServices(labels, []).ad;

/* ======================= 4. today's expenses: where they came from ======================= */
function expSource(e) {
  if (e.purchaseId) return 'Stock purchase';
  if (e.vendorId) return 'Vendor bill';
  if (e.staffId) return e.advance ? 'Salary advance' : 'Salary';
  if (/^Repair ·/.test(e.title || '')) return 'Repair';
  return 'Added by hand (Expenses)';
}
function expTodaySheet(dk = dayKey()) {
  const list = expensesOn(dk).slice().sort((a, b) => (b.at || 0) - (a.at || 0));
  return `${sheetHead("Today's expenses", `${pl(list.length, 'entry', 'entries')} · ${money(sum(list, (e) => e.amount))}`)}
    ${list.map((e) => `<div class="line-row exp-src"><span><b>${esc(e.title || e.cat)}</b><small class="muted"> · ${esc(e.cat || '')} · ${esc(expSource(e))}${e.by ? ` · by ${esc(e.by)}` : ''}${e.at ? ` · ${esc(fmtTime(e.at))}` : ''}</small></span><b class="neg">${money(e.amount)}</b></div>`).join('') || '<p class="muted">No expenses today.</p>'}
    ${can('expenses') ? `<div class="btn-row">${btn('Open Expenses', 'goExpenses', { cls: 'ghost sm' })}</div>` : ''}`;
}
{
  const baseDash = Views.dashboard;
  Views.dashboard = () => {
    let html = baseDash();
    html = html.replace(/<div class="kpi card neg"><p class="eyebrow">Today&#39;s expenses<\/p>/, '<div class="kpi card neg kpi-tap" data-act="expTodayOpen" role="button" tabindex="0" title="See each entry"><p class="eyebrow">Today&#39;s expenses ›</p>');
    html = html.replace('<div class="kpis">', `${drawerNudge()}${featuresCard()}${staffReportsCard()}${leftoverCard()}<div class="kpis">`);
    return html;
  };
}

/* ======================= 3. leftover food (cancelled after cooking) ======================= */
const LEFT_FATE = { staff: 'Given free to staff', free: 'Given away free', half: 'Sold at 50% off', waste: 'Thrown away' };
const openLeftovers = () => (S.leftovers || []).filter((x) => x.status === 'open' && Date.now() - x.at < 2 * 864e5);
function addLeftover(items, from, reason) {
  S.leftovers = S.leftovers || [];
  items.filter((i) => i.qty > 0).forEach((i) => S.leftovers.push({ id: uid('lf'), menuId: i.menuId || '', name: i.name, qty: i.qty, price: Number(i.price ?? byId(S.menu, i.menuId)?.price) || 0, from, reason: String(reason || '').slice(0, 60), status: 'open', at: Date.now(), by: meName2() }));
}
function leftoverCard() {
  const l = openLeftovers(); if (!l.length || !['owner', 'manager', 'cashier', 'captain', 'kitchen'].includes(Session.role())) return '';
  return `<div class="banner info">${icon('cup')}<span><b>${pl(sum(l, (x) => x.qty), 'leftover dish', 'leftover dishes')}</b> from cancelled orders — give to staff, give away, or sell at 50% off.</span>${btn('Leftover food', 'leftOpen', { cls: 'primary sm' })}</div>`;
}
function leftoverSheet() {
  const l = openLeftovers(); const done = (S.leftovers || []).filter((x) => x.status !== 'open' && dayKey(x.doneAt || x.at) === dayKey());
  return `${sheetHead('Leftover food', 'Cancelled after the kitchen started')}
    ${l.map((x) => `<div class="card left-row"><div class="line-row"><span><b>${x.qty} × ${esc(x.name)}</b><small class="muted"> · ${esc(x.from)} · ${esc(x.reason || 'cancelled')} · ${esc(fmtTime(x.at))}</small></span><b>${money(x.qty * x.price)}</b></div>
      <div class="btn-row tight">${btn('Free to staff', 'leftDo', { cls: 'ghost sm', ic: 'cup', data: `data-id="${x.id}" data-f="staff"` })}${btn('Give away free', 'leftDo', { cls: 'ghost sm', ic: 'users', data: `data-id="${x.id}" data-f="free"` })}${btn(`Sell at 50% (${money(round2(x.qty * x.price / 2))})`, 'leftDo', { cls: 'primary sm', ic: 'receipt', data: `data-id="${x.id}" data-f="half"` })}${btn('Throw away', 'leftDo', { cls: 'link-btn danger-link', data: `data-id="${x.id}" data-f="waste"` })}</div></div>`).join('') || '<p class="muted">Nothing left over right now.</p>'}
    ${done.length ? `${eyebrow('Today')}${done.map((x) => `<div class="line-row sm"><span>${x.qty} × ${esc(x.name)} · ${esc(LEFT_FATE[x.status] || x.status)}${x.to ? ` · ${esc(x.to)}` : ''} · ${esc(x.doneBy || '')}</span><b>${x.status === 'half' ? money(round2(x.qty * x.price / 2)) : '—'}</b></div>`).join('')}` : ''}
    <p class="fine">Cancelled dishes that were already cooking or ready come here instead of being lost. Each choice is recorded for the owner (Reports → Leakage check).</p>`;
}
/** A cooking / ready dish the customer no longer wants (owner, manager, captain, cashier) */
const canCancelCooked = () => ['owner', 'manager', 'captain', 'cashier'].includes(Session.role());
function cancelCookedSheet(o, l, n) {
  return `${sheetHead('Cancel a cooked dish', `${n} × ${l.name} · ${orderLabel(o)}`)}
    <form class="form" data-form="cancelCooked"><input type="hidden" name="o" value="${o.id}"><input type="hidden" name="l" value="${l.id}">
      <p class="muted sm">The kitchen has already started it. It comes off the bill and goes to <b>Leftover food</b> — give it to staff, give it away, or sell it at 50% off.</p>
      <label class="field"><span>How many?</span><input name="n" type="number" min="1" max="${n}" value="${n}" required></label>
      <div class="chip-row">${['Customer changed mind', 'Took too long', 'Wrong dish ordered', 'Customer left'].map((r, i) => `<label class="chip-check"><input type="radio" name="reason" value="${esc(r)}" ${i ? '' : 'checked'}><span>${esc(r)}</span></label>`).join('')}</div>
      <div class="form-actions"><span></span><button class="btn danger" type="submit">Cancel dish → leftover</button></div></form>`;
}
{
  // order screen: a "Cancel cooked dish" link on lines the kitchen has started
  const baseEd = orderEditor;
  // eslint-disable-next-line no-global-assign
  orderEditor = function (p) {
    let html = baseEd(p);
    const o = currentOrder(p);
    if (o && canCancelCooked()) {
      o.items.forEach((l) => {
        const st = lineState(o, l); if (!st.locked) return;
        const marker = `data-act="lineNote" data-id="${l.id}"`;
        const lockedTag = `${icon('lock')} ${st.locked} cooking</em>`;
        if (html.includes(lockedTag)) html = html.replace(lockedTag, `${lockedTag} <button class="link-btn danger-link" data-act="cancelCookedOpen" data-o="${o.id}" data-id="${l.id}">Cancel → leftover</button>`);
        void marker;
      });
    }
    // 5. held items: send automatically after a set time
    if (o && o.status === 'open' && o.items.some((l) => l.hold && l.qty > l.sent)) {
      const t = o.fireAt ? `<p class="sm fire-at">${icon('clock')} Held items go to the kitchen by themselves at <b>${esc(fmtTime(o.fireAt))}</b> ${btn('Stop timer', 'fireAtClear', { cls: 'link-btn' })}</p>` : '';
      const pick = `<div class="hold-timer"><small class="muted">Send held items automatically in</small><div class="chip-row">${[5, 10, 15, 20, 30].map((m) => `<button type="button" class="chip sm" data-act="fireAtSet" data-m="${m}">${m} min</button>`).join('')}</div>${t}</div>`;
      html = html.replace(/(<button class="btn block fire-btn"[^>]*>[\s\S]*?<\/button>)/, `$1${pick}`);
    }
    return html;
  };
}
/** Send an order's held items to the kitchen (used by the timer — any staff phone that is open) */
function autoFire(o) {
  const lines = o.items.filter((l) => l.hold && l.qty > l.sent);
  if (!lines.length) { delete o.fireAt; return false; }
  lines.forEach((l) => { delete l.hold; });
  const waiting = openKot(o); const me = Session.user();
  const fresh = o.items.filter((l) => l.qty > l.sent && !l.hold);
  if (feat('kitchen') !== 'none') {
    if (waiting) { fresh.forEach((l) => { const add = l.qty - l.sent; const it = waiting.items.find((i) => i.lineId === l.id); if (it) it.qty += add; else waiting.items.push({ lineId: l.id, menuId: l.menuId, name: l.name, qty: add, note: l.note || '' }); }); kotTouch(waiting); }
    else S.kots.push({ id: uid('k'), orderId: o.id, table: o.table, no: o.no, items: fresh.map((l) => ({ lineId: l.id, menuId: l.menuId, name: l.name, qty: l.qty - l.sent, note: l.note || '' })), status: 'new', createdAt: Date.now(), updatedAt: Date.now(), byId: o.byId || me?.id || null, by: `Timer · ${me?.name || ''}` });
  }
  fresh.forEach((l) => { l.sent = l.qty; });
  delete o.fireAt;
  return true;
}
setInterval(() => {
  try {
    if (!Session.user() || !['owner', 'manager', 'cashier', 'waiter', 'captain'].includes(Session.role())) return;
    let n = 0; openOrders().forEach((o) => { if (o.fireAt && o.fireAt <= Date.now() && autoFire(o)) { n++; toast(`${orderLabel(o)}: held items sent to the kitchen (timer)`); } });
    if (n) save();
  } catch (e) { console.warn('fire timer', e); }
}, 15000);

/* ======================= 6. My work: report, extra work, done for the day ======================= */
const repKey = (pk, dk = dayKey()) => `${dk}_${pk}`;
const myRep = (pk = meKey(), dk = dayKey()) => (S.workRep || []).find((r) => r.id === repKey(pk, dk)) || null;
/** What the person did today, worked out from the app (no typing) */
function autoReport(pk = meKey(), dk = dayKey(), uidX = Session.user()?.id) {
  const u = (S.users || []).find((x) => x.id === uidX) || Session.user() || {};
  const c = clockOf(pk, dk);
  const out = [];
  if (c?.in) out.push(`Checked in ${hhmm(c.in)}${c.out ? `, out ${hhmm(c.out)} (${((c.out - c.in) / 3600e3).toFixed(1)} h)` : ''}`);
  const bills = paidOn(dk).filter((o) => o.byId === uidX);
  if (bills.length) out.push(`${pl(bills.length, 'bill')} taken · ${money(sum(bills, (o) => o.total))}`);
  const tables = bills.filter((o) => o.table !== 'Takeaway' && !o.token).length; if (tables) out.push(`${pl(tables, 'table')} served`);
  const kots = S.kots.filter((k) => dayKey(k.createdAt) === dk && k.byId === uidX).length; if (kots) out.push(`${pl(kots, 'kitchen ticket')} sent`);
  if (u.role === 'kitchen') { const cooked = S.kots.filter((k) => dayKey(k.createdAt) === dk && ['ready', 'served'].includes(k.status)).length; if (cooked) out.push(`${pl(cooked, 'order')} cooked (whole kitchen)`); }
  const cleaned = (S.cleanLog || []).filter((x) => dayKey(x.cleanedAt) === dk && x.byId === uidX).length || (S.cleanLog || []).filter((x) => dayKey(x.cleanedAt) === dk && x.by === u.name).length; if (cleaned) out.push(`${pl(cleaned, 'table')} cleaned`);
  const tasks = Object.values((S.taskLog || {})[dk] || {}).filter((t) => t.pk === pk || t.by === u.name).length; if (tasks) out.push(`${pl(tasks, 'task')} ticked`);
  const rated = bills.filter((o) => o.rating); if (rated.length) out.push(`Guest rating ${(sum(rated, (o) => o.rating) / rated.length).toFixed(1)}★`);
  const drawer = drawerOf(dk); if (drawer?.open?.by === u.name) out.push('Opened the cash drawer');
  if (drawer?.close?.by === u.name) out.push(`Closed the cash drawer (${drawer.close.diff === 0 ? 'matched' : drawer.close.diff < 0 ? `short ${money(-drawer.close.diff)}` : `extra ${money(drawer.close.diff)}`})`);
  return out;
}
function myReportCard() {
  const pk = meKey(); if (!pk) return '';
  const r = myRep(pk) || {}; const auto = autoReport(pk);
  return `<section class="card my-rep"><div class="card-head">${eyebrow('My report today')}${r.sentAt ? `<span class="badge ok">${icon('check')} Sent ${esc(fmtTime(r.sentAt))}</span>` : ''}</div>
    <p class="muted sm">Filled in by itself from what you did in the app:</p>
    <ul class="rep-auto">${auto.map((x) => `<li>${esc(x)}</li>`).join('') || '<li class="muted">Nothing recorded yet today.</li>'}</ul>
    ${(r.extra || []).length ? `<p class="sm"><b>Extra work</b></p><ul class="rep-extra">${r.extra.map((x, i) => `<li>${esc(x.text)} <small class="muted">${esc(fmtTime(x.at))}</small> <button class="link-btn" data-act="repDel" data-i="${i}" aria-label="Remove">×</button></li>`).join('')}</ul>` : ''}
    <form class="form rep-add" data-form="repAdd" autocomplete="off"><div class="search-row"><input name="text" maxlength="120" required placeholder="Add extra work, e.g. Cleaned the store room" aria-label="Extra work"><button class="btn ghost sm" type="submit">${icon('plus')}<span>Add</span></button></div></form>
    <div class="btn-row">${btn(r.sentAt ? 'Send again to owner' : 'Send report to owner', 'repSend', { cls: 'primary', ic: 'send' })}</div></section>`;
}
{
  const baseMe = Views.me;
  Views.me = () => {
    let html = baseMe();
    const c = clockOf(meKey(), dayKey());
    if (c?.in && !c.out) html = html.replace(btn('Check out', 'clockOut', { cls: 'ghost block', ic: 'logout' }), btn('Done for the day (check out)', 'clockOut', { cls: 'ghost block', ic: 'logout' }));
    const parts = html.split('<section class="card"><div class="card-head">' + eyebrow('My week'));
    return parts.length === 2 ? `${parts[0]}${myReportCard()}<section class="card"><div class="card-head">${eyebrow('My week')}${parts[1]}` : html + myReportCard();
  };
}
/** Owner / manager: the staff's reports for today + "keep working" requests */
function staffReportsCard() {
  if (!isMgrX()) return '';
  const dk = dayKey();
  const reps = (S.workRep || []).filter((r) => r.day === dk && r.sentAt);
  const asks = (S.clock || []).filter((c) => c.day === dk && c.ask && !c.extra && c.uid !== Session.user()?.id);
  if (!reps.length && !asks.length) return '';
  return `<section class="card"><div class="card-head">${eyebrow('Staff today')}</div>
    ${asks.map((c) => `<div class="line-row"><span>${icon('clock')} <b>${esc(c.name)}</b> finished the day at ${esc(hhmm(c.out))} and asks to keep working</span><span class="btn-row tight">${btn('Allow', 'extraAllow', { cls: 'primary sm', data: `data-id="${c.id}"` })}${btn('No', 'extraDeny', { cls: 'ghost sm', data: `data-id="${c.id}"` })}</span></div>`).join('')}
    ${reps.length ? `${btn(`Reports (${reps.length})`, 'repsOpen', { cls: 'ghost sm', ic: 'clipboard' })}` : ''}</section>`;
}
function repsSheet(dk = App.ui.repDay || dayKey()) {
  const reps = (S.workRep || []).filter((r) => r.day === dk);
  return `${sheetHead('Staff reports', fmtDate(keyToDate(dk), { weekday: 'long', day: 'numeric', month: 'short' }))}
    <label class="field"><span>Day</span><input type="date" value="${dk}" max="${dayKey()}" data-change="repDay"></label>
    ${reps.map((r) => `<div class="card"><div class="line-row"><b>${esc(r.name)}</b><small class="muted">${esc(ROLES[r.role]?.label || r.role || '')}${r.sentAt ? ` · sent ${esc(fmtTime(r.sentAt))}` : ' · not sent yet'}</small></div>
      <ul class="rep-auto">${(r.auto || []).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
      ${(r.extra || []).length ? `<p class="sm"><b>Extra work</b></p><ul class="rep-extra">${r.extra.map((x) => `<li>${esc(x.text)} <small class="muted">${esc(fmtTime(x.at))}</small></li>`).join('')}</ul>` : ''}</div>`).join('') || '<p class="muted">No reports for this day.</p>'}`;
}
function saveRep(patch) {
  const pk = meKey(), me = Session.user(); if (!pk || !me) return null;
  S.workRep = S.workRep || [];
  let r = myRep(pk);
  if (!r) { r = { id: repKey(pk), pk, uid: me.id, name: me.name || '', role: me.role, day: dayKey(), extra: [], at: Date.now() }; S.workRep.push(r); }
  Object.assign(r, patch);
  return r;
}
/** After "Done for the day" the app is locked for the person, until the owner / manager allows more work */
function dayLocked() {
  const me = Session.user(); if (!me || me.role === 'owner' || !S.settings) return false;
  const c = clockOf(meKey(), dayKey());
  return !!(c && c.out && !c.extra);
}
function lockedScreen() {
  const c = clockOf(meKey(), dayKey()); const r = myRep() || {};
  return `<main class="day-done"><section class="card center">
    <p class="eyebrow">${esc(S.settings.name || '')}</p><h1>Done for the day ✓</h1>
    <p>You finished the day at <b>${esc(hhmm(c.out))}</b>. Thank you, ${esc(Session.user()?.name || '')}!</p>
    <p class="muted sm">You can't take orders or bills now. To work more today, ask the owner / manager to allow it.</p>
    ${r.sentAt ? `<p class="pos sm">${icon('check')} Your report was sent to the owner.</p>` : btn('Send my report to the owner', 'repSend', { cls: 'primary block', ic: 'send' })}
    ${c.ask ? `<p class="banner info">${icon('clock')}<span>Asked to keep working at ${esc(fmtTime(c.ask))} — waiting for the owner / manager. This screen opens by itself when they allow it.</span></p>` : btn('Ask to keep working', 'extraAsk', { cls: 'primary block', ic: 'clock' })}
    ${btn('Log out', 'logout', { cls: 'link-btn' })}</section></main>`;
}
/** Called at the start of every screen draw (main.js render): a full-screen gate, or '' */
function renderGate() {
  try {
    if (!Session.user() || Session.locked) return '';
    if (dayLocked()) return lockedScreen();
    return staffGeoGate();
  } catch (e) { console.warn('gate', e); return ''; }
}

/* ======================= 7. staff log in only at the café; automatic check-in ======================= */
const staffLoc = () => ({ on: false, r: 150, ...(S.settings?.staffLoc || {}) });
const geoKey = () => `cj.geoOk.${Session.user()?.id || ''}.${dayKey()}`;
function geoOk() { try { return sessionStorage.getItem(geoKey()) === '1'; } catch (e) { return false; } }
const App2 = { geoBusy: false, geoMsg: '' };
function distM(a, b) { const R = 6371000, r = (d) => (d * Math.PI) / 180; const dLat = r(b.lat - a.lat), dLng = r(b.lng - a.lng); const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLng / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); }
/** A screen while staff are not yet confirmed at the café (or '' when fine) */
function staffGeoGate() {
  const L = staffLoc(); const me = Session.user();
  if (!L.on || !L.lat || !me || me.role === 'owner' || geoOk()) return '';
  if (!App2.geoBusy && !App2.geoMsg) checkStaffGeo();
  return `<main class="day-done"><section class="card center"><p class="eyebrow">${esc(S.settings.name || '')}</p>
    <h1>${App2.geoMsg ? 'Only at the café' : 'Checking you are at the café…'}</h1>
    ${App2.geoMsg ? `<p>${esc(App2.geoMsg)}</p>${btn('Try again', 'geoRetry', { cls: 'primary block' })}` : '<p class="muted">Allow location when your phone asks. It is used only for this check.</p>'}
    ${btn('Log out', 'logout', { cls: 'link-btn' })}</section></main>`;
}
function checkStaffGeo() {
  const L = staffLoc(); App2.geoBusy = true; App2.geoMsg = '';
  if (!navigator.geolocation) { App2.geoBusy = false; App2.geoMsg = 'This phone cannot share its location — staff can log in only at the café.'; return render(); }
  navigator.geolocation.getCurrentPosition((p) => {
    App2.geoBusy = false;
    const d = distM({ lat: L.lat, lng: L.lng }, { lat: p.coords.latitude, lng: p.coords.longitude });
    if (d <= (L.r || 150) + Math.min(p.coords.accuracy || 0, 100)) {
      try { sessionStorage.setItem(geoKey(), '1'); } catch (e) { /* ignore */ }
      autoCheckIn(); render();
    } else { App2.geoMsg = `You are about ${d >= 1000 ? `${(d / 1000).toFixed(1)} km` : `${Math.round(d)} m`} away. Staff can use the app only at ${S.settings.name}.`; render(); }
  }, () => { App2.geoBusy = false; App2.geoMsg = 'Please allow location for this site — staff can log in only at the café.'; render(); }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 });
}
/** Arriving at the café = checked in (attendance fills in by itself) */
function autoCheckIn() {
  const pk = meKey(), dk = dayKey(), me = Session.user(); if (!pk || !me || me.role === 'owner') return;
  if (clockOf(pk, dk)) return;
  S.clock = S.clock || [];
  S.clock.push({ id: `${dk}_${pk}`, pk, uid: me.id, name: me.name || '', day: dk, in: Date.now(), out: null, auto: true });
  save(); toast(`Checked in automatically at ${hhmm(Date.now())} ✓`);
}
{
  // checking in by hand also needs the café location (when the owner switched it on)
  const baseIn = Actions.clockIn;
  Actions.clockIn = function (...a) { const L = staffLoc(); if (L.on && L.lat && Session.role() !== 'owner' && !geoOk()) { App2.geoMsg = ''; render(); return; } return baseIn.apply(this, a); };
  const baseOut = Actions.clockOut;
  Actions.clockOut = function (...a) {
    if (Session.role() !== 'owner' && !confirm('Done for the day? Your report goes to the owner and you will be logged out. To work again today, the owner or manager must allow it.')) return;
    const r = baseOut.apply(this, a);
    // the day's report goes with it, then the person is logged out
    saveRep({ auto: autoReport(), sentAt: Date.now() }); save();
    if (Session.role() !== 'owner') {
      toast('Done for the day ✓ Report sent. Logging you out…');
      setTimeout(async () => { try { if (typeof Cloud !== 'undefined' && Cloud.on && Cloud.flush) await Cloud.flush(); } catch (e) { /* ignore */ } Actions.logout(); }, 1200);
    }
    return r;
  };
}
function staffLocCard() {
  if (!isOwnerX()) return '';
  const L = staffLoc(); const qg = typeof qrCfg === 'function' ? qrCfg().geo : null;
  return `<section class="card">${eyebrow('Where staff can log in')}
    <label class="check"><input type="checkbox" data-change="staffLocOn" ${L.on && L.lat ? 'checked' : ''}><span><b>Staff can use the app only at the café</b><small class="muted">The owner can log in from anywhere. Staff are checked in automatically when they open the app at the café.</small></span></label>
    <div class="line-row"><span>Café location</span><b>${L.lat ? `${Number(L.lat).toFixed(5)}, ${Number(L.lng).toFixed(5)} · ${L.r} m` : '<span class="neg">Not set</span>'}</b></div>
    <div class="btn-row">${btn("Use this phone's location (stand inside)", 'staffLocHere', { cls: 'primary sm', ic: 'phone' })}${qg ? btn('Same as QR ordering', 'staffLocQr', { cls: 'ghost sm' }) : ''}</div>
    <p class="muted sm" id="staff-loc-msg"></p></section>`;
}
{
  const baseTeam = Views.team;
  Views.team = () => { const html = baseTeam(); const i = html.indexOf('<section'); return i > 0 ? html.slice(0, i) + staffLocCard() + html.slice(i) : html + staffLocCard(); };
}
{
  // attendance: the manager can't change what someone recorded themselves (check-in / approved leave),
  // can't change their own, and every change is logged for the owner
  const baseAtt = Actions.att;
  Actions.att = function (el) {
    const id = el.dataset.id, dk = dayKey(); const p = byId(S.staff, id);
    const before = (S.attendance[dk] || {})[id] || (typeof autoAtt === 'function' ? autoAtt(dk)[id] : '') || '';
    if (Session.role() === 'manager') {
      const myStaff = Session.user()?.staffId;
      if (id === myStaff) return toast('You can\'t change your own attendance — ask the owner.');
      const auto = typeof autoAtt === 'function' ? autoAtt(dk)[id] : '';
      if (auto && !(S.attendance[dk] || {})[id]) return toast(`${p?.name || 'They'} ${auto === 'leave' ? 'are on approved leave' : 'checked in themselves'} — only the owner can change this.`);
    }
    const r = baseAtt.call(this, el);
    const after = (S.attendance[dk] || {})[id] || '';
    if (typeof logChange === 'function' && before !== after) { logChange('Attendance', `${p?.name || id} · ${dk}`, before || '—', after || '—'); save(); }
    return r;
  };
}

/* ======================= 9. owner edits a paid bill ======================= */
function paidEditSheet(o) {
  const cats = [...new Set(S.menu.map((m) => m.cat))];
  return `${sheetHead('Edit paid bill (owner)', `${orderLabel(o)} · #${o.no}`)}
  <form class="form" data-form="paidEdit" autocomplete="off"><input type="hidden" name="id" value="${o.id}">
    ${o.items.map((l) => `<div class="line-row"><span>${esc(l.name)} <small class="muted">· ${money(l.price)}</small></span><input class="inline-input" name="q:${esc(l.id)}" type="number" min="0" max="999" value="${l.qty}" aria-label="Quantity of ${esc(l.name)}"></div>`).join('')}
    <label class="field"><span>Add a dish</span><select name="add"><option value="">—</option>${cats.map((c) => `<optgroup label="${esc(c)}">${S.menu.filter((m) => m.cat === c).map((m) => `<option value="${m.id}">${esc(m.name)} · ${money(m.price)}</option>`).join('')}</optgroup>`).join('')}</select></label>
    <div class="row-2"><label class="field"><span>Discount</span><input name="discount" type="number" min="0" step="any" value="${o.discount || 0}"></label>
    <label class="field"><span>Paid by</span><select name="method">${['cash', 'upi', 'card', 'credit', 'comp'].map((m) => `<option value="${m}" ${o.method === m ? 'selected' : ''}>${esc(payMethods()[m]?.label || ({ credit: 'Credit', comp: 'Free (complimentary)' }[m] || m))}</option>`).join('')}${o.method === 'split' ? '<option value="split" selected>Split (as before)</option>' : ''}</select></label></div>
    <label class="field"><span>Why are you changing it?</span><input name="why" maxlength="80" required placeholder="e.g. Wrong item billed"></label>
    <p class="neg sm" id="form-err" role="alert"></p>
    <div class="form-actions"><span></span><button class="btn primary" type="submit">Save changes</button></div></form>
  ${(o.edits || []).length ? `${eyebrow('Changes made')}${o.edits.map((e) => `<div class="line-row sm"><span>${esc(fmtDate(e.at))} ${esc(fmtTime(e.at))} · ${esc(e.by)} · ${esc(e.why)}</span><b>${money(e.from)} → ${money(e.to)}</b></div>`).join('')}` : ''}`;
}
{
  // a button on the paid bill (owner only)
  const baseBilling = Views.billing;
  Views.billing = (...a) => {
    let html = baseBilling(...a);
    const sel = App.params.o ? byId(S.orders, App.params.o) : null;
    const row = '<div class="btn-row tight"><button type="button" class="btn ghost sm" data-act="ebillOpen"';
    if (sel && sel.status === 'paid' && isOwnerX()) html = html.replace(row, `<div class="btn-row tight">${btn('Edit bill (owner)', 'paidEditOpen', { cls: 'ghost sm', ic: 'edit', data: `data-id="${sel.id}"` })}</div>${row}`);
    if (sel && sel.status === 'paid' && (sel.edits || []).length) html = html.replace('<div class="line-row"><span>Paid by</span>', `<p class="sm muted">${icon('edit')} Edited by the owner ${pl(sel.edits.length, 'time')} — last: ${esc(sel.edits[sel.edits.length - 1].why)}</p><div class="line-row"><span>Paid by</span>`);
    return drawerNudge() + html;
  };
}

/* ======================= 10. dish codes ======================= */
const codeOf = (m) => String(m.code || '').trim().toUpperCase();
const menuByShortCode = (c) => S.menu.find((m) => codeOf(m) && codeOf(m) === String(c).trim().toUpperCase()) || null;
{
  const baseGrid = menuGrid;
  // eslint-disable-next-line no-global-assign
  menuGrid = function () {
    const q = App.ui.q.trim(); const hit = q ? menuByShortCode(q.replace(/\s*[x×*]\s*\d+$/i, '')) : null;
    let html;
    if (hit) { const keep = App.ui.q; App.ui.q = ''; const cat = App.ui.cat; App.ui.cat = 'All'; html = baseGrid(); App.ui.q = keep; App.ui.cat = cat; html = html.split('</button>').filter((b) => b.includes(`data-id="${hit.id}"`)).map((b) => `${b}</button>`).join('') + `<p class="muted sm">Press Enter to add${/[x×*]\s*\d+$/i.test(q) ? ` ${q.match(/(\d+)$/)[1]}` : ''}.</p>`; }
    else html = baseGrid();
    // show the code on every dish
    S.menu.forEach((m) => { if (codeOf(m)) html = html.replace(`data-id="${m.id}" `, `data-id="${m.id}" data-code="${esc(codeOf(m))}" `); });
    return html;
  };
}
document.addEventListener('keydown', (e) => {
  const t = e.target; if (e.key !== 'Enter' || !t || t.dataset?.input !== 'menuSearch') return;
  const raw = t.value.trim(); const mm = raw.match(/^([A-Za-z0-9-]+?)\s*(?:[x×*]\s*(\d{1,2}))?$/i);
  const m = mm && menuByShortCode(mm[1]); if (!m) return;
  e.preventDefault();
  const n = Math.max(1, Math.min(50, Number(mm[2]) || 1));
  for (let i = 0; i < n; i++) Actions.addItem({ dataset: { id: m.id } });
  App.ui.q = ''; toast(`${n} × ${m.name} added`);
  setTimeout(() => { const i = $('input[data-input=menuSearch]'); if (i) { i.value = ''; i.focus(); } }, 30);
}, true);
function autoCodes() {
  const used = new Set(S.menu.map(codeOf).filter(Boolean)); let n = 1;
  [...new Set(S.menu.map((m) => m.cat))].forEach((c, ci) => {
    n = (ci + 1) * 100 + 1;
    S.menu.filter((m) => m.cat === c && !codeOf(m)).forEach((m) => { while (used.has(String(n))) n++; m.code = String(n); used.add(String(n)); n++; });
  });
}
{
  const baseMenuView = Views.menu;
  Views.menu = () => {
    let html = baseMenuView();
    if (['owner', 'manager', 'kitchen'].includes(Session.role()) && S.menu.length) html = html.replace('<p class="muted sm">', `<div class="btn-row tight">${btn(S.menu.some((m) => !codeOf(m)) ? 'Give codes to all dishes' : 'Dish codes: all set', 'menuAutoCodes', { cls: 'ghost sm', ic: 'grid' })}</div><p class="muted sm">`);
    S.menu.forEach((m) => { if (codeOf(m)) html = html.replace(`<span>${dietDot(m)}${esc(m.name)}`, `<span><b class="dish-code">${esc(codeOf(m))}</b> ${dietDot(m)}${esc(m.name)}`); });
    return html;
  };
  const baseForm = menuForm;
  // eslint-disable-next-line no-global-assign
  menuForm = function (m = {}) {
    return baseForm(m).replace('<label class="field"><span>Item name</span>', `<label class="field"><span>Code <em>(short number / letters — type it on the order screen, e.g. 101)</em></span><input name="code" maxlength="6" autocomplete="off" value="${esc(m.code || '')}" style="text-transform:uppercase"></label><label class="field"><span>Item name</span>`);
  };
  const baseSave = Forms.menuItem;
  Forms.menuItem = function (fd, form) {
    const code = String(fd.get('code') || '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 6);
    const id = fd.get('id');
    if (code) { const clash = S.menu.find((x) => x.id !== id && codeOf(x) === code); if (clash) return formError(`Code ${code} already belongs to ${clash.name}.`); }
    const before = new Set(S.menu.map((x) => x.id));
    const r = baseSave.call(this, fd, form);
    const m = id ? byId(S.menu, id) : S.menu.find((x) => !before.has(x.id));
    if (m) { if (code) m.code = code; else delete m.code; save(); }
    return r;
  };
}

/* ======================= actions & forms ======================= */
Object.assign(Actions, {
  expTodayOpen() { openSheet(expTodaySheet()); },
  goExpenses() { closeSheet(); go('expenses'); },
  featAdd(el) {
    if (!isOwnerX()) return;
    const label = el.dataset.l; if (!ADD_FEATURE[label]) return;
    if (!confirm(`Add "${label}"? Your screens update at once. You can change it back any time in Settings → Business setup.`)) return;
    addServices([label]); save(); toast(`${label} added ✓`);
  },
  svcOpen() { if (isOwnerX()) openSheet(`${sheetHead('Your app', 'Choose your services')}${servicesPicker()}`, { wide: true }); },
  svcLater() { if (!isOwnerX()) return; S.settings.servicesPicked = Date.now(); save(); toast('You can add services any time from the dashboard (Your features).'); },
  leftOpen() { openSheet(leftoverSheet(), { wide: true }); },
  leftDo(el) {
    const x = (S.leftovers || []).find((y) => y.id === el.dataset.id); if (!x || x.status !== 'open') return;
    const f = el.dataset.f; let to = '';
    if (f === 'free' || f === 'staff') { to = prompt(f === 'staff' ? 'Given to which staff member? (optional)' : 'Given to whom? (optional — e.g. NGO, a guest)') || ''; }
    Object.assign(x, { status: f, doneAt: Date.now(), doneBy: meName2(), ...(to ? { to: to.slice(0, 40) } : {}) });
    audit('leftover', { item: `${x.qty}× ${x.name}`, fate: LEFT_FATE[f], amount: round2(x.qty * x.price), to });
    if (f === 'half') {
      // a new counter bill at half price (already cooked: nothing goes to the kitchen)
      const o = { id: uid('o'), no: nextBillNo(), table: 'Takeaway', items: [{ id: uid('l'), menuId: x.menuId, name: `${x.name} (leftover · 50% off)`, price: round2(x.price / 2), qty: x.qty, sent: x.qty, note: '' }], status: 'open', createdAt: Date.now(), by: meName2(), byId: Session.user()?.id || null, leftover: true };
      S.orders.push(o); closeSheet(); save();
      if (can('billing')) go('billing', { o: o.id }); toast(`Bill made: ${x.qty} × ${x.name} at ${money(round2(x.qty * x.price / 2))}`);
      return;
    }
    save(); openSheet(leftoverSheet(), { wide: true }); toast(`${x.name}: ${LEFT_FATE[f].toLowerCase()}`);
  },
  cancelCookedOpen(el) {
    const o = byId(S.orders, el.dataset.o); const l = o?.items.find((x) => x.id === el.dataset.id); if (!o || !l) return;
    if (!canCancelCooked()) return toast('Ask the captain, cashier or manager to cancel a dish that is already cooking.');
    openSheet(cancelCookedSheet(o, l, lineState(o, l).locked));
  },
  fireAtSet(el) { const o = currentOrder(App.params); if (!o) return; o.fireAt = Date.now() + Number(el.dataset.m) * 60000; save(); toast(`Held items go to the kitchen at ${fmtTime(o.fireAt)}`); },
  fireAtClear() { const o = currentOrder(App.params); if (!o) return; delete o.fireAt; save(); },
  repSend() {
    const r = saveRep({ auto: autoReport(), sentAt: Date.now() }); if (!r) return toast('Ask the owner to link your login to your staff record first.');
    save(); toast('Report sent to the owner ✓');
  },
  repDel(el) { const r = myRep(); if (!r) return; r.extra = (r.extra || []).filter((_, i) => i !== Number(el.dataset.i)); save(); },
  repsOpen() { if (isMgrX()) openSheet(repsSheet(), { wide: true }); },
  extraAsk() { const c = clockOf(meKey(), dayKey()); if (!c) return; c.ask = Date.now(); save(); toast('Asked — the owner / manager will see it'); },
  extraAllow(el) {
    const c = (S.clock || []).find((x) => x.id === el.dataset.id); if (!c || !isMgrX()) return;
    if (Session.role() === 'manager' && (S.users || []).find((u) => u.id === c.uid)?.role === 'manager') return toast('Only the owner can allow a manager to keep working.');
    c.extra = { by: meName2(), at: Date.now() }; save(); toast(`${c.name} can keep working`);
  },
  extraDeny(el) { const c = (S.clock || []).find((x) => x.id === el.dataset.id); if (!c || !isMgrX()) return; delete c.ask; save(); },
  geoRetry() { App2.geoMsg = ''; App2.geoBusy = false; render(); },
  staffLocHere() {
    const msg = $('#staff-loc-msg'); if (!navigator.geolocation) { if (msg) msg.textContent = 'This phone cannot share its location.'; return; }
    if (msg) msg.textContent = 'Reading the location…';
    navigator.geolocation.getCurrentPosition((p) => {
      S.settings.staffLoc = { ...staffLoc(), on: true, lat: Math.round(p.coords.latitude * 1e6) / 1e6, lng: Math.round(p.coords.longitude * 1e6) / 1e6, r: 150 };
      if (typeof logChange === 'function') logChange('Team', 'Staff login location', '', 'set'); save(); toast('Saved — staff can now use the app only at the café');
    }, () => { if (msg) msg.textContent = 'Could not read the location — allow location for this site.'; }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 });
  },
  staffLocQr() { const g = qrCfg().geo; if (!g) return; S.settings.staffLoc = { ...staffLoc(), on: true, lat: g.lat, lng: g.lng, r: Math.max(150, g.r || 0) }; save(); toast('Saved — same location as QR ordering'); },
  menuAutoCodes() { autoCodes(); save(); toast('Codes given: 101, 102… for the first category, 201… for the next'); },
  paidEditOpen(el) { const o = byId(S.orders, el.dataset.id); if (o && isOwnerX() && o.status === 'paid') openSheet(paidEditSheet(o), { wide: true }); },
});
Object.assign(Changes, {
  staffLocOn(el) { if (!isOwnerX()) return; const L = staffLoc(); if (el.checked && !L.lat) { el.checked = false; return toast('Set the café location first (button below).'); } S.settings.staffLoc = { ...L, on: el.checked }; if (typeof logChange === 'function') logChange('Team', 'Staff login only at the café', L.on ? 'on' : 'off', el.checked ? 'on' : 'off'); save(); },
  repDay(el) { App.ui.repDay = el.value; openSheet(repsSheet(el.value), { wide: true }); },
});
Object.assign(Forms, {
  svcPick(fd) {
    if (!isOwnerX()) return;
    let was = []; try { was = JSON.parse(String(fd.get('was') || '[]')); } catch (e) { was = []; }
    const now = fd.getAll('svc').map(String);
    const add = now.filter((l) => !was.includes(l)), remove = was.filter((l) => !now.includes(l));
    if (remove.length && !confirm(`Remove ${remove.join(', ')}? Their screens are hidden; all records are kept. You can add them back any time.`)) return;
    const { ad, rem } = applyServices(add, remove);
    S.settings.servicesPicked = Date.now();
    closeSheet(); save();
    toast(ad.length || rem.length ? [ad.length ? `Added: ${ad.join(', ')}` : '', rem.length ? `Removed: ${rem.join(', ')}` : ''].filter(Boolean).join(' · ') : 'Saved — change your services any time from the dashboard.');
  },
  cancelCooked(fd) {
    const o = byId(S.orders, fd.get('o')); const l = o?.items.find((x) => x.id === fd.get('l')); if (!o || !l) return closeSheet();
    const n = Math.max(1, Math.min(lineState(o, l).locked, Number(fd.get('n')) || 1));
    const reason = String(fd.get('reason') || 'Cancelled');
    l.qty -= n; if (l.sent > l.qty) l.sent = l.qty;
    if (l.qty <= 0) o.items = o.items.filter((x) => x !== l);
    addLeftover([{ menuId: l.menuId, name: l.name, price: l.price, qty: n }], orderLabel(o), reason);
    audit('pulled', { no: o.no, table: o.table, item: l.name, qty: n, amount: round2(l.price * n), reason: `${reason} → leftover` });
    closeSheet(); save(); toast(`${n} × ${l.name} off the bill → Leftover food`);
  },
  repAdd(fd, form) {
    const text = String(fd.get('text') || '').trim().slice(0, 120); if (!text) return;
    const r = saveRep({}); if (!r) return toast('Ask the owner to link your login to your staff record first.');
    r.extra = [...(r.extra || []), { text, at: Date.now() }]; if (r.sentAt) r.sentAt = 0;
    if (form) form.reset(); save();
  },
  paidEdit(fd) {
    const o = byId(S.orders, fd.get('id')); if (!o || !isOwnerX()) return closeSheet();
    const why = String(fd.get('why') || '').trim(); if (!why) return formError('Type why you are changing the bill.');
    const from = o.total;
    o.items.forEach((l) => { const q = Number(fd.get(`q:${l.id}`)); if (Number.isFinite(q) && q >= 0) { l.qty = Math.round(q); l.sent = Math.min(l.sent, l.qty); } });
    o.items = o.items.filter((l) => l.qty > 0);
    const add = byId(S.menu, fd.get('add')); if (add) { const ex = o.items.find((l) => l.menuId === add.id && !l.note); if (ex) { ex.qty += 1; ex.sent = ex.qty; } else o.items.push({ id: uid('l'), menuId: add.id, name: add.name, price: add.price, qty: 1, sent: 1, note: '' }); }
    if (!o.items.length) return formError('A bill needs at least one item — cancel it instead.');
    const method = String(fd.get('method') || o.method);
    const discount = Math.max(0, Number(fd.get('discount')) || 0);
    const t = orderTotals(o, method === 'comp' ? orderSubtotal(o) : Math.min(discount, orderSubtotal(o)), { comp: method === 'comp' });
    Object.assign(o, { method, subtotal: t.sub, discount: t.discount, tax: t.tax, total: t.total, packingAmt: t.packing, serviceAmt: t.service, charges: t.charges });
    if (method === 'split' && o.split) { const s = sum(Object.values(o.split)); if (Math.abs(s - t.total) > 0.01) { const k = Object.keys(o.split)[0]; o.split[k] = round2(o.split[k] + (t.total - s)); } } else delete o.split;
    if (method === 'credit' && !o.credit) o.credit = { name: 'Customer', phone: '' };
    o.edits = [...(o.edits || []), { at: Date.now(), by: meName2(), why: why.slice(0, 80), from, to: t.total }];
    audit('bill_edit', { no: o.no, table: o.table, from, to: t.total, amount: round2(Math.abs(from - t.total)), reason: why });
    if (typeof logChange === 'function') logChange('Bills', `Paid bill #${o.no}`, money(from), money(t.total));
    closeSheet(); save(); toast(`Bill #${o.no} updated: ${money(from)} → ${money(t.total)}`);
  },
});
{
  // a whole bill cancelled after the kitchen started: its cooking / ready dishes become leftovers
  const baseCancel = Forms.billCancel;
  Forms.billCancel = function (fd, form) {
    const o = byId(S.orders, fd.get('id'));
    const cooked = o ? S.kots.filter((k) => k.orderId === o.id && ['cooking', 'ready'].includes(k.status)).flatMap((k) => k.items.map((i) => ({ ...i, price: o.items.find((l) => l.id === i.lineId)?.price }))) : [];
    const label = o ? orderLabel(o) : '';
    const r = baseCancel.call(this, fd, form);
    if (o && o.status === 'cancelled' && cooked.length) { addLeftover(cooked, label, `Bill cancelled · ${o.cancelReason || ''}`); save(); toast(`${pl(cooked.length, 'cooked dish', 'cooked dishes')} moved to Leftover food`); }
    return r;
  };
}
// Kitchen + Billing headers: a "Leftover food" button when there is any
{
  const baseKitchen = Views.kitchen;
  Views.kitchen = (...a) => { const html = baseKitchen(...a); return openLeftovers().length && !document.body.classList.contains('kds-big') ? leftoverCard() + html : html; };
}
// notifications for the owner / manager
if (typeof notifications === 'function') {
  const baseN = notifications;
  // eslint-disable-next-line no-global-assign
  notifications = function () {
    const out = baseN(); if (!isMgrX()) return out;
    const read = readSet(); const dk = dayKey(); const extra = [];
    (S.clock || []).filter((c) => c.day === dk && c.ask && !c.extra && c.uid !== Session.user()?.id).forEach((c) => extra.push({ id: `ask:${c.id}:${c.ask}`, type: 'approval', ic: 'clock', at: c.ask, link: '#/dashboard', title: `${c.name} asks to keep working`, body: `Finished the day at ${hhmm(c.out)}` }));
    (S.workRep || []).filter((r) => r.day === dk && r.sentAt && r.uid !== Session.user()?.id).forEach((r) => extra.push({ id: `rep:${r.id}:${r.sentAt}`, type: 'notice', ic: 'clipboard', at: r.sentAt, link: '#/dashboard', title: `Report from ${r.name}`, body: (r.auto || []).slice(0, 3).join(' · ') }));
    openLeftovers().forEach((x) => extra.push({ id: `left:${x.id}`, type: 'alert', ic: 'cup', at: x.at, link: '#/dashboard', title: `Leftover: ${x.qty} × ${x.name}`, body: `${x.from} · ${x.reason}` }));
    return [...out, ...extra.map((n) => ({ ...n, unread: !read.has(n.id) }))].sort((a, b) => b.at - a.at);
  };
}
