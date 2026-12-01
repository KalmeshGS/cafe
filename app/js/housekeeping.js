'use strict';
/* =========================================================
   Housekeeping tools
   · Table reset checklist before "Cleaned" (+ how long each table waited)
   · Washroom log every 2 hours (reminder when due)
   · Daily sanitising log (door handles, counters, menus, card machine…)
   · Deep-cleaning schedule (weekly / monthly jobs, overdue alerts)
   · Cleaning-supplies request · Lost & found
   ========================================================= */
const HK_ROLES = ['owner', 'manager', 'captain', 'waiter', 'housekeeping'];
const RESET_STEPS = ['Table and chairs wiped', 'Sanitised', 'Cutlery, napkins and menus set', 'Floor under the table clean'];
const SANITISE_ITEMS = ['Door handles', 'Counters', 'Menus', 'Card machine', 'Washroom taps and flush'];
const DEEP_DEFAULTS = [['Kitchen exhaust / chimney', 7], ['AC filters', 30], ['Floor scrubbing', 7], ['Water tank', 90], ['Fans and lights dusting', 14], ['Store room', 30]];
const WASHROOM_EVERY_H = 2, WAIT_ALERT_MIN = 10;
const hkDay = (dk = dayKey()) => (S.hk || {})[dk] || {};
const hkSet = (fn) => { const dk = dayKey(); S.hk = S.hk || {}; const d = S.hk[dk] = { ...(S.hk[dk] || {}) }; fn(d); save(); };
const meN = () => Session.user()?.name || '';

/* ---------------- table reset + cleaning speed ---------------- */
function resetSheet(t) {
  const s = S.tableState?.[t];
  return `${sheetHead('Table reset', tableTitle(t))}
    <form class="form" data-form="resetDone" data-t="${esc(t)}">
      ${RESET_STEPS.map((x, i) => `<label class="check ck-row"><input type="checkbox" name="s${i}" required><span>${esc(x)}</span></label>`).join('')}
      ${s?.at ? `<p class="muted sm">${icon('clock')} Waiting ${esc(ago(s.at))}${s.note ? ` · ${esc(s.note)}` : ''}</p>` : ''}
      <button class="btn primary block" type="submit">${icon('check')}<span>Done — table is clean</span></button>
    </form>`;
}
const cleanedToday = () => (S.cleanLog || []).filter((c) => dayKey(c.cleanedAt) === dayKey());
const avgCleanMin = (list) => (list.length ? Math.round(sum(list, (c) => (c.cleanedAt - c.dirtyAt) / 60000) / list.length) : 0);

/* ---------------- washroom + sanitising ---------------- */
const washLast = () => { const l = hkDay().washroom || []; return l.length ? l[l.length - 1].at : 0; };
function washDue() {
  const st = S.settings || {}, h = new Date().getHours();
  if (h < Number(st.openHour ?? 8) || h > Number(st.closeHour ?? 22)) return false;
  const last = washLast(); const since = last || keyToDate(dayKey()).getTime() + Number(st.openHour ?? 8) * 3600e3;
  return Date.now() - since > WASHROOM_EVERY_H * 3600e3;
}
function washSheet() {
  const l = hkDay().washroom || [];
  return `${sheetHead('Washroom log', `Every ${WASHROOM_EVERY_H} hours`)}
    ${btn('Washroom cleaned now', 'washDone', { cls: 'primary block', ic: 'check' })}
    ${l.length ? l.slice().reverse().map((x) => `<div class="line-row sm"><span>${esc(x.by)}</span><b>${esc(fmtTime(x.at))}</b></div>`).join('') : '<p class="muted sm">Not cleaned yet today.</p>'}
    ${gapsText(l) ? `<p class="sm neg">${icon('alert')} ${gapsText(l)}</p>` : ''}`;
}
function gapsText(l) {
  const ts = l.map((x) => x.at); const gaps = [];
  for (let i = 1; i < ts.length; i++) if (ts[i] - ts[i - 1] > (WASHROOM_EVERY_H + 1) * 3600e3) gaps.push(`${fmtTime(ts[i - 1])}–${fmtTime(ts[i])}`);
  return gaps.length ? `Gaps over ${WASHROOM_EVERY_H + 1} h: ${gaps.join(', ')}` : '';
}
function sanitiseSheet() {
  const done = hkDay().sanitise || {};
  return `${sheetHead('Sanitising log', 'Today — name and time on every tick')}
    ${SANITISE_ITEMS.map((x, i) => `<label class="check ck-row"><input type="checkbox" data-act="sanTick" data-i="${i}" ${done[x] ? 'checked' : ''}><span>${esc(x)}${done[x] ? `<small class="muted"> · ${esc(done[x].by)} · ${esc(fmtTime(done[x].at))}</small>` : ''}</span></label>`).join('')}`;
}

/* ---------------- deep cleaning ---------------- */
const deepJobs = () => (S.deepJobs || []).slice().sort((a, b) => deepDue(a) - deepDue(b));
const deepDue = (j) => (j.last?.at || j.at || 0) + (Number(j.every) || 7) * 864e5;
const deepOverdue = () => deepJobs().filter((j) => deepDue(j) < Date.now());
function deepSheet() {
  const canEdit = ['owner', 'manager'].includes(Session.role());
  const list = deepJobs();
  return `${sheetHead('Deep cleaning', 'Weekly and monthly jobs')}
    ${list.map((j) => { const days = Math.round((deepDue(j) - Date.now()) / 864e5); return `<div class="line-row dj-row"><span><b>${esc(j.name)}</b><small class="muted"> · every ${j.every} days${j.last ? ` · last ${esc(fmtDate(j.last.at, { day: 'numeric', month: 'short' }))} by ${esc(j.last.by)}` : ' · never done'}</small></span><span class="btn-row tight"><small class="${days < 0 ? 'neg' : days <= 1 ? 'warn-t' : 'muted'}">${days < 0 ? `overdue ${-days} d` : days === 0 ? 'due today' : `in ${days} d`}</small>${btn('Done', 'deepDone', { cls: 'primary sm', data: `data-id="${j.id}"` })}${canEdit ? `<button class="icon-btn sm" data-act="deepDel" data-id="${j.id}" aria-label="Remove">${icon('trash')}</button>` : ''}</span></div>`; }).join('') || '<p class="muted sm">No jobs yet.</p>'}
    ${canEdit ? `<form class="form" data-form="deepAdd">${eyebrow('Add a job')}<div class="row-2"><label class="field"><span>Job</span><input name="name" required maxlength="50" list="deep-sug"><datalist id="deep-sug">${DEEP_DEFAULTS.map(([n]) => `<option>${esc(n)}</option>`).join('')}</datalist></label><label class="field"><span>Every (days)</span><input name="every" type="number" min="1" max="365" value="7"></label></div><button class="btn ghost block" type="submit">${icon('plus')}<span>Add</span></button>
      ${!list.length ? btn('Add the usual jobs', 'deepDefaults', { cls: 'link-btn' }) : ''}</form>` : ''}`;
}

/* ---------------- supplies + lost & found ---------------- */
const openSupplies = () => (S.supplyReq || []).filter((r) => r.status === 'open').sort((a, b) => a.at - b.at);
const heldItems = () => (S.lostFound || []).filter((r) => r.status === 'found').sort((a, b) => b.at - a.at);
function supplySheet() {
  const mine = (S.supplyReq || []).slice().sort((a, b) => b.at - a.at).slice(0, 15);
  const isMgr = ['owner', 'manager'].includes(Session.role());
  return `${sheetHead('Cleaning supplies', 'Ask the manager before you run out')}
    <form class="form" data-form="supplyAdd"><div class="row-2"><label class="field"><span>What</span><input name="item" required maxlength="40" placeholder="e.g. Floor cleaner, garbage bags" list="sup-sug"><datalist id="sup-sug">${['Floor cleaner', 'Toilet cleaner', 'Hand wash', 'Garbage bags', 'Tissue rolls', 'Sanitiser', 'Dish wash liquid', 'Mops / scrubbers'].map((x) => `<option>${x}</option>`).join('')}</datalist></label>
      <label class="field"><span>How much / note</span><input name="note" maxlength="40" placeholder="e.g. 2 bottles, finished today"></label></div>
      <button class="btn primary block" type="submit">${icon('send')}<span>Ask the manager</span></button></form>
    ${mine.map((r) => `<div class="line-row sm"><span>${esc(r.item)}${r.note ? ` · ${esc(r.note)}` : ''}<small class="muted"> · ${esc(r.by)} · ${esc(ago(r.at))}</small></span>${r.status === 'open' ? (isMgr ? btn('Bought', 'supplyDone', { cls: 'ghost sm', data: `data-id="${r.id}"` }) : '<small class="muted">asked</small>') : `<small class="pos">${icon('check')} done</small>`}</div>`).join('')}`;
}
function lostSheet() {
  const list = (S.lostFound || []).slice().sort((a, b) => b.at - a.at).slice(0, 40);
  return `${sheetHead('Lost & found', `${heldItems().length} kept`)}
    <form class="form" data-form="lostAdd"><div class="row-2"><label class="field"><span>What was found</span><input name="what" required maxlength="50" placeholder="e.g. Black umbrella, phone charger"></label><label class="field"><span>Where</span><input name="where" maxlength="30" placeholder="e.g. Table 4"></label></div>
      <button class="btn primary block" type="submit">${icon('plus')}<span>Record</span></button></form>
    ${list.map((r) => `<div class="line-row sm"><span><b>${esc(r.what)}</b>${r.where ? ` · ${esc(r.where)}` : ''}<small class="muted"> · ${esc(r.by)} · ${esc(fmtDate(r.at, { day: 'numeric', month: 'short' }))}${r.status === 'returned' ? ` · returned to ${esc(r.returnedTo)} (${esc(fmtDate(r.returnedAt, { day: 'numeric', month: 'short' }))})` : ''}</small></span>${r.status === 'found' ? btn('Returned', 'lostReturn', { cls: 'ghost sm', data: `data-id="${r.id}"` }) : `<small class="pos">${icon('check')}</small>`}</div>`).join('')}`;
}

/* ---------------- screens ---------------- */
function hkToolsHtml() {
  const san = Object.keys(hkDay().sanitise || {}).length, wl = washLast(), od = deepOverdue().length;
  const todayClean = cleanedToday();
  return `<section class="card hk-tools"><div class="card-head">${eyebrow('Today')}${todayClean.length ? `<small class="muted">${pl(todayClean.length, 'table')} cleaned · avg ${avgCleanMin(todayClean)} min</small>` : ''}</div>
    <div class="hk-grid">
      <button class="list-btn ${washDue() ? 'due' : ''}" data-act="washOpen"><span><strong>Washroom</strong><small>${wl ? `last ${fmtTime(wl)}` : 'not yet today'}${washDue() ? ' · due now' : ''}</small></span></button>
      <button class="list-btn ${san < SANITISE_ITEMS.length ? '' : 'done'}" data-act="sanOpen"><span><strong>Sanitising</strong><small>${san} of ${SANITISE_ITEMS.length} done</small></span></button>
      <button class="list-btn ${od ? 'due' : ''}" data-act="deepOpen"><span><strong>Deep cleaning</strong><small>${od ? `${od} overdue` : 'up to date'}</small></span></button>
      <button class="list-btn" data-act="supplyOpen"><span><strong>Supplies</strong><small>${openSupplies().length ? `${openSupplies().length} asked` : 'ask the manager'}</small></span></button>
      <button class="list-btn" data-act="lostOpen"><span><strong>Lost & found</strong><small>${heldItems().length ? `${heldItems().length} kept` : 'record an item'}</small></span></button>
    </div></section>`;
}
const baseCleaningView = cleaningView;
cleaningView = () => baseCleaningView() + hkToolsHtml(); // housekeeping home: tables + today's jobs
/** Manager / owner: what needs a decision (Team & place card) */
function hkMgrHtml() {
  const s = openSupplies(), od = deepOverdue(), held = heldItems();
  const gaps = gapsText(hkDay().washroom || []) || (washDue() && washLast() ? `Washroom last cleaned ${fmtTime(washLast())}` : '');
  if (!s.length && !od.length && !gaps) return '';
  return `${s.length ? `<button class="list-btn" data-act="supplyOpen"><span><strong>${pl(s.length, 'supply request')}</strong><small>${s.map((x) => esc(x.item)).join(', ')}</small></span></button>` : ''}
    ${od.length ? `<button class="list-btn" data-act="deepOpen"><span><strong>${pl(od.length, 'deep-cleaning job')} overdue</strong><small>${od.map((j) => esc(j.name)).join(', ')}</small></span></button>` : ''}
    ${gaps ? `<button class="list-btn" data-act="washOpen"><span><strong>Washroom</strong><small>${esc(gaps)}</small></span></button>` : ''}
    ${held.length ? `<small class="muted">${pl(held.length, 'lost item')} kept</small>` : ''}`;
}
/** Alerts: washroom due (housekeeping), table waiting too long (housekeeping / manager), new supply request (manager) */
function checkHk() {
  const me = Session.user(); if (!me) { App.hkSeen = null; return; }
  const role = me.role, keys = [], items = [];
  if (role === 'housekeeping' && washDue()) items.push([`w:${dayKey()}:${washLast()}`, 'Washroom cleaning due', `Last cleaned ${washLast() ? fmtTime(washLast()) : 'not yet today'}`]);
  if (['housekeeping', 'manager', 'owner', 'captain'].includes(role)) Object.entries(S.tableState || {}).filter(([, s]) => s?.status === 'cleaning' && s.at && Date.now() - s.at > WAIT_ALERT_MIN * 60000).forEach(([t, s]) => items.push([`tw:${t}:${s.at}`, `${tableTitle(t)} waiting ${Math.round((Date.now() - s.at) / 60000)} min to be cleaned`, 'Guests may be waiting for this table']));
  if (['manager', 'owner'].includes(role)) openSupplies().forEach((r) => items.push([`sp:${r.id}`, `Supplies asked · ${r.item}`, `${r.note || ''} — ${r.by}`]));
  items.forEach((x) => keys.push(x[0]));
  const prev = App.hkSeen; App.hkSeen = new Set(keys);
  if (!prev) return;
  items.filter((x) => !prev.has(x[0])).forEach((x) => phoneAlert(x[1], x[2], 'hk'));
}
setInterval(() => { if (Session.user()) checkHk(); }, 60000);

/* ---------------- actions ---------------- */
const baseMarkClean = Actions.markClean;
Object.assign(Actions, {
  markClean(el) { if (!canMarkClean()) return toast('You can’t change table status.'); openSheet(resetSheet(el.dataset.t)); },
  washOpen() { openSheet(washSheet()); },
  washDone() { hkSet((d) => { d.washroom = [...(d.washroom || []), { by: meN(), at: Date.now() }]; }); openSheet(washSheet()); toast('Washroom logged ✓'); },
  sanOpen() { openSheet(sanitiseSheet()); },
  sanTick(el) { const it = SANITISE_ITEMS[Number(el.dataset.i)]; hkSet((d) => { d.sanitise = { ...(d.sanitise || {}) }; if (el.checked) d.sanitise[it] = { by: meN(), at: Date.now() }; else delete d.sanitise[it]; }); openSheet(sanitiseSheet()); },
  deepOpen() { openSheet(deepSheet(), { wide: true }); },
  deepDone(el) { const j = byId(S.deepJobs || [], el.dataset.id); if (!j) return; j.last = { by: meN(), at: Date.now() }; save(); openSheet(deepSheet(), { wide: true }); toast(`${j.name} done ✓`); },
  deepDel(el) { if (!confirm('Remove this job?')) return; S.deepJobs = (S.deepJobs || []).filter((j) => j.id !== el.dataset.id); save(); openSheet(deepSheet(), { wide: true }); },
  deepDefaults() { S.deepJobs = DEEP_DEFAULTS.map(([name, every]) => ({ id: uid('dj'), name, every, at: Date.now() })); save(); openSheet(deepSheet(), { wide: true }); },
  supplyOpen() { openSheet(supplySheet()); },
  supplyDone(el) { const r = byId(S.supplyReq || [], el.dataset.id); if (!r) return; Object.assign(r, { status: 'done', doneBy: meN(), doneAt: Date.now() }); save(); openSheet(supplySheet()); },
  lostOpen() { openSheet(lostSheet(), { wide: true }); },
  lostReturn(el) { const r = byId(S.lostFound || [], el.dataset.id); if (!r) return; const who = prompt('Returned to (guest name / phone)', ''); if (!who) return; Object.assign(r, { status: 'returned', returnedTo: who.trim().slice(0, 40), returnedAt: Date.now(), returnedBy: meN() }); save(); openSheet(lostSheet(), { wide: true }); },
});
Object.assign(Forms, {
  resetDone(fd, form) {
    const t = form.dataset.t, s = S.tableState?.[t];
    S.cleanLog = S.cleanLog || [];
    if (s?.status === 'cleaning') S.cleanLog.push({ id: uid('cl'), table: t, dirtyAt: s.at || Date.now(), cleanedAt: Date.now(), by: meN() });
    baseMarkClean({ dataset: { t } });
  },
  deepAdd(fd) { const name = String(fd.get('name') || '').trim(); if (!name) return; S.deepJobs = [...(S.deepJobs || []), { id: uid('dj'), name: name.slice(0, 50), every: Math.max(1, Number(fd.get('every')) || 7), at: Date.now() }]; save(); openSheet(deepSheet(), { wide: true }); },
  supplyAdd(fd) { S.supplyReq = [...(S.supplyReq || []), { id: uid('sp'), item: String(fd.get('item') || '').trim().slice(0, 40), note: String(fd.get('note') || '').trim().slice(0, 40), by: meN(), at: Date.now(), status: 'open' }]; save(); openSheet(supplySheet()); toast('Sent — the manager gets an alert'); },
  lostAdd(fd) { S.lostFound = [...(S.lostFound || []), { id: uid('lf'), what: String(fd.get('what') || '').trim().slice(0, 50), where: String(fd.get('where') || '').trim().slice(0, 30), by: meN(), at: Date.now(), status: 'found' }]; save(); openSheet(lostSheet(), { wide: true }); toast('Recorded'); },
});
