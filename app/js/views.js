'use strict';
/* =========================================================
   Views — each returns an HTML string for the main area
   ========================================================= */

const App = {
  view: '', params: {},
  ui: { cat: 'All', q: '', month: monthKey(), day: dayKey(), stockFilter: 'all', settingsTab: 'business' },
  lastNewKots: null,
};
const can = (view) => { const r = Session.role(); return !!r && viewsFor(r).includes(view); };
const Views = {};

/* Setup wizard: onboarding.js · Login & Team: auth.js · Staff & ID cards: staff.js */

/* ---------------- 01 Dashboard ---------------- */
Views.dashboard = () => {
  const today = dayKey();
  const paid = paidOn(today);
  const sales = round2(sum(paid, (o) => o.total) - (typeof refundsOn === 'function' ? sum(refundsOn(today), (r) => r.amount) : 0)); // refunds lower the sale
  const exp = sum(expensesOn(today), (e) => e.amount);
  const profit = sales - exp;
  const h0 = Number(S.settings.openHour ?? 8), h1 = Number(S.settings.closeHour ?? 22);
  const hrs = []; for (let h = h0; h <= h1; h++) hrs.push(h);
  const hourly = hrs.map((h) => sum(paid.filter((o) => new Date(o.paidAt).getHours() === h), (o) => o.total));
  const top = topItems(paid).slice(0, 5);
  const low = S.stock.filter(isLow);
  const dues = S.vendors.filter((v) => v.due > 0);
  const open = openOrders();
  const nowH = new Date().getHours();
  const yday = sum(paidOn(shiftDay(today, -1)), (o) => o.total);
  const diff = yday ? Math.round(((sales - yday) / yday) * 100) : null;

  return `${typeof homeHero === 'function' ? homeHero() : ''}${pageHead(Session.role() === 'owner' ? 'Owner dashboard' : 'Dashboard', `Today · ${fmtDate(new Date(), { weekday: 'short', day: 'numeric', month: 'short' })}`, live())}
  ${requestsCard()}
  ${typeof setupBanner === 'function' ? setupBanner() : ''}
  <div class="btn-row dash-acts">${btn("Today's report on WhatsApp", 'dayReportShare', { cls: 'ghost sm', ic: 'send' })}${canDrawer() ? btn('Cash drawer', 'drawerOpenSheet', { cls: 'ghost sm', ic: 'cash' }) : ''}${btn('Guests', 'guestsOpen', { cls: 'ghost sm', ic: 'users' })}${isOwner() ? btn('Payroll', 'payrollOpen', { cls: 'ghost sm', ic: 'wallet' }) + btn('Change history', 'changesOpen', { cls: 'ghost sm', ic: 'clock' }) : ''}</div>
  ${alertsCard()}
  <div class="kpis">
    ${kpi("Today's sales", money(sales), `${pl(paid.length, 'bill')}${diff !== null && sales ? ` · ${diff >= 0 ? '+' : ''}${diff}% vs yesterday` : ''}`)}
    ${kpi("Today's expenses", money(exp), `${expensesOn(today).length} ${expensesOn(today).length === 1 ? 'entry' : 'entries'}`, 'neg')}
    ${kpi("Today's profit", money(profit), 'Sales − expenses', profit >= 0 ? 'pos' : 'neg')}
    ${typeof feat !== 'function' || feat('tables') ? kpi('Running tables', String(open.length), open.length ? money(sum(open, orderSubtotal)) + ' on tables' : 'All clear') : kpi('Open orders', String(open.length), open.length ? money(sum(open, orderSubtotal)) + ' not paid yet' : 'All clear')}
  </div>
  ${targetsCard()}
  ${typeof branchCard === 'function' ? branchCard() : ''}
  ${typeof issuesCard === 'function' ? issuesCard() : ''}
  ${licenceCard()}
  ${moneyReceivedCard(paid)}
  <div class="grid-2 wide-left">
    <section class="card">
      <div class="card-head">${eyebrow('Sales · hourly')}<span class="muted sm">${paid.length ? 'Avg bill ' + money(sales / paid.length) : ''}</span></div>
      ${barChart(hourly, hrs.map((h) => (h % 12 || 12) + (h < 12 ? 'a' : 'p')), { hi: hrs.indexOf(nowH) })}
    </section>
    <section class="card">
      ${eyebrow('Top items today')}
      ${top.length ? `<ol class="rank">${top.map((t) => `<li><span>${esc(t.name)}</span><b>${t.qty}</b></li>`).join('')}</ol>` : empty('No sales yet today.')}
    </section>
  </div>
  <div class="grid-2">
    <section class="card">
      <div class="card-head">${eyebrow('Running low')}${can('stock') ? `<a class="link" href="#/stock">Stock →</a>` : ''}</div>
      ${low.length ? low.slice(0, 5).map((s) => `<div class="line-row"><span>${icon('alert', 'warn')} ${esc(s.name)}</span><b class="neg">${esc(s.qty)} ${esc(s.unit)}</b></div>`).join('') : `<p class="muted">${icon('check')} Stock looks healthy.</p>`}
    </section>
    <section class="card">
      <div class="card-head">${eyebrow('To pay vendors')}${can('vendors') ? `<a class="link" href="#/vendors">Vendors →</a>` : ''}</div>
      ${dues.length ? dues.slice(0, 5).map((v) => `<div class="line-row"><span>${esc(v.name)}</span><b class="neg">${money(v.due)}</b></div>`).join('') + `<div class="line-row total"><span>Total due</span><b>${money(sum(dues, (v) => v.due))}</b></div>` : `<p class="muted">${icon('check')} Nothing pending.</p>`}
    </section>
  </div>`;
};

/** Dashboard: money received today, split by how it was paid (cash, UPI, card and any other way used) */
function moneyReceivedCard(paid) {
  const pm = payMethods();
  const by = {};
  paid.forEach((o) => payParts(o).forEach(([k, a]) => { if (k === 'credit') return; (by[k] = by[k] || { amt: 0, n: 0 }); by[k].amt += Number(a) || 0; by[k].n += 1; }));
  const keys = [...Object.keys(pm), ...Object.keys(by).filter((k) => !pm[k])];
  const total = sum(Object.values(by), (x) => x.amt);
  const ICON = { cash: 'cash', upi: 'phone', card: 'card' };
  const label = (k) => pm[k]?.label || (k === 'other' ? 'Other' : k.replace(/^\w/, (c) => c.toUpperCase()));
  return `<section class="card money-in">
    <div class="card-head">${eyebrow('Money received today')}<b class="money-total">${money(total)}</b></div>
    <div class="pay-grid">${keys.map((k) => {
      const x = by[k] || { amt: 0, n: 0 }; const pct = total ? Math.round((x.amt / total) * 100) : 0;
      return `<div class="pay-tile">
        <span class="pay-ic" style="--c:${pm[k]?.color || '#8a837c'}">${icon(ICON[k] || 'wallet')}</span>
        <span class="pay-name">${esc(label(k))}</span>
        <b class="pay-amt">${money(x.amt)}</b>
        <small class="muted">${pl(x.n, 'bill')}${total ? ` · ${pct}%` : ''}</small>
        ${meter(pct, pm[k]?.color || 'var(--muted)')}
      </div>`;
    }).join('')}</div>
    ${total ? '' : '<p class="muted sm">No payments yet today — they appear here as bills are paid.</p>'}
  </section>`;
}

/* ---------------- 02 Orders ---------------- */
function currentOrder(p) {
  if (p.o) return byId(S.orders, p.o);
  if (p.t) return orderAt(p.t);
  return null;
}

/** Tickets the kitchen marked ready: a waiter sees their own, others see all */
function readyCard() {
  const me = Session.user(); if (!me) return '';
  const list = S.kots.filter((k) => k.status === 'ready' && (me.role !== 'waiter' || kotMine(k, me)));
  const alertsOff = 'Notification' in window && Notification.permission === 'default';
  if (!list.length) return alertsOff ? `<div class="banner info">${icon('alert')}<span>Get an alert when food is ready to serve.</span>${btn('Turn on alerts', 'enableAlerts', { cls: 'primary sm' })}</div>` : '';
  return `<section class="card ready-card">
    <div class="card-head">${eyebrow('Ready to serve')}<span class="badge ok">${list.length}</span></div>
    ${list.map((k) => `<div class="ready-row"><div><strong>${k.token ? `Token ${esc(k.token)}${k.custName ? ' · ' + esc(k.custName) : ''}` : esc(k.table === 'Takeaway' ? 'Takeaway #' + k.no : k.table)}</strong>
      <small>${esc(k.items.map((i) => `${i.qty}× ${i.name}`).join(', '))}</small></div>
      ${btn('Served', 'kotNext', { cls: 'primary sm', ic: 'check', data: `data-id="${k.id}"` })}</div>`).join('')}
    ${alertsOff ? `<div class="btn-row">${btn('Turn on alerts', 'enableAlerts', { cls: 'ghost sm', ic: 'alert' })}</div>` : ''}
  </section>`;
}
const elapsedMin = (ts) => { const m = Math.max(0, Math.round((Date.now() - ts) / 60000)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)}h ${m % 60}m`; };

/** Round dish photo (or the first letter on a warm circle when there is no photo) */
const dishImg = (m, cls = '') => (m.photo && /^data:image\/(jpeg|png|webp);base64,/.test(m.photo)
  ? `<img class="dish-img ${cls}" src="${esc(m.photo)}" alt="" loading="lazy">`
  : `<span class="dish-img ph ${cls}" aria-hidden="true">${esc((m.name || '?').trim()[0] || '?').toUpperCase()}</span>`);
function menuGrid() {
  const q = App.ui.q.trim().toLowerCase();
  const items = S.menu.filter((m) => (App.ui.cat === 'All' || (App.ui.cat === '★' ? m.fav : m.cat === App.ui.cat)) && (!q || m.name.toLowerCase().includes(q))).sort((a, b) => (b.fav ? 1 : 0) - (a.fav ? 1 : 0));
  if (!items.length) return empty(S.menu.length ? 'Nothing matches.' : 'Your menu is empty — add items in Settings → Menu.');
  return items.map((m) => `<button class="menu-item ${soldOutToday(m) ? 'sold-out' : ''}" data-act="addItem" data-id="${m.id}" ${isAvail(m) ? '' : 'disabled'}>
      ${dishImg(m)}<span>${dietDot(m)}${esc(m.name)}${m.fav ? ' <b class="fav-s" aria-label="Favourite">★</b>' : ''}</span><small>${m.available === false ? 'Not available' : soldOutToday(m) ? 'Finished today' : money(m.price)}</small></button>`).join('');
}

function orderEditor(p) {
  const o = currentOrder(p);
  if (p.o && !o) return empty('This order no longer exists.', btn('Back to tables', 'toTables'));
  const label = o ? orderLabel(o) : p.t;
  const cats = ['All', ...(S.menu.some((m) => m.fav) ? ['★'] : []), ...new Set(S.menu.map((m) => m.cat))];
  if (!cats.includes(App.ui.cat)) App.ui.cat = 'All';
  const lines = o ? o.items : [];
  const unsent = sum(lines.filter((l) => !l.hold), (l) => Math.max(0, l.qty - l.sent));
  const held = sum(lines.filter((l) => l.hold), (l) => Math.max(0, l.qty - l.sent));
  const parts = o && o.table !== 'Takeaway' ? openOrders().filter((x) => x.table === o.table).sort((a, b) => (a.part || 1) - (b.part || 1)) : [];
  const sub = o ? orderSubtotal(o) : 0;
  const role = Session.role();
  const prepaid = isPrepaid(o || { table: p.t || 'Takeaway' });

  return `<div class="crumb"><button class="icon-btn" data-act="toTables" aria-label="Back">${icon('left')}</button><span>${esc(ROLES[role].label)} · Order</span></div>
  <div class="order-layout">
    <section class="menu-pane">
      <div class="search-row"><div class="search">${icon('search')}<input type="search" placeholder="Search menu or scan a barcode" value="${esc(App.ui.q)}" data-input="menuSearch" aria-label="Search menu"></div>${FLOOR_SELLERS.includes(Session.role()) ? `<button class="icon-btn scan-btn" data-act="sellScanOpen" aria-label="Scan a barcode with the camera" title="Scan with the camera">${icon('camera')}</button>` : ''}</div>
      <div class="chip-row scroll">${cats.map((c) => `<button class="chip ${c === App.ui.cat ? 'on' : ''}" data-act="setCat" data-cat="${esc(c)}">${c === '★' ? '★ Favourites' : esc(c)}</button>`).join('')}${canSoldOut() ? `<button class="chip ghost-chip" data-act="soldOutOpen">${icon('x')} Finished today${S.menu.some(soldOutToday) ? ` (${S.menu.filter(soldOutToday).length})` : ''}</button>` : ''}</div>
      <div class="menu-grid" id="menu-grid">${menuGrid()}</div>
    </section>
    <aside class="card ticket">
      ${eyebrow(o ? `Order #${o.no} · ${fmtTime(o.createdAt)}` : 'New order')}
      <h2>${esc(o && o.table === 'Takeaway' ? `Takeaway #${o.no}` : /^T\d+$/.test(o ? o.table : label) ? 'Table ' + (o ? o.table : label).slice(1) : (o ? o.table : label))}${o?.joined?.length ? ` <small class="muted">+ ${esc(o.joined.join(', '))}</small>` : ''}</h2>
      ${parts.length > 1 ? `<div class="chip-row bill-parts">${parts.map((x) => `<a class="chip ${x.id === o.id ? 'on' : ''}" href="#/orders?o=${x.id}">Bill ${x.part || 1} · ${money(orderSubtotal(x))}</a>`).join('')}</div>` : ''}
      ${!prepaid ? `<div class="seg hold-seg" role="group" aria-label="New items"><button type="button" class="seg-btn" data-act="holdMode" data-v="0" aria-pressed="${!App.ui.holdNext}"><span>Next items: send</span></button><button type="button" class="seg-btn" data-act="holdMode" data-v="1" aria-pressed="${!!App.ui.holdNext}"><span>Hold (next course)</span></button></div>` : ''}
      ${o && o.table !== 'Takeaway' && !prepaid ? `<div class="covers-row"><small class="muted">Guests</small><button type="button" class="icon-btn sm" data-act="covers" data-d="-1" aria-label="Fewer guests">${icon('minus')}</button><b>${Number(o.covers) || '—'}</b><button type="button" class="icon-btn sm" data-act="covers" data-d="1" aria-label="More guests">${icon('plus')}</button><small class="muted">· seated ${elapsedMin(o.createdAt)}</small></div>` : ''}
      ${p.t && !prepaid ? seatBar(o) : ''}
      <div class="ticket-lines">
      ${lines.length ? lines.map((l) => {
        const st = lineState(o, l);
        return `<div class="tline ${st.locked >= l.qty ? 'locked' : ''}">
          <div class="tl-main"><strong>${l.seat ? `<em class="seat-tag">S${l.seat}</em> ` : ''}${esc(l.name)}</strong>
            <small>${money(l.price)} × ${l.qty}${st.unsent && l.hold ? ` <em class="held">${icon('clock')} ${st.unsent} held for later</em>` : st.unsent ? ` <em class="new">+${st.unsent} not sent</em>` : ''}${st.queued ? ` <em class="queued">${st.queued} in kitchen queue · can change</em>` : ''}${st.locked ? ` <em class="lockd">${icon('lock')} ${st.locked} cooking</em>` : ''}</small>
            ${l.note ? `<span class="tnote">${esc(l.note)}</span>` : ''}
            ${st.locked ? '' : `<button class="link-btn" data-act="lineNote" data-id="${l.id}">${l.note ? 'Edit instructions' : '+ Cooking instructions'}</button>`}
            ${st.unsent && !prepaid ? `<button class="link-btn" data-act="lineHold" data-id="${l.id}">${l.hold ? 'Send with the next order' : 'Hold for later'}</button>` : ''}
          </div>
          <div class="qty"><button class="icon-btn sm" data-act="decLine" data-id="${l.id}" aria-label="Less" ${l.qty <= st.locked ? 'disabled' : ''}>${icon('minus')}</button><b>${l.qty}</b><button class="icon-btn sm" data-act="incLine" data-id="${l.id}" aria-label="More">${icon('plus')}</button>
            ${l.qty > st.locked ? `<button class="icon-btn sm ghosty" data-act="removeLine" data-id="${l.id}" aria-label="Remove ${esc(l.name)}">${icon('trash')}</button>` : ''}</div>
        </div>`;
      }).join('') : `<p class="muted">Tap items on the menu to add them.</p>`}
      </div>
      ${suggestHtml(o)}
      <div class="line-row total"><span>Subtotal</span><b>${money(sub)}</b></div>
      ${prepaid ? `<p class="muted sm prepaid-note">${icon('receipt')} Pay first: the token number is printed on the bill and the same token goes to the kitchen.</p>` : ''}
      <div class="ticket-actions">
        ${prepaid
          ? `<button class="btn primary block" data-act="payFirst" ${o && lines.length ? '' : 'disabled'}>${icon('receipt')}<span>${can('billing') ? 'Take payment & get token' : 'Send to counter for payment'}</span></button>`
          : `<button class="btn primary block" data-act="sendKitchen" ${unsent ? '' : 'disabled'}>${icon(unsent ? 'send' : 'check')}<span>${unsent ? `Send to kitchen (${unsent})` : o && lines.length ? (held ? 'Nothing else to send now' : 'Sent to kitchen') : 'Send to kitchen'}</span></button>
        ${held ? `<button class="btn block fire-btn" data-act="fireHeld">${icon('flame')}<span>Fire held items (${held}) — next course</span></button>` : ''}
        ${o && lines.length && sum(lines, (l) => l.qty) > 1 && ORDER_TAKERS.includes(Session.role()) ? `<div class="row-2">${btn('Split bill', 'splitOpen', { cls: 'ghost', ic: 'receipt', data: `data-id="${o.id}"` })}${new Set(lines.map((l) => Number(l.seat) || 0).filter(Boolean)).size > 1 ? btn('Split by seat', 'splitBySeat', { cls: 'ghost', ic: 'users', data: `data-id="${o.id}"` }) : ''}</div>` : ''}
        ${o && S.kots.some((k) => k.orderId === o.id) && !prepaid ? `<div class="row-2">${btn(o.rush ? 'Rushed ✓ (undo)' : 'Rush this table', 'rushTable', { cls: o.rush ? 'ghost rush-on' : 'ghost', ic: 'alert' })}${btn('Same again', 'sameAgain', { cls: 'ghost', ic: 'plus' })}</div>` : ''}
        ${o && lines.length && ORDER_TAKERS.includes(Session.role()) ? `<div class="row-2">${btn(o.guest?.name ? `Guest: ${o.guest.name}` : 'Guest details', 'guestOpen', { cls: 'ghost', ic: 'users', data: `data-id="${o.id}"` })}${btn(isApprover() ? 'Give discount' : 'Ask for discount', 'discAskOpen', { cls: 'ghost', ic: 'key', data: `data-id="${o.id}"` })}</div>` : ''}
        ${o?.discReq ? `<p class="sm disc-st ${o.discReq.status}">${o.discReq.status === 'pending' ? `${icon('clock')} Waiting for approval: ${esc(o.discReq.what)}` : o.discReq.status === 'approved' ? `${icon('check')} Approved: ${esc(o.discReq.what)} (${money(o.discReq.amount)} off)${o.discReq.decidedBy ? ` by ${esc(o.discReq.decidedBy)}` : ''}` : `${icon('x')} Not approved: ${esc(o.discReq.what)}`}</p>` : ''}
        ${o && can('billing') && lines.length ? btn('Go to bill', 'toBill', { cls: 'ghost block', ic: 'receipt', data: `data-id="${o.id}"` }) : ''}
        ${o && !can('billing') && lines.length ? `<div class="row-2">${btn(billAsked(o) ? 'Bill asked ✓ (undo)' : 'Request bill', 'billRequest', { cls: billAsked(o) ? 'ghost' : 'ghost', ic: 'receipt', data: `data-id="${o.id}"` })}${btn('Print bill', 'printBillFloor', { cls: 'ghost', ic: 'printer', data: `data-id="${o.id}"` })}</div>
        ${billAsked(o) ? `<p class="muted sm">${icon('clock')} Bill asked ${esc(ago(o.billReq.at))}${o.billReq.by ? ` by ${esc(o.billReq.by)}` : ''} — the cashier is alerted.</p>` : ''}` : ''}`}
      </div>
    </aside>
  </div>
  <div class="mobile-bar"><span>${pl(sum(lines, (l) => l.qty), 'item')} · <b>${money(sub)}</b></span>
    ${prepaid ? `<button class="btn primary" data-act="payFirst" ${o && lines.length ? '' : 'disabled'}>${can('billing') ? 'Pay & token' : 'To counter'}</button>`
      : held && !unsent ? `<button class="btn primary" data-act="fireHeld">Fire (${held})</button>` : `<button class="btn primary" data-act="sendKitchen" ${unsent ? '' : 'disabled'}>${unsent ? `Send (${unsent})` : 'Sent'}</button>`}</div>`;
}

/* ---------------- Kitchen screen ---------------- */
Views.kitchen = () => {
  const rushed = (k) => !!byId(S.orders, k.orderId)?.rush;
  const active = S.kots.filter((k) => k.status !== 'served').sort((a, b) => (rushed(b) ? 1 : 0) - (rushed(a) ? 1 : 0) || a.createdAt - b.createdAt);
  const col = (status, title, next) => {
    const list = active.filter((k) => k.status === status);
    return `<section class="k-col"><div class="k-col-h"><span>${esc(title)}</span><b>${list.length}</b></div>
      ${list.length ? list.map((k) => `<article class="kot card ${status} ${rushed(k) ? 'rush' : ''}">${rushed(k) ? `<p class="rush-tag">${icon('alert')} RUSH — ${esc(byId(S.orders, k.orderId).rush.by || '')}</p>` : ''}
        <div class="kot-h"><strong>${k.token ? `<span class="tok">Token ${esc(k.token)}</span>` : esc(k.table === 'Takeaway' ? 'TA #' + k.no : k.table)}</strong>${k.parcel ? '<span class="badge">Parcel</span>' : ''}${k.custName ? `<small class="muted">${esc(k.custName)}</small>` : ''}${status === 'new' ? (k.changedAt ? '<span class="badge changed">Changed</span>' : '<span class="badge warm">New</span>') : `<small class="muted">#${k.no}</small>`}</div>
        <ul>${k.items.map((i) => `<li>${i.seat ? `<em class="seat-tag">S${i.seat}</em> ` : ''}<b>${i.qty}×</b> ${esc(i.name)}${i.note ? `<span class="knote ${hasAllergy(i.note) ? 'allergy' : ''}">${hasAllergy(i.note) ? '⚠ ' : ''}${esc(i.note)}</span>` : ''}</li>`).join('')}</ul>
        <div class="kot-f"><span class="timer" data-since="${k.createdAt}">${icon('clock')}<span>${elapsed(k.createdAt)}</span></span>
        ${status === 'ready' && typeof canFoodFate === 'function' && canFoodFate() ? `<button class="link-btn" data-act="kotUnclaimed" data-id="${k.id}">Not collected</button>` : ''}<button class="btn ${status === 'ready' ? 'ghost' : 'primary'} sm" data-act="kotNext" data-id="${k.id}">${esc(status === 'ready' && k.token ? 'Collected' : next)}</button></div>
      </article>`).join('') : `<p class="muted k-empty">—</p>`}</section>`;
  };
  return `${pageHead('Kitchen', 'Kitchen screen', `<div class="btn-row tight">${btn('Today', 'daySheetOpen', { cls: 'ghost sm', ic: 'chart' })}${canSoldOut() ? btn('Finished today', 'soldOutOpen', { cls: 'ghost sm', ic: 'x' }) : ''}${['owner', 'manager', 'kitchen'].includes(Session.role()) && S.stock.length ? btn('Wastage', 'wasteOpen', { cls: 'ghost sm', ic: 'trash' }) : ''}${btn('Token TV screen', 'openTokens', { cls: 'ghost sm', ic: 'grid' })}${live()}</div>`)}
    <div class="kitchen">${col('new', 'New', 'Start cooking')}${col('cooking', 'Cooking', 'Mark ready')}${col('ready', 'Ready to serve', 'Served')}</div>
    <p class="fine">Tip: open this screen on the kitchen tablet. New tickets ping and the timer turns amber after 10 min, red after 20.</p>`;
};

/* ---------------- 03 Billing ---------------- */
Views.billing = (p) => {
  const open = openOrders().filter((o) => o.items.length);
  const sel = p.o ? byId(S.orders, p.o) : null;
  const today = dayKey();
  const paid = paidOn(today).sort((a, b) => b.paidAt - a.paidAt);
  const bm = byMethod(paid), total = sum(paid, (o) => o.total);
  const pm = payMethods();

  let bill = '';
  if (sel && sel.status === 'open') {
    const t = orderTotals(sel);
    bill = `<form class="card bill" data-form="pay">
      <div class="card-head">${eyebrow(`Billing · ${orderLabel(sel)} · #${sel.no}`)}<button type="button" class="icon-btn" data-act="closeBill" aria-label="Close bill">${icon('x')}</button></div>
      <h2 id="bill-total">Total ${money(t.total)}</h2>
      <div class="bill-lines">${sel.items.map((l) => `<div class="line-row"><span>${esc(l.name)} × ${l.qty}</span><span>${money(l.qty * l.price)}</span></div>`).join('')}</div>
      <div class="line-row"><span>Subtotal</span><span>${money(t.sub)}</span></div>
      ${sel.discReq?.status === 'approved' ? `<p class="sm disc-st approved">${icon('check')} Approved discount: ${esc(sel.discReq.what)} — ${esc(sel.discReq.reason)} (${esc(sel.discReq.decidedBy || '')})</p>` : sel.discReq?.status === 'pending' ? `<p class="sm disc-st pending">${icon('clock')} Discount asked: ${esc(sel.discReq.what)} — waiting for approval</p>` : ''}
      ${loyalty().on && sel.guest?.phone && !sel.pointsUsed && pointsOf(sel.guest.phone) > 0 ? `<p class="sm">${icon('star')} ${esc(sel.guest.name || 'Guest')} has <b>${pointsOf(sel.guest.phone)} points</b> (${money(pointsOf(sel.guest.phone) * loyalty().value)}) ${btn('Use points', 'usePoints', { cls: 'ghost sm', data: `data-id="${sel.id}"` })}</p>` : sel.pointsUsed ? `<p class="sm disc-st approved">${icon('star')} ${sel.pointsUsed} points used (${money(sel.pointsUsed * loyalty().value)} off)</p>` : ''}
      <label class="line-row"><span>Discount</span><input class="inline-input" name="discount" type="number" min="0" max="${t.sub}" step="any" value="${sel.discount || ''}" placeholder="0" data-input="billDiscount"></label>
      <div id="bill-tax">${billTaxRowsHtml(t)}</div>
      <p class="neg sm" id="form-err" role="alert"></p>
      ${isPrepaid(sel) ? `<div class="prepaid-box">
        <div class="seg">${[['0', 'Eat here'], ['1', 'Parcel']].map(([v, l]) => `<label><input type="radio" name="parcel" value="${v}" ${(sel.table === 'Takeaway' && !feat('prepaid_flow')) === (v === '1') ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>
        <label class="field"><span>Customer name <em>(optional — shown with the token)</em></span><input name="custName" maxlength="24" value="${esc(sel.custName || '')}" autocomplete="off"></label>
        <p class="muted sm">${icon('receipt')} After payment the bill gets <b>token ${S.seq?.tday === dayKey() ? (Number(S.seq.token) || 0) + 1 : 1}</b> and the order goes to the kitchen with the same token.</p></div>` : ''}
      ${payOptionsHtml(sel)}
      ${typeof upiBox === 'function' ? upiBox(sel) : ''}
      ${typeof cashCfg === 'function' && cashCfg().upiRef ? `<label class="field upi-ref"><span>UPI / card reference — last 4 digits <em>(for ${esc(walletLabel())} / card)</em></span><input name="upiRef" inputmode="numeric" maxlength="12" autocomplete="off" value="${esc(sel.upiRef || '')}"></label>` : ''}
      <button class="btn primary block" type="submit">${icon('check')}<span>${isPrepaid(sel) ? (feat('kitchen') === 'none' ? 'Paid — give token' : 'Paid — send to kitchen') : 'Mark as paid'}</span></button>
      <div class="row-2">${btn('Print bill', 'printBill', { cls: 'ghost', ic: 'printer', data: `data-id="${sel.id}"` })}${btn('Paid & print', 'payPrint', { cls: 'ghost', ic: 'receipt' })}</div>
      <div class="btn-row tight">${btn(sel.parked ? 'Parked' : 'Park this bill', 'parkBill', { cls: 'ghost sm', ic: 'clock', data: `data-id="${sel.id}"` })}${btn('Send on WhatsApp', 'ebillOpen', { cls: 'ghost sm', ic: 'send', data: `data-id="${sel.id}"` })}</div>
      <button type="button" class="link-btn danger-link" data-act="billCancelOpen" data-id="${sel.id}">${icon('x')} Cancel this bill</button>
    </form>`;
  } else if (sel && sel.status === 'paid') {
    bill = `<div class="card bill paid">
      <div class="card-head">${eyebrow(`Billing · ${orderLabel(sel)} · #${sel.no}`)}<span class="badge ok">${icon('check')} Paid</span></div>
      ${sel.token ? `<div class="token-big"><small>Token</small><b>${esc(sel.token)}</b>${sel.parcel ? '<em>Parcel</em>' : ''}</div>` : ''}
      <h2>Total ${money(sel.total)}</h2>
      ${sel.items.map((l) => `<div class="line-row"><span>${esc(l.name)} × ${l.qty}</span><span>${money(l.qty * l.price)}</span></div>`).join('')}
      ${billRows({ sub: sel.subtotal ?? orderSubtotal(sel), discount: sel.discount || 0, tax: sel.tax || 0, packing: sel.packingAmt || 0, service: sel.serviceAmt || 0, total: sel.total }).map(([k, v]) => `<div class="line-row"><span>${esc(k)}</span><span>${money(v, true)}</span></div>`).join('')}
      <div class="line-row"><b>Total</b><b>${money(sel.total)}</b></div>
      <div class="line-row"><span>Paid by</span><b>${esc(paidByText(sel))} · ${fmtTime(sel.paidAt)}</b></div>
      ${typeof billProfitLine === 'function' ? billProfitLine(sel) : ''}
      ${(sel.refunds || []).map((r) => `<div class="line-row neg sm"><span>Refund · ${esc(r.items)} · ${esc(r.reason)} · ${esc(r.by)}${r.approvedBy ? ` (OK ${esc(r.approvedBy)})` : ''}</span><b>−${money(r.amount)}</b></div>`).join('')}
      ${sel.refundReq?.status === 'pending' ? `<div class="banner warn">${icon('clock')}<span>Refund ${money(sel.refundReq.amount)} waiting for approval — ${esc(sel.refundReq.reason)} (${esc(sel.refundReq.by)})</span>${['owner', 'manager'].includes(Session.role()) ? `${btn('Approve', 'refundDecide', { cls: 'primary sm', data: `data-id="${sel.id}" data-v="approved"` })}${btn('No', 'refundDecide', { cls: 'ghost sm', data: `data-id="${sel.id}" data-v="rejected"` })}` : ''}</div>` : ''}
      ${feedbackHtml(sel)}
      <div class="btn-row tight">${btn('Send on WhatsApp', 'ebillOpen', { cls: 'ghost sm', ic: 'send', data: `data-id="${sel.id}"` })}${sel.method !== 'comp' && refundedOf(sel) < sel.total && !sel.refundReq?.status?.startsWith('pend') ? btn('Refund', 'refundOpen', { cls: 'ghost sm', ic: 'receipt', data: `data-id="${sel.id}"` }) : ''}</div>
      <div class="row-2">${btn('Print receipt', 'printReceipt', { cls: 'ghost', ic: 'printer', data: `data-id="${sel.id}"` })}${btn('Done', 'closeBill', { cls: 'primary' })}</div>
    </div>`;
  }

  const openList = open.length ? open.slice().sort((a, b) => (a.parked ? 1 : 0) - (b.parked ? 1 : 0)).map((o) => `<button class="list-btn ${sel && sel.id === o.id ? 'on' : ''} ${o.parked ? 'parked' : ''}" data-act="selectBill" data-id="${o.id}">
      <span><strong>${o.parked ? `${icon('clock')} ` : ''}${esc(orderLabel(o))}${o.parked ? ' · parked' : ''}${o.billReq?.at ? ' · bill asked' : ''}</strong><small>#${o.no} · ${pl(sum(o.items, (l) => l.qty), 'item')} · ${elapsedMin(o.createdAt)}</small></span><b>${money(orderTotals(o).total)}</b></button>`).join('')
    : empty('No open bills. Orders from tables show up here.');

  const closing = S.journal[today]?.closing;
  return `${pageHead('Billing', 'Bills', `<div class="btn-row tight">${btn('Today', 'daySheetOpen', { cls: 'ghost sm', ic: 'chart' })}${canDrawer() ? btn('Cash drawer', 'drawerOpenSheet', { cls: 'ghost sm', ic: 'cash' }) + btn('Hand over', 'handoverOpen', { cls: 'ghost sm', ic: 'users' }) : ''}${['owner', 'manager'].includes(Session.role()) ? btn('Payments', 'cashCfgOpen', { cls: 'ghost sm', ic: 'card' }) : ''}${btn('Day summary', 'daySummary', { cls: 'ghost sm', ic: 'printer' })}</div>`)}
    <p class="fine kbd-hint">Laptop: F2 new bill · F4 paid in cash · F6 UPI · F8 print bill</p>
  <div class="grid-2 wide-left">
    <div class="stack">
      ${bill}
      <section class="card">${eyebrow('Open bills')}<div class="list">${openList}</div></section>
    </div>
    <div class="stack">
      ${creditCard()}
      <section class="card">
        <div class="card-head">${eyebrow(`Day closing · ${fmtDate(new Date())}`)}<b>${money(total)}</b></div>
        ${Object.entries(pm).map(([k, m]) => `<div class="meter-row"><span>${esc(m.label)}</span>${meter(total ? (bm[k] / total) * 100 : 0, m.color)}<b>${money(bm[k])}</b></div>`).join('')}
        <p class="muted sm">${pl(paid.length, 'bill')} paid today${closing ? ` · closed at ${fmtTime(closing.at)}` : ''}</p>
        ${btn(closing ? 'Update day closing' : 'Close day & save to journal', 'closeDay', { cls: 'ghost block', ic: 'book' })}
        ${canReport() ? btn('Download report — day / week / month / year', 'reportOpen', { cls: 'ghost block', ic: 'download' }) : ''}
      </section>
      <section class="card">${eyebrow('Paid today')}
        <div class="list compact">${paid.length ? paid.slice(0, 12).map((o) => `<button class="list-btn" data-act="selectBill" data-id="${o.id}">
          <span><strong>${esc(orderLabel(o))}</strong><small>#${o.no} · ${fmtTime(o.paidAt)} · ${esc(pm[o.method]?.label || '')}</small></span><b>${money(o.total)}</b></button>`).join('') : empty('Nothing yet.')}</div>
      </section>
    </div>
  </div>`;
};

/* ---------------- 04 Stock ---------------- */
Views.stock = () => {
  const f = App.ui.stockFilter;
  const low = S.stock.filter(isLow);
  const list = (f === 'low' ? low : S.stock).slice().sort((a, b) => (isLow(b) - isLow(a)) || a.name.localeCompare(b.name));
  const costs = typeof seesCost === 'function' && seesCost();
  const head = pageHead('Stock · live', 'Inventory', `<div class="btn-row tight">${costs ? btn('Scan', 'stockScanOpen', { cls: 'ghost sm', ic: 'camera' }) + btn('Purchase orders', 'poOpen', { cls: 'ghost sm', ic: 'send' }) : ''}${costs ? btn('Wastage', 'wasteOpen', { cls: 'ghost sm', ic: 'trash' }) : ''}${btn('Add item', 'stockAdd', { cls: 'ghost sm', ic: 'plus' })}${costs ? btn('Purchase', 'purchaseOpen', { cls: 'primary', ic: 'download' }) : ''}</div>`);
  const chips = `<div class="chip-row"><button class="chip ${f === 'all' ? 'on' : ''}" data-act="stockFilter" data-f="all">All (${S.stock.length})</button><button class="chip ${f === 'low' ? 'on' : ''}" data-act="stockFilter" data-f="low">Low (${low.length})</button>${costs ? `<button class="chip ${f === 'move' ? 'on' : ''}" data-act="stockFilter" data-f="move">Movement & value</button><button class="chip ${f === 'prices' ? 'on' : ''}" data-act="stockFilter" data-f="prices">Prices${priceRises().length ? ` (${priceRises().length}↑)` : ''}</button>` : ''}</div>`;
  if (f === 'move' && costs) return `${head}${stockKpis()}${chips}${movementCard(App.ui.month)}`;
  if (f === 'prices' && costs) return `${head}${chips}${priceWatchCard()}`;
  return `${head}
  ${costs ? stockKpis() : ''}
  ${low.length ? `<div class="banner warn">${icon('alert')}<span><b>${low.length} item${low.length > 1 ? 's' : ''} running low:</b> ${low.map((s) => esc(s.name)).join(', ')}. Reorder before you run out.</span></div>` : ''}
  ${chips}
  <section class="card">
    ${list.length ? list.map((s) => {
      const pct = s.max ? (s.qty / s.max) * 100 : 0;
      const lo = isLow(s);
      return `<div class="stock-row">
        <div class="stock-main" data-act="stockEdit" data-id="${s.id}" role="button" tabindex="0">
          <div class="line-row"><strong>${esc(s.name)}</strong><b class="${lo ? 'neg' : ''}">${esc(+Number(s.qty).toFixed(2))} ${esc(s.unit)}</b></div>
          ${meter(pct, lo ? 'var(--danger)' : 'var(--accent)')}
          <small class="muted">Alert at ${esc(s.low)} ${esc(s.unit)} · full ${esc(s.max)} ${esc(s.unit)}${typeof stockRowValue === 'function' ? stockRowValue(s) : ''}${usedBy(s.id).length ? ` · reduces automatically with: ${esc(usedBy(s.id).join(', '))}` : ''}</small>
        </div>
        <div class="qty"><button class="icon-btn sm" data-act="stockAdj" data-id="${s.id}" data-d="-1" aria-label="Use">${icon('minus')}</button><button class="icon-btn sm" data-act="stockAdj" data-id="${s.id}" data-d="1" aria-label="Add">${icon('plus')}</button></div>
      </div>`;
    }).join('') : empty(f === 'low' ? 'Nothing is running low.' : 'No stock items yet.', f === 'low' ? '' : btn('Add first item', 'stockAdd', { cls: 'ghost', ic: 'plus' }))}
  </section>`;
};

function stockForm(s = {}) {
  return `${sheetHead('Stock', s.id ? 'Edit item' : 'Add item')}
  <form data-form="stockItem" class="form">
    <input type="hidden" name="id" value="${esc(s.id || '')}">
    <label class="field"><span>Item name</span><input name="name" required maxlength="40" value="${esc(s.name || '')}" placeholder="e.g. Milk"></label>
    <div class="row-2">
      <label class="field"><span>In stock now</span><input name="qty" type="number" step="any" min="0" required value="${esc(s.qty ?? '')}"></label>
      <label class="field"><span>Unit</span><select name="unit">${UNITS.map((u) => `<option ${u === (s.unit || 'kg') ? 'selected' : ''}>${u}</option>`).join('')}</select></label>
    </div>
    <div class="row-3">
      <label class="field"><span>Full level</span><input name="max" type="number" step="any" min="0" required value="${esc(s.max ?? '')}"></label>
      <label class="field"><span>Alert below</span><input name="low" type="number" step="any" min="0" required value="${esc(s.low ?? '')}"></label>
      <label class="field"><span>+/− step</span><input name="step" type="number" step="any" min="0.01" value="${esc(s.step ?? 1)}"></label>
    </div>
    ${typeof seesCost === 'function' && seesCost() ? `<div class="row-2"><label class="field"><span>Barcode(s) <em>(scan or type; several: commas)</em></span><input name="barcode" maxlength="120" autocomplete="off" value="${esc(s.barcode || '')}" placeholder="e.g. 8901262150019"></label><label class="field"><span>Each scan adds (${esc(s.unit || 'unit')})</span><input name="pack" type="number" step="any" min="0" value="${esc(s.pack ?? '')}" placeholder="${esc(s.step ?? 1)}"></label></div>` : ''}
    ${typeof seesCost === 'function' && seesCost() ? `<label class="field"><span>Purchase price per ${esc(s.unit || 'unit')} (₹) <em>(updates itself when you record a purchase)</em></span><input name="cost" type="number" step="any" min="0" inputmode="decimal" value="${esc(s.cost ?? '')}" placeholder="e.g. 56"></label>` : ''}
    <p class="neg sm" id="form-err" role="alert"></p>
    <div class="form-actions">${s.id ? btn('Delete', 'stockDel', { cls: 'danger-ghost', ic: 'trash', data: `data-id="${s.id}"` }) : '<span></span>'}
      <button class="btn primary" type="submit">Save</button></div>
  </form>`;
}

/* ---------------- 05 Expenses ---------------- */
Views.expenses = () => {
  const mk = App.ui.month;
  const list = expensesInMonth(mk).sort((a, b) => b.date.localeCompare(a.date));
  const total = sum(list, (e) => e.amount);
  const segs = Object.entries(EXPENSE_CATS).map(([c, color]) => ({ label: c, color, value: sum(list.filter((e) => e.cat === c), (e) => e.amount) })).filter((s) => s.value);
  return `${pageHead(`Expenses · ${monthLabel(mk)}`, 'Expenses', btn('Entry', 'expAdd', { cls: 'primary', ic: 'plus' }))}
  ${monthNav(mk)}
  <div class="grid-2 wide-right">
    <section class="card donut-card">
      ${donut(segs, { center: money(total), sub: 'this month' })}
      <ul class="legend">${segs.sort((a, b) => b.value - a.value).map((s) => `<li><i style="background:${s.color}"></i><span>${esc(s.label)}</span><b>${money(s.value)}</b></li>`).join('') || '<li class="muted">No expenses yet</li>'}</ul>
    </section>
    <section class="card">
      ${list.length ? list.map((e) => `<div class="exp-row" style="--c:${EXPENSE_CATS[e.cat] || '#999'}">
        <div><strong>${esc(e.title)}</strong><small><span class="tag" style="--c:${EXPENSE_CATS[e.cat] || '#999'}">${esc(e.cat)}</span> ${fmtDate(keyToDate(e.date))}</small></div>
        <b>${money(e.amount)}</b>
        <button class="icon-btn sm ghosty" data-act="expDel" data-id="${e.id}" aria-label="Delete">${icon('trash')}</button></div>`).join('') : empty('No expenses this month.', btn('Add an entry', 'expAdd', { cls: 'ghost', ic: 'plus' }))}
    </section>
  </div>`;
};
function expenseForm() {
  return `${sheetHead('Expenses', 'New entry')}
  <form data-form="expense" class="form">
    <label class="field"><span>What for?</span><input name="title" required maxlength="60" placeholder="e.g. Gas cylinder"></label>
    <div class="row-2">
      <label class="field"><span>Amount</span><input name="amount" type="number" min="0" step="any" required></label>
      <label class="field"><span>Date</span><input name="date" type="date" value="${dayKey()}" max="${dayKey()}" required></label>
    </div>
    <div class="field"><span>Category</span><div class="chip-row">${Object.keys(EXPENSE_CATS).map((c, i) => `<label class="chip-radio"><input type="radio" name="cat" value="${c}" ${i === 1 ? 'checked' : ''}><span>${c}</span></label>`).join('')}</div></div>
    <div class="form-actions"><span></span><button class="btn primary" type="submit">Save entry</button></div>
  </form>`;
}

/* ---------------- 06 Vendors ---------------- */
Views.vendors = () => {
  const total = sum(S.vendors, (v) => v.due);
  return `${pageHead('Vendors', 'What you owe', btn('Vendor', 'vendorAdd', { cls: 'primary', ic: 'plus' }))}
  <div class="kpis two">${kpi('Total due', money(total), `${pl(S.vendors.filter((v) => v.due > 0).length, 'vendor')} pending`, total ? 'neg' : 'pos')}
    ${kpi('Paid this month', money(sum(S.vendorTx.filter((t) => t.type === 'payment' && t.date.startsWith(monthKey())), (t) => t.amount)), 'All vendors')}</div>
  <section class="card">
    ${S.vendors.length ? S.vendors.map((v) => `<button class="list-btn" data-act="vendorOpen" data-id="${v.id}">
      <span class="with-av"><span class="avatar sm soft">${esc(initials(v.name))}</span><span><strong>${esc(v.name)}</strong><small>${esc(v.supplies || '—')}</small></span></span>
      ${v.due > 0 ? `<b class="neg">${money(v.due)}<small>due</small></b>` : `<span class="badge ok">${icon('check')} Paid</span>`}</button>`).join('')
    : empty('Add the people who supply you — milk, vegetables, bakery…', btn('Add vendor', 'vendorAdd', { cls: 'ghost', ic: 'plus' }))}
    ${S.vendors.length ? `<div class="line-row total"><span>Total due</span><b class="${total ? 'neg' : ''}">${money(total)}</b></div>` : ''}
  </section>`;
};
function vendorSheet(v) {
  const tx = S.vendorTx.filter((t) => t.vendorId === v.id).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 20);
  return `${sheetHead(v.supplies || 'Vendor', v.name)}
  <div class="kpis two">${kpi('Due now', money(v.due), '', v.due ? 'neg' : 'pos')}${kpi('Bills this month', money(sum(tx.filter((t) => t.type === 'bill' && t.date.startsWith(monthKey())), (t) => t.amount)))}</div>
  <div class="row-2">
    <form data-form="vendorBill" class="card form tight"><input type="hidden" name="id" value="${v.id}">${eyebrow('Got a bill')}
      <input name="amount" type="number" min="0" step="any" placeholder="Amount" required aria-label="Bill amount"><input name="note" maxlength="40" placeholder="Note (optional)" aria-label="Note">
      <button class="btn ghost block" type="submit">${icon('plus')}<span>Add bill</span></button></form>
    <form data-form="vendorPay" class="card form tight"><input type="hidden" name="id" value="${v.id}">${eyebrow('Paid them')}
      <input name="amount" type="number" min="0" step="any" placeholder="Amount" value="${v.due || ''}" required aria-label="Payment amount">
      <select name="method" aria-label="Method">${Object.entries(payMethods()).map(([k, m]) => `<option value="${k}">${esc(m.label)}</option>`).join('')}</select>
      <button class="btn primary block" type="submit">${icon('check')}<span>Record payment</span></button></form>
  </div>
  ${eyebrow('History')}
  <div class="list compact">${tx.length ? tx.map((t) => `<div class="line-row"><span>${t.type === 'bill' ? 'Bill' : 'Paid'} · ${fmtDate(keyToDate(t.date))}${t.note ? ' · ' + esc(t.note) : ''}</span><b class="${t.type === 'bill' ? 'neg' : 'pos'}">${t.type === 'bill' ? '+' : '−'}${money(t.amount)}</b></div>`).join('') : '<p class="muted">No entries yet.</p>'}</div>
  <div class="form-actions">${btn('Remove vendor', 'vendorDel', { cls: 'danger-ghost', ic: 'trash', data: `data-id="${v.id}"` })}<span></span></div>`;
}
const vendorForm = () => `${sheetHead('Vendors', 'Add vendor')}
  <form data-form="vendor" class="form">
    <label class="field"><span>Name</span><input name="name" required maxlength="40" placeholder="e.g. Sharma Dairy"></label>
    <label class="field"><span>Supplies</span><input name="supplies" maxlength="60" placeholder="e.g. Milk, paneer"></label>
    <label class="field"><span>Phone <em>(optional)</em></span><input name="phone" type="tel" maxlength="20"></label>
    <label class="field"><span>Already owe them <em>(optional)</em></span><input name="due" type="number" min="0" step="any" placeholder="0"></label>
    <div class="form-actions"><span></span><button class="btn primary" type="submit">Save vendor</button></div>
  </form>`;

/* ---------------- 08 Reports ---------------- */
/* Views.reports lives in periods.js (any day / week / month / year / dates) */

/* ---------------- Journal ---------------- */
const JOURNAL_TAGS = ['Busy', 'Slow', 'Festival', 'Event', 'Rain', 'Holiday', 'Short-staffed', 'New item'];
Views.journal = () => {
  const dk = App.ui.day;
  const e = S.journal[dk] || { note: '', tags: [] };
  const paid = paidOn(dk), exps = expensesOn(dk);
  const sales = sum(paid, (o) => o.total), spend = sum(exps, (x) => x.amount);
  const att = S.attendance[dk] || {};
  const present = Object.values(att).filter((s) => s === 'present' || s === 'late').length;
  const top = topItems(paid)[0];
  const recent = Object.entries(S.journal).filter(([k, v]) => k !== dk && (v.note || v.tags?.length || v.closing)).sort((a, b) => b[0].localeCompare(a[0])).slice(0, 10);
  const c = e.closing;
  const pm = payMethods();
  return `${pageHead('Journal', 'Daybook', canReport() ? btn('Download report', 'reportOpen', { cls: 'ghost', ic: 'download' }) : '')}
  <div class="stepper">
    <button class="icon-btn" data-act="dayNav" data-d="-1" aria-label="Previous day">${icon('left')}</button>
    <span>${dk === dayKey() ? 'Today · ' : ''}${fmtDate(keyToDate(dk), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</span>
    <button class="icon-btn" data-act="dayNav" data-d="1" aria-label="Next day" ${dk >= dayKey() ? 'disabled' : ''}>${icon('right')}</button>
  </div>
  <div class="grid-2 wide-left">
    <section class="card journal-page">
      ${eyebrow('Notes for the day')}
      <textarea data-input="journalNote" rows="9" aria-label="Today's journal note" placeholder="How did the day go? Anything to remember — a supplier issue, a regular's birthday, an idea for the menu…">${esc(e.note)}</textarea>
      <div class="chip-row">${JOURNAL_TAGS.map((t) => `<button class="chip ${e.tags?.includes(t) ? 'on' : ''}" data-act="tagToggle" data-tag="${esc(t)}">${esc(t)}</button>`).join('')}</div>
      <p class="fine" id="journal-saved">Saves automatically.</p>
    </section>
    <section class="card">
      ${eyebrow('Day at a glance')}
      <div class="line-row"><span>Sales</span><b>${money(sales)}</b></div>
      <div class="line-row"><span>Bills</span><b>${paid.length}</b></div>
      <div class="line-row"><span>Expenses</span><b class="neg">${money(spend)}</b></div>
      <div class="line-row total"><span>Profit</span><b class="${sales - spend >= 0 ? 'pos' : 'neg'}">${money(sales - spend)}</b></div>
      <div class="line-row"><span>Staff present</span><b>${present} / ${S.staff.length}</b></div>
      ${top ? `<div class="line-row"><span>Top item</span><b>${esc(top.name)} · ${top.qty}</b></div>` : ''}
      ${c ? `<div class="closing">${eyebrow(`Day closed · ${fmtTime(c.at)}`)}${Object.keys(pm).map((k) => `<div class="line-row"><span>${esc(pm[k].label)}</span><b>${money(c[k] || 0)}</b></div>`).join('')}</div>` : ''}
    </section>
  </div>
  ${recent.length ? `<h3 class="section-t">Earlier entries</h3><div class="entries">${recent.map(([k, v]) => `<button class="card entry" data-act="dayGo" data-day="${k}">
      ${eyebrow(fmtDate(keyToDate(k), { weekday: 'short', day: 'numeric', month: 'short' }))}
      <p>${esc((v.note || (v.closing ? 'Day closed · ' + money(v.closing.sales) : '')).slice(0, 140))}</p>
      ${v.tags?.length ? `<div class="chip-row">${v.tags.map((t) => `<span class="chip sm">${esc(t)}</span>`).join('')}</div>` : ''}</button>`).join('')}</div>` : ''}`;
};

/* ---------------- Settings ---------------- */
Views.settings = () => {
  const tabs = { business: 'Business', ...(Session.role() === 'owner' ? { floor: 'Floor & bills' } : {}), data: 'Data' };
  if (!tabs[App.ui.settingsTab]) App.ui.settingsTab = 'business';
  const tab = App.ui.settingsTab;
  const st = S.settings;
  let body = '';
  if (tab === 'business') {
    body = `${Session.role() === 'owner' ? businessSetupCard() : ''}<form class="card form" data-form="business">
      <div class="row-3"><label class="field"><span>Name</span><input name="name" required maxlength="40" value="${esc(st.name)}"></label>
      <label class="field"><span>Short code <em>(employee IDs)</em></span><input name="short" maxlength="4" value="${esc(st.short || shortCode(st.name))}" style="text-transform:uppercase"></label>
      <label class="field"><span>Tagline</span><input name="tagline" maxlength="60" value="${esc(st.tagline || '')}"></label></div>
      <div class="row-3">
        <label class="field"><span>Type</span><select name="type">${Object.entries(BUSINESS_TYPES).map(([k, v]) => `<option value="${k}" ${k === st.type ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label>
        <label class="field"><span>Currency</span><select name="currency">${CURRENCIES.map((c) => `<option value="${c.code}" ${c.code === st.currency ? 'selected' : ''}>${c.code} · ${esc(c.symbol.trim())}</option>`).join('')}</select></label>
        ${Array.isArray(st.areas) && st.areas.length ? `<div class="field"><span>Tables</span><button type="button" class="btn ghost sm" data-act="settingsTab" data-tab="floor">${pl(tableNames().length, 'table')} · ${pl(st.areas.length, 'area')} — edit</button></div>` : `<label class="field"><span>Tables <em>(or set areas in Floor & bills)</em></span><input name="tables" type="number" min="0" max="99" value="${esc(st.tables)}"></label>`}
      </div>
      <div class="row-3">
        <label class="field"><span>Tax %</span><input name="tax" type="number" min="0" max="40" step="0.5" value="${esc(st.tax)}"></label>
        <label class="field"><span>Opens at (hour)</span><input name="openHour" type="number" min="0" max="23" value="${esc(st.openHour ?? 8)}"></label>
        <label class="field"><span>Closes at (hour)</span><input name="closeHour" type="number" min="0" max="23" value="${esc(st.closeHour ?? 22)}"></label>
      </div>
      <label class="field"><span>Receipt footer</span><input name="footer" maxlength="80" value="${esc(st.footer || 'Thank you, visit again!')}"></label>
      <div class="field"><span>Accent colour — match your brand</span><div class="swatches">${Object.entries(ACCENTS).map(([k, c]) => `<label><input type="radio" name="accent" value="${k}" ${k === lookOf(st).accent ? 'checked' : ''}><i style="background:${c}" title="${k}"></i></label>`).join('')}</div></div>
      <div class="field"><span>Appearance</span><div class="seg">${['auto', 'light', 'dark'].map((t) => `<label><input type="radio" name="theme" value="${t}" ${t === lookOf(st).theme ? 'checked' : ''}><span>${t[0].toUpperCase() + t.slice(1)}</span></label>`).join('')}</div></div>
      <div class="form-actions"><span></span><button class="btn primary" type="submit">Save changes</button></div>
    </form>`;
  } else if (tab === 'floor') {
    body = floorSettings();
  } else {
    const size = (JSON.stringify(S).length / 1024).toFixed(0);
    if (typeof Cloud !== 'undefined' && Cloud.on) {
      body = `<section class="card">${eyebrow('Online database')}<p>${icon('check')} Connected. All data is stored securely online and synced live to every device. Nothing is kept on this device.</p>
        <div class="line-row"><span>Café code (for staff logins)</span><b class="emp-id lg">${esc(Cloud.cid.toUpperCase())}</b></div></section>

      <section class="card">${eyebrow('Backup')}<p class="muted">Download an encrypted copy of everything, to keep for your records.</p><div class="btn-row">${btn('Download backup', 'exportData', { cls: 'primary', ic: 'download' })}</div></section>
      ${setupCards()}`;
    } else
    body = `<section class="card">${eyebrow('Backup')}<p class="muted">All data lives in this browser (${size} KB). Download an <b>encrypted backup</b> regularly — it is locked with a passphrase you choose — and restore it on any other phone or computer.</p>
      <div class="btn-row">${btn('Download backup', 'exportData', { cls: 'primary', ic: 'download' })}${btn('Restore backup', 'importData', { cls: 'ghost', ic: 'upload' })}</div>
      <input type="file" id="import-file" accept="application/json,.json" hidden></section>
    ${setupCards()}
    <section class="card">${eyebrow('Sample data')}<p class="muted">For trying the app only: replace everything with ~5 weeks of made-up sample data.</p>${btn('Load sample data', 'loadDemo', { cls: 'ghost' })}</section>
    <section class="card danger-zone">${eyebrow('Start over')}<p class="muted">Erase all data on this device and run setup again.</p>${btn('Erase everything', 'resetAll', { cls: 'danger-ghost', ic: 'trash' })}</section>`;
  }
  return `${pageHead('Settings', st.name, '')}
    <div class="tabs">${Object.entries(tabs).map(([k, v]) => `<button class="tab ${k === tab ? 'on' : ''}" data-act="settingsTab" data-tab="${k}">${v}</button>`).join('')}</div>
    <div class="stack">${body}</div>`;
};
function setupCards() {
  return `<section class="card">${eyebrow('Café details')}<p class="muted">Add your menu, stock and staff (with their logins) step by step.</p>
      <div class="btn-row">${btn('Set up menu, stock & staff', 'setupLater', { cls: 'primary', ic: 'plus' })}</div></section>
    <section class="card danger-zone">${eyebrow('Start clean')}<p class="muted">Remove all menu items, stock, staff records, bills, expenses, vendors, attendance and journal — for example to clear sample data. Your café settings and login accounts stay.</p>
      ${btn('Erase café data', 'eraseCafeData', { cls: 'danger-ghost', ic: 'trash' })}</section>`;
}
/* ---------------- Menu & recipes (owner, manager, kitchen) ---------------- */
Views.menu = () => {
  const cats = [...new Set(S.menu.map((m) => m.cat))];
  const noRecipe = S.menu.filter((m) => !(m.recipe && m.recipe.length)).length;
  return `${pageHead('Menu & recipes', 'Menu', `<div class="btn-row tight">${noRecipe && S.stock.length ? btn('Fill all from recipe library', 'fillRecipes', { cls: 'ghost sm' }) : ''}${btn('Import menu', 'menuImpOpen', { cls: 'ghost sm', ic: 'upload' })}${btn('Menu item', 'menuAdd', { cls: 'primary', ic: 'plus' })}</div>`)}
    <p class="muted sm">${pl(S.menu.length, 'item')} · ${pl(cats.length, 'category', 'categories')}. Set the ingredients of each dish once — stock then goes down automatically every time it is served.</p>
    ${!S.stock.length ? `<div class="banner info">${icon('box')}<span>Add your stock items first (milk, sugar, tea powder…) so dishes can use them.</span>${can('stock') ? `<a class="btn primary sm" href="#/stock">Go to Stock</a>` : ''}</div>` : ''}
    ${noRecipe && S.stock.length ? `<div class="banner info">${icon('box')}<span>${pl(noRecipe, 'item')} ${noRecipe === 1 ? 'has' : 'have'} no ingredients yet, so stock won't reduce when ${noRecipe === 1 ? 'it is' : 'they are'} served. Tap an item to add them, or "Fill all from recipe library" (280+ common dishes built in).</span></div>` : ''}
    ${cats.map((c) => `<section class="card">${eyebrow(c)}${S.menu.filter((m) => m.cat === c).map((m) => `<div class="menu-row ${m.available === false ? 'off' : ''}">
        ${dishImg(m)}<span>${dietDot(m)}${esc(m.name)}${m.recipe && m.recipe.length ? `<small class="muted rec-sum">${esc(recipeText(m.recipe))}</small>` : `<small class="neg rec-sum">No ingredients set</small>`}${typeof costLine === 'function' ? costLine(m) : ''}</span><b>${money(m.price)}</b>
        <button class="icon-btn sm fav-btn ${m.fav ? 'on' : ''}" data-act="menuFav" data-id="${m.id}" aria-pressed="${m.fav ? 'true' : 'false'}" aria-label="${m.fav ? 'Remove from' : 'Add to'} favourites" title="Favourite — shown first when ordering">${m.fav ? '★' : '☆'}</button>
        <label class="switch" title="Available today"><input type="checkbox" data-act="menuToggle" data-id="${m.id}" ${m.available !== false ? 'checked' : ''}><i></i></label>
        <button class="icon-btn sm" data-act="menuEdit" data-id="${m.id}" aria-label="Edit ${esc(m.name)}">${icon('edit')}</button></div>`).join('')}</section>`).join('') || empty('No menu yet.', btn('Add first item', 'menuAdd', { cls: 'ghost', ic: 'plus' }))}
    <p class="fine">The switch marks an item available / not available today (e.g. sold out).</p>`;
};
function menuForm(m = {}) {
  const cats = [...new Set(S.menu.map((x) => x.cat))];
  return `${sheetHead('Menu', m.id ? 'Edit item' : 'Add item')}
  <form data-form="menuItem" class="form">
    <input type="hidden" name="id" value="${esc(m.id || '')}">
    <div class="field"><span>Photo of the dish <em>(optional — shown on the menu and order screens)</em></span>
      <div class="dish-pick">
        <span id="dish-prev">${dishImg(m)}</span>
        <input type="hidden" name="photo" value="${esc(m.photo || '')}">
        <label class="btn ghost sm">${icon('camera')}<span>${m.photo ? 'Change photo' : 'Add photo'}</span><input type="file" accept="image/*" data-change="dishPhoto" hidden></label>
        <button type="button" class="link-btn" data-act="dishPhotoClear" ${m.photo ? '' : 'hidden'}>Remove</button>
      </div></div>
    <label class="field"><span>Item name</span><input name="name" required maxlength="40" value="${esc(m.name || '')}"></label>
    <div class="row-2">
      <label class="field"><span>Price</span><input name="price" type="number" min="0" step="any" required value="${esc(m.price ?? '')}"></label>
      <label class="field"><span>Barcode <em>(packaged items · optional)</em></span><input name="barcode" maxlength="120" autocomplete="off" value="${esc(m.barcode || '')}" placeholder="Scan or type"></label>
      <label class="field"><span>Veg / non-veg</span><select name="diet"><option value="">${m.id ? '—' : 'Guess from the name'}</option>${Object.entries(DIETS).map(([k, l]) => `<option value="${k}" ${m.diet === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="field"><span>Category</span><input name="cat" required maxlength="24" list="cat-list" value="${esc(m.cat || cats[0] || '')}"><datalist id="cat-list">${cats.map((c) => `<option value="${esc(c)}">`).join('')}</datalist></label>
    </div>
    ${recipeEditor(m)}
    <p class="neg sm" id="form-err" role="alert"></p>
    <div class="form-actions">${m.id ? btn('Delete', 'menuDel', { cls: 'danger-ghost', ic: 'trash', data: `data-id="${m.id}"` }) : '<span></span>'}<button class="btn primary" type="submit">Save</button></div>
  </form>`;
}

/* ---------------- Receipt (print) ---------------- */
/** Printable bill. `draft` (totals) = bill printed before payment */
function receiptHtml(o, draft, opts = {}) {
  const st = S.settings, pm = payMethods();
  const t = draft || { sub: o.subtotal, discount: o.discount, tax: o.tax, packing: o.packingAmt || 0, service: o.serviceAmt || 0, total: o.total };
  return `<div class="receipt">
    <h2>${esc(st.name)}</h2>${st.tagline ? `<p>${esc(st.tagline)}</p>` : ''}
    ${st.gstin ? `<p>GSTIN: ${esc(st.gstin)}</p>` : ''}${st.fssai ? `<p>FSSAI: ${esc(st.fssai)}</p>` : ''}${st.taxProfile ? `<p><b>${esc(st.taxProfile.billTitle || 'Tax Invoice')}</b></p>` : ''}
    ${opts.dup ? '<p><b>*** DUPLICATE ***</b></p>' : ''}<p>${draft ? '<b>BILL</b><br>' : '<b>RECEIPT</b><br>'}${esc(orderLabel(o))} · Bill #${o.no}<br>${new Date(draft ? Date.now() : o.paidAt).toLocaleString()}</p>
    ${o.token && !draft ? `<div class="r-token"><small>TOKEN</small><b>${esc(o.token)}</b>${o.parcel ? '<small>PARCEL</small>' : ''}${o.custName ? `<small>${esc(o.custName)}</small>` : ''}</div><p>Please collect your order when this token is called.</p>` : ''}<hr>
    ${o.items.map((l) => `<div class="r"><span>${esc(l.name)} × ${l.qty}</span><span>${money(l.qty * l.price)}</span></div>`).join('')}<hr>
    ${billRows(t, st).map(([k, v]) => `<div class="r"><span>${esc(k)}</span><span>${money(v, true)}</span></div>`).join('')}
    <div class="r b"><span>Total</span><span>${money(t.total)}</span></div>
    <p>${draft ? 'Payment pending' : `Paid by ${esc(paidByText(o))}`}</p><hr><p>${esc(st.footer || 'Thank you, visit again!')}</p>${draft && typeof upiLink === 'function' && upiLink(o, roundShown(draft.total)) && qrCache[upiLink(o, roundShown(draft.total))] ? `<div class="r-qr">${qrCache[upiLink(o, roundShown(draft.total))]}<p>Scan to pay ${money(roundShown(draft.total))}</p></div>` : ''}</div>`;
}
