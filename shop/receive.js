/* SR Shoes shop app: Receive goods, the shop's GRN as five guided steps. A delivery holds no purchase rate, so every staff login may work on it.
   When it is signed off, purchase staff add the rates and it becomes the purchase. What each step needs is in rcvcore.js. */
let receipts = [], rcOff = false, R = null, rStep = 1, rt = 0, rJob = Promise.resolve();
function rcConnect(redraw){ receipts = []; rcOff = false; if (me.role === 'accountant') return;
  subs.push(col('receipts').where('status', 'in', ['open', 'done']).onSnapshot(s => { rcOff = false; receipts = s.docs.map(d => ({ id: d.id, ...d.data() })); redraw(); if (view === 'receive') rcList(); }, e => { rcOff = true; console.warn('receipts', e.code); if (view === 'receive') rcList(); })); }
const RC_RULES = 'Receive goods starts working after the owner has published the new Firebase rules. Until then use Purchases, “New purchase”.';
const buyers = () => Object.values(people).filter(p => p.active && !p.replaced && ['purchase', 'manager'].includes(p.role)).map(p => p.name.split(' ')[0]).slice(0, 2).join(' or ') || 'Purchase staff';
/* The owner is told on the home page only when something was wrong. */
function rcBanner(){ const L = can.owner() ? receipts.filter(r => r.status === 'done' && Rcv.issues(r).length) : []; return L.length ? `<div class="box b"><b>Problem in goods received</b><ul>${L.slice(0, 4).map(r => `<li>${esc(r.g.supplierName)}, bill ${esc(r.g.billNo)}: ${esc(Rcv.issues(r).join('; ').slice(0, 200))} <button class="link" data-go="rcv" data-arg="${r.id}">Open</button></li>`).join('')}</ul></div>` : ''; }
const dots = r => `<span class="dots" title="Steps done">${[1, 2, 3, 4, 5].map(n => `<i class="${n === 5 ? (r.status !== 'open' ? 'on' : '') : Rcv.ok(r, n, today()) ? 'on' : ''}">${n}</i>`).join('')}</span>`;
const rState = r => r.status === 'saved' ? '<span class="tag">In stock</span>' : r.status === 'done' ? `<span class="tag w">Waiting for rates: ${esc(buyers())}</span>` : (n => `<span class="tag w">Step ${n}: ${Rcv.STEPS[n - 1].name}</span>`)(Rcv.next(r, today(), true));

/* ---------- list ---------- */
let rcPast = [];
VIEWS.receive = async () => { if (me.role === 'accountant') return go('home'); R = null; rcPast = []; rcList(); if (rcOff) return;
  const s = await col('receipts').orderBy('at', 'desc').limit(40).get(); rcPast = s.docs.map(d => ({ id: d.id, ...d.data() })).filter(r => r.status === 'saved').slice(0, 20); if (view === 'receive') rcList(); };
function rcList(){
  const row = r => `<tr><td><b>${esc(r.g.supplierName || 'No supplier yet')}</b><br><span class="muted small">Bill ${esc(r.g.billNo || '–')}${r.g.recDate ? ', ' + nice(r.g.recDate) : ''}</span></td><td>${dots(r)}</td><td>${rState(r)}${Rcv.issues(r).length ? ' <span class="tag b">Problem</span>' : ''}</td><td class="muted small">${esc(r.byName)}<br>${when(r.at)}</td><td class="right"><button class="${r.status === 'saved' ? 'link' : 'main'}" data-go="rcv" data-arg="${r.id}">${r.status === 'open' ? 'Continue' : 'Open'}</button></td></tr>`;
  const L = receipts.slice().sort((a, b) => (b.at ? b.at.toMillis() : 0) - (a.at ? a.at.toMillis() : 0));
  app.innerHTML = `<div class="row"><h1>Receive goods</h1><span style="flex:1"></span>${rcOff ? '' : '<button class="main" id="rn">New delivery</button>'}</div>${rcOff ? `<div class="box">${RC_RULES}</div>` : `<p class="muted">Five steps, one after the other. Each step tells you what to do. You can stop any time; another person can go on from there.</p>
    <div class="card scroll"><h2>Being received</h2>${L.length ? `<table>${L.map(row).join('')}</table>` : '<p class="muted">Nothing is being received now. When a carton comes, press New delivery.</p>'}</div>${rcPast.length ? `<div class="card scroll"><h2>Finished</h2><table>${rcPast.map(row).join('')}</table></div>` : ''}`}`;
  if ($('#rn')) $('#rn').onclick = () => { R = { id: rid() + rid(), v: 0, status: 'open', g: { supplierName: '', billNo: '', billDate: '', recDate: today(), paperPairs: '', cartons: '', cartonNote: '', c1: '', c2: '', w1: me.name, w2: '', qc: {}, remarks: '' }, b: {}, stock: { articles: [], salt: rid() + rid(), by: '', byName: '', rev: '', pairs: 0 }, steps: {} }; go('rcv', R.id); };
}

/* ---------- saving: every save is the next version, so nobody writes over another person's work ---------- */
const rNote = x => { if ($('#sv')) $('#sv').textContent = x; };
const rKeep = part => { if (!R || R.status !== 'open') return; R.dirty = true; if (part) R[part + 'New'] = true; clearTimeout(rt); rNote('Saving…'); rt = setTimeout(() => rSave().catch(() => {}), window.SAVE_MS || 1500); };
let codeBy = { items: null, map: {} };
function giveCode(){ // the shop's code of an article that is already there, so nobody has to look it up later
  if (codeBy.items !== items) codeBy = { items, map: Object.fromEntries(Object.values(items || {}).filter(i => i.code !== 'BAG' && i.article).map(i => [C.itemKey(i, i.colours || []), i.code])) };
  R.stock.articles.forEach(a => a.rows.forEach(w => { w.mrp = a.type === 'Carry bags' ? '' : String(a.mrp || ''); if (a.type !== 'Carry bags' && !w.fix) w.code = w.colours.length ? codeBy.map[C.itemKey(a, w.colours)] || '' : ''; }));
}
function rData(x){
  if (x.stockNew){ giveCode(); Object.assign(x.stock, { by: me.staffId, byName: me.name, rev: C.goodsRev({ salt: x.stock.salt, articles: x.stock.articles }), pairs: x.stock.articles.reduce((s, a) => s + a.rows.reduce((y, w) => y + C.qtyOf(w), 0), 0) }); }
  if (x.bNew) Object.assign(x.b, { by: me.staffId, byName: me.name });
  return { ...JSON.parse(JSON.stringify({ g: x.g, b: x.b, stock: x.stock, steps: x.steps, status: x.status })), v: x.v + 1, tab: TAB, by: me.staffId, byName: me.name, at: FV.serverTimestamp() };
}
function rSave(extra){
  clearTimeout(rt); rt = 0; const x = R; if (!x || (!x.dirty && !extra)) return rJob;
  return rJob = rJob.catch(() => {}).then(async () => {
    if (x.lost || (!x.dirty && !extra)) return; x.dirty = false; const d = rData(x), was = { s: x.stockNew, b: x.bNew }, ref = col('receipts').doc(x.id), w = db.batch(), slow = setTimeout(() => rNote(NOT_YET), window.SLOW_MS || 4000); x.stockNew = x.bNew = false;
    if (x.v) w.update(ref, d); else w.set(ref, { ...d, startedBy: me.staffId, startedByName: me.name, startedAt: FV.serverTimestamp() }); if (extra) w.set(extra[0], extra[1]);
    x.v++; try { await w.commit(); if (!x.dirty) rNote('Saved'); }
    catch (e){ x.v--; x.dirty = true; x.stockNew = x.stockNew || was.s; x.bNew = x.bNew || was.b; rNote('Not saved: ' + why(e)); if (e.code !== 'permission-denied') throw e;
      const s = await ref.get({ source: 'server' }).catch(() => null); if (!s || (!s.exists && !x.v)){ rcOff = true; throw { message: RC_RULES }; } x.lost = true; if (R === x) await reopened(s); throw { message: 'Not saved' }; }
    finally { clearTimeout(slow); }
  });
}
async function reopened(s){ rJob = Promise.resolve(); if (!s.exists){ R = null; toast('This delivery was deleted on another screen', true); if (view === 'rcv') go('receive'); return; } R = { id: s.id, ...s.data() }; toast(`${R.byName} changed this delivery on another screen. Your last change was not kept, please check`, true); if (view === 'rcv') rDraw(); }

/* ---------- one delivery ---------- */
VIEWS.rcv = async id => {
  await Promise.all([loadCatalog(), loadItems()]); if (!R || R.id !== id || R.v){ const s = await col('receipts').doc(id).get(); if (view !== 'rcv') return; if (!s.exists){ toast('This delivery was deleted', true); return go('receive'); } R = { id, ...s.data() }; }
  rStep = Rcv.next(R, today(), can.buy()); if (view !== 'rcv') return;
  viewSubs.push(col('receipts').doc(id).onSnapshot(s => { if (view !== 'rcv' || !R || R.id !== id || s.metadata.hasPendingWrites || !s.exists) return; const x = s.data(); if (x.tab === TAB || x.v <= R.v) return; if (R.dirty) return; R = { id, ...x }; toast(`${x.byName} changed this delivery on another screen`); rDraw(); }, () => {})); rDraw();
};
const staffOpt = v => { const L = Object.values(people).filter(p => p.active && !p.replaced && p.role !== 'accountant').map(p => p.name).sort(); if (v && !L.includes(v)) L.push(v); return opt(L, v); };
const rin = (k, label, x = '') => `<label>${label}<input data-rg="${k}" value="${esc(R.g[k])}" ${x}></label>`;
const howTo = n => `<details class="how" ${store.get('how' + n, true) ? 'open' : ''} data-how="${n}"><summary>How to do it</summary><ol>${Rcv.STEPS[n - 1].how.map(x => `<li>${x}</li>`).join('')}</ol></details>`;
/* The supplier typed in step 1 is picked by itself when the name is in the list. */
function sameSupplier(){ const s = suppliers.find(x => C.key(x.name) === C.key(R.g.supplierName)); if (s){ R.b.supplierId = s.id; R.b.supplierName = R.g.supplierName = s.name; rKeep('b'); } }
function rDraw(){
  if (R.status !== 'open') return rDone(); if (rStep === 2 && can.buy() && !R.b.supplierId) sameSupplier(); const n = rStep, S = Rcv.STEPS[n - 1], by = R.steps['s' + n], one = Rcv.ok(R, 1, today());
  app.innerHTML = `<div class="row"><h1>${esc(R.g.supplierName || 'New delivery')}${R.g.billNo ? ' · bill ' + esc(R.g.billNo) : ''}</h1><span style="flex:1"></span><span class="muted small" id="sv">Saves by itself</span><button data-go="receive">All deliveries</button></div>
  <div class="steps">${Rcv.STEPS.map((x, i) => `<button data-st="${i + 1}" class="${i + 1 === n ? 'now' : ''} ${i < 4 && Rcv.ok(R, i + 1, today()) ? 'ok' : ''}" ${i && !one ? 'disabled' : ''}><b>${i < 4 && Rcv.ok(R, i + 1, today()) ? '✓' : i + 1}</b><span>${x.name}</span></button>`).join('')}</div>
  <div class="card"><div class="row"><h2 style="margin:0">Step ${n} of 5: ${S.name}</h2><span class="tag">${S.who}</span>${by ? `<span class="muted small">Done by ${esc(by.name)}, ${new Date(by.at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>` : ''}</div>${howTo(n)}</div>
  ${[rOne, rTwo, rThree, rFour, rFive][n - 1]()}<div id="rf" class="stick"></div>`; rFoot(); if (n === 2) rOrder();
}
const rOne = () => `<div class="card"><h2>The delivery</h2><datalist id="l-sup">${[...new Set([...suppliers.map(s => s.name), ...receipts.map(r => r.g.supplierName)])].filter(Boolean).map(x => `<option value="${esc(x)}">`).join('')}</datalist>
  <div class="grid">${rin('supplierName', 'Supplier, as on the bill', 'list="l-sup" autocomplete="off"')}${rin('billNo', 'Bill no.', 'autocomplete="off"')}${rin('billDate', 'Bill date', `type="date" max="${today()}"`)}${rin('recDate', 'Received date', `type="date" max="${today()}"`)}${rin('paperPairs', 'Pairs or pieces on the bill', 'inputmode="numeric"')}
  <label>Cartons<select data-rg="cartons"><option value="">Pick</option><option value="ok" ${R.g.cartons === 'ok' ? 'selected' : ''}>Fine</option><option value="bad" ${R.g.cartons === 'bad' ? 'selected' : ''}>Wet or crushed</option></select></label></div><div id="cn" style="margin-top:12px">${rin('cartonNote', 'What is wrong with the cartons?')}</div></div>
  <div class="card"><h2>Count twice</h2><div class="grid">${rin('c1', 'First count', 'inputmode="numeric" class="bigin"')}<label>Counted by<select data-rg="w1">${staffOpt(R.g.w1)}</select></label>${rin('c2', 'Second count', 'inputmode="numeric" class="bigin"')}<label>Counted by<select data-rg="w2">${staffOpt(R.g.w2)}</select></label></div><div id="rc"></div></div>`;
const rTwo = () => !can.buy() ? `<div class="box"><b>${esc(buyers())} does this step.</b> Go on with step 3 meanwhile.</div>` : (b => `<div class="card"><div class="grid"><label>Supplier in our list<select data-rb="supplierId"><option value="">Pick</option>${suppliers.map(s => `<option value="${s.id}" ${s.id === b.supplierId ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>
  <label>Photo of the bill (optional)<input type="file" id="rp" accept="image/*"><span id="rps" class="small">${b.photo ? 'Photo added' : ''}</span></label><label>Our order, if there is one<select data-rb="order"><option value="">No order</option>${orders.filter(o => o.supplierId === b.supplierId || o.id === b.order).map(o => `<option value="${o.id}" ${o.id === b.order ? 'selected' : ''}>${esc(o.no)}, ${Order.pairsOf(o)} pairs</option>`).join('')}</select></label></div><button class="link" id="rs">+ Add a new supplier</button><div id="ro"></div></div>
  <div class="card"><h2>Is the bill right?</h2><div class="row"><button class="pick ${b.bill === 'ok' ? 'on' : ''}" data-bill="ok">✓ Bill is right</button><button class="pick bad ${b.bill === 'issue' ? 'on' : ''}" data-bill="issue">⚠ Something is wrong</button></div><label id="bi" style="margin-top:12px">What is wrong? One line for each<textarea data-rb="issues" rows="3" placeholder="650047: MRP on the shoe 245, on the bill 259">${esc(b.issues || '')}</textarea></label></div>`)(R.b);
const rThree = () => `<datalist id="l-brands">${lists.brands.map(x => `<option value="${esc(x)}">`).join('')}</datalist><div class="card"><div class="row"><b id="rm"></b></div><div class="meter"><u id="rmu" style="width:0"></u></div></div><div id="ra">${R.stock.articles.map(rArt).join('')}</div><button id="raa" class="${R.stock.articles.length ? '' : 'main'}">+ Add ${R.stock.articles.length ? 'the next' : 'the first'} article</button>`;
function rArt(a, i){
  const lk = a.lock || {}, bag = a.type === 'Carry bags', sz = sizesOf(a), dis = k => lk[k] ? 'disabled' : '', q = a.rows.reduce((s, w) => s + C.qtyOf(w), 0);
  return `<div class="card" data-aid="${a.aid}"><div class="row"><h2 style="margin:0">Article ${i + 1}</h2>${lk.article ? '<span class="tag">Already in the shop</span><button class="link" data-rd="unlock">Not this article?</button>' : ''}<span style="flex:1"></span><b data-aq>${q ? q + ' pairs' : ''}</b><button class="link danger" data-rd="delart">Remove</button></div>
  <div class="grid"><label>What is it?<select data-a="type" ${dis('article')}>${C.TYPES.map(x => `<option ${x === a.type ? 'selected' : ''}>${x}</option>`).join('')}</select></label>${bag ? '' : `<label>Article no. or name<input data-a="article" value="${esc(a.article)}" autocomplete="off" ${dis('article')}></label><label>Brand<input data-a="brand" list="l-brands" value="${esc(a.brand)}" ${dis('brand')}></label>${a.type === 'Footwear' ? `<label>For<select data-a="gender" ${dis('gender')}>${opt(C.GENDERS, a.gender)}</select></label>` : ''}<label>MRP on the box ₹<input data-a="mrp" value="${esc(a.mrp)}" inputmode="decimal"></label><label>Size list<select data-a="sizes">${opt(Object.keys(C.SIZE_LISTS).filter(x => x !== 'Carry bag'), sizeName(a))}</select></label>`}</div><div class="res hidden" data-res></div>
  ${sz.length ? `<div class="scroll" style="margin-top:12px"><table class="g"><tr>${bag ? '' : '<th>Colour</th>'}${sz.map(x => `<th class="c">${esc(x)}</th>`).join('')}<th class="right">Pairs</th><th></th></tr>${a.rows.map(w => `<tr data-rid="${w.rid}">${bag ? '' : `<td><button class="cbtn" data-rd="colour">${w.colours.length ? esc(w.colours.join(' / ')) : a.type === 'Footwear' ? 'Pick colour' : 'Colour (optional)'}</button></td>`}${sz.map(x => `<td class="q"><input data-q="${esc(x)}" value="${esc(w.q[x])}" inputmode="numeric" aria-label="Size ${esc(x)}"></td>`).join('')}<td class="right"><b data-t="qty">${C.qtyOf(w) || ''}</b></td><td>${a.rows.length > 1 ? '<button class="link danger" data-rd="del">Remove</button>' : ''}</td></tr>`).join('')}</table></div>${bag ? '' : '<button class="link" data-rd="addrow">+ Add another colour</button>'}` : '<p class="muted small">Pick who it is for, or the size list, to see the sizes.</p>'}</div>`;
}
const rFour = () => !Rcv.shoes(R) ? '<div class="card muted">No shoes are recorded in step 3, so there is nothing to check here yet.</div>' : `<div class="card"><div class="muted" id="qd"></div>${C.QC.map(([k, name, sub], i) => { const x = (R.g.qc || {})[k] || {}; return `<div class="qline"><div><b>${i + 1}. ${name}</b>${sub ? `<br><span class="muted small">${sub}</span>` : ''}</div><div class="row"><button class="pick ${x.r === 'pass' ? 'on' : ''}" data-qr="${k}" data-v="pass">✓ Fine</button><button class="pick bad ${x.r === 'fail' ? 'on' : ''}" data-qr="${k}" data-v="fail">✗ Problem</button></div><input data-qt="${k}" class="${x.r === 'fail' ? '' : 'hidden'}" value="${esc(x.note)}" placeholder="What is wrong, on which shoes?" aria-label="${name}: what is wrong"></div>`; }).join('')}</div>`;
/* Everything found so far. Never a purchase rate. */
function rSum(){
  const g = R.g, p = Rcv.asPurchase(R), I = Rcv.issues(R), st = (n, v, bad) => `<div class="stat"><span>${n}</span><b class="${bad ? 'bad' : ''}">${v}</b></div>`, Q = R.g.qc || {}, fine = C.QC.filter(([k]) => Q[k] && Q[k].r === 'pass').length;
  return `<div class="stats">${st('Pairs on the bill', p.paperPairs)}${st('Pairs that came', p.pairs, p.pairs !== p.paperPairs)}${st('Quality checks fine', Rcv.shoes(R) ? fine + ' of ' + C.QC.length : 'Not needed', Rcv.shoes(R) && fine < C.QC.length)}${st('Problems', I.length, I.length)}</div>
  <div class="card"><p>Bill <b>${esc(g.billNo)}</b> of ${nice(g.billDate)}, received ${nice(g.recDate)}. Counted by ${esc(g.w1)} (${esc(g.c1)}) and ${esc(g.w2)} (${esc(g.c2)}).${g.w1 && g.w1 === g.w2 ? ' <span class="tag w">The same person counted twice</span>' : ''}</p>${I.length ? `<div class="box b"><b>Problems</b><ul>${I.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : '<div class="box g">No problems found.</div>'}${g.remarks ? `<p>Remarks: ${esc(g.remarks)}</p>` : ''}
  <div class="scroll"><table><tr><th>Item</th><th>Sizes: pairs</th><th class="right">MRP</th><th class="right">Pairs</th></tr>${p.lines.map(l => `<tr><td>${esc(l.name)}${l.code ? `<br><span class="muted small">${esc(l.code)}</span>` : ''}</td><td>${l.moves.map(m => `${esc(m.size)}: <b>${m.qty}</b>`).join(' &nbsp; ')}</td><td class="right">${l.mrp ? C.money(l.mrp) : '–'}</td><td class="right">${l.moves.reduce((s, m) => s + m.qty, 0)}</td></tr>`).join('')}</table></div>
  <p class="muted small">${Rcv.STEPS.map((s, i) => R.steps['s' + (i + 1)] ? `${i + 1}. ${s.name}: ${esc(R.steps['s' + (i + 1)].name)}` : '').filter(Boolean).join(' · ')}</p></div>`;
}
const rFive = () => rSum() + `<div class="card"><label>Remarks (optional)<textarea data-rg="remarks" rows="2">${esc(R.g.remarks)}</textarea></label></div>`;
/* Only the parts that change while typing; the boxes stay as they are so the cursor never jumps. */
function rFoot(){
  if (view !== 'rcv' || !R || !$('#rf')) return; const n = rStep, L = Rcv.left(R, n, today()), g = R.g;
  if (n === 1){ $('#cn').classList.toggle('hidden', g.cartons !== 'bad'); const a = C.num(g.c1), b = C.num(g.c2), p = C.num(g.paperPairs);
    $('#rc').innerHTML = !a || !b ? '' : a !== b ? '<div class="box b"><b>✗ The two counts are different.</b> Both count again.</div>' : `<div class="box ${p && p !== a ? '' : 'g'}"><b>✓ Both counts are ${a}.</b>${p && p !== a ? ` The bill says ${p}: ${Math.abs(p - a)} ${p > a ? 'short' : 'extra'}. Count once more; if it stays so, go on. It will be written as a problem.` : p ? ' Same as the bill.' : ''}</div>${g.w1 && g.w1 === g.w2 ? '<div class="box">The same person counted twice. A second person finds more mistakes.</div>' : ''}`; }
  if (n === 2 && $('#bi')) $('#bi').classList.toggle('hidden', R.b.bill !== 'issue');
  if (n === 3){ const c = C.num(g.c1), h = Rcv.pairs(R); $('#rm').textContent = `${h} of ${c} pairs recorded${h > c ? `, ${h - c} too many` : h < c ? `, ${c - h} left` : ' ✓'}`; $('#rmu').style.width = Math.min(100, c ? h / c * 100 : 0) + '%'; }
  if (n === 4 && $('#qd')) $('#qd').textContent = `${C.QC.filter(([k]) => (g.qc || {})[k] && g.qc[k].r).length} of ${C.QC.length} checked`;
  const mine = n !== 2 || can.buy(), html = `${mine && L.length ? `<p class="todo"><b>Still to do:</b> ${esc(L[0])}${L.length > 1 ? ` <span class="muted">(and ${L.length - 1} more)</span>` : ''}</p>` : ''}<div class="row">${n > 1 ? '<button id="rb">Back</button>' : ''}${!mine ? '<button class="main" id="rk">Go to step 3</button>' : `<button class="main" id="ro1" ${L.length ? 'disabled' : ''}>${n === 5 ? 'Sign off this delivery' : 'Step ' + n + ' is done'}</button>`}<span style="flex:1"></span>${can.buy() && R.v ? '<button class="link danger" id="rx">Delete this delivery</button>' : ''}</div>`;
  if ($('#rf').dataset.html === html) return; $('#rf').dataset.html = html; $('#rf').innerHTML = html;
  if ($('#rb')) $('#rb').onclick = () => rGo(n - 1); if ($('#rk')) $('#rk').onclick = () => rGo(3); if ($('#ro1')) $('#ro1').onclick = e => n === 5 ? signOff(e.target) : stepDone(n);
  if ($('#rx')) $('#rx').onclick = async () => { if (!await sure('Delete this delivery and everything typed in it? The owner sees it in the day’s list.', 'Delete')) return; await busy(null, async () => { await rSave(); const b = db.batch(), x = R; b.delete(col('receipts').doc(x.id)); b.set(col('log').doc('r_' + x.id), log('receive', `Deleted a delivery that was not finished: ${x.g.supplierName || 'no supplier'}, bill ${x.g.billNo || '–'}, ${C.num(x.g.c1)} pairs counted`)); await b.commit(); R = null; go('receive'); }); };
}
const rGo = n => { rStep = n; rDraw(); scrollTo(0, 0); };
function stepDone(n){ if (Rcv.left(R, n, today()).length) return; R.steps['s' + n] = { by: me.staffId, name: me.name, at: new Date().toISOString() }; rKeep(); rSave().catch(e => toast(why(e), true)); rGo(Rcv.next(R, today(), can.buy())); }
async function signOff(btn){
  await busy(btn, async () => { await rSave(); if (!R || Rcv.left(R, 5, today()).length) return; const I = Rcv.issues(R), p = Rcv.asPurchase(R), x = R; x.steps.s5 = { by: me.staffId, name: me.name, at: new Date().toISOString() }; x.status = 'done';
    try { await rSave([col('log').doc(), log('receive', `Goods received: ${p.supplierName}, bill ${p.billNo}, ${p.pairs} pairs${I.length ? ' (' + I.join('; ') + ')' : ', no problems'}`, { ref: x.id })]); } catch (e){ if (R === x){ x.status = 'open'; delete x.steps.s5; } throw e; }
    toast('Signed off. Thank you'); rDraw(); });
}
/* Signed off: nothing changes any more. Purchase staff add the rates, or open it again. */
function rDone(){
  const saved = R.status === 'saved';
  app.innerHTML = `<div class="row"><h1>${esc(R.g.supplierName)} · bill ${esc(R.g.billNo)}</h1>${rState(R)}<span style="flex:1"></span><button data-go="receive">All deliveries</button></div>
  ${saved ? '' : can.buy() ? '<div class="card"><h2>Next: add the rates</h2><p class="muted">Everything recorded here is filled in for you. Type only the bill rates, selling prices, the total and the payment. Then the pairs go into stock.</p><div class="row"><button class="main" id="rr">Add the rates</button><button class="link" id="ru">Something is wrong, open it again</button></div></div>' : `<div class="box g"><b>All five steps are done.</b> ${esc(buyers())} now adds the rates.</div>`}${rSum()}
  <div class="row"><button id="rw">Send on WhatsApp</button><button id="rpr">Print GRN</button>${saved && (can.buy() || can.books()) ? `<button data-go="purchase" data-arg="${R.id}">Open the purchase</button>` : ''}</div>`;
  $('#rw').onclick = () => window.open('https://wa.me/?text=' + encodeURIComponent(C.grnText(Rcv.asPurchase(R), nice)), '_blank', 'noopener'); $('#rpr').onclick = () => { $('#print').innerHTML = grnSheet({ ...Rcv.asPurchase(R), countedByName: [R.g.w1, R.g.w2].join(' and ') }); setTimeout(() => window.print(), 50); };
  if ($('#rr')) $('#rr').onclick = e => busy(e.target, addRates);
  if ($('#ru')) $('#ru').onclick = e => busy(e.target, async () => { if ((await col('drafts').doc(R.id).get()).exists) throw { message: 'The rates are already being typed. Change it there, or delete that entry first' }; R.status = 'open'; delete R.steps.s5; R.dirty = true; await rSave(); rStep = 5; rDraw(); });
}
async function addRates(){
  const [dr, ps] = await Promise.all([col('drafts').doc(R.id).get(), col('purchases').doc(R.id).get()]); if (ps.exists) return go('purchase', R.id);
  if (dr.exists){ opened(R.id, dr.data()); D = { ...dr.data().d, id: R.id }; return go('entry'); }
  for (const a of R.stock.articles) if (a.brand && !C.match(a.brand, lists.brands).exact && !(a.brand = await fromList('brands', a.brand))) return;
  for (const w of R.stock.articles.flatMap(a => a.rows)) for (const [i, c] of w.colours.entries()) if (!C.match(c, lists.colours).exact && !(w.colours[i] = await fromList('colours', c))) return;
  const o = R.b.order ? await col('orders').doc(R.b.order).get() : null, e = Rcv.toEntry(R, blank(), o && o.exists ? { id: o.id, ...o.data() } : null, lists.colours);
  if (e.photo && !(await col('photos').doc(R.id + '_' + e.photo).get()).exists) e.photo = ''; e.articles.forEach(a => a.rows.forEach(w => { if (w.sell || !w.code) return; const L = Object.values((items[w.code] || {}).batches || {}), l = L.filter(b => b.m === C.num(w.mrp)).pop(); if (l && l.r) w.sell = String(l.r); }));
  opened(R.id, {}); D = e; await saveDraft(); go('entry');
}
async function rOrder(){
  const box = $('#ro'); if (!box || !R.b.order) return; const id = R.b.order, o = orders.find(x => x.id === id); if (!o) return; const c = Order.came(o, (await cameFor([id]))[id]); if (view !== 'rcv' || !$('#ro') || R.b.order !== id) return;
  const L = Rcv.against(o, c.rest, R.stock.articles, lists.colours); $('#ro').innerHTML = `<div class="scroll"><table><tr><th>Ordered in ${esc(o.no)}</th><th class="right">Still to come</th><th class="right">Came now</th><th></th></tr>${L.map(x => `<tr><td>${esc(x.name)}</td><td class="right">${x.due || '–'}</td><td class="right">${x.came || '–'}</td><td>${!x.due ? '<span class="tag b">Not ordered</span>' : x.came > x.due ? `<span class="tag b">${x.came - x.due} extra</span>` : x.came < x.due ? `<span class="tag w">${x.due - x.came} short</span>` : '<span class="tag">✓</span>'}</td></tr>`).join('')}</table></div>${R.stock.articles.length ? '' : '<p class="muted small">“Came now” fills in after step 3.</p>'}`;
}

/* ---------- typing and tapping ---------- */
const rFind = el => { const a = R.stock.articles.find(x => x.aid === el.closest('[data-aid]')?.dataset.aid), w = a && a.rows.find(x => x.rid === el.closest('[data-rid]')?.dataset.rid); return { a, w }; };
const rRe = a => { const el = $(`[data-aid="${a.aid}"]`), x = document.createElement('div'); x.innerHTML = rArt(a, R.stock.articles.indexOf(a)); el.replaceWith(x.firstElementChild); rFoot(); };
const rOn = () => view === 'rcv' && R && R.status === 'open';
app.addEventListener('input', e => {
  if (!rOn()) return; const el = e.target, s = el.dataset;
  if (s.rg){ R.g[s.rg] = el.value; rKeep(); } else if (s.rb){ R.b[s.rb] = el.value; rKeep('b'); } else if (s.qt){ R.g.qc[s.qt] = { ...R.g.qc[s.qt], note: el.value }; rKeep(); }
  else { const { a, w } = rFind(el); if (!a) return; if (s.q !== undefined && w){ if (el.value.trim()) w.q[s.q] = el.value.trim(); else delete w.q[s.q]; $('[data-t=qty]', el.closest('tr')).textContent = C.qtyOf(w) || ''; const q = a.rows.reduce((x, y) => x + C.qtyOf(y), 0); $('[data-aq]', el.closest('[data-aid]')).textContent = q ? q + ' pairs' : ''; } else if (s.a) a[s.a] = el.value; else return;
    if (s.a === 'article') searchArt(el, a, () => { a.rows.forEach(x => x.mrp = ''); rKeep('stock'); rRe(a); $(`[data-aid="${a.aid}"] [data-a=mrp]`)?.focus(); }); rKeep('stock'); }
  rFoot();
});
app.addEventListener('change', async e => {
  if (!rOn()) return; const el = e.target, s = el.dataset, { a } = rFind(el);
  if (el.id === 'rp' && el.files[0]) return busy(null, async () => { const img = await shrink(el.files[0]), x = R, now = rid(), was = x.b.photo; await rSave(); await col('photos').doc(x.id + '_' + now).set({ img }); x.b.photo = now; if (R === x){ rKeep('b'); if ($('#rps')) $('#rps').textContent = 'Photo added'; } if (was) await col('photos').doc(x.id + '_' + was).delete(); });
  if (s.rb === 'supplierId'){ R.b.supplierName = (suppliers.find(x => x.id === el.value) || {}).name || ''; if (R.b.supplierName) R.g.supplierName = R.b.supplierName; R.b.order = ''; rKeep('b'); return rDraw(); } if (s.rb === 'order'){ rKeep('b'); return el.value ? rOrder() : $('#ro').innerHTML = ''; }
  if (!a) return; if (s.a === 'brand'){ const v = await fromList('brands', el.value); a.brand = v; el.value = v; rKeep('stock'); return rFoot(); }
  if (s.a === 'type'){ Object.assign(a, { ...blankArt(), aid: a.aid, mrp: '', type: el.value, article: el.value === 'Carry bags' ? 'Carry bag' : '', sizes: el.value === 'Carry bags' ? 'Carry bag' : el.value === 'Accessories' ? 'One size' : '' }); rKeep('stock'); return rRe(a); }
  if (['gender', 'sizes'].includes(s.a)){ if (s.a === 'gender') a.sizes = ''; const ok = sizesOf(a); a.rows.forEach(x => Object.keys(x.q).forEach(k => ok.includes(k) || delete x.q[k])); rKeep('stock'); rRe(a); }
});
app.addEventListener('toggle', e => { if (e.target.dataset && e.target.dataset.how) store.set('how' + e.target.dataset.how, e.target.open); }, true);
app.addEventListener('click', async e => {
  if (!rOn()) return; const b = e.target.closest('button'); if (!b) return; const s = b.dataset;
  if (s.st) return rGo(+s.st); if (s.bill){ R.b.bill = s.bill; rKeep('b'); $$('[data-bill]').forEach(x => x.classList.toggle('on', x === b)); return rFoot(); }
  if (s.qr){ R.g.qc = R.g.qc || {}; R.g.qc[s.qr] = { note: '', ...R.g.qc[s.qr], r: s.v }; rKeep(); const L = b.closest('.qline'); $$('.pick', L).forEach(x => x.classList.toggle('on', x === b)); const i = $('input', L); i.classList.toggle('hidden', s.v !== 'fail'); if (s.v === 'fail') i.focus(); return rFoot(); }
  if (b.id === 'rs'){ const x = R, n = await supplierForm(); if (n && R === x){ R.b.supplierId = n.id; R.b.supplierName = R.g.supplierName = n.name; rKeep('b'); rDraw(); } return; }
  if (b.id === 'raa'){ const p = R.stock.articles[R.stock.articles.length - 1], n = { ...blankArt(), mrp: '', brand: p && p.type !== 'Carry bags' ? p.brand : '' }; R.stock.articles.push(n); rKeep('stock'); rDraw(); return $(`[data-aid="${n.aid}"] [data-a=article]`)?.focus(); }
  if (!s.rd) return; const { a, w } = rFind(b);
  if (s.rd === 'delart'){ if (await sure('Remove this article?', 'Remove')){ R.stock.articles = R.stock.articles.filter(x => x !== a); rKeep('stock'); rDraw(); } return; }
  if (s.rd === 'addrow') a.rows.push(blankRow()); if (s.rd === 'del') a.rows = a.rows.filter(x => x !== w);
  if (s.rd === 'colour'){ const v = await pickColours(w.colours); if (!v || !R) return; if (C.colourKey(v) !== C.colourKey(w.colours)){ w.code = ''; w.fix = false; } w.colours = v; }
  if (s.rd === 'unlock'){ if (!await sure('Use this as a different, new article?', 'Yes, new article')) return; a.lock = {}; a.img = ''; a.rows.forEach(x => { x.code = ''; x.fix = false; }); }
  rKeep('stock'); rRe(a); if (s.rd === 'colour' || s.rd === 'addrow'){ const r = s.rd === 'addrow' ? a.rows[a.rows.length - 1] : w; $(`[data-rid="${r.rid}"] ${s.rd === 'addrow' ? '.cbtn' : '[data-q]'}`)?.focus(); }
});
