'use strict';
/* =========================================================
   Waiter tools
   · Guests per table + time seated
     · "Often ordered with" suggestions from the café's own bills
   · Hand over my tables to a colleague
   · Dish info (what's in it, veg / non-veg, allergy warnings) — press and hold a dish
   · "Rush this table" for the kitchen · "Same again" (repeat the last round)
   · My day (tables, sales, ratings) on "My work"
   ========================================================= */

/* ---------------- whose table / ticket ---------------- */
/** A kitchen ticket belongs to the waiter who sent it — or who the table was handed to */
function kotMine(k, me) {
  if (!me) return false;
  const o = byId(S.orders, k.orderId);
  if (o?.handedTo?.id) return o.handedTo.id === me.id;
  return k.byId ? k.byId === me.id : me.role === 'waiter';
}

/* seats: not used (the owner chose not to number seats) */
const seatOf = () => 0;

/* ---------------- suggestions ---------------- */
let pairCache = { at: 0, map: null };
/** How often two dishes were on the same bill (last 60 days), refreshed every 5 minutes */
function pairMap() {
  if (pairCache.map && Date.now() - pairCache.at < 300000) return pairCache.map;
  const since = Date.now() - 60 * 864e5, map = {};
  S.orders.forEach((o) => {
    if (o.status !== 'paid' || (o.paidAt || 0) < since) return;
    const ids = [...new Set(o.items.map((l) => l.menuId).filter(Boolean))];
    ids.forEach((a) => ids.forEach((b) => { if (a !== b) { const m = map[a] = map[a] || {}; m[b] = (m[b] || 0) + 1; } }));
  });
  pairCache = { at: Date.now(), map }; return map;
}
function suggestFor(o) {
  if (!o || !o.items.length) return [];
  const have = new Set(o.items.map((l) => l.menuId)), score = {}, map = pairMap();
  have.forEach((id) => Object.entries(map[id] || {}).forEach(([b, n]) => { if (!have.has(b)) score[b] = (score[b] || 0) + n; }));
  return Object.entries(score).filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).map(([id]) => byId(S.menu, id)).filter((m) => m && isAvail(m)).slice(0, 3);
}
function suggestHtml(o) {
  const s = suggestFor(o); if (!s.length) return '';
  return `<div class="suggest"><small class="muted">${icon('spark')} Often ordered with this:</small>${s.map((m) => `<button type="button" class="chip sug-chip" data-act="addItem" data-id="${m.id}">${dietDot(m)}${esc(m.name)} · ${money(m.price)}</button>`).join('')}</div>`;
}

/* ---------------- dish info ---------------- */
const ALLERGENS = [['Nuts', /nut|cashew|kaju|badam|almond|pista|peanut|walnut|groundnut/i], ['Milk', /milk|paneer|curd|dahi|ghee|butter|cream|cheese|khoa|malai|yogurt/i], ['Gluten', /wheat|maida|atta|bread|naan|roti|semolina|rava|sooji|barley/i], ['Egg', /egg|anda|mayo/i], ['Fish / seafood', /fish|prawn|shrimp|crab|meen/i], ['Soy', /soy|tofu/i], ['Sesame', /sesame|til/i], ['Mustard', /mustard|sarson/i]];
function dishInfoSheet(m) {
  const ings = (m.recipe || []).map((r) => byId(S.stock, r.stockId)?.name).filter(Boolean);
  const text = [m.name, m.cat, ...ings].join(' ');
  const alg = ALLERGENS.filter(([, re]) => re.test(text)).map(([n]) => n);
  const d = DIETS?.[m.diet] || null;
  return `${sheetHead(m.cat || 'Dish', m.name)}
    <div class="line-row"><span>${dietDot(m)} ${esc(d || 'Veg / non-veg not set')}</span><b>${money(m.price)}</b></div>
    ${soldOutToday(m) ? `<div class="banner warn">${icon('x')}<span>Finished for today</span></div>` : ''}
    ${ings.length ? `<p><b>What's in it:</b> ${ings.map(esc).join(', ')}</p>` : '<p class="muted sm">No recipe added yet — ask the kitchen what is in it.</p>'}
    ${alg.length ? `<div class="banner warn">${icon('alert')}<span><b>May contain:</b> ${alg.join(', ')}. Always check with the kitchen for a guest with an allergy.</span></div>` : ings.length ? `<p class="muted sm">${icon('check')} No common allergen found in the recipe — still confirm with the kitchen for serious allergies.</p>` : ''}
    ${m.desc ? `<p>${esc(m.desc)}</p>` : ''}
    ${!soldOutToday(m) && App.params?.t ? btn('Add to the order', 'addItemInfo', { cls: 'primary block', ic: 'plus', data: `data-id="${m.id}"` }) : ''}`;
}
// press and hold (phone) or right-click (laptop) a dish → info, without adding it
let holdT = 0, held = false;
document.addEventListener('pointerdown', (e) => {
  const b = e.target.closest && e.target.closest('.menu-item[data-id]'); if (!b) return;
  held = false; clearTimeout(holdT);
  holdT = setTimeout(() => { held = true; const m = byId(S.menu, b.dataset.id); if (m) openSheet(dishInfoSheet(m)); }, 550);
});
['pointerup', 'pointercancel', 'pointerleave', 'scroll'].forEach((ev) => document.addEventListener(ev, () => clearTimeout(holdT), true));
document.addEventListener('click', (e) => { if (held && e.target.closest && e.target.closest('.menu-item[data-id]')) { e.stopImmediatePropagation(); e.preventDefault(); held = false; } }, true);
document.addEventListener('contextmenu', (e) => { const b = e.target.closest && e.target.closest('.menu-item[data-id]'); if (!b) return; e.preventDefault(); clearTimeout(holdT); const m = byId(S.menu, b.dataset.id); if (m) openSheet(dishInfoSheet(m)); });

/* ---------------- my day ---------------- */
function myDayCard() {
  const me = Session.user(); if (!me || !['waiter', 'captain'].includes(me.role)) return '';
  const today = dayKey();
  const mine = paidOn(today).filter((o) => o.byId === me.id || o.handedTo?.id === me.id || (o.table !== 'Takeaway' && waiterOf(o.table)?.id === me.id));
  const rated = mine.filter((o) => o.rating);
  const open = openOrders().filter((o) => o.table !== 'Takeaway' && (o.handedTo ? o.handedTo.id === me.id : o.byId === me.id));
  return `<section class="card"><div class="card-head">${eyebrow('My day')}</div><div class="kpis">
    ${kpi('Tables served', String(mine.filter((o) => o.table !== 'Takeaway').length), `${open.length} running now`)}
    ${kpi('My sales', money(sum(mine, (o) => o.total)), pl(mine.length, 'bill'))}
    ${kpi('Guest rating', rated.length ? (sum(rated, (o) => o.rating) / rated.length).toFixed(1) + ' ★' : '—', `${rated.length} rated`)}
    ${kpi('Guests', String(sum(mine, (o) => Number(o.covers) || 0)), 'seated at my tables')}</div></section>`;
}

/* ---------------- hand over ---------------- */
function handTablesSheet() {
  const me = Session.user();
  const mine = openOrders().filter((o) => o.table !== 'Takeaway' && (o.handedTo ? o.handedTo.id === me.id : (o.byId === me.id || waiterOf(o.table)?.id === me.id)));
  const people = onDuty().filter((p) => p.id !== me.id && ['waiter', 'captain', 'manager'].includes(p.role));
  return `${sheetHead('Hand over my tables', `${pl(mine.length, 'running table')}`)}
    ${mine.length ? `<p class="muted sm">${mine.map((o) => esc(o.table)).join(', ')} — their orders, food-ready alerts and bills go to the person you choose.</p>
      <form class="form" data-form="handTables"><label class="field"><span>Give them to</span><select name="to" required><option value="">Choose…</option>${people.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}${p.duty ? ' · on duty' : ''}</option>`).join('')}</select></label>
      <button class="btn primary block" type="submit">${icon('users')}<span>Hand over</span></button></form>`
      : '<p class="muted">You have no running tables.</p>'}`;
}

/* ---------------- actions ---------------- */
Object.assign(Actions, {
  covers(el) { const o = currentOrder(App.params); if (!o) return; o.covers = Math.max(0, Math.min(99, (Number(o.covers) || 0) + Number(el.dataset.d))); save(); },
  dishInfo(el) { const m = byId(S.menu, el.dataset.id); if (m) openSheet(dishInfoSheet(m)); },
  addItemInfo(el) { closeSheet(); Actions.addItem(el); },
  rushTable() {
    const o = currentOrder(App.params); if (!o) return;
    o.rush = o.rush ? null : { at: Date.now(), by: Session.user()?.name || '' };
    save(); toast(o.rush ? 'Kitchen told: rush this table' : 'Rush taken off');
  },
  sameAgain() {
    const o = currentOrder(App.params); if (!o) return;
    const last = S.kots.filter((k) => k.orderId === o.id).sort((a, b) => b.createdAt - a.createdAt)[0];
    if (!last) return toast('Nothing sent to the kitchen yet');
    last.items.forEach((it) => {
      const m = byId(S.menu, it.menuId); if (!m || !isAvail(m)) return;
      const l = o.items.find((x) => x.menuId === it.menuId && !x.note && (x.seat || 0) === (it.seat || 0) && !x.hold && x.qty > x.sent);
      if (l) l.qty += it.qty; else o.items.push({ id: uid('l'), menuId: m.id, name: m.name, price: m.price, qty: it.qty, sent: 0, note: it.note || '', ...(it.seat ? { seat: it.seat } : {}) });
    });
    save(); toast(`Added the last round again (${pl(sum(last.items, (i) => i.qty), 'item')}) — tap Send`);
  },
  handTablesOpen() { openSheet(handTablesSheet()); },
});
Object.assign(Forms, {
  handTables(fd) {
    const me = Session.user(), to = onDuty().find((p) => p.id === fd.get('to')); if (!to) return formError('Choose a colleague.');
    const mine = openOrders().filter((o) => o.table !== 'Takeaway' && (o.handedTo ? o.handedTo.id === me.id : (o.byId === me.id || waiterOf(o.table)?.id === me.id)));
    mine.forEach((o) => { o.handedTo = { id: to.id, name: to.name, from: me.name, at: Date.now() }; });
    closeSheet(); save(); toast(`${pl(mine.length, 'table')} handed to ${to.name}`);
  },
});
