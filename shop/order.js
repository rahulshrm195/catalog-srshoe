/* SR Shoes shop app: purchase orders. What was asked from which supplier, what came, and what is still to come. */
let orders = [], O = null, OW = null, ot = 0, oJob = Promise.resolve(), oBad = false;
const orderIds = L => L.reduce((a, x, i) => (i % 30 ? a[a.length - 1].push(x) : a.push([x]), a), []);
/* Saved purchases of these orders: { order id: [purchase] } */
async function cameFor(ids){ const out = {}; (await Promise.all(orderIds(ids).map(k => col('purchases').where('order', 'in', k).get()))).forEach(s => s.docs.forEach(d => (out[d.data().order] = out[d.data().order] || []).push({ id: d.id, ...d.data() }))); return out; }
function orderConnect(redraw){
  if (can.buy() || can.books()) listen(col('orders').where('status', '==', 'Sent'), s => { orders = s.docs.map(d => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) })); redraw(); });
}
/* On the owner's screen: orders made since the list was last opened there. For staff: late ones. */
const orderBadge = () => can.owner() ? orders.filter(o => o.sentAt && o.sentAt.toMillis() > store.get('ordersSeen', 0)).length : orders.filter(o => Order.late(o, today())).length;
const oTag = (o, c) => o.status === 'Draft' ? '<span class="tag w">Not finished</span>' : o.status === 'Cancelled' ? '<span class="tag b">Cancelled</span>' : o.status === 'Closed' ? `<span class="tag">Closed</span>` : Order.late(o, today()) ? '<span class="tag b">Late</span>' : c && c.in ? '<span class="tag w">Partly came</span>' : '<span class="tag">Waiting</span>';

VIEWS.orders = async () => {
  const q = col('orders').orderBy('at', 'desc'), [open, recent] = await Promise.all([col('orders').where('status', 'in', ['Draft', 'Sent']).get(), q.limit(PAGE).get()]);
  const mk = d => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) }), t = o => o.at ? o.at.toMillis() : 0, L = open.docs.map(mk).sort((a, b) => Order.late(b, today()) - Order.late(a, today()) || t(b) - t(a)), old = recent.docs.map(mk).filter(o => ['Closed', 'Cancelled'].includes(o.status));
  const P = await cameFor(L.filter(o => o.status === 'Sent').map(o => o.id)), fresh = store.get('ordersSeen', 0); if (can.owner()) store.set('ordersSeen', Date.now());
  const all = L.filter(o => o.status === 'Sent').map(o => Order.came(o, P[o.id])), left = all.reduce((s, c) => s + c.left, 0);
  const row = o => { const c = o.status === 'Sent' ? Order.came(o, P[o.id]) : null, isNew = can.owner() && o.sentAt && o.sentAt.toMillis() > fresh; return `<tr><td><b>${esc(o.no || 'No number yet')}</b>${isNew ? ' <span class="badge">New</span>' : ''}<br><span class="muted small">${esc(o.byName)}, ${nice(o.day)}</span></td><td>${esc(o.supplierName || 'No supplier')}<br><span class="muted small">${esc(o.articles.slice(0, 3).map(a => a.article).filter(Boolean).join(', '))}${o.articles.length > 3 ? ` and ${o.articles.length - 3} more` : ''}</span></td><td class="right">${Order.pairsOf(o)}</td><td class="right">${c ? c.left : ''}</td><td style="white-space:nowrap">${nice(o.due)}</td><td>${oTag(o, c)}</td><td class="right"><button class="link" data-go="order" data-arg="${o.id}">Open</button></td></tr>`; };
  const table = X => `<div class="scroll"><table><tr><th>Order</th><th>Supplier</th><th class="right">Pairs</th><th class="right">To come</th><th>Expected</th><th></th><th></th></tr>${X.map(row).join('')}</table></div>`;
  app.innerHTML = `<div class="row"><h1>Orders to suppliers</h1><span style="flex:1"></span>${can.buy() ? '<button class="main" id="new">New order</button>' : ''}</div>
    <div class="card"><h2>Open orders</h2>${L.length ? `<p><b>${left}</b> pairs still to come from ${all.length} order${all.length === 1 ? '' : 's'}${L.some(o => Order.late(o, today())) ? ` · <span class="bad">${L.filter(o => Order.late(o, today())).length} late</span>` : ''}</p>${table(L)}` : '<p class="muted">No open orders.</p>'}</div>
    ${old.length ? `<div class="card"><h2>Finished</h2><div id="ol">${table(old)}</div></div>` : ''}`;
  if ($('#new')) $('#new').onclick = () => { O = { id: rid() + rid(), no: '', status: 'Draft', supplierId: '', supplierName: '', due: '', note: '', photo: false, articles: [], rev: 0, day: today(), by: me.staffId, byName: me.name }; OW = null; go('orderedit'); };
};

/* ---------- one order ---------- */
VIEWS.order = async id => {
  const s = await col('orders').doc(id).get(); if (!s.exists){ toast('This order was deleted', true); return go('orders'); }
  const o = { id, ...s.data() }; if (o.status === 'Draft'){ if (!can.buy()) return go('orders'); O = o; OW = null; return go('orderedit'); }
  const [P, ph] = await Promise.all([cameFor([id]).then(x => x[id] || []), o.photo ? col('orderphotos').doc(id).get() : null]), c = Order.came(o, P), buy = can.buy(), sent = o.status === 'Sent';
  app.innerHTML = `<div class="row"><h1>${esc(o.no)} · ${esc(o.supplierName)}</h1>${oTag(o, c)}<span style="flex:1"></span><button data-go="orders">All orders</button></div>
    <p class="muted">Ordered by ${esc(o.sentByName)}, ${when(o.sentAt)}.${o.due ? ' Expected by ' + nice(o.due) + '.' : ' No delivery date given.'}${o.note ? ' ' + esc(o.note) : ''}</p>
    ${o.end ? `<div class="box">${esc(o.status)} by ${esc(o.end.byName)}: ${esc(o.end.reason)}</div>` : ''}
    <div class="card"><div class="row"><span><b>${Order.pairsOf(o)}</b> pairs ordered · <b>${c.in}</b> came · <b class="${c.left ? 'bad' : 'ok'}">${c.left}</b> to come${Order.valueOf(o) ? ` · about ${C.money(Order.valueOf(o))} at the rates told` : ''}</span></div>
    <div class="row" style="margin-top:12px">${sent && buy ? `${c.done ? '' : '<button class="main" id="rc">Goods came</button>'}<button id="wa">Send on WhatsApp</button><button id="ed">Change</button><button id="cl">${c.in ? 'Close order' : 'Cancel order'}</button>` : ''}${o.status === 'Closed' && buy && !c.done ? '<button id="re">Open again</button>' : ''}</div></div>
    ${sent && buy && o.told !== o.rev0 + 1 ? '<div class="box">Not sent to the supplier on WhatsApp from here yet' + (o.rev0 ? ' after the last change' : '') + '.</div>' : ''}
    <div class="card scroll"><table><tr><th>Article</th><th>Colour</th><th>Ordered</th><th class="right">Pairs</th>${c.in ? '<th class="right">Came</th><th>Still to come</th>' : ''}</tr>${o.articles.map(a => a.rows.map((r, i) => { const g = Object.values(c.got[r.rid] || {}).reduce((x, y) => x + y, 0), left = Order.qtyText(c.rest[r.rid]), show = t => esc(t).replace(/: /g, ':\u00a0').replace(/(\d) each/, '$1\u00a0each'); return `<tr><td>${i ? '' : `<b>${esc([a.brand, a.article].filter(Boolean).join(' '))}</b><br><span class="muted small">${esc(a.gender)}${a.rate ? ', rate told ' + C.money(C.num(a.rate)) : ''}${a.note ? ', ' + esc(a.note) : ''}</span>`}</td><td>${esc(r.shade)}</td><td>${show(Order.qtyText(r.q))}</td><td class="right">${C.qtyOf(r)}</td>${c.in ? `<td class="right">${g || ''}</td><td>${left ? show(left) : '<span class="ok">✓ All came</span>'}</td>` : ''}</tr>`; }).join('')).join('')}</table></div>
    ${c.extra.length ? `<div class="box"><b>Came but not ordered: ${c.over} pairs</b><ul>${c.extra.map(x => `<li>${esc(x.name)}, size ${esc(x.size)}: ${x.qty}</li>`).join('')}</ul></div>` : ''}
    ${P.length ? `<div class="card"><h2>Purchases of this order</h2>${P.map(p => `<p><button class="link" data-go="purchase" data-arg="${p.id}">${esc(p.no)}</button> ${nice(p.recDate)}, ${p.pairs} pairs${p.cancelled ? ' <span class="tag b">Cancelled</span>' : ''}</p>`).join('')}</div>` : ''}
    ${ph && ph.exists ? `<div class="card"><h2>Photo</h2><img src="${esc(ph.data().img)}" alt="Photo of the order" style="max-width:100%"></div>` : ''}
    ${(o.hist || []).length ? `<div class="card"><h2>Changes after ordering</h2>${o.hist.slice().reverse().map(h => `<p><b>${when(h.at)}, ${esc(h.byName)}</b></p><ul>${h.changes.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`).join('')}</div>` : ''}`;
  if ($('#wa')) $('#wa').onclick = () => { const m = String((suppliers.find(x => x.id === o.supplierId) || {}).mobile || '').replace(/\D/g, '').slice(-10); open(`https://wa.me/${m.length === 10 ? '91' + m : ''}?text=` + encodeURIComponent(Order.message(o, nice)), '_blank', 'noopener'); busy(null, async () => { await step(o, { told: (o.rev0 || 0) + 1 }, `WhatsApp opened for ${o.no}`); go('order', id); }); };
  if ($('#ed')) $('#ed').onclick = () => { O = JSON.parse(JSON.stringify({ ...o, at: null, sentAt: null, hist: null })); OW = o; go('orderedit'); };
  const end = async (status, title, text, yes) => { const reason = await askReason(title, `<p>${text}</p>`, yes); if (reason) busy(null, async () => { await step(o, { status, end: { reason, by: me.staffId, byName: me.name } }, `${o.no}, ${o.supplierName}: ${status.toLowerCase()}, ${reason}`); go('order', id); }); };
  if ($('#cl')) $('#cl').onclick = () => c.in ? end('Closed', 'Close ' + esc(o.no) + '?', c.left ? `The <b>${c.left}</b> pairs that did not come are no longer expected.` : 'Everything came.', 'Close order') : end('Cancelled', 'Cancel ' + esc(o.no) + '?', 'Tell the supplier too. This can’t be undone.', 'Cancel this order');
  if ($('#re')) $('#re').onclick = e => busy(e.target, async () => { await step(o, { status: 'Sent', end: null }, `${o.no}, ${o.supplierName}: opened again`); go('order', id); });
  if ($('#rc')) $('#rc').onclick = e => busy(e.target, () => receive(o, c));
};
/* One step on a sent order: the next version and its line in the owner's list, in one save. */
async function step(o, set, text, changes){
  const b = db.batch(), rev = o.rev + 1; b.update(col('orders').doc(o.id), { ...set, rev }); b.set(col('log').doc(`o_${o.id}_${rev}`), log('order', text, changes ? { changes } : {}));
  await b.commit().catch(e => { throw e.code === 'permission-denied' ? { message: 'This order was changed on another screen. Open it again' } : e; });
}
async function receive(o, c){
  const ds = (await col('drafts').where('d.order', '==', o.id).get()).docs; let open_ = null;
  if (ds.length){ const v = await ask(`<h2>An entry is already started</h2><p>${esc(ds[0].data().byName)} started a purchase entry for ${esc(o.no)}. Open that one, unless a second bill came.</p><div class="row"><button class="main" value="open">Open that entry</button><button value="new">Second bill, new entry</button><button value="">Cancel</button></div>`); if (!v) return; if (v === 'open') open_ = ds[0]; }
  if (open_){ const x = open_.data(); opened(open_.id, x); D = { ...x.d, id: open_.id }; return go('entry'); }
  await loadItems(); const e = blank(); Object.assign(e, { supplierId: o.supplierId, supplierName: o.supplierId ? o.supplierName : '', order: o.id, orderNo: o.no });
  const L = Order.toEntry(o, c.rest, lists.colours, { art: blankArt, row: blankRow }); if (L.length) e.articles = L; D = e; keep(); go('entry');
}
/* After a purchase is saved or cancelled: an order whose pairs have all come closes by itself. */
async function orderCheck(id){
  const s = await col('orders').doc(id).get(); if (!s.exists || s.data().status !== 'Sent') return; const o = { id, ...s.data() }, P = (await cameFor([id]))[id];
  if (Order.came(o, P).done) await step(o, { status: 'Closed', end: { reason: 'Everything came', by: me.staffId, byName: me.name } }, `${o.no}, ${o.supplierName}: everything came`);
}

/* ---------- making or changing an order ---------- */
const oArt = () => { const p = O.articles[O.articles.length - 1] || {}; return { aid: rid(), article: '', brand: p.brand || '', gender: p.gender || '', sizes: '', each: p.each || '', rate: '', note: '', rows: [] }; };
const oNote = t => { if ($('#sv')) $('#sv').textContent = t; };
/* Saves itself, because the shop PC locks after 2 minutes. A change to a sent order is saved only with its button. */
const oKeep = () => { if (OW) return; clearTimeout(ot); oNote('Saving…'); ot = setTimeout(oSave, window.SAVE_MS || 1500); };
function oSave(){
  clearTimeout(ot); ot = 0; if (!O || OW || oBad) return oJob; const x = O;
  return oJob = oJob.catch(() => {}).then(async () => { if (oBad || (O && O.id !== x.id)) return; const { id, at, ...d } = JSON.parse(JSON.stringify(x)), first = !x.rev;
    try { await col('orders').doc(id)[first ? 'set' : 'update']({ ...d, rev: x.rev + 1, ...(first ? { at: FV.serverTimestamp() } : {}) }); x.rev++; oNote('Saved'); }
    catch (e){ oNote('Not saved: ' + why(e)); if (e.code === 'permission-denied' || e.code === 'not-found'){ oBad = true; if (O === x && view === 'orderedit') $('#foot').innerHTML = '<div class="box b">This order was changed, sent or deleted on another screen. What you typed last is not saved. <button data-go="orders">Open the list</button></div>'; } throw e; } });
}
VIEWS.orderedit = async () => { oBad = false; if (!O) return go('orders'); await Promise.all([loadCatalog(), loadItems()]); if (view !== 'orderedit') return; if (!O.articles.length) O.articles.push(oArt()); drawOrder(); };
function drawOrder(){
  const typed = !O.supplierId && O.supplierName;
  app.innerHTML = `<div class="row"><h1>${OW ? 'Change ' + esc(O.no) : 'New order'}</h1><span style="flex:1"></span><span class="muted small" id="sv">${OW ? 'Not saved until you press Save change' : 'Saves by itself while you type'}</span></div>
  <datalist id="l-brands">${lists.brands.map(x => `<option value="${esc(x)}">`).join('')}</datalist>
  <div class="card"><div class="grid"><label>Supplier<select id="osup"><option value="">Pick</option>${suppliers.map(s => `<option value="${s.id}" ${s.id === O.supplierId ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}<option value="new" ${typed ? 'selected' : ''}>Not in the list</option></select></label>
    <label id="onb" class="${typed ? '' : 'hidden'}">Supplier’s name<input data-o="supplierName" value="${esc(typed ? O.supplierName : '')}"></label>
    <label>Expected by<input type="date" data-o="due" min="${today()}" value="${esc(O.due)}"></label><label>Note to the supplier<input data-o="note" value="${esc(O.note)}" maxlength="200"></label>
    <label>Photo (book page or sample)<input type="file" id="oph" accept="image/*"><span id="ophs" class="small">${O.photo ? 'Photo added' : ''}</span></label></div></div>
  <div id="oarts">${O.articles.map(oHtml).join('')}</div><button id="oadd">+ Add article</button><div id="foot" class="stick"></div>`;
  oTotals(); $$('[data-aid]').forEach(oHint);
}
function oGrid(a){
  const sp = Order.span(a.sizes, a.gender), Z = sp ? [...new Set([...sp.sizes, ...a.rows.flatMap(r => Object.keys(r.q))])] : [];
  return a.rows.length && Z.length ? `<div class="scroll"><table class="g" style="width:auto;margin-top:10px"><tr><th>Colour</th>${Z.map(z => `<th class="c">${esc(z)}</th>`).join('')}<th class="right">Pairs</th><th></th></tr>${a.rows.map(r => `<tr data-rid="${r.rid}"><td style="min-width:150px"><b>${esc(r.shade)}</b>${r.code ? ` <span class="muted small">${esc(r.code)}</span>` : ''}</td>${Z.map(z => `<td class="q"><input data-q="${esc(z)}" value="${esc(r.q[z])}" inputmode="numeric" aria-label="${esc(r.shade)}, size ${esc(z)}"></td>`).join('')}<td class="right"><b data-t></b></td><td><button class="link danger" data-od="row">Remove</button></td></tr>`).join('')}</table></div>` : a.rows.length ? `<p>${a.rows.map(r => `<span class="tag">${esc(r.shade)}</span>`).join(' ')} <span class="muted small">Type the sizes to fill the pairs.</span></p>` : '';
}
/* Only the size boxes are drawn again, so the cursor stays where the person is typing. */
const oSizes = a => { const g = $(`[data-aid="${a.aid}"] [data-grid]`); if (g) g.innerHTML = oGrid(a); oTotals(); };
function oHtml(a, i){
  const w = (k, l, x = '') => `<label>${l}<input data-a="${k}" value="${esc(a[k])}" ${x}></label>`;
  return `<div class="card" data-aid="${a.aid}"><div class="oline"><b class="muted">${i + 1}</b>${w('article', 'Article no.', `autocomplete="off" ${a.code ? 'disabled' : ''}`)}${w('brand', 'Brand', 'list="l-brands"')}<label>For<select data-a="gender">${opt(C.GENDERS, a.gender)}</select></label>${w('sizes', 'Sizes', 'placeholder="6-10" autocomplete="off"')}${w('each', 'Pairs per size', 'placeholder="1 or 1-2-2-1" autocomplete="off"')}<label class="wide">Colours, as the supplier says them<input data-add placeholder="Pista, Tulip Purple" autocomplete="off"></label></div>
  <div class="res hidden" data-res></div><div data-hint></div>
  <div data-grid>${oGrid(a)}</div>
  <div class="row" style="margin-top:10px"><label style="width:150px">Rate told ₹ (optional)<input data-a="rate" value="${esc(a.rate)}" inputmode="decimal"></label><label style="flex:1;min-width:160px">Note (optional)<input data-a="note" value="${esc(a.note)}" maxlength="120"></label>${a.code ? '<button class="link" data-od="unlock">Not this article?</button>' : ''}${O.articles.length > 1 ? '<button class="link danger" data-od="art">Remove article</button>' : ''}</div></div>`;
}
const oFind = el => { const a = O.articles.find(x => x.aid === el.closest('[data-aid]')?.dataset.aid); return { a, r: a && a.rows.find(x => x.rid === el.closest('[data-rid]')?.dataset.rid) }; };
function oRedraw(a, focus){ const el = $(`[data-aid="${a.aid}"]`), t = document.createElement('div'); if (!el) return; t.innerHTML = oHtml(a, O.articles.indexOf(a)); el.replaceWith(t.firstElementChild); oTotals(); oHint($(`[data-aid="${a.aid}"]`)); if (focus) $(`[data-aid="${a.aid}"] ${focus}`)?.focus(); }
/* Already ordered and not come yet, and what the shop has, so nothing is ordered twice. */
function oHint(el){
  const { a } = oFind(el), box = $('[data-hint]', el); if (!a || !C.key(a.article)) return box.innerHTML = '';
  const same = x => C.key(x.article) === C.key(a.article) && (!a.brand || !x.brand || C.key(x.brand) === C.key(a.brand)), W = orders.filter(o => o.id !== O.id && o.articles.some(same)), I = Object.values(items || {}).filter(same);
  const stock = I.map(i => { const q = {}; Object.values(i.batches || {}).forEach(b => { if (b.q > 0 && !b.dmg) q[b.s] = (q[b.s] || 0) + b.q; }); return Object.keys(q).length ? `${(i.colours || []).join(' / ')} (${Order.qtyText(q)})` : ''; }).filter(Boolean);
  box.innerHTML = (W.length ? `<div class="box">Already on order: ${W.map(o => `${esc(o.no)}, ${esc(o.supplierName)}, ${nice(o.day)}: ${esc(o.articles.filter(same).flatMap(x => x.rows.map(r => r.shade)).join(', '))}`).join('; ')}</div>` : '') + (stock.length ? `<p class="muted small">In the shop now: ${esc(stock.join('; '))}</p>` : '');
}
function oTotals(){
  if (view !== 'orderedit' || !O || oBad) return; O.articles.forEach(a => a.rows.forEach(r => { const t = $(`[data-rid="${r.rid}"] [data-t]`); if (t) t.textContent = C.qtyOf(r) || ''; }));
  const P = Order.problems(O), n = Order.pairsOf(O), L = OW ? Order.changes(OW, O) : [], html = `${P.length ? `<div class="box"><b>Still to fill (${P.length})</b><ul>${P.slice(0, 4).map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}<div class="row"><b>${n} pairs</b><span class="muted">${O.articles.filter(a => a.article).length} articles</span>${OW ? `<button class="main" id="osv" ${P.length || !L.length ? 'disabled' : ''}>Save change</button><button data-go="order" data-arg="${O.id}">Stop changing</button>` : `<button class="main" id="osend" ${P.length ? 'disabled' : ''}>Save order</button><span style="flex:1"></span><button class="link danger" id="odel">Delete</button>`}</div>`;
  const f = $('#foot'); if (f.dataset.html === html) return; f.dataset.html = html; f.innerHTML = html;
  if ($('#osend')) $('#osend').onclick = e => sendOrder(e.target);
  if ($('#odel')) $('#odel').onclick = async () => { if (!await sure('Delete this order? It was not sent.', 'Delete')) return; await busy(null, async () => { clearTimeout(ot); ot = 0; oBad = true; await oJob.catch(() => {}); if (O.rev){ if (O.photo) await col('orderphotos').doc(O.id).delete(); await col('orders').doc(O.id).delete(); } O = null; go('orders'); }); };
  if ($('#osv')) $('#osv').onclick = e => busy(e.target, async () => { const o = JSON.parse(JSON.stringify(O)), ch = Order.changes(OW, o), id = o.id;
    const c = Order.came(o, (await cameFor([id]))[id]), was = Order.came(OW, (await cameFor([id]))[id]); if (c.over > was.over) throw { message: 'Some of these pairs already came, so they can’t be taken off the order' };
    await step(OW, { articles: o.articles, supplierId: o.supplierId, supplierName: o.supplierName, due: o.due, note: o.note, rev0: (OW.rev0 || 0) + 1, hist: [...(OW.hist || []), { by: me.staffId, byName: me.name, at: firebase.firestore.Timestamp.now(), changes: ch }] }, `${o.no}, ${o.supplierName}: order changed`, ch); O = null; OW = null; toast('Change saved. Send it to the supplier again'); go('order', id); });
}
/* The number is given when the order is saved, so no number is skipped. */
async function sendOrder(btn){
  if (Order.problems(O).length) return; const x = O; if (!await sure(`Save this order of <b>${Order.pairsOf(x)}</b> pairs from <b>${esc(x.supplierName)}</b>?${x.due ? '' : '<br><span class="muted">No delivery date is given, so the app can’t tell you when it is late.</span>'}`, 'Save order')) return;
  await busy(btn, async () => { await oSave(); if (oBad) return;
    const no = await allOrNothing(async tx => { const ref = col('orders').doc(x.id), cr = col('counters').doc('main'), [s, cs] = await Promise.all([tx.get(ref), tx.get(cr)]);
      if (!s.exists || s.data().status !== 'Draft' || s.data().rev !== x.rev) throw { message: 'This order was changed on another screen. Open it again' };
      const n = cs.exists ? cs.data() : { purchase: 1000, item: 1000, barcode: 10000000 }; n.order = (n.order || 1000) + 1; const no = 'PO-' + n.order, rev = x.rev + 1;
      tx.set(cr, n); tx.update(ref, { status: 'Sent', no, rev, rev0: 0, told: 0, pairs: Order.pairsOf(x), day: today(), sentAt: FV.serverTimestamp(), sentBy: me.staffId, sentByName: me.name });
      tx.set(col('log').doc(`o_${x.id}_${rev}`), log('order', `${no}: ordered ${Order.pairsOf(x)} pairs from ${x.supplierName}`, { changes: x.articles.flatMap(a => a.rows.map(r => `${Order.lineName(a, r)}: ${Order.qtyText(r.q)}`)) })); return no; });
    O = null; toast(no + ' saved'); go('order', x.id); });
}
app.addEventListener('input', e => {
  if (view !== 'orderedit' || !O) return; const el = e.target, s = el.dataset, { a, r } = oFind(el);
  if (s.o) O[s.o] = el.value; else if (s.q !== undefined && r){ if (el.value.trim()) r.q[s.q] = el.value.trim(); else delete r.q[s.q]; } else if (s.a && a) a[s.a] = el.value; else return;
  if (s.a === 'article') oSearch(el, a); oKeep(); if (el.tagName !== 'SELECT') oTotals();
});
app.addEventListener('change', async e => {
  if (view !== 'orderedit' || !O) return; const el = e.target, s = el.dataset, { a } = oFind(el);
  if (el.id === 'osup'){ const p = suppliers.find(x => x.id === el.value); O.supplierId = p ? p.id : ''; O.supplierName = p ? p.name : ''; $('#onb').classList.toggle('hidden', el.value !== 'new'); if (el.value === 'new') $('#onb input').focus(); oKeep(); return oTotals(); }
  if (el.id === 'oph' && el.files[0]) return busy(null, async () => { const o = O, img = await shrink(el.files[0]); if (!OW && !o.rev) await oSave(); await col('orderphotos').doc(o.id).set({ img, by: me.staffId }); if (O !== o) return; o.photo = true; $('#ophs').textContent = 'Photo added'; oKeep(); });
  if (!a) return;
  if (s.add !== undefined) return oAdd(a, el);
  if (s.a === 'brand'){ const v = await fromList('brands', el.value); a.brand = v; el.value = v; oKeep(); oTotals(); return oHint(el.closest('[data-aid]')); }
  if (s.a === 'article'){ setTimeout(() => $('[data-res]', el.closest('[data-aid]') || app)?.classList.add('hidden'), 250); return oHint(el.closest('[data-aid]')); }
  if (['sizes', 'gender', 'each'].includes(s.a)){ const sp = Order.span(a.sizes, a.gender); if (s.a === 'sizes' && el.value.trim() && !sp) toast('Type sizes like 6-10 or 3-8', true); const q = sp && Order.fill(a.each, sp.sizes);
    if (sp && !q && String(a.each).trim()) toast(`Type one number, or ${sp.sizes.length} numbers for sizes ${a.sizes}`, true); if (q && s.a !== 'gender') a.rows.forEach(r => r.q = { ...q }); oKeep(); oSizes(a); }
});
function oAdd(a, el){
  const L = Order.shades(el.value); if (!L.length) return; const sp = Order.span(a.sizes, a.gender), q = sp && Order.fill(a.each, sp.sizes) || {};
  L.forEach(shade => { if (!a.rows.some(r => C.key(r.shade) === C.key(shade))) a.rows.push({ rid: rid(), shade, q: { ...q } }); }); el.value = ''; oKeep(); oSizes(a);
}
function oSearch(el, a){
  const box = $('[data-res]', el.closest('[data-aid]')), L = findArts(el.value); box.classList.toggle('hidden', !L.length); if (!L.length) return;
  box.innerHTML = '<div class="muted small" style="padding:6px 12px">Ordering an old article again? Pick it. If it is new, keep typing.</div>' + hitsHtml(L);
  $$('[data-hit]', box).forEach(b => b.onclick = () => { const i = L[b.dataset.hit], sp = Order.span(a.sizes, i.gender || a.gender), bs = Object.values(i.batches || {}), l = bs[bs.length - 1], shade = (i.colours || []).join(' / ') || 'As before';
    Object.assign(a, { code: i.code, article: i.article, brand: i.brand || a.brand, gender: i.gender || a.gender, category: i.category || '', style: i.style || '', rack: i.rack || '', img: i.img || '' });
    if (!a.rows.some(r => r.code === i.code)) a.rows.push({ rid: rid(), shade, code: i.code, colours: i.colours || [], mrp: l ? String(l.m) : '', sell: l ? String(l.r) : '', q: sp && Order.fill(a.each, sp.sizes) || {} }); oKeep(); oRedraw(a, '[data-a=sizes]'); });
}
app.addEventListener('click', async e => {
  if (view !== 'orderedit' || !O) return; const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'oadd'){ const n = oArt(); O.articles.push(n); oKeep(); drawOrder(); return $(`[data-aid="${n.aid}"] [data-a=article]`).focus(); }
  const act = b.dataset.od; if (!act) return; const { a, r } = oFind(b);
  if (act === 'row'){ a.rows = a.rows.filter(x => x !== r); oKeep(); return oSizes(a); }
  if (act === 'unlock'){ a.code = ''; a.img = ''; a.rows.forEach(x => { x.code = ''; x.colours = []; }); oKeep(); return oRedraw(a, '[data-a=article]'); }
  if (act === 'art' && await sure('Remove this article from the order?', 'Remove')){ O.articles = O.articles.filter(x => x !== a); oKeep(); drawOrder(); }
});
/* Enter goes to the next box, and from the last box of an article to a new one, so a whole page is typed without the mouse. */
app.addEventListener('keydown', e => {
  if (view !== 'orderedit' || !O || e.key !== 'Enter' || !['INPUT', 'SELECT'].includes(e.target.tagName)) return; e.preventDefault(); const el = e.target, card = el.closest('[data-aid]');
  if (el.dataset.add !== undefined){ if (el.value.trim()){ const { a } = oFind(el); return oAdd(a, el); } const next = card.nextElementSibling; return next ? $('[data-a=article]', next).focus() : $('#oadd').click(); }
  const L = $$('input:not([type=file]),select', app).filter(x => x.offsetParent && !x.disabled), n = L[L.indexOf(el) + 1]; if (n){ n.focus(); if (n.select) n.select(); }
});
