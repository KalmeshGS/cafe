'use strict';
/* =========================================================
   POS — a fast counter screen for the cashier (and owner / manager).
   Floor: type a table number (or a bill number) + Enter, + Parcel, area filters, colour legend
   (free · running · not sent · bill printed · settled today), each table with its amount and minutes.
   Order: categories with counts · dish tiles with codes · search by dish or code · on the right the
   waiter, guests, a quick box ("101", "2*101", "101x2", "/ less spicy"), the items, tax lines and
   KOT (F4) · Print bill (F8) · Settle (F9) · Discount · Move · Cancel. F2 = quick box, Esc = floor.
   ========================================================= */

VIEWS.pos = { label: 'POS', icon: 'grid' };
const POS_ROLES = ['cashier', 'owner', 'manager'];
if (typeof viewsFor === 'function') {
  const basePosViews = viewsFor;
  // eslint-disable-next-line no-global-assign
  viewsFor = function (role) {
    const v = basePosViews(role);
    if (!POS_ROLES.includes(role) || v.includes('pos')) return v;
    // the cashier starts on POS; owner and manager find it next to Orders
    if (role === 'cashier' && feat('tables')) return ['pos', ...v];   // counter-only cafés keep fast counter billing first
    const i = v.indexOf('orders'); const out = v.slice(); out.splice(i >= 0 ? i + 1 : 1, 0, 'pos'); return out;
  };
}

/* ---------------- table status ---------------- */
function posTableInfo(t) {
  const o = orderAt(t);
  const ts = (S.tableState || {})[t];
  if (o) {
    const unsent = o.items.some((l) => l.qty > (l.sent || 0) && !l.hold);
    const st = o.printed ? 'printed' : unsent ? 'unsent' : 'running';
    return { st, o, amt: orderTotals(o).total, min: Math.max(0, Math.round((Date.now() - o.createdAt) / 60000)) };
  }
  if (ts?.status === 'cleaning') return { st: 'cleaning' };
  if (ts?.status === 'reserved') return { st: 'reserved' };
  if (ts?.status === 'blocked') return { st: 'blocked' };
  const settled = paidOn(dayKey()).filter((x) => x.table === t || (x.joined || []).includes(t));
  if (settled.length) return { st: 'settled', amt: sum(settled, (x) => x.total) };
  return { st: 'blank' };
}
const POS_ST = { blank: 'Free', running: 'Running', unsent: 'Not sent', printed: 'Bill printed', settled: 'Settled today', cleaning: 'Needs cleaning', reserved: 'Reserved', blocked: 'Out of service' };
const posShort = (t) => (/^T\d+$/.test(t) ? t.slice(1) : t);

function posFloor() {
  const areas = tableAreas();
  const pick = App.ui.posArea || 'all';
  const shown = pick === 'all' ? areas : areas.filter((a) => a.id === pick || a.name === pick);
  const running = openOrders().filter((o) => o.table !== 'Takeaway').length;
  const parcels = openOrders().filter((o) => o.table === 'Takeaway');
  return `<div class="pos-floor">
    <div class="pos-top">
      <form class="pos-go" data-form="posGo" autocomplete="off"><input name="q" inputmode="text" placeholder="Table no. + Enter · or bill no." aria-label="Go to a table or bill" autofocus></form>
      ${btn('Parcel', 'posParcel', { cls: 'ghost', ic: 'plus' })}
      ${areas.length > 1 ? `<div class="seg pos-areas">${[['all', 'All'], ...areas.map((a) => [a.id || a.name, a.name || 'Tables'])].map(([k, l]) => `<button type="button" class="seg-btn" data-act="posArea" data-a="${esc(k)}" aria-pressed="${pick === k}">${esc(l)}</button>`).join('')}</div>` : ''}
    </div>
    <div class="pos-legend">${['blank', 'running', 'unsent', 'printed', 'settled'].map((k) => `<span><i class="pos-dot ${k}"></i>${POS_ST[k]}</span>`).join('')}<span class="muted">${running} running · ${pl(tableNames().length, 'table')}</span></div>
    ${parcels.length ? `<h3 class="pos-area-h">Parcels <small class="muted">· ${parcels.length}</small></h3><div class="pos-tiles">${parcels.map((o) => `<button class="pos-tile running" data-act="posOpenBill" data-id="${o.id}"><b>TA ${o.no}</b><small>${money(orderTotals(o).total)}</small><small>${Math.round((Date.now() - o.createdAt) / 60000)}m</small></button>`).join('')}</div>` : ''}
    ${shown.map((a) => `<h3 class="pos-area-h">${esc(a.name || 'Tables')} <small class="muted">· ${pl(a.tables.length, 'table')}</small></h3>
      <div class="pos-tiles">${a.tables.map((t) => { const i = posTableInfo(t); return `<button class="pos-tile ${i.st}" data-act="posTable" data-t="${esc(t)}" title="${esc(POS_ST[i.st])}"><b>${esc(posShort(t))}</b>${i.o ? `<small>${money(i.amt)}</small><small>${i.min}m</small>` : i.st === 'settled' ? `<small>${money(i.amt)}</small><small>Settled</small>` : `<small>${esc(POS_ST[i.st])}</small>`}</button>`; }).join('')}</div>`).join('') || empty('No tables yet — add them in Settings.')}
  </div>`;
}

/* ---------------- order ---------------- */
function posOrder(p) {
  const o = currentOrder(p);
  if (p.o && !o) return empty('This bill no longer exists.', btn('Back to floor', 'posBack'));
  const label = o ? orderLabel(o) : tableTitle(p.t);
  const cats = [...new Set(S.menu.map((m) => m.cat))];
  const cat = cats.includes(App.ui.posCat) ? App.ui.posCat : '';
  const q = (App.ui.posQ || '').trim().toLowerCase();
  const list = S.menu.filter((m) => (!cat || m.cat === cat) && (!q || m.name.toLowerCase().includes(q) || (typeof codeOf === 'function' && codeOf(m).toLowerCase().startsWith(q))));
  const t = o ? orderTotals(o) : null;
  const unsent = o ? sum(o.items.filter((l) => !l.hold), (l) => Math.max(0, l.qty - (l.sent || 0))) : 0;
  const waiters = (S.users || []).filter((u) => ['waiter', 'captain'].includes(u.role) && u.active !== false);
  return `<div class="pos">
    <nav class="pos-cats" aria-label="Categories">
      <button class="pos-cat ${!cat ? 'on' : ''}" data-act="posCat" data-c=""><span>All</span><b>${S.menu.length}</b></button>
      ${cats.map((c) => `<button class="pos-cat ${cat === c ? 'on' : ''}" data-act="posCat" data-c="${esc(c)}"><span>${esc(c)}</span><b>${S.menu.filter((m) => m.cat === c).length}</b></button>`).join('')}
    </nav>
    <section class="pos-menu">
      <div class="search pos-search">${icon('search')}<input type="search" value="${esc(App.ui.posQ || '')}" placeholder="Search dish or code" data-input="posSearch" aria-label="Search dish or code"></div>
      <div class="pos-grid" id="pos-grid">${posGrid(list)}</div>
    </section>
    <aside class="pos-ticket">
      <div class="pos-t-h"><div><small class="muted">${o && o.table === 'Takeaway' ? 'Parcel' : 'Dine in'}</small><h2>${esc(label)}</h2></div><button class="icon-btn" data-act="posBack" aria-label="Back to floor (Esc)">${icon('x')}</button></div>
      ${o && o.table !== 'Takeaway' ? `<div class="pos-t-row">
        <select data-change="posWaiter" aria-label="Waiter"><option value="">Waiter…</option>${waiters.map((u) => `<option value="${esc(u.id)}" ${o.handedTo?.id === u.id || (!o.handedTo && o.byId === u.id) ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}</select>
        <span class="pos-guests"><button class="icon-btn sm" data-act="covers" data-d="-1" aria-label="Fewer guests">${icon('minus')}</button><b>${Number(o.covers) || 0}</b> guests<button class="icon-btn sm" data-act="covers" data-d="1" aria-label="More guests">${icon('plus')}</button></span></div>` : ''}
      <form class="pos-quick" data-form="posQuick" autocomplete="off"><input name="q" id="pos-quick" placeholder="F2 · code or name · 2*101 for qty · / for note" aria-label="Quick add"></form>
      <div class="pos-lines">${o && o.items.length ? o.items.map((l) => { const st = lineState(o, l); return `<div class="pos-line ${st.locked >= l.qty ? 'locked' : ''}">
          <span><b>${esc(l.name)}</b>${l.note ? `<small class="tnote">${esc(l.note)}</small>` : ''}<small class="muted">${money(l.price)}${l.qty > (l.sent || 0) ? ` · <em class="new">${l.qty - (l.sent || 0)} not sent</em>` : ''}${st.locked ? ` · ${icon('lock')} ${st.locked} cooking` : ''}</small></span>
          <span class="qty"><button class="icon-btn sm" data-act="decLine" data-id="${l.id}" aria-label="Less" ${l.qty <= st.locked ? 'disabled' : ''}>${icon('minus')}</button><b>${l.qty}</b><button class="icon-btn sm" data-act="incLine" data-id="${l.id}" aria-label="More">${icon('plus')}</button></span>
          <b class="amt">${money(l.qty * l.price)}</b></div>`; }).join('') : '<p class="muted center pos-empty">Tap a dish, or type a code or name above. Enter adds 1.</p>'}</div>
      <div class="pos-sum">${t ? billRows(t).map(([k, v]) => `<div class="line-row sm"><span>${esc(k)}</span><span>${money(v, true)}</span></div>`).join('') : ''}
        <div class="line-row total"><span>Total</span><b>${money(t ? roundShown(t.total) : 0)}</b></div></div>
      <div class="pos-acts">
        <button class="btn" data-act="posKot" ${unsent ? '' : 'disabled'}>KOT${unsent ? ` (${unsent})` : ''} <kbd>F4</kbd></button>
        <button class="btn" data-act="posPrint" ${o && o.items.length ? '' : 'disabled'}>Print bill <kbd>F8</kbd></button>
        <button class="btn primary" data-act="posSettle" ${o && o.items.length ? '' : 'disabled'}>Settle <kbd>F9</kbd></button>
      </div>
      <div class="pos-acts2">${o ? `${btn('Discount', 'posSettle', { cls: 'ghost sm' })}${o.table !== 'Takeaway' ? btn('Move', 'moveOpen', { cls: 'ghost sm', data: `data-t="${esc(o.table)}"` }) : ''}${btn('Cancel bill', 'billCancelOpen', { cls: 'ghost sm', data: `data-id="${o.id}"` })}` : ''}</div>
    </aside>
  </div>`;
}
function posGrid(list) {
  return list.map((m) => `<button class="pos-dish ${soldOutToday(m) ? 'off' : ''}" data-act="posAdd" data-id="${m.id}" ${isAvail(m) ? '' : 'disabled'}>
    ${typeof codeOf === 'function' && codeOf(m) ? `<em class="pos-code">#${esc(codeOf(m))}</em>` : ''}${dishImg(m)}
    <span>${dietDot(m)}${esc(m.name)}</span><small>${m.available === false ? 'Not available' : soldOutToday(m) ? 'Finished today' : money(m.price)}</small></button>`).join('') || empty('Nothing matches.');
}
Views.pos = (p) => (p.t || p.o ? posOrder(p) : posFloor());

/* ---------------- actions ---------------- */
const posParams = () => { const o = currentOrder(App.params); return o ? { o: o.id } : App.params; };
function posFindMenu(s) {
  const t = String(s || '').trim(); if (!t) return null;
  const byCode = typeof menuByShortCode === 'function' ? menuByShortCode(t) : null; if (byCode) return byCode;
  const low = t.toLowerCase();
  return S.menu.find((m) => m.name.toLowerCase() === low) || S.menu.find((m) => m.name.toLowerCase().startsWith(low)) || S.menu.find((m) => m.name.toLowerCase().includes(low)) || null;
}
Object.assign(Actions, {
  posTable(el) { App.ui.posQ = ''; go('pos', { t: el.dataset.t }); },
  posOpenBill(el) { go('pos', { o: el.dataset.id }); },
  posBack() {
    const o = currentOrder(App.params);
    if (o && o.status === 'open' && !o.items.length && !S.kots.some((k) => k.orderId === o.id)) { S.orders = S.orders.filter((x) => x !== o); persist(); }
    App.ui.posQ = ''; go('pos');
  },
  posArea(el) { App.ui.posArea = el.dataset.a; render(); },
  posCat(el) { App.ui.posCat = el.dataset.c; render(); },
  posParcel() {
    const o = { id: uid('o'), no: nextBillNo(), table: 'Takeaway', items: [], status: 'open', createdAt: Date.now(), by: Session.user()?.name || Session.role(), byId: Session.user()?.id || null };
    S.orders.push(o); persist(); go('pos', { o: o.id });
  },
  posAdd(el) {
    Actions.addItem(el);
    const o = currentOrder(App.params); if (o && App.params.t && !App.params.o) go('pos', { o: o.id });
  },
  posKot() {
    const o = currentOrder(App.params); if (!o) return;
    const id = o.id; Actions.sendKitchen(); go('pos', { o: id });
  },
  posPrint() {
    const o = currentOrder(App.params); if (!o || !o.items.length) return;
    const t = orderTotals(o);
    if (o.status === 'open') { o.printed = { at: Date.now(), total: t.total }; persist(); }
    printBill(receiptHtml(o, t)); render();
  },
  posSettle() { const o = currentOrder(App.params); if (o) go('billing', { o: o.id }); },
});
Object.assign(Changes, {
  posWaiter(el) {
    const o = currentOrder(App.params); if (!o) return;
    const u = (S.users || []).find((x) => x.id === el.value);
    if (u) o.handedTo = { id: u.id, name: u.name, at: Date.now(), by: Session.user()?.name || '' }; else delete o.handedTo;
    save();
  },
});
Object.assign(Inputs, {
  posSearch(el) { App.ui.posQ = el.value; const g = $('#pos-grid'); if (!g) return; const cat = App.ui.posCat || ''; const q = el.value.trim().toLowerCase();
    g.innerHTML = posGrid(S.menu.filter((m) => (!cat || m.cat === cat) && (!q || m.name.toLowerCase().includes(q) || (typeof codeOf === 'function' && codeOf(m).toLowerCase().startsWith(q))))); },
});
Object.assign(Forms, {
  posGo(fd) {
    const q = String(fd.get('q') || '').trim(); if (!q) return;
    const names = tableNames();
    const t = names.find((x) => x.toLowerCase() === q.toLowerCase()) || names.find((x) => x.toLowerCase() === `t${q}`.toLowerCase()) || names.find((x) => tableTitle(x).toLowerCase() === q.toLowerCase());
    if (t) return go('pos', { t });
    const o = openOrders().find((x) => String(x.no) === q.replace(/^#/, ''));
    if (o) return go('pos', { o: o.id });
    toast(`No table or open bill "${q}"`);
  },
  posQuick(fd) {
    const raw = String(fd.get('q') || '').trim(); if (!raw) return;
    const o0 = currentOrder(App.params);
    if (raw.startsWith('/')) {
      // "/ less spicy" → note on the last item not sent yet
      const l = o0 && [...o0.items].reverse().find((x) => !lineState(o0, x).locked);
      if (!l) return toast('Add a dish first, then type / and the note.');
      l.note = raw.slice(1).trim().slice(0, 120); save(); return;
    }
    const mm = raw.match(/^(\d{1,2})\s*[*x×]\s*(.+)$/i) || raw.match(/^(.+?)\s*[*x×]\s*(\d{1,2})$/i);
    let qty = 1, what = raw;
    if (mm) { if (/^\d+$/.test(mm[1]) && posFindMenu(mm[2])) { qty = Number(mm[1]); what = mm[2]; } else if (/^\d+$/.test(mm[2])) { qty = Number(mm[2]); what = mm[1]; } }
    const m = posFindMenu(what);
    if (!m) return toast(`No dish "${what}"`);
    if (!isAvail(m)) return toast(`${m.name} is not available now.`);
    for (let i = 0; i < Math.min(50, qty); i++) Actions.addItem({ dataset: { id: m.id } });
    const o = currentOrder(App.params);
    if (o && App.params.t && !App.params.o) go('pos', { o: o.id });
    setTimeout(() => { const i = $('#pos-quick'); if (i) { i.value = ''; i.focus(); } }, 40);
  },
});
// keys: F2 quick box · F4 KOT · F8 print bill · F9 settle · Esc floor
window.addEventListener('keydown', (e) => {
  if (!Session.user() || parseHash().view !== 'pos' || !$('#sheet').hidden) return;
  const k = e.key;
  if (!['F2', 'F4', 'F8', 'F9', 'Escape'].includes(k)) return;
  e.preventDefault(); e.stopImmediatePropagation();
  if (k === 'F2') { const i = $('#pos-quick') || $('form.pos-go input'); if (i) i.focus(); return; }
  if (k === 'Escape') { if (App.params.t || App.params.o) Actions.posBack(); return; }
  if (k === 'F4') return Actions.posKot();
  if (k === 'F8') return Actions.posPrint();
  if (k === 'F9') return Actions.posSettle();
}, true);
