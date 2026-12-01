'use strict';
/* =========================================================
   Cashier tools
   · Shift handover: count out, shift report, the next cashier counts in
   · Note-by-note cash count (₹500 / 200 / 100 … coins)
   · UPI QR with the exact bill amount (screen + printed bill)
   · UPI check: last 4 digits of the payment reference before "paid"
   · Refunds (whole bill or some items), approval above a limit
   · Park a counter bill · E-bill on WhatsApp · Credit reminders on WhatsApp
   · Keyboard shortcuts · "DUPLICATE" on reprinted bills
   ========================================================= */
const BILL_ROLES = ['owner', 'manager', 'cashier'];
const canBill = () => BILL_ROLES.includes(Session.role());
/** Payment settings. The UPI ID is the café's ONE UPI ID (QR ordering → Payments; only the owner sets it) */
const cashCfg = () => {
  const c = { upiId: '', upiName: '', upiRef: true, refundLimit: 500, ...(S.settings?.cashCfg || {}) };
  const p = S.payCfg;
  if (p && p.vpa) { c.upiId = p.vpa; c.upiName = p.pn || c.upiName; }
  return c;
};
const NOTES = [500, 200, 100, 50, 20, 10, 5, 2, 1];

/* ---------------- note-by-note count ---------------- */
function denomHtml(target) {
  return `<details class="denom"><summary class="muted sm">Count note by note</summary><div class="denom-grid" data-target="${target}">${NOTES.map((n) => `<label class="field"><span>₹${n} ×</span><input type="number" min="0" step="1" inputmode="numeric" data-n="${n}" data-input="denomCount"></label>`).join('')}</div><p class="sm">Total <b class="denom-total">₹0</b></p></details>`;
}

/* ---------------- shift handover ---------------- */
/** The open shift of today's drawer: started at opening, or when the last cashier handed over */
function shiftNow(dk = dayKey()) {
  const d = drawerOf(dk); if (!d?.open) return null;
  const last = (d.shifts || []).slice(-1)[0];
  return { from: last ? last.at : d.open.at, by: last ? last.nextBy || '' : d.open.by, start: last ? last.nextCount ?? last.counted : Number(d.open.amt) || 0 };
}
/** Cash that should be in the drawer for the open shift */
function shiftExpected(dk = dayKey()) {
  const sh = shiftNow(dk); if (!sh) return null;
  const inWin = (t) => t >= sh.from;
  const paid = paidOn(dk).filter((o) => inWin(o.paidAt));
  const cash = byMethod(paid).cash || 0;
  const credit = sum(S.orders.filter((o) => o.creditPaid && o.creditPaid.method === 'cash' && dayKey(o.creditPaid.at) === dk && inWin(o.creditPaid.at)), (o) => o.total);
  const d = drawerOf(dk), mv = (d.moves || []).filter((m) => inWin(m.at));
  const refunds = sum(S.orders.flatMap((o) => (o.refunds || []).filter((r) => r.method === 'cash' && inWin(r.at))), (r) => r.amount);
  const ins = sum(mv.filter((m) => m.type === 'in'), (m) => m.amt), outs = sum(mv.filter((m) => m.type === 'out'), (m) => m.amt);
  return { ...sh, cash, credit, refunds, ins, outs, bills: paid.length, byM: byMethod(paid), expected: round2(sh.start + cash + credit + ins - outs - refunds) };
}
function handoverSheet() {
  const e = shiftExpected(); if (!e) return `${sheetHead('Shift handover', '')}<p class="muted">Open the cash drawer first (opening cash).</p>`;
  return `${sheetHead('Hand over my shift', `${e.by || meName()} · since ${fmtTime(e.from)}`)}
    <div class="line-row"><span>Started with</span><b>${money(e.start)}</b></div>
    <div class="line-row"><span>+ Cash sales (${pl(e.bills, 'bill')})</span><b>${money(e.cash)}</b></div>
    ${e.credit ? `<div class="line-row"><span>+ Credit collected in cash</span><b>${money(e.credit)}</b></div>` : ''}
    ${e.ins || e.outs ? `<div class="line-row"><span>Cash in / out</span><b>${money(e.ins - e.outs)}</b></div>` : ''}
    ${e.refunds ? `<div class="line-row"><span>− Cash refunds</span><b>${money(-e.refunds)}</b></div>` : ''}
    <div class="line-row total"><span>Should be in the drawer</span><b>${money(e.expected)}</b></div>
    <form class="form" data-form="handover">
      <label class="field"><span>Cash I counted</span><input name="counted" id="ho-counted" type="number" min="0" step="any" inputmode="decimal" required></label>
      ${denomHtml('ho-counted')}
      <div class="row-2"><label class="field"><span>Next cashier</span><input name="nextBy" maxlength="30" placeholder="Name"></label>
      <label class="field"><span>Next cashier's count <em>(count together)</em></span><input name="nextCount" type="number" min="0" step="any" inputmode="decimal"></label></div>
      <p class="neg sm" id="form-err" role="alert"></p>
      <button class="btn primary block" type="submit">${icon('check')}<span>Hand over & print shift report</span></button>
    </form>`;
}
function shiftReportHtml(sh) {
  const st = S.settings, pm = payMethods();
  const r = (k, v) => `<div class="r"><span>${esc(k)}</span><span>${typeof v === 'number' ? money(v, true) : esc(v)}</span></div>`;
  return `<div class="receipt summary"><h2>${esc(st.name)}</h2><p><b>Shift report</b><br>${esc(sh.by || '')} · ${esc(fmtTime(sh.from))} – ${esc(fmtTime(sh.at))}</p><hr>
    ${r('Bills', String(sh.bills))}${Object.entries(pm).map(([k, m]) => r(m.label, sh.byM?.[k] || 0)).join('')}<hr>
    ${r('Started with', sh.start)}${r('Cash sales', sh.cash)}${sh.credit ? r('Credit collected', sh.credit) : ''}${sh.refunds ? r('Cash refunds', -sh.refunds) : ''}${r('Should be', sh.expected)}${r('Counted', sh.counted)}${r(sh.diff < 0 ? 'SHORT' : sh.diff > 0 ? 'Extra' : 'Difference', sh.diff)}<hr>
    ${sh.nextBy ? `${r('Handed to', sh.nextBy)}${sh.nextCount != null ? r('Their count', sh.nextCount) : ''}` : ''}
    <p>Signatures: ____________ / ____________</p></div>`;
}

/* ---------------- UPI QR + reference ---------------- */
const upiLink = (o, amount) => { const c = cashCfg(); return c.upiId ? `upi://pay?pa=${encodeURIComponent(c.upiId)}&pn=${encodeURIComponent(c.upiName || S.settings?.name || '')}&am=${amount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(`Bill ${o.no}`)}` : ''; };
const qrCache = {};
async function upiQrSvg(text, size = 180) {
  if (qrCache[text]) return qrCache[text];
  if (!window.ZXing) await loadScript('vendor/zxing.min.js');
  // Draw the code as ONE solid shape (not hundreds of squares): squares leave hairline seams when the
  // picture is resized or printed, and phone cameras then can't read it. White border (quiet zone) included.
  const m = new window.ZXing.QRCodeWriter().encode(text, window.ZXing.BarcodeFormat.QR_CODE, 1, 1, new Map([[window.ZXing.EncodeHintType.MARGIN, 0]]));
  const n = m.getWidth(), q = 4, all = n + 2 * q;
  let d = '';
  for (let y = 0; y < n; y++) {
    let x = 0;
    while (x < n) {
      if (!m.get(x, y)) { x++; continue; }
      let w = 1; while (x + w < n && m.get(x + w, y)) w++;
      d += `M${x + q} ${y + q}h${w}v1h-${w}z`; x += w;
    }
  }
  qrCache[text] = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${all} ${all}" width="${size}" height="${size}" shape-rendering="crispEdges" role="img" aria-label="QR code"><rect width="${all}" height="${all}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
  return qrCache[text];
}
/** Billing screen: show the QR for the amount on screen */
async function fillUpiQr() {
  const box = $('#upi-qr'); if (!box) return;
  const o = byId(S.orders, box.dataset.id); if (!o) return;
  const amt = Number(String($('#bill-total')?.textContent || '').replace(/[^\d.]/g, '')) || orderTotals(o).total;
  const link = upiLink(o, roundShown(amt)); if (!link) return;
  try { box.innerHTML = `${await upiQrSvg(link)}<small>Scan to pay ${money(roundShown(amt))} · ${esc(cashCfg().upiId)}</small>`; } catch (e) { box.innerHTML = ''; }
}
function upiBox(o) {
  const c = cashCfg();
  if (!c.upiId) return isOwner() ? `<p class="muted sm">${icon('card')} Add your UPI ID to show a QR with the exact amount. ${btn('Set UPI ID', 'cashCfgOpen', { cls: 'link-btn' })}</p>` : '';
  return `<div class="upi-qr" id="upi-qr" data-id="${o.id}"></div>`;
}
function cashCfgSheet() {
  const c = cashCfg();
  return `${sheetHead('Payments', 'UPI QR, payment check, refunds')}
    <form class="form" data-form="cashCfg">
      <div class="line-row"><span>Café's UPI ID <small class="muted">· one UPI ID for the whole app (counter QR and phone payments)</small></span><b>${c.upiId ? esc(Session.role() === 'owner' ? c.upiId : (typeof qrMaskVpa === 'function' ? qrMaskVpa(c.upiId) : c.upiId)) : '—'}</b></div>
      ${Session.role() === 'owner' ? `<div class="btn-row tight">${btn(c.upiId ? 'Change UPI ID' : 'Add UPI ID', 'qrUpiOpen', { cls: 'ghost sm', ic: 'key' })}</div>` : '<p class="muted sm">Only the owner can add or change the UPI ID.</p>'}
      <label class="check"><input type="checkbox" name="upiRef" ${c.upiRef ? 'checked' : ''}><span>Ask for the last 4 digits of the UPI reference before marking a UPI bill paid</span></label>
      <label class="field"><span>Refunds above this need a manager's OK (₹)</span><input name="refundLimit" type="number" min="0" value="${c.refundLimit}"></label>
      <button class="btn primary block" type="submit">Save</button></form>`;
}

/* ---------------- refunds ---------------- */
const refundedOf = (o) => round2(sum(o.refunds || [], (r) => r.amount));
const refundsOn = (dk) => S.orders.flatMap((o) => (o.refunds || []).filter((r) => dayKey(r.at) === dk).map((r) => ({ ...r, o })));
function refundSheet(o) {
  const left = round2(o.total - refundedOf(o));
  return `${sheetHead('Refund', `${orderLabel(o)} · Bill #${o.no} · paid ${money(o.total)}`)}
    <form class="form" data-form="refund" data-id="${o.id}">
      <p class="muted sm">Choose what is given back. ${refundedOf(o) ? `Already refunded ${money(refundedOf(o))}.` : ''} A refund lowers the sale (and its GST), unlike a discount.</p>
      ${o.items.map((l) => `<div class="line-row split-row"><span>${esc(l.name)}<small class="muted"> · ${money(l.price)} × ${l.qty}</small></span><span class="qty"><button type="button" class="icon-btn sm" data-act="splitStep" data-d="-1" aria-label="Less">${icon('minus')}</button><input name="rf:${esc(l.id)}" type="number" min="0" max="${l.qty}" value="0" class="inline-input split-n" readonly data-price="${l.price}"><button type="button" class="icon-btn sm" data-act="splitStep" data-d="1" aria-label="More">${icon('plus')}</button></span></div>`).join('')}
      <label class="check"><input type="checkbox" name="all" data-change="refundAll"><span>Whole bill (${money(left)})</span></label>
      <div class="row-2"><label class="field"><span>Give back by</span><select name="method"><option value="cash">Cash</option><option value="upi">${esc(walletLabel())}</option><option value="card">Card</option></select></label>
      <label class="field"><span>Reason</span><input name="reason" required maxlength="80" placeholder="e.g. dish not served, wrong order"></label></div>
      <p class="neg sm" id="form-err" role="alert"></p>
      <button class="btn primary block" type="submit">${icon('receipt')}<span>Refund</span></button>
    </form>`;
}
const pendingRefunds = () => S.orders.filter((o) => o.refundReq && o.refundReq.status === 'pending');
function doRefund(o, req, by) {
  o.refunds = [...(o.refunds || []), { at: Date.now(), amount: req.amount, items: req.items, reason: req.reason, method: req.method, by: req.by, approvedBy: by || '' }];
  audit('refund', { no: o.no, table: o.table, amount: req.amount, reason: req.reason });
}

/* ---------------- e-bill + credit reminders ---------------- */
/** The bill as a WhatsApp message: a neat receipt in a fixed-width block (lines up on every phone) */
function ebillText(o) {
  const st = S.settings, paid = o.status === 'paid';
  // an open bill has no saved totals yet: work them out now (it showed ₹0 before)
  const t = paid ? { sub: o.subtotal ?? orderSubtotal(o), discount: o.discount || 0, tax: o.tax || 0, packing: o.packingAmt || 0, service: o.serviceAmt || 0, total: o.total } : orderTotals(o);
  const W = 30;
  const num = (n) => Number(n || 0).toLocaleString(cur().locale, { minimumFractionDigits: 0, maximumFractionDigits: cur().dec || 2 });
  const row = (l, r) => { l = String(l); r = String(r); const room = W - r.length - 1; return (l.length > room ? l.slice(0, room - 1) + '…' : l).padEnd(room) + ' ' + r; };
  const lines = [];
  o.items.forEach((l) => { const name = String(l.name); lines.push(row(name, num(l.qty * l.price))); lines.push(`  ${l.qty} × ${num(l.price)}`); });
  const money2 = billRows(t).map(([k, v]) => row(k, (v < 0 ? '-' : '') + num(Math.abs(v))));
  const when = new Date(paid ? o.paidAt : Date.now());
  const upi = !paid && typeof cashCfg === 'function' ? cashCfg().upiId : '';
  return [
    `🧾 *${st.name}*`,
    [st.gstin ? `GSTIN ${st.gstin}` : '', st.fssai ? `FSSAI ${st.fssai}` : ''].filter(Boolean).join(' · '),
    `${!o.token && o.table !== 'Takeaway' && typeof tableTitle === 'function' ? tableTitle(o.table) : orderLabel(o)} · Bill #${o.no}`,
    when.toLocaleString(cur().locale, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }),
    '```',
    ...lines,
    '-'.repeat(W),
    ...money2,
    '-'.repeat(W),
    row('TOTAL', money(roundShown(t.total))),
    '```',
    paid ? `✅ Paid by ${paidByText(o)}` : `*Amount to pay: ${money(roundShown(t.total))}*`,
    upi ? `💳 Pay by UPI to *${upi}*` : '',
    refundedOf(o) ? `Refunded: ${money(refundedOf(o))}` : '',
    '',
    `${st.footer || 'Thank you, visit again!'} 🙏`,
  ].filter((x) => x !== '').join('\n');
}
const waTo = (phone, text) => { const d = String(phone || '').replace(/\D/g, ''); return `https://wa.me/${d.length === 10 && cur().code === 'INR' ? '91' + d : d}?text=${encodeURIComponent(text)}`; };
function creditRemindLink(name, phone) {
  const due = paidOrders().filter((o) => o.method === 'credit' && !o.creditPaid && (o.credit?.phone === phone || o.credit?.name === name));
  const text = [`Hello ${name}, this is ${S.settings?.name || 'us'}.`, `Your pending bills: ${due.map((o) => `#${o.no} (${fmtDate(o.paidAt, { day: 'numeric', month: 'short' })}) ${money(o.total)}`).join(', ')}.`, `Total due: *${money(sum(due, (o) => o.total))}*.`, cashCfg().upiId ? `Pay by UPI: ${cashCfg().upiId}` : '', 'Thank you!'].filter(Boolean).join('\n');
  return waTo(phone, text);
}

/* ---------------- keyboard shortcuts (laptop counter) ---------------- */
document.addEventListener('keydown', (e) => {
  if (!['F2', 'F4', 'F6', 'F8'].includes(e.key) || !canBill() || !Session.user()) return;
  e.preventDefault();
  const form = $('form.bill[data-form=pay]');
  if (e.key === 'F2') return Actions.newTakeaway ? Actions.newTakeaway() : go('orders');
  if (!form) return toast('Open a bill first (Billing).');
  const pick = (m) => { const r = form.querySelector(`input[name=method][value=${m}]`); if (r) { r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); } };
  if (e.key === 'F4') { pick('cash'); form.requestSubmit(); }
  if (e.key === 'F6') { pick('upi'); setTimeout(() => form.querySelector('input[name=upiRef]')?.focus(), 30); }
  if (e.key === 'F8') form.querySelector('[data-act=printBill]')?.click();
});

/* ---------------- actions ---------------- */
Object.assign(Actions, {
  handoverOpen() { if (canDrawer()) openSheet(handoverSheet()); },
  cashCfgOpen() { if (isOwner() || Session.role() === 'manager') openSheet(cashCfgSheet()); },
  refundOpen(el) { const o = byId(S.orders, el.dataset.id); if (o && o.status === 'paid' && canBill()) openSheet(refundSheet(o)); },
  refundDecide(el) {
    const o = byId(S.orders, el.dataset.id); if (!o?.refundReq || !['owner', 'manager'].includes(Session.role())) return;
    const req = o.refundReq;
    if (el.dataset.v === 'approved') doRefund(o, req, meName());
    o.refundReq = { ...req, status: el.dataset.v, decidedBy: meName(), decidedAt: Date.now() };
    save(); toast(el.dataset.v === 'approved' ? `Refund of ${money(req.amount)} approved` : 'Refund not approved');
  },
  parkBill(el) { const o = byId(S.orders, el.dataset.id); if (!o || o.status !== 'open') return; o.parked = Date.now(); save(); toast(`${orderLabel(o)} parked — tap it in Bills to reopen`); go('billing'); },
  ebillOpen(el) {
    const o = byId(S.orders, el.dataset.id); if (!o) return;
    const ph = prompt('Guest mobile number for the e-bill', o.guest?.phone || o.credit?.phone || '');
    if (ph == null) return;
    if (String(ph).replace(/\D/g, '').length < 10) return toast('Enter a 10-digit mobile number');
    window.open(waTo(ph, ebillText(o)), '_blank', 'noopener');
  },
  creditRemind(el) { window.open(creditRemindLink(el.dataset.name, el.dataset.phone), '_blank', 'noopener'); },
});
Object.assign(Inputs, {
  denomCount(el) {
    const grid = el.closest('.denom-grid'); if (!grid) return;
    const total = sum([...grid.querySelectorAll('input[data-n]')], (i) => Number(i.dataset.n) * (Math.max(0, Math.floor(Number(i.value) || 0))));
    const t = el.closest('details').querySelector('.denom-total'); if (t) t.textContent = money(total);
    const target = document.getElementById(grid.dataset.target); if (target) target.value = total;
  },
});
Object.assign(Changes, {
  refundAll(el) { $$('#sheet input[name^="rf:"]').forEach((i) => { i.value = el.checked ? i.max : 0; }); },
});
Object.assign(Forms, {
  handover(fd) {
    const counted = Number(fd.get('counted')); if (!(counted >= 0)) return formError('Enter the cash you counted.');
    const e = shiftExpected(); if (!e) return;
    const nextCount = fd.get('nextCount') === '' || fd.get('nextCount') == null ? null : round2(Number(fd.get('nextCount')));
    const sh = { ...e, at: Date.now(), by: meName(), counted: round2(counted), diff: round2(counted - e.expected), nextBy: String(fd.get('nextBy') || '').trim().slice(0, 30), nextCount };
    delete sh.byM; sh.byM = e.byM;
    const d = S.drawer[dayKey()]; d.shifts = [...(d.shifts || []), sh];
    save(); closeSheet();
    printBill(shiftReportHtml(sh));
    toast(sh.diff === 0 ? 'Shift handed over — cash matches ✓' : sh.diff < 0 ? `Handed over — short by ${money(-sh.diff)}` : `Handed over — ${money(sh.diff)} extra`);
    if (nextCount != null && nextCount !== round2(counted)) setTimeout(() => toast(`The two counts differ by ${money(Math.abs(nextCount - counted))} — count again together`), 2500);
  },
  cashCfg(fd) {
    if (!['owner', 'manager'].includes(Session.role())) return;
    const old = S.settings.cashCfg || {};
    S.settings.cashCfg = { ...(old.upiId ? { upiId: old.upiId, upiName: old.upiName || '' } : {}), upiRef: fd.get('upiRef') === 'on', refundLimit: Math.max(0, Number(fd.get('refundLimit')) || 0) };
    closeSheet(); save(); toast('Payment settings saved');
  },
  refund(fd, form) {
    const o = byId(S.orders, form.dataset.id); if (!o || o.status !== 'paid') return closeSheet();
    const items = o.items.map((l) => [l, Math.min(l.qty, Math.max(0, Math.floor(Number(fd.get(`rf:${l.id}`)) || 0)))]).filter(([, n]) => n > 0);
    if (!items.length) return formError('Choose what is given back.');
    const share = (o.total || 0) / Math.max(1, o.subtotal ?? orderSubtotal(o)); // includes tax, minus discount
    let amount = round2(sum(items, ([l, n]) => l.price * n * share));
    amount = Math.min(amount, round2(o.total - refundedOf(o)));
    if (!(amount > 0)) return formError('Nothing left to refund on this bill.');
    const reason = String(fd.get('reason') || '').trim(); if (!reason) return formError('Say why.');
    const req = { amount, items: items.map(([l, n]) => `${n} × ${l.name}`).join(', '), reason, method: fd.get('method') || 'cash', by: meName(), at: Date.now() };
    if (Session.role() === 'cashier' && amount > cashCfg().refundLimit) {
      o.refundReq = { ...req, status: 'pending' }; closeSheet(); save();
      return toast(`Refund of ${money(amount)} sent to the manager for approval`);
    }
    doRefund(o, req, ['owner', 'manager'].includes(Session.role()) ? meName() : '');
    closeSheet(); save(); toast(`Refunded ${money(amount)} by ${req.method === 'cash' ? 'cash' : req.method.toUpperCase()}`);
  },
});

// the QR follows the amount (discount, service charge, method)
let qrT = 0;
['input', 'change'].forEach((ev) => document.addEventListener(ev, (e) => { if (e.target.closest && e.target.closest('form.bill')) { clearTimeout(qrT); qrT = setTimeout(fillUpiQr, 120); } }));
