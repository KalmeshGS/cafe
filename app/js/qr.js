'use strict';
/* =========================================================
   Customer QR ordering — the staff side.
   Customers scan a QR at a table / counter / room / the door and order (or join the waitlist) from their
   own phone (the page in ../m/). This file:
   - Setup (owner & manager): switch on, places & printed QR codes, payments (the café's ONE UPI ID — only
     the owner adds / changes it, after a ₹1 test), location lock, today's staff code, rules, test as customer.
   - Live screen: the kitchen gate. Pay-first places reach the kitchen only after the cashier takes the
     money or checks the UPI; pay-at-end tables only after a staff member checks the table (code on the
     guest's phone). Calls (waiter / water / bill), phone payments at tables, the door waitlist.
   - Sending to the kitchen happens once only (the database refuses a second time).
   - Keeps the public documents the customer page reads up to date (menu, today's finished items,
     running table bills, kitchen status, ready time).
   Works in the guest demo / offline too (with a built-in customer phone to try it).
   ========================================================= */

const QR_MODES = {
  cpre: { label: 'Counter · pay first', hint: 'Order, pay, get a token, collect' },
  tpre: { label: 'Table · pay first', hint: 'Order and pay at the table, food is served' },
  tpost: { label: 'Table · pay at the end', hint: 'A staff member checks the table first; bill at the end' },
  room: { label: 'Room service', hint: 'Added to the room bill (only while checked in)' },
  take: { label: 'Takeaway · pay first', hint: 'Parcel with packing charge, token' },
  view: { label: 'Menu only', hint: 'Shows the menu and prices — the waiter takes the order' },
  wait: { label: 'Waitlist at the door', hint: 'Guests add themselves to the waitlist' },
};
const QR_TYPES = { table: 'Table', counter: 'Counter', take: 'Takeaway / parcel point', room: 'Room', door: 'Door (waitlist)' };
const QR_CALLS = { waiter: 'Call waiter', water: 'Water', bill: 'Bill please', cutlery: 'Cutlery' };
const qrPrepaid = (mode) => ['cpre', 'tpre', 'take'].includes(mode);
const qrPostpaid = (mode) => ['tpost', 'room'].includes(mode);
const QR_FLOOR = ['owner', 'manager', 'cashier', 'waiter', 'captain'];
const QR_BILLING = ['owner', 'manager', 'cashier'];
/** Local = guest demo or the offline (on-device) version: QR orders come from the built-in customer phone */
const qrLocal = () => !(typeof Cloud !== 'undefined' && Cloud.on && Cloud.attached && !Cloud.demo);
const qrCid = () => (qrLocal() ? 'local' : Cloud.cid);
const qrCfg = () => ({
  on: false, paused: false, codeOn: false, locOn: false, upiOn: false, cashierAccept: false, every: false, strict: true,
  phone: { table: 'req', counter: 'opt' }, maxValue: 3000, maxItems: 30, holdMin: 15, pickupOn: true, langs: ['en', 'kn', 'hi'],
  hideCats: [], staffCats: [], ageCats: null, minAge: 18, geo: null, ...(S.qrCfg || {}),
  // pay-at-end tables: 'none' = straight to the kitchen (no waiter needed), 'first' = staff check the first order, 'every'
  check: S.qrCfg?.check || (S.qrCfg?.every ? 'every' : 'none'),
});
/** Menu categories where the guest must confirm their age (alcohol). Until the owner picks, guessed from the names. */
const QR_ALCO = /beer|wine|whisk|liquor|alcohol|spirit|cocktail|\brum\b|vodka|\bgin\b|brandy|tequila|\bbar\b|pub|draught|ale|toddy|arrack|breezer/i;
const qrAgeCats = () => { const c = qrCfg(); return Array.isArray(c.ageCats) ? c.ageCats : [...new Set(S.menu.map((m) => m.cat))].filter((k) => QR_ALCO.test(k) || S.menu.some((m) => m.cat === k && QR_ALCO.test(m.name))); };
const payCfg = () => ({ vpa: '', pn: '', bank: '', ok: false, acct: 'merchant', ...(S.payCfg || {}) });
const qrDay = () => ({ openMs: 0, closeMs: 0, ...(S.qrDayDoc || {}) });
const qrIsOpen = () => { const d = qrDay(); return d.openMs > 0 && Date.now() < d.openMs + 20 * 3600e3 && d.closeMs <= d.openMs; };
const qrRole = () => Session.role();
const qrCanSetup = () => ['owner', 'manager'].includes(qrRole());
const qrCanBill = () => QR_BILLING.includes(qrRole());
const qrCanAccept = () => ['owner', 'manager', 'captain', 'waiter'].includes(qrRole()) || (qrRole() === 'cashier' && (qrCfg().cashierAccept || qrCfg().check === 'none'));
const qrPlaceByPid = (pid) => (S.qrPlaces || []).find((p) => p.pid === pid) || null;
const qrPlaceByKey = (k) => (S.qrPlaces || []).find((p) => p.id === k) || null;
const qrKey = (n = 16) => { const c = 'abcdefghjkmnpqrstuvwxyz23456789'; const a = new Uint8Array(n); crypto.getRandomValues(a); return Array.from(a, (x) => c[x % c.length]).join(''); };
const qrMask = (ph) => (ph && ph.length === 10 ? `${ph.slice(0, 2)}*****${ph.slice(-3)}` : '');
const qrMaskVpa = (v) => { const [a, b] = String(v || '').split('@'); return a ? `${a.slice(0, 2)}${'•'.repeat(Math.max(2, Math.min(6, a.length - 2)))}@${b || ''}` : ''; };
const qrAge = (t) => { const m = Math.floor((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };
const qrToday = (q) => dayKey(q.at) === dayKey();
const qrTableOf = (p) => (p ? (p.type === 'table' && p.table ? p.table : p.type === 'room' ? p.label : '') : '');
/** Link printed in the QR (the customer page). No personal data, the key is the place's secret. */
const qrLink = (p) => `${new URL('../m/', location.href).href}#c=${encodeURIComponent(qrCid())}&k=${encodeURIComponent(p.id)}`;
function qrDefaultMode(type) {
  const a = profileOf()?.answers || {};
  const pre = a.q_preset;
  if (type === 'door') return 'wait';
  if (type === 'room') return 'room';
  if (type === 'take') return 'take';
  if (type === 'counter') return 'cpre';
  if (pre === 'fine_dining') return 'view';
  const pay = a.q_pay_when || [];
  if (pay.includes('postpaid') || (a.q_order_by || []).includes('waiter')) return 'tpost';
  return 'tpre';
}

/* ---------------- database helpers (online: Firestore · demo/offline: this device) ---------------- */
const qrRef = (coll, id) => FB.doc(Cloud.db, 'cafes', Cloud.cid, coll, id);
/** Change a customer document (order / call / waitlist / phone payment). Returns true when saved. */
async function qrUpdate(coll, id, patch) {
  const list = { qrOrders: S.qrOrders, qrCalls: S.qrCalls, qrWait: S.qrWait, qrPays: S.qrPays }[coll] || [];
  const doc = list.find((x) => x.id === id);
  if (qrLocal()) { if (doc) Object.assign(doc, patch); persist(); return true; }
  try { await FB.updateDoc(qrRef(coll, id), patch); if (doc) Object.assign(doc, patch); return true; }
  catch (e) { console.warn('qr update', e); return false; }
}
const qrMs = (v) => (v && typeof v.toMillis === 'function' ? v.toMillis() : Number(v) || 0);
/** Live lists of today's customer documents (staff on the floor) */
function qrListeners(role) {
  if (!QR_FLOOR.includes(role) || Cloud.rulesOutdated) return [];
  const since = new Date(Date.now() - 36 * 3600e3);
  const into = (key) => (snap) => {
    S[key] = S[key] || [];
    snap.docChanges().forEach((ch) => {
      const id = ch.doc.id;
      if (ch.type === 'removed') { S[key] = S[key].filter((x) => x.id !== id); return; }
      const d = ch.doc.data(); d.id = id; d.at = qrMs(d.at);
      const old = S[key].find((x) => x.id === id);
      if (old) { Object.keys(old).forEach((k) => { if (!(k in d)) delete old[k]; }); Object.assign(old, d); } else S[key].push(d);
    });
  };
  const q = (coll) => FB.query(FB.collection(Cloud.db, 'cafes', Cloud.cid, coll), FB.where('at', '>=', since));
  return [listen(q('qrOrders'), into('qrOrders'), 'qrCfg'), listen(q('qrCalls'), into('qrCalls'), 'qrCfg'), listen(q('qrWait'), into('qrWait'), 'qrCfg'), listen(q('qrPays'), into('qrPays'), 'qrCfg')];
}
if (typeof startListeners === 'function') {
  const baseStart = startListeners;
  // eslint-disable-next-line no-global-assign
  startListeners = function (role) { const jobs = baseStart(role); try { jobs.push(...qrListeners(role)); } catch (e) { console.warn('qr listeners', e); } return jobs; };
}

/* ---------------- prices: always from the café's own menu (never what the phone sent) ---------------- */
function qrLines(q) {
  return (q.items || []).map((it) => {
    const m = byId(S.menu, it.i);
    return { menuId: m ? m.id : it.i, name: m ? m.name : it.n, price: m ? Number(m.price) || 0 : Number(it.p) || 0, qty: Math.max(1, Math.min(99, Number(it.q) || 1)), note: String(it.note || '').slice(0, 120), off: m ? !isAvail(m) : true };
  });
}
function qrTotals(q) {
  const lines = qrLines(q);
  const o = { items: lines.map((l) => ({ ...l, sent: 0 })), table: q.parcel || q.mode === 'take' ? 'Takeaway' : 'Counter', parcel: !!q.parcel || q.mode === 'take' };
  return orderTotals(o, 0);
}

/* ---------------- the kitchen gate: send a customer's order to the kitchen (once) ---------------- */
async function qrRelease(q, how = {}) {
  const me = Session.user(); if (!me) return false;
  const p = qrPlaceByPid(q.p) || { label: q.lbl, type: 'counter' };
  const lines = qrLines(q);
  const now = Date.now();
  let o, kot;
  const keepOrders = S.orders.slice(), keepKots = S.kots.slice(), keepSeq = JSON.parse(JSON.stringify(S.seq || {}));
  if (qrPrepaid(q.mode)) {
    const parcel = !!q.parcel || q.mode === 'take';
    const table = q.mode === 'tpre' && p.table ? p.table : parcel ? 'Takeaway' : 'Counter';
    o = { id: uid('o'), no: nextBillNo(), table, items: lines.map((l) => ({ id: uid('l'), menuId: l.menuId, name: l.name, price: l.price, qty: l.qty, sent: 0, note: l.note, qr: true })), ...(q.adult ? { adult: true } : {}),
      status: 'open', createdAt: now, by: `QR · ${q.name || 'guest'}`, byId: me.id, channel: 'qr', qrId: q.id, parcel, ...(q.name ? { custName: q.name.slice(0, 24) } : {}), ...(q.pick ? { pickAt: q.pick } : {}) };
    S.orders.push(o);
    const t = orderTotals(o, 0);
    Object.assign(o, { status: 'paid', paidAt: now, method: how.meth || 'cash', subtotal: t.sub, discount: 0, tax: t.tax, total: t.total, packingAmt: t.packing, serviceAmt: 0, charges: t.charges, service: false, receiptPrinted: false,
      ...(q.utr ? { upiRef: String(q.utr).slice(-12) } : {}) });
    o.token = nextToken();
    const fd = { get: (k) => (k === 'parcel' ? (parcel ? '1' : '0') : k === 'custName' ? (q.name || '') : null) };
    tokenAfterPay(o, fd);
    kot = S.kots.find((k) => k.orderId === o.id);
    if (kot) { kot.by = `QR · ${q.name || 'guest'}`; kot.qr = true; if (q.mode === 'tpre' && p.table) kot.serveTo = p.table; if (q.pick) kot.pickAt = q.pick; }
  } else {
    const table = qrTableOf(p) || q.lbl;
    o = typeof orderAt === 'function' ? orderAt(table) : null;
    if (!o) { o = { id: uid('o'), no: nextBillNo(), table, items: [], status: 'open', createdAt: now, by: 'QR', byId: me.id, channel: 'qr' }; S.orders.push(o); }
    if (q.adult) o.adult = true;
    const add = [];
    lines.forEach((l) => {
      const same = o.items.find((x) => x.menuId === l.menuId && !x.note && !l.note && !x.hold);
      if (same) { same.qty += l.qty; add.push([same, l.qty]); } else { const nl = { id: uid('l'), menuId: l.menuId, name: l.name, price: l.price, qty: l.qty, sent: 0, note: l.note, qr: true }; o.items.push(nl); add.push([nl, l.qty]); }
    });
    if (feat('kitchen') !== 'none') {
      kot = openKot(o);
      if (kot) {
        add.forEach(([l, n]) => { const it = kot.items.find((i) => i.lineId === l.id); if (it) it.qty += n; else kot.items.push({ lineId: l.id, menuId: l.menuId, name: l.name, qty: n, note: l.note || '' }); });
        kotTouch(kot);
      } else {
        kot = { id: uid('k'), orderId: o.id, table: o.table, no: o.no, items: add.map(([l, n]) => ({ lineId: l.id, menuId: l.menuId, name: l.name, qty: n, note: l.note || '' })), status: 'new', createdAt: now, updatedAt: now, byId: me.id, by: `QR · ${q.lbl}`, qr: true };
        S.kots.push(kot);
      }
    }
    o.items.forEach((l) => { if (!l.hold) l.sent = l.qty; });
    S.qrVisit = S.qrVisit || {};
    const v = S.qrVisit[q.p] || {};
    if (!v.acc) S.qrVisit[q.p] = { ...v, acc: true, at: now, by: me.name || '' };
  }
  const patch = { os: 'released', rel: `${me.id}:${now}`, oid: o.id, by: me.id, byn: me.name || ROLES[me.role]?.label || '', upd: now, gps: null, ...(o.token ? { tok: o.token } : {}), ...(kot ? { kst: kot.status || 'new' } : { kst: 'none' }), ...(how.meth ? { ps: 'paid', meth: how.meth } : {}) };
  if (qrLocal()) { Object.assign(q, patch); q.kid = kot?.id || null; save(); return true; }
  const ok = await Cloud.pushWith([['update', qrRef('qrOrders', q.id), patch]]);
  if (!ok) {
    // someone else sent it first (or the network failed): undo on this screen
    S.orders = keepOrders; S.kots = keepKots; S.seq = keepSeq;
    render(); return false;
  }
  Object.assign(q, patch);
  render(); return true;
}

/* ---------------- automatic jobs (any staff phone that is open) ---------------- */
App.qrSeen = App.qrSeen || null;
function qrTick() {
  const role = qrRole(); const me = Session.user();
  if (!me || !S.settings) return;
  const cfg = qrCfg(), now = Date.now();
  const floor = QR_FLOOR.includes(role);
  // the old cashier-screen UPI ID becomes the café's one UPI ID (owner, once)
  if (role === 'owner' && S.settings.cashCfg?.upiId && !payCfg().vpa) {
    S.payCfg = { ...payCfg(), vpa: String(S.settings.cashCfg.upiId).toLowerCase(), pn: S.settings.cashCfg.upiName || S.settings.name || '', ok: false, from: 'cashier' };
    S.settings.cashCfg = { ...S.settings.cashCfg }; delete S.settings.cashCfg.upiId; delete S.settings.cashCfg.upiName;
    save();
  }
  if (!cfg.on && !(S.qrOrders || []).length) return;
  let dirty = false;
  // today's staff code (for phones without GPS)
  if (floor && cfg.on && (!S.qrCode || !(S.qrCode.exp > now))) {
    const end = new Date(); end.setHours(23, 59, 59, 0);
    S.qrCode = { code: String(1000 + (crypto.getRandomValues(new Uint16Array(1))[0] % 9000)), exp: end.getTime() };
    dirty = true;
  }
  // the day opens with the cash drawer and closes at day closing
  if (QR_BILLING.includes(role) && cfg.on) {
    const dr = S.drawer?.[dayKey()];
    const d = qrDay();
    if (dr?.open && !qrIsOpen() && !(d.closeMs > (dr.open.at || 0)) && !(d.openMs >= (dr.open.at || 0))) { S.qrDayDoc = { ...d, openMs: now, by: me.name || '' }; dirty = true; }
  }
  const list = S.qrOrders || [];
  for (const q of list) {
    if (!floor) break;
    // unpaid pay-first orders expire (nothing reached the kitchen)
    if (QR_BILLING.includes(role) && q.os === 'placed' && q.ps === 'unpaid' && now - q.at > (cfg.holdMin || 15) * 60000 && !q._busy) { q._busy = true; qrUpdate('qrOrders', q.id, { os: 'expired', upd: now, gps: null }).then(() => { q._busy = false; }); }
    // table orders go straight to the kitchen when no staff check is wanted; with "first order only",
    // later rounds of a checked table go straight in
    if (q.os === 'await' && qrCanAccept() && !q._busy && now - q.at < 6 * 3600e3) {
      const p = qrPlaceByPid(q.p); const t = qrTableOf(p);
      if (cfg.check === 'none' || (cfg.check === 'first' && S.qrVisit?.[q.p]?.acc && t && orderAt(t))) { q._busy = true; qrRelease(q).finally(() => { q._busy = false; }); }
    }
    // kitchen status shown on the customer's phone
    if (q.os === 'released' && q.oid && qrToday(q) && ['owner', 'manager', 'cashier', 'captain'].includes(role)) {
      const k = S.kots.filter((x) => x.orderId === q.oid).sort((a, b) => b.createdAt - a.createdAt)[0];
      const st = k ? k.status : (q.kst || 'none');
      if (st && st !== q.kst && !q._busy) { q._busy = true; qrUpdate('qrOrders', q.id, { kst: st, upd: now }).then(() => { q._busy = false; }); }
    }
  }
  // a checked table / room visit ends when its bill is settled
  if (floor) {
    Object.entries(S.qrVisit || {}).forEach(([pid, v]) => {
      const p = qrPlaceByPid(pid); const t = qrTableOf(p);
      if (v.acc && now - (v.at || 0) > 60000 && (!t || !orderAt(t))) { S.qrVisit[pid] = { ...v }; delete S.qrVisit[pid].acc; delete S.qrVisit[pid].at; if (!Object.keys(S.qrVisit[pid]).length) delete S.qrVisit[pid]; dirty = true; }
    });
  }
  // guests at the door → the waitlist
  if (floor) (S.qrWait || []).filter((w) => w.st === 'waiting' && !w._busy && now - w.at < 6 * 3600e3).forEach((w) => qrListWait(w));
  // the waitlist tells the guest's phone when they are called / seated
  if (floor) (S.waitlist || []).filter((w) => w.qid).forEach((w) => {
    const qw = (S.qrWait || []).find((x) => x.id === w.qid); if (!qw || qw._busy) return;
    const st = w.status === 'seated' ? 'seated' : w.status === 'left' ? 'left' : w.called ? 'called' : 'listed';
    if (qw.st !== st && !(qw.st === 'waiting' && st === 'listed')) { qw._busy = true; qrUpdate('qrWait', qw.id, { st, tbl: w.table || '', upd: now }).then(() => { qw._busy = false; }); }
  });
  // "Bill please" from the table → the bill is asked
  if (floor) (S.qrCalls || []).filter((c) => c.st === 'open' && c.type === 'bill').forEach((c) => {
    const t = qrTableOf(qrPlaceByPid(c.p)); const o = t && orderAt(t);
    if (o && !o.billReq) { o.billReq = { at: c.at, by: 'Guest (QR)', byId: null }; dirty = true; }
  });
  // QR customers' mobiles → Guests & loyalty (owner / manager)
  if (['owner', 'manager'].includes(role)) list.filter((q) => q.os === 'released' && q.oid && q.ph && !q._ct && now - q.at < 3 * 864e5).forEach((q) => qrLinkGuest(q));
  qrAlerts();
  if (dirty) save();
}
async function qrListWait(w) {
  w._busy = true;
  const entry = { id: uid('w'), qid: w.id, name: String(w.name || 'Guest').slice(0, 30), guests: Number(w.n) || 1, phone: w.ph || '', quote: 0, note: 'Joined by QR', status: 'waiting', at: w.at || Date.now(), date: dayKey(), by: 'QR' };
  S.waitlist = S.waitlist || [];
  if (S.waitlist.some((x) => x.qid === w.id)) { w._busy = false; return; }
  if (qrLocal()) { w.st = 'listed'; S.waitlist.push(entry); save(); w._busy = false; qrAlerts(); return; }
  S.waitlist.push(entry);
  const ok = await Cloud.pushWith([['update', qrRef('qrWait', w.id), { st: 'listed', upd: Date.now() }]]);
  if (ok) w.st = 'listed'; else S.waitlist = S.waitlist.filter((x) => x !== entry);
  w._busy = false; qrAlerts(); render();
}
async function qrLinkGuest(q) {
  q._ct = true;
  const o = byId(S.orders, q.oid); if (!o || o.guest?.phone) return;
  let c = q._contact || null;
  if (!c && !qrLocal()) { try { const s = await FB.getDoc(qrRef('qrContacts', q.id)); c = s.exists() ? s.data() : null; } catch (e) { c = null; } }
  if (!c || !c.ph) return;
  o.guest = { name: c.name || q.name || 'Guest', phone: c.ph, ...(c.offers ? { offers: true } : {}), via: 'qr' };
  save();
  if (typeof loyalty === 'function' && loyalty().on && typeof pointsOf === 'function') setTimeout(() => qrUpdate('qrOrders', q.id, { pts: pointsOf(c.ph), upd: Date.now() }), 400);
}

/* ---------------- what each person must act on ---------------- */
const qrNeedPay = () => (S.qrOrders || []).filter((q) => q.os === 'placed' && (q.ps === 'unpaid' || q.ps === 'claimed') && qrToday(q));
const qrNeedAccept = () => (S.qrOrders || []).filter((q) => q.os === 'await' && now24(q));
const now24 = (q) => Date.now() - q.at < 12 * 3600e3;
const qrOpenCalls = () => (S.qrCalls || []).filter((c) => c.st === 'open' && Date.now() - c.at < 6 * 3600e3);
const qrDoorWaiting = () => (S.waitlist || []).filter((w) => w.qid && w.status === 'waiting' && w.date === dayKey());
const qrNewTableOrders = () => (S.qrOrders || []).filter((q) => q.os === 'released' && qrPostpaid(q.mode) && Date.now() - (q.upd || q.at) < 15 * 60000);
const qrOpenPays = () => (S.qrPays || []).filter((y) => y.st === 'claimed' && Date.now() - y.at < 12 * 3600e3);
function qrTodoCount() {
  const r = qrRole(); let n = 0;
  if (QR_BILLING.includes(r)) n += qrNeedPay().length + qrOpenPays().length;
  if (qrCanAccept()) n += qrNeedAccept().length;
  if (['owner', 'manager', 'captain', 'waiter'].includes(r)) n += qrOpenCalls().length;
  if (QR_FLOOR.includes(r)) n += qrDoorWaiting().length;
  else if (r === 'cashier') n += qrOpenCalls().filter((c) => c.type === 'bill').length;
  return n;
}
/** Who hears an alert: the table's own waiter first, all floor staff after 2 min, manager & owner after 5 min */
function qrForMe(q) {
  const r = qrRole(), me = Session.user(); const age = Date.now() - q.at;
  const t = qrTableOf(qrPlaceByPid(q.p));
  const mine = t && typeof waiterOf === 'function' && waiterOf(t)?.id === me?.id;
  if (r === 'owner' || r === 'manager') return age > 5 * 60000 || mine || !QR_FLOOR.some((x) => x === 'captain' && Object.values(S.duty || {}).some((d) => d.role === 'captain'));
  if (r === 'captain') return true;
  if (r === 'waiter') return mine || age > 2 * 60000 || !(t && typeof waiterOf === 'function' && waiterOf(t));
  return r === 'cashier' && qrCfg().cashierAccept && age > 2 * 60000;
}
function qrAlerts() {
  const r = qrRole();
  const keys = [];
  if (QR_BILLING.includes(r)) {
    qrNeedPay().forEach((q) => keys.push([`p:${q.id}:${q.ps}`, q.ps === 'claimed' ? `UPI to check · ${money(q.total)}` : `QR order · pay at counter`, `${q.lbl} · code ${q.code} · ${money(q.total)}`]));
    qrOpenPays().forEach((y) => keys.push([`y:${y.id}`, `Phone payment to check · ${money(y.amt)}`, y.lbl]));
  }
  if (qrCanAccept()) qrNeedAccept().filter(qrForMe).forEach((q) => keys.push([`a:${q.id}`, `${q.lbl} wants to order`, `${(q.items || []).length} items — go to the table, ask for the code`]));
  qrOpenCalls().filter((c) => ['owner', 'manager', 'captain', 'waiter'].includes(r) || (r === 'cashier' && c.type === 'bill'))
    .forEach((c) => keys.push([`c:${c.id}`, `${c.lbl}: ${QR_CALLS[c.type] || c.type}`, 'From the guest\'s phone']));
  // guests who joined the waitlist at the door
  if (QR_FLOOR.includes(r)) qrDoorWaiting().forEach((w) => keys.push([`w:${w.id}`, `${w.name} (${pl(w.guests, 'guest')}) joined the waitlist`, 'At the entrance — seat them when a table is free']));
  // table orders from guests' phones that went straight to the kitchen
  if (['owner', 'manager', 'captain', 'waiter'].includes(r)) qrNewTableOrders().forEach((q) => keys.push([`r:${q.id}`, `📱 ${q.lbl} ordered from their phone`, (q.items || []).map((i) => `${i.q}× ${i.n}`).join(', ')]));
  const prev = App.qrSeen; App.qrSeen = new Set(keys.map((k) => k[0]));
  if (!prev) return;
  const fresh = keys.filter(([k]) => !prev.has(k));
  if (fresh.length) phoneAlert(fresh[0][1], fresh.length > 1 ? `${fresh[0][2]} (+${fresh.length - 1} more)` : fresh[0][2], 'qr-' + fresh[0][0]);
}
// bell (notifications)
if (typeof notifications === 'function') {
  const baseNotes = notifications;
  // eslint-disable-next-line no-global-assign
  notifications = function () {
    const out = baseNotes();
    if (!Session.user()) return out;
    const extra = [];
    const r = qrRole();
    if (QR_BILLING.includes(r)) qrNeedPay().forEach((q) => extra.push({ id: `qr:p:${q.id}:${q.ps}`, type: 'bill', ic: 'phone', at: q.at, link: '#/qr', title: q.ps === 'claimed' ? `UPI to check · ${money(q.total)} · ${q.lbl}` : `QR order waiting for payment · ${q.lbl}`, body: `Code ${q.code} · ${(q.items || []).map((i) => `${i.q}× ${i.n}`).join(', ')}` }));
    if (qrCanAccept()) qrNeedAccept().forEach((q) => extra.push({ id: `qr:a:${q.id}`, type: 'kitchen', ic: 'phone', at: q.at, link: '#/qr', title: `${q.lbl} wants to order`, body: 'Go to the table and ask for the 4-digit code on their phone.' }));
    if (QR_FLOOR.includes(r)) qrDoorWaiting().forEach((w) => extra.push({ id: `qr:w:${w.id}`, type: 'res', ic: 'users', at: w.at, link: '#/qr', title: `${w.name} (${pl(w.guests, 'guest')}) joined the waitlist`, body: `At the entrance${w.phone ? ` · ${w.phone}` : ''} — seat them when a table is free` }));
    if (['owner', 'manager', 'captain', 'waiter'].includes(r)) qrNewTableOrders().forEach((q) => extra.push({ id: `qr:r:${q.id}`, type: 'kitchen', ic: 'phone', at: q.upd || q.at, link: '#/qr', title: `📱 ${q.lbl} ordered from their phone`, body: (q.items || []).map((i) => `${i.q}× ${i.n}`).join(', ') }));
    if (QR_FLOOR.includes(r)) qrOpenCalls().forEach((c) => extra.push({ id: `qr:c:${c.id}`, type: 'bill', ic: 'phone', at: c.at, link: '#/qr', title: `${c.lbl}: ${QR_CALLS[c.type] || c.type}`, body: 'From the guest\'s phone' }));
    if (r === 'owner') (S.qrOrders || []).filter((q) => q.fb && q.fb.s <= 2 && Date.now() - q.at < 3 * 864e5).forEach((q) => extra.push({ id: `qr:f:${q.id}`, type: 'alert', ic: 'star', at: q.upd || q.at, link: '#/qr?tab=report', title: `${q.fb.s}★ from a QR customer · ${q.lbl}`, body: q.fb.t || 'No comment' }));
    const read = readSet();
    return [...out, ...extra.map((n) => ({ ...n, unread: !read.has(n.id) }))].sort((a, b) => b.at - a.at);
  };
}

/* ---------------- screens ---------------- */
VIEWS.qr = { label: 'QR orders', icon: 'phone' };
['owner', 'manager', 'cashier', 'captain', 'waiter'].forEach((r) => {
  if (!ROLES[r].views.includes('qr')) ROLES[r].views.splice(Math.max(1, ROLES[r].views.indexOf('me') >= 0 ? ROLES[r].views.indexOf('me') : ROLES[r].views.length), 0, 'qr');
});
if (typeof viewsFor === 'function') {
  const baseViews = viewsFor;
  // eslint-disable-next-line no-global-assign
  viewsFor = function (role) {
    const v = baseViews(role);
    // staff other than the owner / manager see "QR orders" only once QR ordering is switched on
    if (!['owner', 'manager'].includes(role) && !qrCfg().on) return v.filter((x) => x !== 'qr');
    return v;
  };
}
if (typeof badgeFor === 'function') {
  const baseBadge = badgeFor;
  // eslint-disable-next-line no-global-assign
  badgeFor = function (v) { if (v !== 'qr') return baseBadge(v); const n = qrTodoCount(); return n ? `<i class="nbadge">${n}</i>` : ''; };
}

Views.qr = () => {
  const tabs = { live: 'Live', ...(qrCanSetup() ? { setup: 'Setup', report: 'Report' } : {}) };
  const tab = tabs[App.params.tab] ? App.params.tab : (qrCanSetup() && !qrCfg().on ? 'setup' : 'live');
  App.ui.qrTab = tab;
  const body = tab === 'setup' ? qrSetupView() : tab === 'report' ? qrReportView() : qrLiveView();
  return `${pageHead('QR orders', S.settings.name, qrStatusPill())}
    <div class="tabs">${Object.entries(tabs).map(([k, v]) => `<button class="tab ${k === tab ? 'on' : ''}" data-act="qrTab" data-tab="${k}">${v}</button>`).join('')}</div>
    <div class="stack">${body}</div>`;
};
function qrStatusPill() {
  const c = qrCfg();
  const [cls, txt] = !c.on ? ['', 'Off'] : c.paused ? ['warn', 'Paused'] : qrIsOpen() ? ['ok', 'Open now'] : ['warn', 'Closed for today'];
  return `<span class="badge ${cls}">${icon('phone')} ${txt}</span>`;
}
function qrLiveView() {
  const c = qrCfg(), r = qrRole();
  if (!c.on) return `<section class="card">${empty(qrCanSetup() ? 'QR ordering is off. Set it up in the Setup tab.' : 'QR ordering is off.', qrCanSetup() ? btn('Set up QR ordering', 'qrTab', { cls: 'primary', ic: 'phone', data: 'data-tab="setup"' }) : '')}</section>`;
  const parts = [];
  if (qrCanSetup() && !(c.upiOn && payCfg().ok)) parts.push(`<div class="banner warn">${icon('card')}<span><b>Guests can't pay on their phone yet.</b> ${qrRole() === 'owner' ? 'Add the café\'s UPI ID, do the ₹1 test and switch on "Pay on the phone by UPI".' : 'Ask the owner to add the café\'s UPI ID.'}</span>${btn('Set up', 'qrTab', { cls: 'primary sm', data: 'data-tab="setup"' })}</div>`);
  // today: open / close, staff code
  parts.push(`<section class="card qr-day">
    <div class="line-row"><span><b>${qrIsOpen() ? 'Open for orders' : 'Closed for today'}</b><small class="muted">${c.paused ? ' · paused by the owner' : qrIsOpen() ? ` · since ${fmtTime(qrDay().openMs)}` : ' · opens when the cash drawer is opened, or tap Open'}</small></span>
      ${qrCanBill() ? (qrIsOpen() ? btn('Close for today', 'qrDayClose', { cls: 'ghost sm' }) : btn('Open now', 'qrDayOpen', { cls: 'primary sm', ic: 'check' })) : ''}</div>
    ${c.codeOn && S.qrCode ? `<div class="line-row"><span>Today's staff code <small class="muted">· tell it to guests whose phone can't share location</small></span><b class="emp-id lg">${esc(S.qrCode.code)}</b></div>` : ''}
    ${qrCanSetup() ? `<div class="btn-row tight">${btn(c.paused ? 'Resume QR orders' : 'Pause QR orders', 'qrPause', { cls: c.paused ? 'primary sm' : 'ghost sm' })}</div>` : ''}</section>`);
  // tables wanting to order (pay at end) — check the table
  if (['owner', 'manager', 'captain', 'waiter', 'cashier'].includes(r)) {
    const acc = qrNeedAccept();
    if (acc.length || qrCanAccept()) parts.push(`<section class="card">${eyebrow(`Tables want to order${acc.length ? ` · ${acc.length}` : ''}`)}
      ${acc.length ? acc.sort((a, b) => a.at - b.at).map((q) => qrAcceptCard(q)).join('') : '<p class="muted sm">Nothing waiting. When guests order from a pay-at-end table, go to the table, ask for the 4-digit code on their phone and accept it here.</p>'}</section>`);
  }
  // waiting for payment / UPI to check (pay first)
  if (qrCanBill()) {
    const pay = qrNeedPay().sort((a, b) => (a.ps === 'claimed' ? -1 : 0) - (b.ps === 'claimed' ? -1 : 0) || a.at - b.at);
    parts.push(`<section class="card">${eyebrow(`Waiting for payment${pay.length ? ` · ${pay.length}` : ''}`)}
      <form class="qr-find" data-form="qrFind" autocomplete="off"><input name="code" inputmode="numeric" maxlength="4" placeholder="Type the 4-digit code on the guest's phone" aria-label="Pickup code"><button class="btn ghost sm" type="submit">${icon('search')}<span>Find</span></button></form>
      ${pay.map((q) => qrPayCard(q)).join('') || '<p class="muted sm">No QR orders waiting. Orders appear here when a guest chooses "Pay at counter" or says they paid by UPI. Nothing goes to the kitchen until you confirm.</p>'}</section>`);
    const ys = qrOpenPays();
    if (ys.length) parts.push(`<section class="card">${eyebrow(`Phone payments at tables · ${ys.length}`)}${ys.map((y) => `<div class="qr-card">
      <div class="line-row"><span><b>${esc(y.lbl)}</b> · ${money(y.amt)} ${y.share ? '<small class="muted">(their share)</small>' : '<small class="muted">(whole bill)</small>'}<small class="muted"> · ${qrAge(y.at)}${y.utr ? ` · UTR ${esc(y.utr)}` : ''}</small></span></div>
      <p class="muted sm">Check the money in your UPI app / soundbox first.</p>
      <div class="btn-row tight">${btn('Received', 'qrPayOk', { cls: 'primary sm', ic: 'check', data: `data-id="${y.id}"` })}${btn('Not received', 'qrPayNo', { cls: 'ghost sm', ic: 'x', data: `data-id="${y.id}"` })}</div></div>`).join('')}</section>`);
  }
  // calls from tables
  const calls = qrOpenCalls().filter((x) => r !== 'cashier' || x.type === 'bill');
  if (calls.length || ['captain', 'waiter'].includes(r)) parts.push(`<section class="card">${eyebrow(`Calls from tables${calls.length ? ` · ${calls.length}` : ''}`)}
    ${calls.sort((a, b) => a.at - b.at).map((x) => `<div class="line-row"><span><b>${esc(x.lbl)}</b> · ${esc(QR_CALLS[x.type] || x.type)}<small class="muted"> · ${qrAge(x.at)}</small></span>${btn('Done', 'qrCallDone', { cls: 'primary sm', ic: 'check', data: `data-id="${x.id}"` })}</div>`).join('') || '<p class="muted sm">No calls right now.</p>'}</section>`);
  // door waitlist
  const door = (S.waitlist || []).filter((w) => w.qid && w.status === 'waiting' && w.date === dayKey());
  if (door.length) parts.push(`<section class="card">${eyebrow(`Joined the waitlist by QR · ${door.length}`)}${door.map((w) => `<div class="line-row"><span><b>${esc(w.name)}</b> · ${pl(w.guests, 'guest')}<small class="muted"> · ${qrAge(w.at)}${w.called ? ' · told their table is ready' : ''}</small></span><span class="btn-row tight">${w.called ? '' : btn('Table ready', 'qrWaitCall', { cls: 'ghost sm', data: `data-id="${w.id}"` })}${btn('Seat', 'wlSeatOpen', { cls: 'primary sm', data: `data-id="${w.id}"` })}</span></div>`).join('')}</section>`);
  // every self-order from guests' phones today, table by table
  const mine = (S.qrOrders || []).filter((q) => qrToday(q) && !['cancelled'].includes(q.os)).sort((a, b) => b.at - a.at);
  const byPlace = {};
  mine.forEach((q) => { (byPlace[q.lbl] = byPlace[q.lbl] || []).push(q); });
  const word = (q) => (q.os === 'released' ? qrKitchenWord(q.kst) : q.os === 'await' ? 'sending to the kitchen…' : q.os === 'placed' ? (q.ps === 'claimed' ? 'UPI to check' : 'waiting for payment') : q.os === 'expired' ? 'expired (not paid)' : q.os === 'rejected' ? 'turned away' : q.os);
  parts.push(`<section class="card">${eyebrow(`Self-orders from guests' phones today · ${mine.length}`)}
    ${Object.entries(byPlace).map(([lbl, qs]) => { const t = qrTableOf(qrPlaceByPid(qs[0].p)); const o = t ? orderAt(t) : null; return `<div class="qr-card">
      <div class="line-row"><span><b>${esc(lbl)}</b><small class="muted"> · ${pl(qs.length, 'order')} from phones${o ? ` · running bill ${money(orderTotals(o).total)}${qrPhonePaid(o) ? ` · ${money(qrPhonePaid(o))} paid on phones` : ''}` : ''}</small></span>${o && can('billing') ? btn('Bill', 'toBill', { cls: 'ghost sm', data: `data-id="${o.id}"` }) : ''}</div>
      ${qs.map((q) => `<div class="line-row sm"><span>📱 ${fmtTime(q.at)}${q.tok ? ` · <b>Token ${esc(q.tok)}</b>` : ''}${q.name ? ` · ${esc(q.name)}` : ''}${q.adult ? ' · 🔞 18+' : ''} · ${(q.items || []).map((i) => `${i.q}× ${esc(i.n)}`).join(', ')}</span><small class="muted">${esc(word(q))}</small></div>`).join('')}</div>`; }).join('') || '<p class="muted sm">No self-orders yet today. They appear here as soon as a guest orders from a table / counter QR.</p>'}</section>`);
  return parts.join('');
}
const qrKitchenWord = (s) => ({ new: 'waiting in kitchen', cooking: 'cooking', ready: 'ready', served: 'served / collected', none: 'no kitchen' }[s] || '—');
function qrItemsHtml(q) {
  const lines = qrLines(q);
  return `<div class="qr-items">${lines.map((l) => `<div class="line-row sm"><span>${l.qty} × ${esc(l.name)}${l.note ? ` <em class="muted">(${esc(l.note)})</em>` : ''}${l.off ? ' <b class="neg">finished</b>' : ''}</span><span>${money(l.qty * l.price)}</span></div>`).join('')}</div>`;
}
function qrAcceptCard(q) {
  const late = Date.now() - q.at > 5 * 60000;
  return `<div class="qr-card ${late ? 'late' : ''}">
    <div class="line-row"><span><b>${esc(q.lbl)}</b>${q.name ? ` · ${esc(q.name)}` : ''}${q.adult ? ' <em class="qr-tag">🔞 18+</em>' : ''}<small class="muted"> · ${qrAge(q.at)}${late ? ' · waiting long!' : ''}</small></span></div>
    ${qrItemsHtml(q)}
    ${qrCanAccept() ? `<form class="qr-acc" data-form="qrAccept" autocomplete="off"><input type="hidden" name="id" value="${q.id}">
      <input name="code" inputmode="numeric" maxlength="4" required placeholder="Code on their phone" aria-label="Code shown on the guest's phone">
      <button class="btn primary sm" type="submit">${icon('check')}<span>Accept</span></button>
      <button type="button" class="btn ghost sm" data-act="qrRejectOpen" data-id="${q.id}">${icon('x')}<span>Turn away</span></button></form>` : '<p class="muted sm">A waiter or captain will check the table.</p>'}
  </div>`;
}
function qrPayCard(q) {
  const t = qrTotals(q);
  const diff = Math.abs(roundShown(t.total) - roundShown(q.total)) > 0.5;
  const claimed = q.ps === 'claimed';
  return `<div class="qr-card ${claimed ? 'claim' : ''}" id="qr-${q.id}">
    <div class="line-row"><span><b class="qr-code">${esc(q.code)}</b> ${esc(q.lbl)}${q.name ? ` · ${esc(q.name)}` : ''}${q.adult ? ' · <em class="qr-tag">🔞 18+ confirmed</em>' : ''}${q.parcel ? ' · Parcel' : ''}${q.pick ? ` · pickup ${esc(fmtTime(q.pick))}` : ''}<small class="muted"> · ${qrAge(q.at)}</small></span><b>${money(roundShown(t.total))}</b></div>
    ${qrItemsHtml(q)}
    ${diff ? `<p class="neg sm">${icon('alert')} The guest's phone showed ${money(q.total)} — prices changed. Take ${money(roundShown(t.total))}.</p>` : ''}
    ${claimed ? `<p class="sm"><b>Guest says they paid ${money(q.total)} by UPI</b>${q.utr ? ` · UTR ${esc(q.utr)}` : ''}. Check your UPI app / soundbox — a screenshot is not proof.</p>
      <div class="btn-row tight">${btn('Received', 'qrPaid', { cls: 'primary sm', ic: 'check', data: `data-id="${q.id}" data-m="upi"` })}${btn('Not received', 'qrNotReceived', { cls: 'ghost sm', ic: 'x', data: `data-id="${q.id}"` })}</div>`
    : `<div class="btn-row tight">${btn('Paid · Cash', 'qrPaid', { cls: 'primary sm', ic: 'cash', data: `data-id="${q.id}" data-m="cash"` })}${btn(`Paid · ${walletLabel()}`, 'qrPaid', { cls: 'ghost sm', ic: 'card', data: `data-id="${q.id}" data-m="upi"` })}${btn('Card', 'qrPaid', { cls: 'ghost sm', data: `data-id="${q.id}" data-m="card"` })}${payCfg().vpa ? btn(`Show UPI QR`, 'qrShowUpi', { cls: 'ghost sm', ic: 'phone', data: `data-id="${q.id}"` }) : ''}${btn('Cancel', 'qrCancelOpen', { cls: 'link-btn danger-link', data: `data-id="${q.id}"` })}</div>`}
  </div>`;
}

/* ---------------- setup (owner & manager) ---------------- */
function qrSetupView() {
  const c = qrCfg(), pc = payCfg(), places = S.qrPlaces || [];
  const owner = qrRole() === 'owner';
  const cats = [...new Set(S.menu.map((m) => m.cat))];
  const tbls = tableNames();
  const missingTables = tbls.filter((t) => !places.some((p) => p.type === 'table' && p.table === t));
  const local = qrLocal();
  return `
  ${local ? `<div class="banner info">${icon('phone')}<span>${Cloud?.demo ? 'Guest demo: try the whole flow with the built-in customer phone ("Try as customer").' : 'This is the on-device version. Customers can scan QR codes only with the online version — use "Try as customer" to see how it works.'}</span></div>` : ''}
  <section class="card">${eyebrow('1 · Switch on')}
    <label class="check big"><input type="checkbox" data-change="qrOn" ${c.on ? 'checked' : ''}><span><b>Customers can order from their phone</b><small class="muted">Each table / counter gets its own QR. Nothing reaches the kitchen until payment is confirmed (pay first) or a staff member checks the table (pay at end).</small></span></label>
    ${c.on ? `<p class="sm">${qrIsOpen() ? `${icon('check')} Open for today.` : `${icon('clock')} Closed for today — it opens when the cash drawer is opened (or tap Open on the Live tab), and closes at day closing.`}</p>` : ''}
  </section>

  <section class="card">${eyebrow('2 · Places & QR codes')}
    <p class="muted sm">Each printed QR belongs to one place. Old printed codes stop working the moment you make a new code for that place.</p>
    <div class="qr-places">${places.map((p) => `<div class="line-row qr-place ${p.on ? '' : 'off'}"><span><b>${esc(p.label)}</b><small class="muted"> · ${p.type === 'table' || p.type === 'counter' ? '' : `${esc(QR_TYPES[p.type] || p.type)} · `}${esc(QR_MODES[p.mode]?.label || p.mode)}${p.type === 'room' ? ` · ${S.qrVisit?.[p.pid]?.occ ? 'checked in' : 'empty'}` : ''}${p.on ? '' : ' · switched off'}</small></span>
      <span class="btn-row tight">${p.type === 'room' ? btn(S.qrVisit?.[p.pid]?.occ ? 'Check out' : 'Check in', 'qrRoomToggle', { cls: 'ghost sm', data: `data-id="${p.id}"` }) : ''}${btn('Edit', 'qrPlaceEdit', { cls: 'ghost sm', ic: 'edit', data: `data-id="${p.id}"` })}</span></div>`).join('') || '<p class="muted">No places yet.</p>'}</div>
    <div class="btn-row">${missingTables.length ? btn(`Add ${pl(missingTables.length, 'table')}`, 'qrAddTables', { cls: 'primary sm', ic: 'plus' }) : ''}${btn('Add counter', 'qrAddPlace', { cls: 'ghost sm', ic: 'plus', data: 'data-type="counter"' })}${btn('Add parcel point', 'qrAddPlace', { cls: 'ghost sm', ic: 'plus', data: 'data-type="take"' })}${btn('Add room', 'qrAddPlace', { cls: 'ghost sm', ic: 'plus', data: 'data-type="room"' })}${btn('Add door waitlist', 'qrAddPlace', { cls: 'ghost sm', ic: 'plus', data: 'data-type="door"' })}</div>
    ${places.length ? `<div class="btn-row">${btn('Print QR codes', 'qrPrintOpen', { cls: 'primary', ic: 'printer' })}${btn('Try as customer', 'qrTryOpen', { cls: 'ghost', ic: 'phone' })}${btn('New codes for all', 'qrRegenAll', { cls: 'ghost sm' })}</div>` : ''}
  </section>

  <section class="card">${eyebrow('3 · Payments')}
    <div class="line-row"><span><b>Pay at the counter</b> (cash / UPI)<small class="muted"> · always on</small></span>${icon('check')}</div>
    <div class="qr-upi">${pc.vpa ? `<div class="line-row"><span>Café's UPI ID<small class="muted"> · used everywhere: phone payments and the cashier's "UPI QR"</small></span><b>${esc(owner ? pc.vpa : qrMaskVpa(pc.vpa))}</b></div>
      <div class="line-row"><span>Customers' UPI app shows</span><b>${esc(pc.bank || '— not checked yet')}</b></div>
      <div class="line-row"><span>Status</span><b class="${pc.ok ? 'pos' : 'neg'}">${pc.ok ? `Checked with ₹1${pc.at ? ` · ${esc(fmtDate(pc.at))}` : ''}` : 'Not checked — do the ₹1 test'}</b></div>
      ${pc.acct === 'p2pm' ? `<p class="muted sm">${icon('alert')} Personal account: UPI limits for small shops apply (about ₹1 lakh a month). ${qrUpiMonth() > 80000 ? `<b class="neg">This month ${money(qrUpiMonth())} — switch to a business UPI.</b>` : `This month ${money(qrUpiMonth())}.`}</p>` : ''}`
      : `<p class="muted sm">No UPI ID yet.</p>`}
      ${owner ? `<div class="btn-row">${btn(pc.vpa ? 'Change UPI ID' : 'Add UPI ID', 'qrUpiOpen', { cls: pc.vpa ? 'ghost sm' : 'primary sm', ic: 'key' })}${pc.vpa && !pc.ok ? btn('₹1 test', 'qrUpiTest', { cls: 'primary sm' }) : ''}</div>` : `<p class="muted sm">${icon('lock')} Only the owner can add or change the UPI ID.</p>`}
    </div>
    <label class="check"><input type="checkbox" data-change="qrCfgBool" data-k="upiOn" ${c.upiOn && pc.ok ? 'checked' : ''} ${pc.ok ? '' : 'disabled'}><span><b>Pay on the phone by UPI</b><small class="muted">${pc.ok ? 'The guest gets a UPI link / QR for the exact amount to the café\'s account. The cashier still checks the money arrived before the kitchen gets it.' : 'Needs the café\'s UPI ID with the ₹1 test done.'}</small></span></label>
  </section>

  <section class="card">${eyebrow('4 · Only inside the café')}
    <p class="muted sm">The phone must be near the café (GPS), or the guest types today's 4-digit staff code. Coordinates are only used for the check.</p>
    <div class="line-row"><span>Café location</span><b>${c.geo ? `${c.geo.lat.toFixed(5)}, ${c.geo.lng.toFixed(5)}` : '<span class="neg">Not set</span>'}</b></div>
    <form class="form" data-form="qrGeo" autocomplete="off">
      <div class="row-3"><label class="field"><span>Radius (metres)</span><input name="r" type="number" min="30" max="500" value="${esc(c.geo?.r || 100)}"></label>
      <label class="field"><span>Latitude <em>(or use the button)</em></span><input name="lat" inputmode="decimal" value="${esc(c.geo?.lat ?? '')}"></label>
      <label class="field"><span>Longitude</span><input name="lng" inputmode="decimal" value="${esc(c.geo?.lng ?? '')}"></label></div>
      <div class="btn-row">${btn('Use this phone\'s location', 'qrGeoHere', { cls: 'primary sm', ic: 'phone' })}<button class="btn ghost sm" type="submit">Save</button></div>
      <p class="muted sm" id="qr-geo-msg">Stand inside the café when you tap it.</p></form>
    <label class="check"><input type="checkbox" data-change="qrCfgBool" data-k="locOn" ${c.locOn && c.geo ? 'checked' : ''} ${c.geo ? '' : 'disabled'}><span><b>Orders only from inside the café</b><small class="muted">${c.geo ? 'Guests\' phones must be near the café (GPS). Off = anyone with the QR link can order (payment / staff still protect the kitchen).' : 'Save the café location first. Until then guests order without any location check.'}</small></span></label>
    <label class="check"><input type="checkbox" data-change="qrCfgBool" data-k="codeOn" ${c.codeOn ? 'checked' : ''}><span>Also allow today's staff code for phones without GPS <small class="muted">(off = guests never see a code screen)</small></span></label>
  </section>

  <section class="card">${eyebrow('5 · Rules')}
    <form class="form" data-form="qrRules">
      <label class="field"><span>Pay-at-end tables: does a waiter need to check the order?</span><select name="check">${[['none', 'No — orders go straight to the kitchen'], ['first', 'Yes — the first order of each visit (code on the guest\'s phone)'], ['every', 'Yes — every order (bars, very busy places)']].map(([k, v]) => `<option value="${k}" ${c.check === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <label class="check"><input type="checkbox" name="cashierAccept" ${c.cashierAccept ? 'checked' : ''}><span>Cashier may also check tables</span></label>
      <div class="row-3">
        <label class="field"><span>Alcohol: guest must be at least (years)</span><input name="minAge" type="number" min="18" max="25" value="${esc(c.minAge || 18)}"></label>
        <label class="field"><span>Unpaid orders disappear after (min)</span><input name="holdMin" type="number" min="5" max="60" value="${esc(c.holdMin)}"></label>
      </div>
      <div class="row-3">
        <label class="field"><span>Largest order (₹)</span><input name="maxValue" type="number" min="100" max="100000" value="${esc(c.maxValue)}"></label>
        <label class="field"><span>Most items in one order</span><input name="maxItems" type="number" min="1" max="30" value="${esc(c.maxItems)}"></label>
        <label class="check"><input type="checkbox" name="pickupOn" ${c.pickupOn ? 'checked' : ''}><span>Parcels: guest may pick a pickup time</span></label>
      </div>
      ${cats.length ? `<div class="field"><span>Not shown to QR customers</span><div class="chip-row">${cats.map((k) => `<label class="chip-check"><input type="checkbox" name="hide" value="${esc(k)}" ${c.hideCats.includes(k) ? 'checked' : ''}><span>${esc(k)}</span></label>`).join('')}</div></div>
      <div class="field"><span>Alcohol — the guest ticks "I am ${esc(c.minAge || 18)}+" before ordering</span><div class="chip-row">${cats.map((k) => `<label class="chip-check"><input type="checkbox" name="age" value="${esc(k)}" ${qrAgeCats().includes(k) ? 'checked' : ''}><span>${esc(k)}</span></label>`).join('')}</div></div>
      <p class="muted sm">Every guest gives their name and mobile number; they go into Guests &amp; loyalty.</p>
      <div class="field"><span>Shown with price, but "Ask your waiter" (not orderable by phone)</span><div class="chip-row">${cats.map((k) => `<label class="chip-check"><input type="checkbox" name="staff" value="${esc(k)}" ${c.staffCats.includes(k) ? 'checked' : ''}><span>${esc(k)}</span></label>`).join('')}</div></div>` : ''}
      <div class="form-actions"><span></span><button class="btn primary" type="submit">Save rules</button></div>
    </form>
  </section>
  <p class="fine">Payment rules (RBI / NPCI): the money always goes straight to the café's own UPI ID — Cafe Journal never holds it. No "UPI fee" is ever added to a bill. A screenshot is never proof of payment. This is not legal advice; check with your CA.</p>`;
}
function qrUpiMonth() {
  const mk = monthKey();
  return round2(sum(paidInMonth(mk), (o) => sum(payParts(o).filter(([m]) => m === 'upi'), ([, a]) => a)));
}
function qrPlaceSheet(p) {
  setTimeout(async () => { const box = $('#qr-place-img'); if (box) try { box.innerHTML = await upiQrSvg(qrLink(p), 240); } catch (e) { /* ignore */ } }, 30);
  const modes = p.type === 'door' ? ['wait'] : p.type === 'room' ? ['room', 'view'] : p.type === 'take' ? ['take', 'view'] : p.type === 'counter' ? ['cpre', 'take', 'view'] : ['tpost', 'tpre', 'view'];
  return `${sheetHead('QR place', p.label)}
  <form class="form" data-form="qrPlace" autocomplete="off"><input type="hidden" name="id" value="${esc(p.id)}">
    <label class="field"><span>Name on the QR</span><input name="label" maxlength="30" required value="${esc(p.label)}"></label>
    <div class="field"><span>How it works</span><div class="list">${modes.map((m) => `<label class="choice-radio"><input type="radio" name="mode" value="${m}" ${p.mode === m ? 'checked' : ''}><span><b>${esc(QR_MODES[m].label)}</b><small>${esc(QR_MODES[m].hint)}</small></span></label>`).join('')}</div></div>
    ${p.type === 'table' && p.mode === 'tpre' ? '' : ''}
    <label class="check"><input type="checkbox" name="on" ${p.on ? 'checked' : ''}><span>This QR works</span></label>
    <div class="upi-qr big" id="qr-place-img" aria-label="QR code for ${esc(p.label)}"></div>
    <p class="muted sm center">Scan this with another phone to test — it opens the menu for ${esc(p.label)}.</p>
    <p class="muted sm">Link: <code class="qr-link">${esc(qrLink(p))}</code></p>
    <div class="form-actions">${btn('Delete', 'qrPlaceDel', { cls: 'danger-ghost', ic: 'trash', data: `data-id="${esc(p.id)}"` })}<span class="btn-row tight">${btn('New code', 'qrRegen', { cls: 'ghost', data: `data-id="${esc(p.id)}"` })}<button class="btn primary" type="submit">Save</button></span></div>
  </form>`;
}
function qrNewPlace(type, extra = {}) {
  const n = (S.qrPlaces || []).filter((p) => p.type === type).length + 1;
  const label = extra.label || (type === 'counter' ? (n > 1 ? `Counter ${n}` : 'Counter') : type === 'take' ? 'Parcel point' : type === 'room' ? `Room ${100 + n}` : type === 'door' ? 'Entrance' : `Table ${n}`);
  return { id: qrKey(16), pid: qrKey(8), label, type, mode: qrDefaultMode(type), on: true, at: Date.now(), by: Session.user()?.name || '', ...extra };
}

/* ---------------- the ONE UPI ID (owner only, password again, ₹1 test) ---------------- */
function qrUpiSheet() {
  const pc = payCfg();
  return `${sheetHead('Payments', pc.vpa ? 'Change the café\'s UPI ID' : 'Add the café\'s UPI ID')}
  <form class="form" data-form="qrUpi" autocomplete="off">
    <p class="muted sm">Customers pay straight into this account (from their phone, and at the counter with the exact-amount QR). Cafe Journal never receives or holds the money.</p>
    <div class="btn-row"><label class="btn ghost sm">${icon('camera')}<span>Scan your shop's UPI QR sticker</span><input type="file" accept="image/*" capture="environment" data-change="qrUpiPhoto" hidden></label></div>
    <label class="field"><span>UPI ID</span><input name="vpa" required maxlength="80" value="${esc(pc.vpa)}" placeholder="e.g. mycafe@ybl" autocapitalize="off" spellcheck="false"></label>
    <label class="field"><span>Name of the café / payee</span><input name="pn" maxlength="40" value="${esc(pc.pn || S.settings.name)}"></label>
    <div class="field"><span>Account type</span><div class="seg">${[['merchant', 'Business / merchant UPI (recommended)'], ['p2pm', 'Personal account used for the shop']].map(([k, v]) => `<label><input type="radio" name="acct" value="${k}" ${(pc.acct || 'merchant') === k ? 'checked' : ''}><span>${v}</span></label>`).join('')}</div></div>
    <label class="check"><input type="checkbox" name="mine" required><span>I confirm this UPI ID belongs to this business / to me as the owner. Payments go straight to this account.</span></label>
    ${qrLocal() && Cloud?.demo ? '' : `<label class="field"><span>Your password <em>(asked again to keep the UPI ID safe)</em></span><input name="pw" type="password" required autocomplete="current-password"></label>`}
    <p class="neg sm" id="form-err" role="alert"></p>
    <div class="form-actions"><span></span><button class="btn primary" type="submit">Save — then do the ₹1 test</button></div>
  </form>`;
}
/** Read a UPI ID from a scanned sticker: upi://pay?pa=… or a Bharat QR (EMVCo) string */
function qrParseUpi(text) {
  const t = String(text || '').trim();
  if (/^upi:\/\//i.test(t)) {
    try { const u = new URL(t.replace(/^upi:\/\//i, 'https://x/')); return { vpa: (u.searchParams.get('pa') || '').toLowerCase(), pn: u.searchParams.get('pn') || '', mc: u.searchParams.get('mc') || '' }; } catch (e) { return null; }
  }
  if (/^000201/.test(t) && t.length > 20) {
    // EMVCo: check the CRC (tag 63, last 4 hex), then walk the tags
    const body = t.slice(0, -4), crc = t.slice(-4).toUpperCase();
    let c = 0xffff;
    for (let i = 0; i < body.length; i++) { c ^= body.charCodeAt(i) << 8; for (let j = 0; j < 8; j++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff; }
    if (c.toString(16).toUpperCase().padStart(4, '0') !== crc) return { bad: true };
    const tags = {}; let i = 0;
    while (i + 4 <= t.length) { const id = t.slice(i, i + 2), len = Number(t.slice(i + 2, i + 4)); if (!Number.isFinite(len)) break; tags[id] = t.slice(i + 4, i + 4 + len); i += 4 + len; }
    let vpa = '';
    for (const k of Object.keys(tags)) {
      if (+k < 26 || +k > 51) continue;
      const sub = tags[k]; let j = 0;
      while (j + 4 <= sub.length) { const sid = sub.slice(j, j + 2), sl = Number(sub.slice(j + 2, j + 4)); const v = sub.slice(j + 4, j + 4 + sl); if (/@/.test(v) && /^[a-z0-9._-]+@[a-z][a-z0-9.-]+$/i.test(v)) vpa = v.toLowerCase(); j += 4 + sl; if (!sid) break; }
      if (vpa) break;
    }
    return vpa ? { vpa, pn: tags['59'] || '', mc: tags['52'] || '' } : null;
  }
  return null;
}
const QR_VPA_RE = /^[a-z0-9._-]{2,256}@[a-z][a-z0-9.-]{1,63}$/;
function qrUpiTestSheet() {
  const pc = payCfg();
  const link = `upi://pay?pa=${encodeURIComponent(pc.vpa)}&pn=${encodeURIComponent(pc.pn || S.settings.name)}&am=1.00&cu=INR&tn=${encodeURIComponent('Cafe Journal test')}`;
  setTimeout(async () => { const box = $('#qr-test-qr'); if (box) try { box.innerHTML = await upiQrSvg(link, 200); } catch (e) { /* ignore */ } }, 30);
  return `${sheetHead('₹1 test', pc.vpa)}
  <form class="form" data-form="qrUpiTest" autocomplete="off">
    <p>Pay <b>₹1</b> to this QR from any other phone (any UPI app).</p>
    <div class="upi-qr" id="qr-test-qr"></div>
    <label class="field"><span>Name the paying app showed <em>(the bank's name for the account — customers will see this)</em></span><input name="bank" maxlength="60" required value="${esc(pc.bank || '')}" placeholder="e.g. SHARANABASAPPA K"></label>
    <div class="field"><span>Did ₹1 reach the café's account?</span><div class="seg"><label><input type="radio" name="got" value="yes" required><span>Yes</span></label><label><input type="radio" name="got" value="no"><span>No</span></label></div></div>
    <p class="neg sm" id="form-err" role="alert"></p>
    <div class="form-actions"><span></span><button class="btn primary" type="submit">Done</button></div>
  </form>`;
}

/* ---------------- print sheet ---------------- */
async function qrPrint(ids) {
  const places = (S.qrPlaces || []).filter((p) => p.on && (!ids || ids.includes(p.id)));
  if (!places.length) return toast('No QR codes to print.');
  toast('Preparing the QR codes…');
  const tents = [];
  for (const p of places) {
    let svg = '';
    try { svg = await upiQrSvg(qrLink(p), 220); } catch (e) { svg = ''; }
    const what = p.mode === 'wait' ? 'Scan to join the waitlist' : p.mode === 'view' ? 'Scan to see the menu' : 'Scan to order';
    tents.push(`<div class="qr-tent"><h3>${esc(S.settings.name)}</h3><p class="qr-t-place">${esc(p.label)}</p>${svg}<p><b>${esc(what)}</b> · ಆರ್ಡರ್‌ಗಾಗಿ ಸ್ಕ್ಯಾನ್ ಮಾಡಿ</p><p class="qr-t-small">Works only inside ${esc(S.settings.name)} · no app needed · ID ${esc(p.pid)}</p></div>`);
  }
  $('#print').innerHTML = `<div class="qr-sheet">${tents.join('')}</div>`;
  printOn('a4');
}

/* ---------------- report (owner & manager) ---------------- */
function qrReportView() {
  const today = dayKey(), mk = monthKey();
  const qs = (S.qrOrders || []);
  const inDay = (q) => dayKey(q.at) === today;
  const rel = qs.filter((q) => q.os === 'released');
  const dayRel = rel.filter(inDay);
  const qrBills = paidOrders().filter((o) => o.channel === 'qr' || o.items.some((l) => l.qr));
  const dayBills = paidOn(today);
  const qrDay = dayBills.filter((o) => o.channel === 'qr' || o.items.some((l) => l.qr));
  const share = dayBills.length ? Math.round((sum(qrDay, (o) => o.total) / Math.max(1, sum(dayBills, (o) => o.total))) * 100) : 0;
  const avgQr = qrDay.length ? sum(qrDay, (o) => o.total) / qrDay.length : 0;
  const staffDay = dayBills.filter((o) => !qrDay.includes(o));
  const avgStaff = staffDay.length ? sum(staffDay, (o) => o.total) / staffDay.length : 0;
  const phonePaid = rel.filter((q) => q.meth === 'upi' && q.pay === 'upi').length;
  const waits = dayRel.filter((q) => q.upd).map((q) => (q.upd - q.at) / 60000);
  const leak = (k) => qs.filter((q) => q.os === k && monthKey(q.at) === mk).length;
  const notRec = qs.filter((q) => q.ps === 'not_received' && monthKey(q.at) === mk).length;
  const fb = qs.filter((q) => q.fb && monthKey(q.at) === mk);
  const r = (k, v) => `<div class="line-row"><span>${k}</span><b>${v}</b></div>`;
  return `<section class="card">${eyebrow('Today')}
    ${r('QR orders sent to the kitchen', dayRel.length)}${r('Share of today\'s sales', `${share}%`)}${r('Average bill · QR / staff-taken', `${money(avgQr)} / ${money(avgStaff)}`)}
    ${r('Average wait from order to kitchen', waits.length ? `${(sum(waits) / waits.length).toFixed(1)} min` : '—')}${r('Paid on the phone (all days loaded)', rel.length ? `${Math.round((phonePaid / rel.length) * 100)}%` : '—')}</section>
  <section class="card">${eyebrow(`This month · ${monthLabel(mk)}`)}
    ${r('QR bills', `${qrBills.filter((o) => monthKey(o.paidAt) === mk).length} · ${money(sum(qrBills.filter((o) => monthKey(o.paidAt) === mk), (o) => o.total))}`)}
    ${r('Guest rating', fb.length ? `${(sum(fb, (q) => q.fb.s) / fb.length).toFixed(1)}★ (${fb.length})` : '—')}</section>
  <section class="card">${eyebrow('Leakage check (this month)')}
    ${r('"I\'ve paid" — but NOT received', `<span class="${notRec ? 'neg' : ''}">${notRec}</span>`)}${r('Unpaid orders that expired', leak('expired'))}${r('Table orders turned away', leak('rejected'))}${r('Cancelled by the guest', leak('cancelled'))}
    <p class="muted sm">Orders turned away and "not received" payments are worth a look — they can show tables ordering from outside or fake payment screens.</p></section>
  ${fb.filter((q) => q.fb.t).length ? `<section class="card">${eyebrow('What QR customers said')}${fb.filter((q) => q.fb.t).slice(-20).reverse().map((q) => `<div class="line-row"><span>${'★'.repeat(q.fb.s)} <small class="muted">${esc(q.lbl)} · ${esc(fmtDate(q.at))}</small><br>${esc(q.fb.t)}</span></div>`).join('')}</section>` : ''}`;
}

/* ---------------- phone payments at pay-at-end tables (in the bill) ---------------- */
const qrPhonePaid = (o) => round2(sum(o?.phonePaid || [], (x) => x.amt));
if (typeof upiBox === 'function') {
  const baseUpiBox = upiBox;
  // eslint-disable-next-line no-global-assign
  upiBox = function (o) {
    const got = qrPhonePaid(o);
    const note = got ? `<div class="banner ok">${icon('phone')}<span><b>${money(got)} already paid by UPI on the guests' phones</b> (checked). ${got >= orderTotals(o).total - 0.5 ? 'Choose UPI and mark as paid.' : `Collect ${money(roundShown(orderTotals(o).total - got))} more — choose Split with ${money(got)} on UPI.`}</span>${btn('Fill it in', 'qrFillPhonePaid', { cls: 'ghost sm', data: `data-id="${o.id}"` })}</div>` : '';
    return note + baseUpiBox(o);
  };
}

/* ---------------- public documents the customer page reads ---------------- */
async function qrThumb(dataUrl) {
  return new Promise((res) => {
    const img = new Image();
    img.onload = () => { try { const c = document.createElement('canvas'); const s = 96; c.width = s; c.height = s; const x = c.getContext('2d'); const m = Math.min(img.width, img.height); x.drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, s, s); let u = c.toDataURL('image/webp', 0.6); if (!/^data:image\/webp/.test(u)) u = c.toDataURL('image/jpeg', 0.6); res(u); } catch (e) { res(''); } };
    img.onerror = () => res(''); img.src = dataUrl;
  });
}
function qrPopular() {
  const since = Date.now() - 30 * 864e5; const cnt = {};
  S.orders.filter((o) => o.status === 'paid' && o.paidAt > since).forEach((o) => o.items.forEach((l) => { cnt[l.menuId] = (cnt[l.menuId] || 0) + l.qty; }));
  return Object.entries(cnt).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k]) => k);
}
function qrPairs(id) {
  if (typeof suggestFor !== 'function') return [];
  try { return (suggestFor({ items: [{ menuId: id, qty: 1 }] }) || []).slice(0, 2).map((m) => m.id || m).filter(Boolean); } catch (e) { return []; }
}
/** Build the public menu (no cost price, no recipes) */
function qrMenuDoc() {
  const c = qrCfg(); const pop = qrPopular();
  let size = 0;
  const items = S.menu.filter((m) => !c.hideCats.includes(m.cat)).map((m) => {
    const it = { id: m.id, n: m.name, c: m.cat, p: Number(m.price) || 0 };
    if (m.diet) it.d = m.diet; else if (typeof dietOf === 'function') { const d = dietOf(m); if (d) it.d = d; }
    if (c.staffCats.includes(m.cat)) it.s = 1;
    if (qrAgeCats().includes(m.cat)) it.a = 1;
    if (pop.includes(m.id)) it.pop = 1;
    if (m.thumb && size < 650000) { it.t = m.thumb; size += m.thumb.length; }
    const pr = qrPairs(m.id); if (pr.length) it.pair = pr;
    return it;
  });
  const st = S.settings;
  return { v: 1, cur: cur().code, sym: cur().symbol, dec: cur().dec, tax: Number(st.tax) || 0, split: st.taxProfile?.food?.split === 'CGST_SGST', packing: chargeCfg().packing, perItem: chargeCfg().perItem, cats: [...new Set(items.map((i) => i.c))], items };
}
function qrAvailDoc() {
  const today = dayKey();
  const out = S.menu.filter((m) => !isAvail(m)).map((m) => m.id);
  const done = S.kots.filter((k) => dayKey(k.createdAt) === today && (k.status === 'ready' || k.status === 'served') && k.updatedAt > k.createdAt);
  const mins = done.map((k) => (k.readyAt || k.updatedAt) - k.createdAt).filter((x) => x > 0 && x < 90 * 60000).map((x) => x / 60000);
  const eta = mins.length ? Math.round(clamp(sum(mins) / mins.length, 3, 60)) : 0;
  return { day: today, out, eta };
}
/** Before each save: keep the public documents in step (only when QR ordering is on) */
function qrBeforePush() {
  const role = qrRole(); if (!role || !S.settings) return;
  const c = qrCfg();
  if (!c.on) return;
  if (['owner', 'manager'].includes(role)) {
    // what the customer page shows at the top (name, colour, hours)
    const st = S.settings;
    const look = { name: st.name || '', tagline: st.tagline || '', accent: ACCENTS[lookOf(st).accent] || '', open: st.openHour ?? 8, close: st.closeHour ?? 22 };
    if (Object.entries(look).some(([k, v]) => (S.qrCfg || {})[k] !== v)) S.qrCfg = { ...(S.qrCfg || {}), ...look };
  }
  if (['owner', 'manager', 'kitchen'].includes(role)) {
    const m = qrMenuDoc();
    if (canon(m) !== canon(S.pubMenu || null)) S.pubMenu = m;
  }
  if ([...QR_FLOOR, 'kitchen'].includes(role)) {
    const a = qrAvailDoc();
    if (canon(a) !== canon(S.pubAvail || null)) S.pubAvail = a;
  }
  if (QR_FLOOR.includes(role)) {
    // running bills of pay-at-end tables, shown on the guests' phones
    const bills = {};
    (S.qrPlaces || []).filter((p) => qrPostpaid(p.mode) && p.on).forEach((p) => {
      const o = orderAt(qrTableOf(p)); if (!o || !o.items.length) return;
      const t = orderTotals(o);
      bills[p.id] = { lbl: p.label, items: o.items.map((l) => ({ n: l.name, q: l.qty, p: l.price, ...(l.qr ? { qr: 1 } : {}) })), rows: billRows(t).map(([k, v]) => ({ k, v })), total: roundShown(t.total), paid: qrPhonePaid(o), asked: !!o.billReq, ...(p.type === 'room' ? { occ: !!S.qrVisit?.[p.pid]?.occ } : {}) };
    });
    (S.qrPlaces || []).filter((p) => p.type === 'room' && S.qrVisit?.[p.pid]?.occ && !bills[p.id]).forEach((p) => { bills[p.id] = { lbl: p.label, items: [], rows: [], total: 0, paid: 0, occ: true }; });
    if (canon(bills) !== canon(S.qrBill || {})) S.qrBill = bills;
  }
}
// guest demo / offline: keep them fresh too (no database there)
function qrLocalPublish() { if (qrLocal()) qrBeforePush(); }

/* ---------------- built-in customer phone (guest demo / offline) ---------------- */
function qrTrySheet(p) {
  const places = (S.qrPlaces || []).filter((x) => x.on);
  p = p || places[0];
  if (!p) return `${sheetHead('Try as customer', 'No QR places')}<p>Add a place first.</p>`;
  if (qrLocal()) qrLocalPublish();
  const src = qrLocal() ? `../m/#c=local&k=${encodeURIComponent(p.id)}&demo=1` : qrLink(p);
  return `${sheetHead('Try as customer', p.label)}
    <div class="field"><span>Which QR?</span><select data-change="qrTryPick">${places.map((x) => `<option value="${esc(x.id)}" ${x.id === p.id ? 'selected' : ''}>${esc(x.label)} · ${esc(QR_MODES[x.mode]?.label || '')}</option>`).join('')}</select></div>
    ${qrLocal() ? `<div class="qr-phone"><iframe title="Customer phone" src="${esc(src)}" referrerpolicy="no-referrer"></iframe></div>
      <p class="muted sm">This is what the guest sees after scanning. Orders you place here appear on the Live tab, exactly like real ones.</p>`
    : `<p>Open the customer page for this QR on your phone (inside the café — the location check is real):</p><p><a class="btn primary" href="${esc(src)}" target="_blank" rel="noopener">${icon('phone')}<span>Open as customer</span></a></p><p class="muted sm">Orders you place there are real QR orders — cancel them on the Live tab afterwards.</p>`}`;
}
// messages from the built-in customer phone (same website only)
window.addEventListener('message', (e) => {
  if (e.origin !== location.origin || !e.data || e.data.cj !== 'qr' || !e.source) return;
  const reply = (body) => e.source.postMessage({ cj: 'qr-r', rid: e.data.rid, ...body }, location.origin);
  try { reply(qrLocalApi(e.data)); } catch (err) { reply({ error: String(err.message || err) }); }
});
/** A tiny stand-in for the online database, for the guest demo / offline version */
function qrLocalApi(m) {
  qrLocalPublish();
  const [coll, id] = String(m.path || '').split('/');
  if (m.op === 'get') {
    const pub = { 'public/qr': () => ({ ...qrCfg(), name: S.settings.name, tagline: S.settings.tagline || '', accent: ACCENTS[lookOf(S.settings).accent] || '', open: S.settings.openHour ?? 8, close: S.settings.closeHour ?? 22, phoneStd: cur().code === 'INR' }),
      'public/menu': () => S.pubMenu || qrMenuDoc(), 'public/avail': () => S.pubAvail || qrAvailDoc(), 'public/pay': () => (Cloud?.demo && !payCfg().vpa ? { vpa: 'democafe@upi', pn: S.settings.name, bank: 'DEMO CAFE', ok: true } : payCfg()), 'public/day': () => qrDay() };
    if (pub[m.path]) return { doc: pub[m.path]() };
    const lists = { qrPub: S.qrPlaces, qrOrders: S.qrOrders, qrBill: null, qrWait: S.qrWait, qrPays: S.qrPays };
    if (coll === 'qrBill') return { doc: (S.qrBill || {})[id] || null };
    const d = (lists[coll] || []).find((x) => x.id === id);
    return { doc: d ? JSON.parse(JSON.stringify(d)) : null };
  }
  if (m.op === 'commit') {
    const now = Date.now();
    for (const w of m.writes || []) {
      const [c2, id2] = w.path.split('/');
      if (c2 === 'qrRate') continue;
      if (c2 === 'qrContacts') { const q = (S.qrOrders || []).find((x) => x.id === id2); if (q) q._contact = { ...w.data }; continue; }
      const key = { qrOrders: 'qrOrders', qrCalls: 'qrCalls', qrWait: 'qrWait', qrPays: 'qrPays' }[c2];
      if (!key) return { error: 'not allowed' };
      S[key] = S[key] || [];
      const data = { ...w.data }; Object.keys(data).forEach((k) => { if (data[k] === '__now') data[k] = now; });
      if (w.op === 'create') {
        const p = qrPlaceByKey(data.k);
        if (!p || !p.on) return { error: 'This QR no longer works.' };
        if (!qrCfg().on || qrCfg().paused || !qrIsOpen()) return { error: 'closed' };
        if (p.type === 'room' && c2 === 'qrOrders' && !S.qrVisit?.[p.pid]?.occ) return { error: 'room' };
        S[key].push({ ...data, id: id2 });
      } else {
        const d = S[key].find((x) => x.id === id2); if (!d) return { error: 'not found' };
        Object.assign(d, data);
      }
    }
    persist(); setTimeout(() => { qrTick(); liveRender ? (liveRender() || render()) : render(); }, 50);
    return { ok: true };
  }
  return { error: 'unknown' };
}

/* ---------------- actions ---------------- */
Object.assign(Actions, {
  qrTab(el) { App.ui.qrTab = el.dataset.tab; go('qr', el.dataset.tab === 'live' ? {} : { tab: el.dataset.tab }); },
  qrDayOpen() { S.qrDayDoc = { ...qrDay(), openMs: Date.now(), by: Session.user()?.name || '' }; save(); toast('QR ordering is open for today'); },
  qrDayClose() { if (!confirm('Close QR ordering for today? Guests won\'t be able to order from their phones until it opens again.')) return; S.qrDayDoc = { ...qrDay(), closeMs: Date.now(), by: Session.user()?.name || '' }; save(); toast('Closed for today'); },
  qrPause() { if (!qrCanSetup()) return; const c = qrCfg(); S.qrCfg = { ...c, paused: !c.paused }; save(); toast(c.paused ? 'QR orders resumed' : 'QR orders paused — guests see "Ordering is paused, please ask staff"'); },
  async qrPaid(el) {
    const q = (S.qrOrders || []).find((x) => x.id === el.dataset.id); if (!q || q._busy) return;
    if (!qrCanBill()) return toast('Only the cashier, manager or owner can take payment.');
    const m = el.dataset.m;
    q._busy = true; el.disabled = true;
    const ok = await qrRelease(q, { meth: m });
    q._busy = false;
    if (ok) toast(`Paid ✓ Token ${q.tok || ''} — sent to the kitchen`); else toast('Not saved — someone else already handled this order, or the network failed.');
  },
  async qrNotReceived(el) {
    const q = (S.qrOrders || []).find((x) => x.id === el.dataset.id); if (!q) return;
    if (!confirm(`No ${money(q.total)} in the UPI app? The guest will be asked to pay at the counter.`)) return;
    const ok = await qrUpdate('qrOrders', q.id, { ps: 'not_received', upd: Date.now(), by: Session.user()?.id || '', byn: Session.user()?.name || '' });
    if (ok) { audit('qr_not_received', { table: q.lbl, amount: q.total }); save(); toast('Marked "not received" — the guest sees: pay at the counter'); } else toast('Could not save — try again');
  },
  qrCancelOpen(el) {
    const q = (S.qrOrders || []).find((x) => x.id === el.dataset.id); if (!q) return;
    openSheet(`${sheetHead('Cancel QR order', `${q.lbl} · code ${q.code}`)}<form class="form" data-form="qrCancel"><input type="hidden" name="id" value="${q.id}">
      <div class="chip-row">${['Guest left', 'Duplicate', 'Item finished', 'Guest asked'].map((r, i) => `<label class="chip-check"><input type="radio" name="rsn" value="${esc(r)}" ${i ? '' : 'checked'}><span>${esc(r)}</span></label>`).join('')}</div>
      <div class="form-actions"><span></span><button class="btn danger" type="submit">Cancel order</button></div></form>`);
  },
  qrRejectOpen(el) {
    const q = (S.qrOrders || []).find((x) => x.id === el.dataset.id); if (!q) return;
    openSheet(`${sheetHead('Turn away', q.lbl)}<form class="form" data-form="qrReject"><input type="hidden" name="id" value="${q.id}">
      <p class="muted sm">The guest's phone shows: "Your order wasn't confirmed. Please call a waiter."</p>
      <div class="chip-row">${['Table empty', 'Code wrong', 'Duplicate', 'Guest cancelled'].map((r, i) => `<label class="chip-check"><input type="radio" name="rsn" value="${esc(r)}" ${i ? '' : 'checked'}><span>${esc(r)}</span></label>`).join('')}</div>
      <div class="form-actions"><span></span><button class="btn danger" type="submit">Turn away</button></div></form>`);
  },
  async qrCallDone(el) {
    const c = (S.qrCalls || []).find((x) => x.id === el.dataset.id); if (!c) return;
    const ok = await qrUpdate('qrCalls', c.id, { st: 'done', by: Session.user()?.name || '', doneAt: Date.now() });
    if (ok) render(); else toast('Could not save — try again');
  },
  async qrPayOk(el) {
    const y = (S.qrPays || []).find((x) => x.id === el.dataset.id); if (!y || y._busy) return;
    const p = qrPlaceByPid(y.p); const o = orderAt(qrTableOf(p) || y.lbl);
    if (!o) return toast('No open bill at this table — check the bill first.');
    y._busy = true;
    o.phonePaid = [...(o.phonePaid || []), { amt: Number(y.amt) || 0, utr: y.utr || '', at: Date.now(), by: Session.user()?.name || '', yid: y.id }];
    let ok;
    if (qrLocal()) { Object.assign(y, { st: 'ok', oid: o.id }); save(); ok = true; }
    else { ok = await Cloud.pushWith([['update', qrRef('qrPays', y.id), { st: 'ok', by: Session.user()?.name || '', upd: Date.now(), oid: o.id }]]); if (ok) Object.assign(y, { st: 'ok', oid: o.id }); else o.phonePaid = (o.phonePaid || []).filter((x) => x.yid !== y.id); }
    y._busy = false; render();
    toast(ok ? `${money(y.amt)} noted on ${orderLabel(o)}'s bill` : 'Not saved — someone else already handled it.');
  },
  async qrPayNo(el) {
    const y = (S.qrPays || []).find((x) => x.id === el.dataset.id); if (!y) return;
    if (!confirm(`No ${money(y.amt)} in the UPI app?`)) return;
    const ok = await qrUpdate('qrPays', y.id, { st: 'no', by: Session.user()?.name || '', upd: Date.now() });
    if (ok) { audit('qr_not_received', { table: y.lbl, amount: y.amt }); save(); } else toast('Could not save — try again');
  },
  qrWaitCall(el) { const w = byId(S.waitlist || [], el.dataset.id); if (!w) return; w.called = Date.now(); save(); toast(`${w.name}'s phone now shows "Your table is ready"`); },
  async qrShowUpi(el) {
    const q = (S.qrOrders || []).find((x) => x.id === el.dataset.id); if (!q) return;
    const amt = roundShown(qrTotals(q).total); const pc = payCfg();
    const link = `upi://pay?pa=${encodeURIComponent(pc.vpa)}&pn=${encodeURIComponent(pc.pn || S.settings.name)}&am=${amt.toFixed(2)}&cu=INR&tn=${encodeURIComponent(`${S.settings.name} ${q.code}`.slice(0, 50))}`;
    openSheet(`${sheetHead('Scan to pay', `${money(amt)} · ${q.lbl}`)}<div class="upi-qr big" id="qr-big"></div><p class="center">Pay <b>${money(amt)}</b> to <b>${esc(pc.bank || pc.pn || S.settings.name)}</b></p><p class="muted sm center">Check the money in your UPI app / soundbox, then tap "Paid · UPI".</p>`);
    try { $('#qr-big').innerHTML = await upiQrSvg(link, 260); } catch (e) { /* ignore */ }
  },
  qrFillPhonePaid(el) {
    const o = byId(S.orders, el.dataset.id); const f = $('form[data-form=pay]'); if (!o || !f) return;
    const got = qrPhonePaid(o), total = orderTotals(o, Number(f.discount?.value) || 0).total;
    const pick = (m) => { const r = f.querySelector(`input[name=method][value=${m}]`); if (r) { r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); } };
    if (got >= total - 0.5) pick('upi'); else { pick('split'); setTimeout(() => { const u = f.querySelector('input[name=s_upi]'), c = f.querySelector('input[name=s_cash]'); if (u) u.value = got; if (c) c.value = round2(roundShown(total) - got); }, 30); }
    const ref = f.querySelector('input[name=upiRef]'); const utr = (o.phonePaid || []).map((x) => x.utr).find(Boolean); if (ref && utr && !ref.value) ref.value = String(utr).slice(-4);
  },
  // setup
  qrAddTables() {
    const have = new Set((S.qrPlaces || []).filter((p) => p.type === 'table').map((p) => p.table));
    const add = tableNames().filter((t) => !have.has(t)).map((t) => qrNewPlace('table', { label: tableTitle(t), table: t }));
    S.qrPlaces = [...(S.qrPlaces || []), ...add]; save(); toast(`${pl(add.length, 'table')} added`);
  },
  qrAddPlace(el) {
    const type = el.dataset.type; const p = qrNewPlace(type);
    S.qrPlaces = [...(S.qrPlaces || []), p]; save(); openSheet(qrPlaceSheet(p));
  },
  qrPlaceEdit(el) { const p = qrPlaceByKey(el.dataset.id); if (p) openSheet(qrPlaceSheet(p)); },
  qrPlaceDel(el) {
    const p = qrPlaceByKey(el.dataset.id); if (!p || !confirm(`Delete ${p.label}? Its printed QR stops working.`)) return;
    S.qrPlaces = S.qrPlaces.filter((x) => x !== p); closeSheet(); save();
  },
  qrRegen(el) {
    const p = qrPlaceByKey(el.dataset.id); if (!p || !confirm(`Make a new code for ${p.label}? The QR printed now stops working — print the new one.`)) return;
    const np = { ...p, id: qrKey(16), at: Date.now(), regen: Date.now() };
    S.qrPlaces = S.qrPlaces.map((x) => (x === p ? np : x)); logChange?.('QR ordering', `New code for ${p.label}`, '', ''); closeSheet(); save(); openSheet(qrPlaceSheet(np)); toast('New code made — print it');
  },
  qrRegenAll() {
    if (!confirm('Make new codes for ALL places? Every QR printed now stops working at once (use this if codes were copied or misused).')) return;
    S.qrPlaces = (S.qrPlaces || []).map((p) => ({ ...p, id: qrKey(16), at: Date.now(), regen: Date.now() })); save(); toast('New codes made — print them all again');
  },
  qrRoomToggle(el) {
    const p = qrPlaceByKey(el.dataset.id); if (!p) return;
    S.qrVisit = S.qrVisit || {}; const v = S.qrVisit[p.pid] || {};
    if (v.occ) { const nv = { ...v }; delete nv.occ; if (Object.keys(nv).length) S.qrVisit[p.pid] = nv; else delete S.qrVisit[p.pid]; } else S.qrVisit[p.pid] = { ...v, occ: true, inAt: Date.now() };
    save();
  },
  qrPrintOpen() {
    const places = (S.qrPlaces || []).filter((p) => p.on);
    openSheet(`${sheetHead('Print', 'QR codes')}<form class="form" data-form="qrPrint">
      <div class="list">${places.map((p) => `<label class="check"><input type="checkbox" name="p" value="${esc(p.id)}" checked><span>${esc(p.label)} <small class="muted">· ${esc(QR_MODES[p.mode]?.label || '')}</small></span></label>`).join('')}</div>
      <p class="muted sm">A4 sheet of table tents. Each shows the café name, the place, "Works only inside" and a small ID to spot swapped stickers. Check all table QRs every morning.</p>
      <div class="form-actions"><span></span><button class="btn primary" type="submit">${icon('printer')}<span>Print</span></button></div></form>`);
  },
  qrTryOpen() { openSheet(qrTrySheet(), { wide: true }); },
  qrUpiOpen() { if (qrRole() !== 'owner') return toast('Only the owner can add or change the UPI ID.'); openSheet(qrUpiSheet()); },
  qrUpiTest() { if (qrRole() !== 'owner') return; openSheet(qrUpiTestSheet()); },
  qrGeoHere() {
    const msg = $('#qr-geo-msg'); if (!navigator.geolocation) { if (msg) msg.textContent = 'This phone cannot share its location.'; return; }
    if (msg) msg.textContent = 'Reading the location… (5 readings)';
    const pts = [];
    const done = () => {
      if (!pts.length) { if (msg) msg.textContent = 'Could not read the location — allow location for this site and try again, or type it.'; return; }
      const best = pts.sort((a, b) => a.acc - b.acc).slice(0, 3);
      const lat = sum(best, (p) => p.lat) / best.length, lng = sum(best, (p) => p.lng) / best.length;
      const f = $('form[data-form=qrGeo]'); if (f) { f.lat.value = lat.toFixed(6); f.lng.value = lng.toFixed(6); }
      if (msg) msg.textContent = `Got it (± ${Math.round(best[0].acc)} m). Tap Save.`;
    };
    let n = 0;
    const one = () => navigator.geolocation.getCurrentPosition((pos) => { pts.push({ lat: pos.coords.latitude, lng: pos.coords.longitude, acc: pos.coords.accuracy }); if (++n < 5) setTimeout(one, 700); else done(); },
      () => { if (++n < 5 && pts.length) setTimeout(one, 700); else done(); }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 });
    one();
  },
});
/** Read a QR from a photo (the phone's camera app takes a sharp picture) */
async function qrDecodeImage(file) {
  if ('BarcodeDetector' in window) {
    try { const bmp = await createImageBitmap(file); const got = await new window.BarcodeDetector({ formats: ['qr_code'] }).detect(bmp); if (got[0]?.rawValue) return got[0].rawValue; } catch (e) { /* fall back to ZXing */ }
  }
  await loadScript('vendor/zxing.min.js');
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = url; await img.decode();
    for (const w of [1200, 800, 1800]) {
      const sc = Math.min(1, w / img.naturalWidth), c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * sc); c.height = Math.round(img.naturalHeight * sc);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const im = new Image(); im.src = c.toDataURL('image/jpeg', 0.92); await im.decode();
      try { return (await new window.ZXing.BrowserQRCodeReader().decodeFromImageElement(im)).getText(); } catch (e) { /* next size */ }
    }
    return null;
  } catch (e) { return null; } finally { URL.revokeObjectURL(url); }
}
Object.assign(Changes, {
  qrOn(el) {
    if (!qrCanSetup()) return;
    const on = el.checked;
    S.qrCfg = { ...qrCfg(), on };
    if (on && !(S.qrPlaces || []).length) {
      // first time: one QR per table (or a counter), opened for today
      const add = tableNames().map((t) => qrNewPlace('table', { label: tableTitle(t), table: t }));
      if (!add.length || feat('prepaid_flow') || feat('counter_pos')) add.push(qrNewPlace('counter'));
      S.qrPlaces = add;
    }
    if (on && !qrIsOpen()) S.qrDayDoc = { ...qrDay(), openMs: Date.now(), by: Session.user()?.name || '' };
    save(); toast(on ? 'QR ordering is on — print the QR codes' : 'QR ordering is off');
    if (on && App.params.tab !== 'setup') go('qr', { tab: 'setup' });
  },
  qrCfgBool(el) {
    if (!qrCanSetup()) return;
    const k = el.dataset.k;
    if (k === 'locOn' && el.checked && !qrCfg().geo) { el.checked = false; return toast('Save the café location first.'); }
    if (k === 'upiOn' && el.checked && !payCfg().ok) { el.checked = false; return toast('Add the café\'s UPI ID and do the ₹1 test first.'); }
    S.qrCfg = { ...qrCfg(), [k]: el.checked }; save();
  },
  async qrUpiPhoto(el) {
    const file = el.files && el.files[0]; if (!file) return;
    const text = await qrDecodeImage(file); el.value = '';
    const r = qrParseUpi(text);
    if (!r) return formError(text ? 'That QR is not a UPI QR. Take a photo of the shop\'s UPI sticker.' : 'No QR found in the photo — hold the phone closer and try again, or type the UPI ID.');
    if (r.bad) return formError('That QR could not be read correctly (check digits wrong). Take the photo again.');
    const f = $('form[data-form=qrUpi]'); if (f) { f.vpa.value = r.vpa; if (r.pn) f.pn.value = r.pn.slice(0, 40); }
    formError(''); toast(`UPI ID read: ${r.vpa}`);
  },
  qrTryPick(el) { const p = qrPlaceByKey(el.value); if (p) openSheet(qrTrySheet(p), { wide: true }); },
});
Object.assign(Forms, {
  qrFind(fd) {
    const code = String(fd.get('code') || '').trim();
    const q = qrNeedPay().find((x) => x.code === code);
    if (!q) return toast(`No order waiting with code ${code}`);
    const el = $(`#qr-${q.id}`); if (el) { el.scrollIntoView({ block: 'center' }); el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1600); }
  },
  async qrAccept(fd, form) {
    const q = (S.qrOrders || []).find((x) => x.id === fd.get('id')); if (!q || q._busy) return;
    if (!qrCanAccept()) return toast('Only a waiter, captain, manager or owner can check tables.');
    if (String(fd.get('code') || '').trim() !== q.code) { toast('That code does not match. Ask the guest to show the code on their phone.'); audit('qr_wrong_code', { table: q.lbl }); return; }
    q._busy = true; busy(form, true);
    const ok = await qrRelease(q);
    q._busy = false; busy(form, false);
    toast(ok ? `${q.lbl}: sent to the kitchen ✓` : `Already accepted by ${q.byn || 'someone else'}`);
  },
  async qrReject(fd) {
    const q = (S.qrOrders || []).find((x) => x.id === fd.get('id')); if (!q) return closeSheet();
    const ok = await qrUpdate('qrOrders', q.id, { os: 'rejected', rsn: String(fd.get('rsn') || '').slice(0, 40), by: Session.user()?.id || '', byn: Session.user()?.name || '', upd: Date.now(), gps: null });
    closeSheet(); if (ok) { audit('qr_rejected', { table: q.lbl, reason: fd.get('rsn') }); save(); } else toast('Could not save — maybe already accepted.');
  },
  async qrCancel(fd) {
    const q = (S.qrOrders || []).find((x) => x.id === fd.get('id')); if (!q) return closeSheet();
    const ok = await qrUpdate('qrOrders', q.id, { os: 'cancelled', rsn: String(fd.get('rsn') || '').slice(0, 40), by: Session.user()?.id || '', byn: Session.user()?.name || '', upd: Date.now(), gps: null });
    closeSheet(); if (ok) { audit('qr_cancelled', { table: q.lbl, amount: q.total, reason: fd.get('rsn') }); save(); } else toast('Could not save — try again');
  },
  qrPlace(fd) {
    const p = qrPlaceByKey(fd.get('id')); if (!p) return closeSheet();
    Object.assign(p, { label: String(fd.get('label') || p.label).trim().slice(0, 30) || p.label, mode: QR_MODES[fd.get('mode')] ? fd.get('mode') : p.mode, on: fd.get('on') === 'on' });
    closeSheet(); save();
  },
  qrGeo(fd) {
    const lat = Number(fd.get('lat')), lng = Number(fd.get('lng')), r = clamp(Number(fd.get('r')) || 100, 30, 500);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (!lat && !lng)) return toast('Set the café location first ("Use this phone\'s location").');
    S.qrCfg = { ...qrCfg(), locOn: true, geo: { lat: round6(lat), lng: round6(lng), r, cos: Math.round(Math.cos((lat * Math.PI) / 180) * 1e6) / 1e6 } };
    logChange?.('QR ordering', 'Café location', '', `${lat.toFixed(4)}, ${lng.toFixed(4)} · ${r} m`);
    save(); toast('Location saved');
  },
  qrRules(fd) {
    const c = qrCfg();
    S.qrCfg = { ...c, check: ['none', 'first', 'every'].includes(fd.get('check')) ? fd.get('check') : 'none', every: fd.get('check') === 'every', cashierAccept: fd.get('cashierAccept') === 'on', pickupOn: fd.get('pickupOn') === 'on',
      phone: { table: 'req', counter: 'req' }, minAge: clamp(Number(fd.get('minAge')) || 18, 18, 25), ageCats: fd.getAll('age').map(String), holdMin: clamp(Number(fd.get('holdMin')) || 15, 5, 60),
      maxValue: clamp(Number(fd.get('maxValue')) || 3000, 100, 100000), maxItems: clamp(Number(fd.get('maxItems')) || 30, 1, 30),
      hideCats: fd.getAll('hide').map(String), staffCats: fd.getAll('staff').map(String) };
    save(); toast('Rules saved');
  },
  qrPrint(fd) { const ids = fd.getAll('p').map(String); closeSheet(); qrPrint(ids); },
  async qrUpi(fd, form) {
    if (qrRole() !== 'owner') return formError('Only the owner can change the UPI ID.');
    const vpa = String(fd.get('vpa') || '').trim().toLowerCase();
    if (!QR_VPA_RE.test(vpa)) return formError('That UPI ID doesn\'t look right — it is like name@bank (e.g. mycafe@ybl). A phone number alone is not enough.');
    if (fd.get('mine') !== 'on') return formError('Tick the box to confirm the UPI ID belongs to this business.');
    const pw = String(fd.get('pw') || '');
    if (!(qrLocal() && Cloud?.demo)) {
      busy(form, true);
      try {
        if (!qrLocal()) { const user = Cloud.auth.currentUser; await FB.reauthenticateWithCredential(user, FB.EmailAuthProvider.credential(user.email, pw)); }
        else if (!(await checkPassword(Session.user(), pw))) { busy(form, false); return formError('Password is not right.'); }
      } catch (e) { busy(form, false); return formError('Password is not right.'); }
      busy(form, false);
    }
    const old = payCfg();
    const changed = old.vpa !== vpa;
    S.payCfg = { ...old, vpa, pn: String(fd.get('pn') || S.settings.name).trim().slice(0, 40), acct: fd.get('acct') === 'p2pm' ? 'p2pm' : 'merchant', ...(changed ? { ok: false, bank: '', ver: (Number(old.ver) || 0) + 1, at: Date.now(), by: Session.user()?.name || '' } : {}) };
    if (changed) {
      // a changed UPI ID is not used for phone payments until its ₹1 test passes; everyone is told
      S.qrCfg = { ...qrCfg(), upiOn: false };
      audit('upi_changed', { from: qrMaskVpa(old.vpa), to: qrMaskVpa(vpa) });
      logChange?.('Payments', 'UPI ID', qrMaskVpa(old.vpa) || '—', qrMaskVpa(vpa));
      S.notices = S.notices || [];
      S.notices.push({ id: uid('n'), to: 'all', text: `The café's UPI ID was changed today at ${fmtTime(Date.now())} by the owner (${qrMaskVpa(vpa)}). If you did not expect this, tell the owner at once.`, at: Date.now(), by: Session.user()?.name || 'Owner', byId: Session.user()?.id || null });
    }
    save(); openSheet(qrUpiTestSheet());
  },
  qrUpiTest(fd) {
    if (qrRole() !== 'owner') return closeSheet();
    const got = fd.get('got') === 'yes'; const bank = String(fd.get('bank') || '').trim().slice(0, 60);
    if (!got) { closeSheet(); return toast('Check the UPI ID with your bank / UPI app and try again. Phone payments stay off until ₹1 arrives.'); }
    if (!bank) return formError('Type the name the paying app showed.');
    S.payCfg = { ...payCfg(), ok: true, bank, at: Date.now(), by: Session.user()?.name || '' };
    closeSheet(); save(); toast('UPI ID checked ✓ — you can switch on "Pay on the phone by UPI"');
  },
});
const round6 = (n) => Math.round(n * 1e6) / 1e6;

// day closing also closes QR ordering for the day
{
  const baseClose = Actions.closeDay;
  Actions.closeDay = function (...a) { const r = baseClose.apply(this, a); if (qrCfg().on && qrIsOpen() && qrCanBill()) { S.qrDayDoc = { ...qrDay(), closeMs: Date.now(), by: Session.user()?.name || '' }; save(); } return r; };
}

/* ---------------- keep it moving ---------------- */
if (typeof Cloud !== 'undefined') {
  const baseChanged = Cloud.changed;
  Cloud.changed = () => { if (Cloud.attached && Session.user()) { try { qrTick(); } catch (e) { console.warn('qr', e); } } baseChanged(); };
}
setInterval(() => { try { if (Session.user()) { qrTick(); if (qrLocal() && location.hash.startsWith('#/qr') && !busyTyping()) render(); } } catch (e) { /* ignore */ } }, 15000);
