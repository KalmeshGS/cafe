'use strict';
/* =========================================================
   Kitchen tools
   · Station screens (Tandoor / Chinese / Dosa …): each station sees its own dishes;
     the ticket is ready when every station has finished its part
   · Recipe card: tap a dish on a ticket
   · Morning prep list from the usual sales for this weekday × recipes
   · Big-screen mode for a kitchen TV / tablet · Keypad bumping (1–9)
   · Fridge & freezer temperature log (twice a day) — out of range alerts the owner
   ========================================================= */
const KDS_ROLES = ['owner', 'manager', 'kitchen', 'captain'];

/* ---------------- stations ---------------- */
function stationList() {
  const a = S.settings?.profile?.answers || {};
  const l = Array.isArray(a.q_stations) ? a.q_stations.filter(Boolean) : [];
  return a.q_kitchen === 'multi' && l.length > 1 ? l : [];
}
const stationOf = (menuId) => { const st = stationList(); if (!st.length) return ''; const m = byId(S.menu, menuId); return m && st.includes(m.station) ? m.station : st[0]; };
const kotStations = (k) => [...new Set(k.items.map((i) => stationOf(i.menuId)).filter(Boolean))];
const myStation = () => { let s = App.ui.station; if (s == null) { try { s = localStorage.getItem('cj.station') || ''; } catch (e) { s = ''; } App.ui.station = s; } return stationList().includes(s) ? s : ''; };
function stationsSheet() {
  const st = stationList(), cats = [...new Set(S.menu.map((m) => m.cat))];
  const catSt = (c) => { const l = S.menu.filter((m) => m.cat === c).map((m) => stationOf(m.id)); return l.every((x) => x === l[0]) ? l[0] : ''; };
  return `${sheetHead('Kitchen stations', 'Which station cooks what')}
    <form class="form" data-form="stations">${cats.map((c) => `<label class="field"><span>${esc(c)} <small class="muted">(${S.menu.filter((m) => m.cat === c).length})</small></span><select name="cat:${esc(c)}">${catSt(c) ? '' : '<option value="">Mixed — keep as is</option>'}${st.map((s) => `<option ${catSt(c) === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></label>`).join('')}
      <button class="btn primary block" type="submit">Save</button>
      <p class="fine">Stations come from Business setup → Your kitchen.</p></form>`;
}

/* ---------------- the kitchen screen ---------------- */
Views.kitchen = () => {
  const st = stationList(), here = myStation();
  const rushed = (k) => !!byId(S.orders, k.orderId)?.rush;
  const active = S.kots.filter((k) => k.status !== 'served').sort((a, b) => (rushed(b) ? 1 : 0) - (rushed(a) ? 1 : 0) || a.createdAt - b.createdAt);
  // at a station: only tickets with its dishes; its part counts as ready once the station is done
  const visible = here ? active.filter((k) => kotStations(k).includes(here)) : active;
  const colOf = (k) => (here && k.stDone?.[here] && k.status !== 'ready' ? 'ready' : k.status);
  const order = [...visible.filter((k) => colOf(k) === 'new'), ...visible.filter((k) => colOf(k) === 'cooking'), ...visible.filter((k) => colOf(k) === 'ready')];
  App.kdsOrder = order.map((k) => k.id);
  const big = document.body.classList.contains('kds-big');
  const col = (status, title, next) => {
    const list = order.filter((k) => colOf(k) === status);
    return `<section class="k-col"><div class="k-col-h"><span>${esc(title)}</span><b>${list.length}</b></div>
      ${list.length ? list.map((k) => {
        const items = here ? k.items.filter((i) => stationOf(i.menuId) === here) : k.items;
        const others = st.length && !here ? kotStations(k) : [];
        const partDone = here && k.stDone?.[here];
        const act = here && status !== 'ready' && k.status !== 'new' ? 'kotStationDone' : 'kotNext';
        const label = here && status === 'cooking' ? 'My part ready' : status === 'ready' && k.token ? 'Collected' : next;
        return `<article class="kot card ${status} ${rushed(k) ? 'rush' : ''}">${rushed(k) ? `<p class="rush-tag">${icon('alert')} RUSH — ${esc(byId(S.orders, k.orderId).rush.by || '')}</p>` : ''}
        <div class="kot-h"><span class="kn">${App.kdsOrder.indexOf(k.id) + 1}</span><strong>${k.token ? `<span class="tok">Token ${esc(k.token)}</span>` : esc(k.table === 'Takeaway' ? 'TA #' + k.no : k.table)}</strong>${k.parcel ? '<span class="badge">Parcel</span>' : ''}${k.custName ? `<small class="muted">${esc(k.custName)}</small>` : ''}${status === 'new' ? (k.changedAt ? '<span class="badge changed">Changed</span>' : '<span class="badge warm">New</span>') : `<small class="muted">#${k.no}</small>`}</div>
        <ul>${items.map((i) => `<li>${i.seat ? `<em class="seat-tag">S${i.seat}</em> ` : ''}<b>${i.qty}×</b> <button type="button" class="link-btn dish-link" data-act="recipeCard" data-id="${esc(i.menuId || '')}" data-q="${i.qty}">${esc(i.name)}</button>${i.note ? `<span class="knote ${hasAllergy(i.note) ? 'allergy' : ''}">${hasAllergy(i.note) ? '⚠ ' : ''}${esc(i.note)}</span>` : ''}</li>`).join('')}</ul>
        ${others.length > 1 ? `<p class="st-progress">${others.map((s) => `<span class="${k.stDone?.[s] ? 'done' : ''}">${k.stDone?.[s] ? '✓' : '…'} ${esc(s)}</span>`).join('')}</p>` : ''}
        ${here && !partDone && kotStations(k).length > 1 ? `<p class="muted sm">Also: ${kotStations(k).filter((s) => s !== here).map(esc).join(', ')}</p>` : ''}
        <div class="kot-f"><span class="timer" data-since="${k.createdAt}">${icon('clock')}<span>${elapsed(k.createdAt)}</span></span>
        ${status === 'ready' && typeof canFoodFate === 'function' && canFoodFate() && !here ? `<button class="link-btn" data-act="kotUnclaimed" data-id="${k.id}">Not collected</button>` : ''}
        ${partDone && k.status !== 'ready' ? '<small class="muted">Waiting for the other stations</small>' : `<button class="btn ${status === 'ready' ? 'ghost' : 'primary'} sm" data-act="${act}" data-id="${k.id}" ${here ? `data-st="${esc(here)}"` : ''}>${esc(label)}</button>`}</div>
      </article>`; }).join('') : `<p class="muted k-empty">—</p>`}</section>`;
  };
  const temps = tempsToday();
  return `${big ? '' : pageHead('Kitchen', here ? `${here} station` : 'Kitchen screen', `<div class="btn-row tight">${btn('Today', 'daySheetOpen', { cls: 'ghost sm', ic: 'chart' })}${btn('Prep list', 'prepOpen', { cls: 'ghost sm', ic: 'clipboard' })}${btn(`Temperatures ${temps.length}/2`, 'tempOpen', { cls: temps.length >= 2 ? 'ghost sm' : 'ghost sm warn-btn', ic: 'alert' })}${canSoldOut() ? btn('Finished today', 'soldOutOpen', { cls: 'ghost sm', ic: 'x' }) : ''}${['owner', 'manager', 'kitchen'].includes(Session.role()) && S.stock.length ? btn('Wastage', 'wasteOpen', { cls: 'ghost sm', ic: 'trash' }) : ''}${btn('Big screen', 'kdsBig', { cls: 'ghost sm', ic: 'eye' })}${btn('Token TV screen', 'openTokens', { cls: 'ghost sm', ic: 'grid' })}</div>`)}
    ${big ? `<div class="kds-bar"><b>${esc(S.settings?.name || '')} · ${esc(here || 'Kitchen')}</b><span class="kds-clock">${new Date().toTimeString().slice(0, 5)}</span>${btn('Exit big screen', 'kdsBig', { cls: 'ghost sm' })}</div>` : ''}
    ${st.length ? `<div class="chip-row st-tabs">${['', ...st].map((s) => `<button class="chip ${here === s ? 'on' : ''}" data-act="stationPick" data-s="${esc(s)}">${s ? esc(s) : 'All stations'} <small>${s ? active.filter((k) => kotStations(k).includes(s) && !k.stDone?.[s] && k.status !== 'ready').length : active.filter((k) => k.status !== 'ready').length}</small></button>`).join('')}${['owner', 'manager', 'kitchen'].includes(Session.role()) ? btn('Stations…', 'stationsOpen', { cls: 'link-btn' }) : ''}</div>` : ''}
    <div class="kitchen">${col('new', 'New', 'Start cooking')}${col('cooking', 'Cooking', 'Mark ready')}${col('ready', 'Ready to serve', 'Served')}</div>
    ${big ? '' : '<p class="fine">Tip: open this on the kitchen tablet. New tickets ping; the timer turns amber after 10 min, red after 20. Tap a dish for its recipe. With a USB keypad, press the ticket number (1–9) to move it on.</p>'}`;
};

/* ---------------- recipe card ---------------- */
function recipeCardSheet(m, qty = 1) {
  const lines = (m.recipe || []).map((r) => { const s = byId(S.stock, r.stockId); return s ? `<div class="line-row"><span>${esc(s.name)}</span><b>${+(r.qty * qty).toFixed(3)} ${esc(s.unit)}${qty > 1 ? ` <small class="muted">(${+r.qty.toFixed(3)} each)</small>` : ''}</b></div>` : ''; }).join('');
  const how = (S.guides || []).filter((g) => g.title.toLowerCase().includes(m.name.toLowerCase()) || m.name.toLowerCase().includes(g.title.toLowerCase()));
  return `${sheetHead(`Recipe${qty > 1 ? ` × ${qty}` : ''}`, m.name)}
    ${lines || '<p class="muted">No recipe yet — add it in Menu & recipes.</p>'}
    ${how.map((g) => `<h3 class="section-t">${esc(g.title)}</h3><div class="guide-body">${esc(g.body).replace(/\n/g, '<br>')}</div>`).join('')}
    ${!how.length ? '<p class="fine">Plating or steps: add a Training page with the dish name in its title (Staff → Training) and it shows here.</p>' : ''}`;
}

/* ---------------- prep list ---------------- */
/** Usual sales for this weekday (average of the last 4 same weekdays) × recipes */
function prepList(dk = dayKey()) {
  const days = [7, 14, 21, 28].map((n) => shiftDay(dk, -n));
  const qty = {}; days.forEach((d) => paidOn(d).forEach((o) => o.items.forEach((l) => { if (l.menuId) qty[l.menuId] = (qty[l.menuId] || 0) + l.qty; })));
  const dishes = Object.entries(qty).map(([id, q]) => ({ m: byId(S.menu, id), q: Math.ceil(q / days.length) })).filter((x) => x.m && x.q > 0).sort((a, b) => b.q - a.q);
  const ing = {}; dishes.forEach(({ m, q }) => (m.recipe || []).forEach((r) => { const s = byId(S.stock, r.stockId); if (!s) return; ing[s.id] = ing[s.id] || { s, need: 0 }; ing[s.id].need += r.qty * q; }));
  return { dishes, ing: Object.values(ing).sort((a, b) => a.s.name.localeCompare(b.s.name)), days };
}
function prepSheet() {
  const p = prepList();
  return `${sheetHead('Prep list', `${fmtDate(new Date(), { weekday: 'long' })} — from the last 4 ${fmtDate(new Date(), { weekday: 'long' })}s`)}
    ${p.dishes.length ? `${eyebrow('Expected today')}<div class="prep-dishes">${p.dishes.slice(0, 20).map(({ m, q }) => `<span class="chip">${esc(m.name)} × ${q}</span>`).join('')}</div>
      ${eyebrow('Get ready')}${p.ing.map(({ s, need }) => `<div class="line-row"><span>${esc(s.name)}</span><b>${+need.toFixed(2)} ${esc(s.unit)}${Number(s.qty) < need ? ` <small class="neg">· only ${+Number(s.qty).toFixed(2)} in stock</small>` : ''}</b></div>`).join('') || '<p class="muted sm">Add recipes (Menu & recipes) to see ingredient quantities.</p>'}
      ${btn('Print', 'prepPrint', { cls: 'ghost block', ic: 'printer' })}`
      : '<p class="muted">Not enough sales history yet — the list fills in after a few weeks of bills.</p>'}`;
}

/* ---------------- temperatures ---------------- */
const tempUnits = () => ((S.temps || {}).units?.list?.length ? S.temps.units.list : [{ name: 'Fridge', min: 0, max: 5 }, { name: 'Freezer', min: -25, max: -15 }]);
const tempsToday = () => ((S.temps || {})[dayKey()]?.entries || []).reduce((acc, e) => { const slot = new Date(e.at).getHours() < 15 ? 'am' : 'pm'; if (!acc.includes(slot)) acc.push(slot); return acc; }, []);
const outOfRange = (e) => { const u = tempUnits().find((x) => x.name === e.unit); return u && (e.t < u.min || e.t > u.max); };
function tempSheet() {
  const today = (S.temps || {})[dayKey()]?.entries || [];
  return `${sheetHead('Temperature log', 'Morning and evening — keeps food safe (FSSAI daily log)')}
    <form class="form" data-form="tempAdd">${tempUnits().map((u, i) => `<label class="field"><span>${esc(u.name)} °C <small class="muted">(safe ${u.min} to ${u.max})</small></span><input name="u${i}" type="number" step="0.1" inputmode="decimal"></label>`).join('')}
      <p class="neg sm" id="form-err" role="alert"></p>
      <button class="btn primary block" type="submit">${icon('check')}<span>Save readings</span></button></form>
    ${today.length ? `${eyebrow('Today')}${today.slice().reverse().map((e) => `<div class="line-row sm ${outOfRange(e) ? 'neg' : ''}"><span>${esc(e.unit)} · ${esc(e.by)} · ${esc(fmtTime(e.at))}</span><b>${e.t} °C${outOfRange(e) ? ' ⚠' : ''}</b></div>`).join('')}` : ''}
    ${['owner', 'manager'].includes(Session.role()) ? `<details><summary class="muted sm">Fridges & freezers</summary><form class="form" data-form="tempUnits"><label class="field"><span>One per line: name, lowest, highest</span><textarea name="units" rows="4">${esc(tempUnits().map((u) => `${u.name}, ${u.min}, ${u.max}`).join('\n'))}</textarea></label><button class="btn ghost" type="submit">Save</button></form></details>` : ''}`;
}

/* ---------------- big screen + keypad ---------------- */
let wakeLock = null;
async function bigScreen(on) {
  document.body.classList.toggle('kds-big', on);
  try { localStorage.setItem('cj.kdsBig', on ? '1' : ''); } catch (e) { /* ignore */ }
  try { if (on && document.documentElement.requestFullscreen && !document.fullscreenElement) await document.documentElement.requestFullscreen(); if (!on && document.fullscreenElement) await document.exitFullscreen(); } catch (e) { /* fine without */ }
  try { if (on && navigator.wakeLock) wakeLock = await navigator.wakeLock.request('screen'); if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; } } catch (e) { /* fine without */ }
  render();
}
try { if (localStorage.getItem('cj.kdsBig') === '1') document.body.classList.add('kds-big'); } catch (e) { /* ignore */ }
document.addEventListener('keydown', (e) => {
  if (!/^[1-9]$/.test(e.key) || !location.hash.startsWith('#/kitchen') || e.target.matches?.('input, textarea, select') || !KDS_ROLES.includes(Session.role())) return;
  const id = (App.kdsOrder || [])[Number(e.key) - 1]; if (!id) return;
  const b = document.querySelector(`#app .kot [data-id="${id}"][data-act="kotNext"], #app .kot [data-id="${id}"][data-act="kotStationDone"]`);
  if (b) { e.preventDefault(); b.click(); }
});

/* ---------------- actions ---------------- */
Object.assign(Actions, {
  stationPick(el) { App.ui.station = el.dataset.s || ''; try { localStorage.setItem('cj.station', App.ui.station); } catch (e) { /* ignore */ } render(); },
  stationsOpen() { openSheet(stationsSheet()); },
  kotStationDone(el) {
    const k = byId(S.kots, el.dataset.id), st = el.dataset.st; if (!k || !st) return;
    if (!KITCHEN_ROLES.includes(Session.role())) return toast('Only the kitchen can change cooking status.');
    k.stDone = { ...(k.stDone || {}), [st]: Date.now() }; k.updatedAt = Date.now();
    if (kotStations(k).every((s) => k.stDone[s])) { k.status = 'ready'; k.readyAt = Date.now(); toast(`${k.table === 'Takeaway' ? `Takeaway #${k.no}` : k.table} — every station done, ready to serve`); }
    save();
  },
  recipeCard(el) { const m = byId(S.menu, el.dataset.id); if (m) openSheet(recipeCardSheet(m, Number(el.dataset.q) || 1)); },
  prepOpen() { openSheet(prepSheet(), { wide: true }); },
  prepPrint() { const p = prepList(); printBill(`<div class="receipt summary"><h2>${esc(S.settings?.name || '')}</h2><p><b>Prep list</b><br>${esc(fmtDate(new Date(), { weekday: 'long', day: 'numeric', month: 'short' }))}</p><hr>${p.dishes.map(({ m, q }) => `<div class="r"><span>${esc(m.name)}</span><span>× ${q}</span></div>`).join('')}<hr>${p.ing.map(({ s, need }) => `<div class="r"><span>${esc(s.name)}</span><span>${+need.toFixed(2)} ${esc(s.unit)}</span></div>`).join('')}</div>`); },
  tempOpen() { openSheet(tempSheet()); },
  kdsBig() { bigScreen(!document.body.classList.contains('kds-big')); },
});
Object.assign(Forms, {
  stations(fd) {
    let n = 0;
    for (const [k, v] of fd.entries()) { if (!k.startsWith('cat:') || !v) continue; const c = k.slice(4); S.menu.filter((m) => m.cat === c).forEach((m) => { if (m.station !== v) { m.station = v; n++; } }); }
    closeSheet(); save(); toast(n ? `${pl(n, 'dish', 'dishes')} moved to their station` : 'Saved');
  },
  tempAdd(fd) {
    const dk = dayKey(), by = Session.user()?.name || ''; const add = [];
    tempUnits().forEach((u, i) => { const v = fd.get(`u${i}`); if (v !== '' && v != null && !Number.isNaN(Number(v))) add.push({ unit: u.name, t: Math.round(Number(v) * 10) / 10, by, at: Date.now() }); });
    if (!add.length) return formError('Type at least one reading.');
    S.temps = S.temps || {}; S.temps[dk] = { entries: [...((S.temps[dk] || {}).entries || []), ...add] };
    save(); openSheet(tempSheet());
    const bad = add.filter(outOfRange); toast(bad.length ? `⚠ ${bad.map((e) => `${e.unit} ${e.t} °C`).join(', ')} — out of the safe range, the owner is alerted` : 'Readings saved ✓');
  },
  tempUnits(fd) {
    const list = String(fd.get('units') || '').split('\n').map((l) => l.split(',').map((x) => x.trim())).filter((x) => x[0]).map(([name, a, b]) => ({ name: name.slice(0, 30), min: Number(a) || 0, max: Number(b) || 0 })).slice(0, 10);
    S.temps = S.temps || {}; S.temps.units = { list }; save(); openSheet(tempSheet()); toast('Saved');
  },
});
