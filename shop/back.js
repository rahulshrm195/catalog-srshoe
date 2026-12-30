/* SR Shoes shop app: pairs coming back, credit notes, damaged pairs and carry bags. The money is worked out in billcore.js. */
const REASONS = ['Size', 'Not liked', 'Damaged', 'Other'];

/* ---------- finding the old bill: number, mobile or amount ---------- */
async function findBills(text){
  const t = text.trim().toUpperCase().replace(/^₹\s*/, ''), no = /^\d+$/.test(t) ? (till ? till.series : SERIES) + '-' + t : t, local = await Box.all('bills'), n = C.okNum(t) ? C.num(t) : -1, L = new Map();
  const fits = b => b.no === no || b.mobile === t || (n > 0 && b.total === n);
  if (!offNow()) (await Promise.all([col('bills').doc(no.replace(/\//g, '')).get().then(s => s.exists ? [s.data()] : []), ...(/^\d{10}$/.test(t) ? [col('bills').where('mobile', '==', t).get().then(s => s.docs.map(d => d.data()))] : []), ...(n > 0 ? [col('bills').where('total', '==', n).get().then(s => s.docs.map(d => d.data()))] : [])])).flat().forEach(b => L.set(b.no, b));
  local.filter(b => fits(b) && !L.has(b.no) && (offNow() || !b.sent)).forEach(b => L.set(b.no, b));
  const out = [...L.values()].sort((a, b) => a.madeAt < b.madeAt ? 1 : -1), exact = out.find(b => b.no === no); return exact && /^[A-Z]/.test(t) ? [exact] : out.slice(0, 12);
}
const pickBill = L => ask(`<h2>Which bill?</h2>${L.map(b => `<button value="${esc(b.no)}" style="display:block;width:100%;text-align:left;margin:6px 0"><b>${esc(b.no)}</b> · ${C.money(b.total)} · ${nice(b.day)}${b.name ? ' · ' + esc(b.name) : ''}<br><span class="muted small">${esc(b.lines.map(l => l.name + ' ' + l.size).join(', ').slice(0, 90))}</span></button>`).join('')}<button value="">Close</button>`);
async function startBack(no){
  if (B.back) return toast('This bill already has pairs coming back. Save it first, or remove them', true);
  let t = no || '';
  if (!t){ const v = await ask(`<h2>Exchange or return</h2><p class="muted">Scan the barcode at the bottom of the old bill, or type the bill number, mobile number or amount.${LIVE ? '' : ' A practice bill has no barcode and can’t be exchanged, because nothing was sold.'}</p><input id="xq" autocomplete="off" aria-label="Old bill"><div class="row" style="margin-top:14px"><button class="main" value="find">Find</button><button value="sibi">Old SiBi bill</button><button value="none">No bill</button><span style="flex:1"></span><button value="">Cancel</button></div>`, d => { $('#xq', d).oninput = e => t = e.target.value; $('#xq', d).focus(); });
    if (!v || view !== 'billing') return; if (v !== 'find') return oldBack(v); if (!t.trim()) return; }
  await busy(null, async () => { const L = await findBills(t), pick = L.length === 1 ? L[0].no : L.length ? await pickBill(L) : ''; if (!L.length) return toast('No bill found. Try the mobile number or the amount' + (offNow() ? '. Without internet only bills made on this PC are found' : ''), true); if (pick && view === 'billing') openBack(L.find(b => b.no === pick)); });
}
function openBack(b){
  if (b.cancelled) return toast(b.no + ' was cancelled', true); if (b.dup) return toast(b.no + ' is not counted, so nothing can come back on it. Use ' + b.dup.of, true); const ret = b.ret || {};
  const lines = b.lines.map(l => { const k = l.bar || l.id; return { k, code: l.code, bar: l.bar, name: l.name, size: l.size, p: b.can[k].p, left: l.qty - (ret[k] || 0), take: 0, cond: '', nosticker: false, disc: l.net < C.r2(l.rate * l.qty) - .5 }; }).filter(l => l.left > 0);
  if (!lines.length) return toast(`Every pair of ${b.no} came back already${b.lastRet ? ', in ' + b.lastRet : ''}`, true);
  B.back = { src: 'bill', no: b.no, old: '', day: b.day, mode: 'back', max: C.r2(b.total - (b.retTotal || 0)), lines }; if (!B.mobile) B.mobile = b.mobile; if (!B.name) B.name = b.name; if (!B.sm) B.sm = b.sm; if (b.pay.due) B.give = 'due'; store1(); drawBill();
}
/* A SiBi bill, or no bill at all: what comes back is typed by hand and goes on the owner's list. */
async function oldBack(kind){
  if (offNow()) return toast('No internet. Only bills made on this PC can be exchanged now', true);
  const f = { old: '', day: '', code: '', name: '', size: '', p: '', cond: '' }, sibi = kind === 'sibi', far = Bill.addDays(today(), -60);
  const v = await ask(`<h2>${sibi ? 'Old SiBi bill' : 'No bill'}</h2><p class="muted">${sibi ? 'Look at the paper bill and fill this in.' : 'Only the owner can allow this. Fill in the pair and send it.'}</p><div class="grid">${sibi ? `<label>SiBi bill number<input data-o="old" required></label><label>Bill date<input type="date" data-o="day" min="${far}" max="${today()}" required></label>` : ''}<label>Item code or barcode<input data-o="code" autocomplete="off"></label><label>Brand, name and colour<input data-o="name" required></label><label>Size<input data-o="size" required></label><label>Price paid ₹<input data-o="p" inputmode="decimal" required></label><label>Why<select data-o="cond" required>${opt(REASONS, '')}</select></label></div><p class="small" id="on"></p><div class="row" style="margin-top:12px"><button class="main" value="yes">Add</button><button value="" formnovalidate>Cancel</button></div>`, d => { $$('[data-o]', d).forEach(i => i.oninput = () => { f[i.dataset.o] = i.value.trim(); if (i.dataset.o !== 'code') return; const t = f.code.toUpperCase(), bar = Shelf.bars.has(t) ? t : '', it = itemOf(bar ? Shelf.bars.get(t) : t); if (!it) return; const x = bar && it.batches[bar]; f.name = $('[data-o=name]', d).value = nameOf(it); if (x) f.size = $('[data-o=size]', d).value = x.s; }); });
  if (!v || view !== 'billing') return; if (!C.okNum(f.p) || C.num(f.p) <= 0) return toast('Type the price as a number. Nothing was added', true);
  await busy(null, async () => { const old = sibi ? C.key(f.old) : '', t = f.code.toUpperCase(), bar = Shelf.bars.has(t) ? t : '', it = itemOf(bar ? Shelf.bars.get(t) : t), again = !!old && (await col('oldrets').doc(old).get()).exists; if (sibi && !old) throw { message: 'Type the SiBi bill number' }; if (again) toast('This SiBi bill had a return before. The owner will be asked', true);
    B.back = { src: kind, no: '', old, again, day: f.day, mode: 'new', max: 0, lines: [{ k: bar || rid(), code: it ? it.code : '', bar, name: C.tidy(f.name), size: f.size.toUpperCase(), p: C.r2(C.num(f.p)), left: 1, take: 1, cond: f.cond, nosticker: false, disc: false }] }; store1(); drawBill(); });
}
function backScan(bar){
  const it = Shelf.map[Shelf.bars.get(bar)]; backMark(B.back.lines.find(x => x.bar === bar), nameOf(it), it.batches[bar].s);
}
function backMark(l, name, size){
  if (!l){ beep(); return toast(`${name}, size ${size} is not on ${B.back.no}. For a new pair, press “Now the new pairs”`, true); }
  if (l.take >= l.left){ beep(); return toast('That pair is already marked. For a new pair, press “Now the new pairs”', true); } l.take++; l.nosticker = false; store1(); drawBack(); billSide(); $('#scan').focus();
}
function drawBack(){
  const box = $('#back'), k = B.back; if (!box) return; if (!k){ box.innerHTML = ''; return; } const late = k.day ? Bill.daysBetween(k.day, today()) : 0;
  box.innerHTML = `<div class="card scroll"><div class="row"><h2>Coming back ${k.no ? 'from ' + esc(k.no) : k.old ? 'from SiBi bill ' + esc(k.old) : 'without a bill'}</h2>${k.day ? `<span class="tag ${late > Bill.RETURN_DAYS ? 'b' : ''}">${late === 0 ? 'bought today' : late + (late === 1 ? ' day ago' : ' days ago')}</span>` : ''}<span style="flex:1"></span><button class="link danger" id="xo">Remove</button></div>
    ${k.src === 'bill' ? `<div class="chips"><button class="chip ${k.mode === 'back' ? 'on' : ''}" data-bm="back">1. Scan pairs coming back</button><button class="chip ${k.mode === 'new' ? 'on' : ''}" data-bm="new">2. Now the new pairs</button></div>` : ''}
    <table>${k.lines.map((l, i) => `<tr><td><b>${esc(l.name)}</b><br><span class="muted small">${esc(l.code || 'no code')}, size ${esc(l.size)}, paid ${C.money(l.p)}${l.nosticker ? ', <b class="bad">sticker missing</b>' : ''}</span></td><td>${l.take ? `<span class="tag">${l.take} of ${l.left} back</span>` : `<button data-bt="${i}">${l.bar ? 'Sticker missing' : 'This pair'}</button>`}</td><td>${l.take ? `<select data-bc="${i}" aria-label="Why ${esc(l.name)} comes back" style="width:120px">${opt(REASONS, l.cond, 'Why?')}</select>` : ''}</td><td>${l.take && k.src === 'bill' ? `<button class="link" data-bx="${i}">Undo</button>` : ''}</td></tr>`).join('')}</table></div>`;
  const re = () => { store1(); drawBack(); billSide(); $('#scan').focus(); };
  $('#xo').onclick = () => { if (!B.lines.length) cleared(B, 'Return was started and dropped'); B.back = null; B.give = 'note'; store1(); if (!B.lines.length) B = newBill(); drawBill(); }; $$('[data-bm]').forEach(b => b.onclick = () => { k.mode = b.dataset.bm; re(); });
  $$('[data-bt]').forEach(b => b.onclick = () => { const l = k.lines[b.dataset.bt]; l.take = 1; l.nosticker = !!l.bar; re(); }); $$('[data-bx]').forEach(b => b.onclick = () => { const l = k.lines[b.dataset.bx]; l.take = 0; l.cond = ''; l.nosticker = false; re(); });
  $$('[data-bc]').forEach(b => b.onchange = () => { k.lines[b.dataset.bc].cond = b.value; re(); });
}

/* ---------- credit notes and udhaar in a bill ---------- */
const custs = {};
async function loadCust(m){ if (!/^[6-9]\d{9}$/.test(m) || offNow() || !B) return; try { const s = await col('customers').doc(m).get(); custs[m] = s.exists ? s.data() : { bal: 0, limit: 0, name: '' }; if (view === 'billing' && B && B.mobile === m){ if (!B.name && custs[m].name){ B.name = custs[m].name; if ($('#cname')) $('#cname').value = B.name; } billSide(); loadHist(m); } } catch (e){ console.warn('customer', e.message); } }
const noteProblem = s => { if (!s.exists) return 'No credit note with this number'; const n = s.data(); return n.void ? 'This credit note was cancelled' : n.usedIn ? `This credit note was already used in ${n.usedIn}` : n.until < today() ? `This credit note ended on ${nice(n.until)}` : ''; };
async function useNote(no){
  if (offNow()) return toast('No internet. Credit notes have to wait', true); if (B.note) return toast('One credit note per bill', true);
  if (!no){ let t = ''; const v = await ask(`<h2>Credit note</h2><label>Scan it or type its number<input id="nn" autocomplete="off" placeholder="CN-…"></label><div class="row" style="margin-top:12px"><button class="main" value="yes">Use</button><button value="">Cancel</button></div>`, d => $('#nn', d).oninput = e => t = e.target.value.trim().toUpperCase()); if (!v || !t) return; no = /^\d+$/.test(t) ? `CN-${till.series}-${t}` : t.startsWith('CN-') ? t : 'CN-' + t; }
  await busy(null, async () => { const s = await col('notes').doc(no.replace(/\//g, '')).get(), p = noteProblem(s); if (p) throw { message: p }; const n = s.data(); B.note = { no: n.no, amount: n.amount, until: n.until }; if (!B.name) B.name = n.name; if (!B.mobile) B.mobile = n.mobile; store1(); drawBill(); toast('Credit note of ' + C.money(n.amount) + ' added'); });
}

/* ---------- damaged pairs (the owner decides) ---------- */
VIEWS.damaged = async () => {
  const L = (await col('damaged').where('status', '==', 'new').get()).docs.map(d => ({ id: d.id, ...d.data() })); if (view !== 'damaged') return;
  app.innerHTML = `<h1>Damaged pairs</h1><p class="muted">These pairs came back faulty and are not in stock.</p>${L.length ? L.map((x, i) => `<div class="card"><b>${esc(x.name)}</b>, size ${esc(x.size)} × ${x.q}<br><span class="muted small">${esc(x.code || 'no code')}, came back in ${esc(x.bill)} on ${nice(x.day)}, sold at ${C.money(x.paid)}</span>${can.owner() ? `<div class="row" style="margin-top:10px"><button data-dm="${i}" data-to="supplier">Return to supplier</button>${x.bar ? `<button data-dm="${i}" data-to="cheap">Sell cheaper</button>` : ''}<button data-dm="${i}" data-to="off">Write off</button></div>` : ''}</div>`).join('') : '<div class="card muted">No damaged pairs.</div>'}`;
  $$('[data-dm]').forEach(b => b.onclick = () => damagedTo(L[b.dataset.dm], b.dataset.to));
};
async function damagedTo(x, to){
  let t = ''; const text = { supplier: 'Return to the supplier', cheap: 'Sell it cheaper', off: 'Write it off as a loss' }[to];
  const v = await ask(`<h2>${text}</h2><p>${esc(x.name)}, size ${esc(x.size)} × ${x.q}</p><label>${to === 'cheap' ? 'New selling price ₹' : 'Note'}<input id="dt" ${to === 'cheap' ? 'inputmode="decimal" required' : ''}></label><div class="row" style="margin-top:12px"><button class="main" value="yes">Save</button><button value="" formnovalidate>Cancel</button></div>`, d => $('#dt', d).oninput = e => t = e.target.value.trim()); if (!v) return;
  if (to === 'cheap' && (!C.okNum(t) || C.num(t) <= 0)) return toast('Type the price as a number', true);
  await busy(null, async () => { let made = null; await allOrNothing(async tx => { made = null; const ref = col('damaged').doc(x.id), T = FV.serverTimestamp(), [s, it, cn, co] = await Promise.all([tx.get(ref), ...(to === 'cheap' ? [tx.get(col('items').doc(x.code)), tx.get(col('counters').doc('main')), tx.get(col('costs').doc(x.code))] : [])]); if (s.data().status !== 'new') throw { message: 'This pair was already dealt with' };
      if (to === 'cheap'){ // its own barcode and price, so it never mixes with good pairs
        const n = cn.exists ? cn.data() : { purchase: 1000, item: 1000, barcode: 20000000 }, batches = JSON.parse(JSON.stringify(it.data().batches)), old = batches[x.bar], bar = String(++n.barcode), k = co.exists ? co.data()[x.bar] : null; batches[bar] = { ...old, q: x.q, r: C.num(t), dmg: true }; tx.set(cn.ref, n); tx.update(it.ref, { batches, updatedAt: T }); if (k && k.q) tx.update(co.ref, { [bar]: { v: C.r2(k.v / k.q * x.q), q: x.q } });
        made = { no: 'damaged pair', lines: [{ ...it.data(), code: x.code, name: x.name, type: 'Footwear', moves: [{ id: bar, size: x.size, qty: x.q, mrp: old.m, sell: C.num(t) }] }] }; }
      tx.update(ref, { status: to, note: t, doneAt: T }); tx.set(col('log').doc(), log('damaged', `Damaged ${x.name} size ${x.size}: ${text.toLowerCase()}${t ? ' (' + (to === 'cheap' ? C.money(C.num(t)) : t) + ')' : ''}`)); });
    toast('Saved'); made ? go('stickers', made) : go('damaged'); });
}

/* ---------- carry bags ---------- */
const LOW_BAGS = 50, bagStock = () => Object.entries((Shelf.map && Shelf.map.BAG || {}).batches || {}).map(([bar, b]) => ({ bar, size: b.s, q: Shelf.left('BAG', bar) })), lowBags = () => bagStock().filter(b => b.q < LOW_BAGS);
VIEWS.bags = async () => {
  await loadItems(true); const S = bagStock(), L = (await col('bagouts').orderBy('at', 'desc').limit(20).get()).docs.map(d => d.data({ serverTimestamps: 'estimate' })); if (view !== 'bags') return;
  app.innerHTML = `<div class="row"><h1>Carry bags</h1><span style="flex:1"></span>${S.length && me.role !== 'accountant' ? '<button class="main" id="bo">Torn or extra bag</button>' : ''}</div><div class="card">${S.length ? `<table>${S.map(b => `<tr><td><b>${esc(b.size)}</b></td><td class="right">${b.q} left</td><td>${b.q < LOW_BAGS ? '<span class="tag b">Order more</span>' : ''}</td></tr>`).join('')}</table>` : '<p class="muted">No bags bought in this app yet. Enter them as a purchase, type Carry bags.</p>'}</div>${L.length ? `<div class="card"><h2>Torn and extra</h2><table>${L.map(x => `<tr><td>${when(x.at)}</td><td>${x.q} ${esc(x.size)}</td><td>${esc(x.reason)}</td><td class="muted">${esc(x.byName)}</td></tr>`).join('')}</table></div>` : ''}`;
  if ($('#bo')) $('#bo').onclick = async () => { const f = { bar: S[0].bar, q: '1', reason: '' }; const v = await ask(`<h2>Torn or extra bag</h2><div class="grid"><label>Size<select data-b="bar">${S.map(b => `<option value="${b.bar}">${esc(b.size)}</option>`).join('')}</select></label><label>How many<input data-b="q" value="1" inputmode="numeric" pattern="[0-9]{1,3}"></label></div><label style="margin-top:10px">Reason<input data-b="reason" required placeholder="Torn, extra bag for the customer…"></label><div class="row" style="margin-top:12px"><button class="main" value="yes">Save</button><button value="" formnovalidate>Cancel</button></div>`, d => $$('[data-b]', d).forEach(i => i.oninput = () => f[i.dataset.b] = i.value.trim())); const q = parseInt(f.q, 10); if (!v) return; if (!q || !f.reason) return toast('Type how many and the reason', true);
    await busy(null, async () => { const ref = col('bagouts').doc(); await allOrNothing(async tx => { const it = await tx.get(col('items').doc('BAG')), batches = JSON.parse(JSON.stringify(it.data().batches)), T = FV.serverTimestamp(); batches[f.bar].q -= q; tx.update(it.ref, { batches, lastOut: ref.id, updatedAt: T }); tx.set(ref, { bar: f.bar, size: batches[f.bar].s, q, reason: f.reason, by: me.staffId, byName: me.name, at: T }); }); toast('Saved'); go('bags'); }); };
};
