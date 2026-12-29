/* SR Shoes shop app: billing. A bill is saved on this PC first and sent to the database after, so the counter never waits for the internet. */
const LIVE = false; // while SiBi is still the real billing, bills are numbered TR-1001… and the receipt says TRIAL
const SERIES = LIVE ? 'SR' : 'TR', UNIT = n => n + (n === 1 ? ' pair' : ' pairs');
const timeout = (p, ms) => Promise.race([p, new Promise((ok, no) => setTimeout(() => no({ code: 'unavailable', message: 'No internet' }), ms))]);
const noNet = e => ['unavailable', 'auth/network-request-failed', 'deadline-exceeded'].includes(e && e.code);
const beep = () => { try { const a = beep.a = beep.a || new AudioContext(), o = a.createOscillator(); o.frequency.value = 220; o.connect(a.destination); o.start(); o.stop(a.currentTime + .25); } catch {} };

/* ---------- items kept on this PC ---------- */
const Shelf = {
  map: null, last: 0, cat: [], bars: new Map(), byCode: new Map(), index: null, shop: {}, pend: {},
  async load(){ if (this.map) return; this.map = {}; (await Box.all('items')).forEach(i => this.map[i.code] = i); this.last = await Box.meta('itemsAt') || 0; this.shop = await Box.meta('shop') || {}; this.cat = await Box.all('cat'); this.reindex(); },
  reindex(){ this.index = null; this.bars = new Map(); Object.values(this.map).forEach(i => Object.keys(i.batches || {}).forEach(b => this.bars.set(b, i.code))); this.byCode = new Map(this.cat.map(p => [p.id, p])); },
  async take(docs){ // items changed since the last download
    const rows = docs.filter(d => !d.metadata.hasPendingWrites).map(d => { const { updatedAt, ...x } = d.data(); return { ...x, code: d.id, t: updatedAt ? updatedAt.toMillis() : 0 }; }).filter(x => x.t >= ((this.map[x.code] || {}).t || 0)); if (!rows.length) return;
    rows.forEach(x => { this.map[x.code] = x; this.last = Math.max(this.last, x.t); Object.keys(x.batches || {}).forEach(b => this.bars.set(b, x.code)); }); this.index = null;
    await Box.put('items', rows); await Box.meta('itemsAt', this.last);
  },
  // Ten minutes of overlap, so an item saved while another was being read is never missed.
  query(){ const c = col('items'); return this.last ? c.where('updatedAt', '>', firebase.firestore.Timestamp.fromMillis(this.last - 6e5)) : c; },
  async refresh(){ await this.load(); await this.take((await this.query().get()).docs); return this.map; },
  async settings(){ const s = await col('settings').doc('shop').get(), x = s.exists ? s.data() : {}; if ((x.epoch || 0) !== (this.shop.epoch || 0)){ this.map = {}; this.last = 0; await Box.replace('items', []); await Box.meta('itemsAt', 0); this.reindex(); } this.shop = x; await Box.meta('shop', x); },
  async catalog(){ const L = await loadCatalog(); if (L.length && L !== this.from){ this.from = L; this.cat = L; this.reindex(); await Box.replace('cat', L); } },
  left(code, bar){ const b = ((this.map[code] || {}).batches || {})[bar]; return b ? b.q - (this.pend[bar] || 0) : 0; }
};

/* ---------- login without internet: only staff who already logged in on this PC ---------- */
const enc = s => new TextEncoder().encode(s);
async function pinMark(salt, pin){ // slow on purpose, and tied to a key that can't be copied out of this browser
  let k = await Box.meta('pinkey'); if (!k){ k = await crypto.subtle.generateKey({ name: 'HMAC', hash: 'SHA-256' }, false, ['sign']); await Box.meta('pinkey', k); }
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc(salt), iterations: 400000 }, await crypto.subtle.importKey('raw', enc(pin), 'PBKDF2', false, ['deriveBits']), 256);
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', k, bits))].map(b => b.toString(16).padStart(2, '0')).join('');
}
let away = null; // { email, pin } of someone who logged in without internet; forgotten at Lock
async function rememberPin(u, email, pin){ const L = await Box.meta('locks') || {}, salt = rid() + rid(), { uid, name, role, staffId, active } = me; L[u] = { email, salt, mark: await pinMark(salt, pin), me: { uid, name, role, staffId, active }, bad: 0 }; await Box.meta('locks', L); }
async function offlineLogin(u, pin){
  const L = await Box.meta('locks') || {}, x = L[u]; if (!x) throw { message: 'No internet. This login has not been used on this PC before, so it needs the internet' };
  if (x.until > Date.now()) throw { message: 'Too many wrong tries. Wait a few minutes' };
  if (await pinMark(x.salt, pin) !== x.mark){ x.bad++; if (x.bad >= 5){ x.bad = 0; x.until = Date.now() + 3e5; } await Box.meta('locks', L); throw { message: 'Wrong PIN or password' }; }
  x.bad = 0; await Box.meta('locks', L); stop(); away = { email: x.email, pin }; me = { ...x.me, offline: true }; await start();
}
/* The internet is back: log in properly behind the scenes, without touching the bill on screen. */
let joining = false;
async function rejoin(){
  if (joining || !me || !me.offline || !navigator.onLine) return; joining = true; const who = me;
  try {
    if (!auth.currentUser){ if (!away) return; await auth.setPersistence(firebase.auth.Auth.Persistence.SESSION); await auth.signInWithEmailAndPassword(away.email, away.pin); }
    const u = auth.currentUser, s = await timeout(col('users').doc(u.uid).get({ source: 'server' }), 8000); if (me !== who) return;
    if (!s.exists || !s.data().active){ loginScreen.msg = 'This login is switched off. Ask the owner.'; return lock(); }
    if (!['owner', 'accountant'].includes(s.data().role)) await openSession(u);
    if (me !== who) return; me = { uid: u.uid, ...s.data() }; away = null; await connect(); if (view === 'home') go('home');
  } catch (e){ if (!noNet(e)){ console.warn('rejoin', e.code || e.message); if (/^auth\/(invalid|wrong|user)/.test(e.code || '') && me === who){ loginScreen.msg = 'The PIN was changed. Log in again'; lock(); } } } finally { joining = false; }
}
setInterval(rejoin, 5000); addEventListener('online', () => { header(); rejoin(); sendBills(); }); addEventListener('offline', () => header());

/* ---------- start of billing for this login ---------- */
let till = null, unsent = [], sendErr = '', asks = {}; const canBill = () => me && me.role !== 'accountant' && !!store.get('device');
async function billStart(){ // from what this PC has; needs no internet
  await Shelf.load(); till = await Box.meta('till') || null; await countUnsent(); if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
}
async function billConnect(){ // with internet
  await Shelf.settings(); const dev = store.get('device');
  if (canBill()){
    const mine = await col('series').where('device', '==', dev).get(), s = mine.docs.find(d => d.data().active !== false);
    if (s && (!till || till.series !== s.id || (!unsent.length && s.data().last > till.last))){ if (till && till.series !== s.id && unsent.length) sendErr = 'Bills of the old number series are still waiting'; else { till = { series: s.id, last: s.data().last, device: dev }; await Box.meta('till', till); } }
    if (Object.values(people).length){ await Box.meta('people', Object.values(people).map(({ uid, name, role, staffId, active, replaced }) => ({ uid, name, role, staffId, active: !!active, replaced: !!replaced })));
      const L = await Box.meta('locks') || {}; let n = 0; Object.keys(L).forEach(k => { const p = people[L[k].me.uid]; if (!p || !p.active || p.replaced){ delete L[k]; n++; } }); if (n) await Box.meta('locks', L); }
    listen(Shelf.query(), s => Shelf.take(s.docChanges().filter(c => c.type !== 'removed').map(c => c.doc)).then(() => { if (view === 'billing') billLines(); }));
    listen(col('discasks').where('day', '==', today()), s => { asks = {}; s.forEach(d => asks[d.id] = d.data()); if (view === 'billing') billSide(); });
    Shelf.catalog().catch(e => console.warn('catalog', e.message)); sendBills();
  }
}
async function countUnsent(){ const out = await Box.all('out'); unsent = (await Promise.all(out.map(o => Box.get('bills', o.no)))).filter(Boolean); Shelf.pend = {}; unsent.forEach(b => Object.values(b.sold).forEach(s => Object.entries(s).forEach(([k, q]) => Shelf.pend[k] = (Shelf.pend[k] || 0) + q))); header(); }
const netTag = () => { const n = unsent.length, off = !navigator.onLine || (me && me.offline); return sendErr ? `<span class="tag b" title="${esc(sendErr)}">${n} bill${n === 1 ? '' : 's'} could not be sent: ${esc(sendErr)}</span>` : off ? `<span class="tag w">No internet${n ? ` · ${n} bill${n === 1 ? '' : 's'} not sent yet` : ''}</span>` : n ? `<span class="tag w">Sending ${n} bill${n === 1 ? '' : 's'}</span>` : ''; };

/* ---------- sending bills, oldest first ---------- */
let sending = false;
async function sendBills(){
  if (sending || !me || me.offline || !auth.currentUser || me.role === 'accountant') return; sending = true;
  try { for (;;){ const o = (await Box.all('out')).sort((a, b) => a.n - b.n)[0]; if (!o || !me || me.offline) break; const rec = await Box.get('bills', o.no); await sendBill(rec);
      await Box.tx(['bills', 'out'], x => { x.bills.put({ ...rec, sent: true, photos: {} }); x.out.delete(o.n); }); sendErr = ''; await countUnsent(); } }
  catch (e){ if (!noNet(e) && me){ console.warn('send bill', e.code || e.message); sendErr = why(e); } header(); }
  finally { sending = false; }
}
setInterval(() => unsent.length && sendBills(), 15000);
async function sendBill(rec){
  const { photos, sent, ...b } = rec, ref = col('bills').doc(rec.no), sref = col('series').doc(rec.series);
  await allOrNothing(async tx => {
    const codes = Object.keys(b.sold), [old, ...its] = await Promise.all([tx.get(ref), ...codes.map(c => tx.get(col('items').doc(c)))]);
    if (old.exists){ if (old.data().uid === b.uid) return; throw { message: 'number ' + b.no + ' is already used by another bill. Ask the owner' }; } // sent before, only the answer was lost
    tx.set(ref, { ...b, sentBy: me.staffId, at: FV.serverTimestamp() }); tx.update(sref, { last: b.seq });
    its.forEach((s, i) => { const batches = JSON.parse(JSON.stringify(s.data().batches)); Object.entries(b.sold[codes[i]]).forEach(([k, q]) => batches[k].q -= q); tx.update(s.ref, { batches, lastBill: b.no, updatedAt: FV.serverTimestamp() }); });
    Object.entries(photos || {}).forEach(([k, img]) => tx.set(col('billphotos').doc(b.no + '_' + k), { img }));
    const L = b.lines, notes = [...L.filter(l => l.unknown).map(l => `Not in the system: ${l.name}, size ${l.size}, ${C.money(l.rate)}${l.photo ? '' : ' (no photo)'}`), ...L.filter(l => l.zero).map(l => `Sold without stock: ${l.name} (${l.code}), size ${l.size}, ${l.qty}`)];
    if (notes.length) tx.set(col('log').doc(), log('check', `${b.no}: check these shoes. Bill by ${b.byName}`, { changes: notes, no: b.no }));
  });
}

/* ---------- the bill on screen ---------- */
let B = null, held = [], picked = 0, saving = false;
const newBill = () => ({ id: rid() + rid(), lines: [], disc: '', discType: '₹', sm: '', mobile: '', name: '', from: 'Shop', pay: { mode: 'Cash', received: '', cash: '', upi: '', card: '', ref: '', ok: false }, bags: null, held: false, by: me.staffId, t: Date.now() });
const bagsOf = b => b.bags || Bill.autoBags(b.lines), sellers = () => Object.values(people).filter(p => p.active && !p.replaced && ['counter', 'purchase', 'manager'].includes(p.role)).sort((a, b) => a.name.localeCompare(b.name));
const store1 = () => B && (B.lines.length ? Box.put('open', JSON.parse(JSON.stringify(B))) : Box.del('open', B.id)).catch(e => toast(why(e), true));
const changed = () => { store1(); billSide(); };
VIEWS.billing = async () => {
  if (!till) { app.innerHTML = `<h1>Billing</h1><div class="card"><p>${store.get('device') ? 'Billing is not started on this computer yet.' : 'Billing works only on the shop PC.'}</p><p class="muted">The owner starts it once, under Staff and shop PC, on the counter computer.</p></div>`; return; }
  const open = (await Box.all('open')).sort((a, b) => a.t - b.t); if (!B || !open.some(x => x.id === B.id)) B = open.find(x => !x.held && x.by === me.staffId) || newBill();
  B.held = false; held = open.filter(x => x.id !== B.id); picked = B.lines.length - 1; if (view === 'billing') drawBill();
};
function drawBill(){
  app.innerHTML = `<div class="row"><h1>Bill</h1>${LIVE ? '' : '<span class="tag w">Trial: also make the real bill in SiBi</span>'}<span style="flex:1"></span><button id="hold"></button><button data-go="bills">Bills</button></div>
  <div class="till"><div><div class="card"><label>Scan the sticker, or type a name or code <span class="small">(F2)</span><input id="scan" autocomplete="off" placeholder="Scan or type"></label><div class="res hidden" id="hits"></div><button class="link" id="unk">Shoe not in the system</button></div>
    <div class="card scroll" id="lines"></div>
    <div class="card"><div class="grid"><label>Customer mobile (optional)<input id="mobile" inputmode="numeric" maxlength="10" value="${esc(B.mobile)}"></label><label>Customer name (optional)<input id="cname" value="${esc(B.name)}"></label><label>Sale from<select id="from"><option>Shop</option><option ${B.from === 'srshoes.in' ? 'selected' : ''}>srshoes.in</option></select></label></div></div>
    <div class="card" id="bags"></div></div><div class="side"><div class="card" id="side"></div></div></div>`;
  $('#scan').oninput = hits; $('#unk').onclick = unknownShoe; $('#hold').onclick = holdKey;
  $('#mobile').oninput = async e => { B.mobile = e.target.value.trim(); store1(); if (/^\d{10}$/.test(B.mobile) && !B.name){ const b = B, x = (await Box.all('bills')).filter(r => r.mobile === b.mobile && r.name).pop(); if (x && B === b && !B.name){ B.name = $('#cname').value = x.name; store1(); } } };
  $('#cname').oninput = e => { B.name = e.target.value.trim(); store1(); }; $('#from').onchange = e => { B.from = e.target.value; store1(); };
  sideShell(); billLines(); $('#scan').focus();
}
function billLines(){
  const box = $('#lines'); if (!box || !B) return; if (box.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return billSide(); // don't pull the box away while someone types in it
  $('#hold').textContent = B.lines.length ? 'Hold (F4)' : `On hold: ${held.length} (F4)`;
  box.innerHTML = B.lines.length ? `<table class="bl"><tr><th></th><th>Item</th><th>Size</th><th class="right">MRP</th><th class="right">Rate</th><th>Qty</th><th>Discount</th><th class="right">Amount</th><th></th></tr>${B.lines.map((l, i) => `<tr data-l="${i}" class="${i === picked ? 'on' : ''}"><td>${l.img ? `<img class="th" src="${esc(l.img)}" alt="" onerror="this.style.visibility='hidden'">` : ''}</td><td><b>${esc(l.name)}</b><br><span class="muted small">${esc(l.code || 'not in the system')}</span><span data-z></span></td><td><b>${esc(l.size)}</b></td><td class="right">${l.mrp ? C.money(l.mrp) : '–'}</td><td class="right">${C.money(l.rate)}</td>
    <td><input data-lq value="${l.qty}" inputmode="numeric" aria-label="Quantity" style="width:52px"></td><td><span class="row" style="flex-wrap:nowrap;gap:4px"><input data-ld value="${esc(l.disc)}" inputmode="decimal" aria-label="Discount" style="width:64px"><select data-lt aria-label="Discount type" style="width:58px"><option>%</option><option ${l.discType === '₹' ? 'selected' : ''}>₹</option></select></span></td><td class="right"><b data-net></b></td><td><button class="link danger" data-lx aria-label="Remove ${esc(l.name)}">Remove</button></td></tr>`).join('')}</table>` : '<p class="muted center" style="padding:26px 0">Scan the first pair</p>';
  $$('[data-l]', box).forEach(tr => { const i = +tr.dataset.l, l = B.lines[i];
    tr.onclick = e => { picked = i; $$('[data-l]', box).forEach(x => x.classList.toggle('on', x === tr)); };
    $('[data-lq]', tr).oninput = e => { l.qty = /^\d+$/.test(e.target.value.trim()) ? +e.target.value : 0; changed(); }; $('[data-ld]', tr).oninput = e => { l.disc = e.target.value.trim(); changed(); };
    $('[data-lt]', tr).onchange = e => { l.discType = e.target.value; changed(); }; $('[data-lx]', tr).onclick = () => dropLine(i); });
  billSide();
}
function dropLine(i){ B.lines.splice(i, 1); if (!B.lines.length){ store1(); B = newBill(); shownTotal = null; return drawBill(); } // the next customer must not get this one's discount or salesman
  picked = Math.min(picked, B.lines.length - 1); store1(); if (document.activeElement) document.activeElement.blur(); billLines(); $('#scan').focus(); }
const shortOf = l => { if (l.unknown) return false; const q = B.lines.filter(x => l.bar ? x.bar === l.bar : x.code === l.code && x.size === l.size && !x.bar).reduce((s, x) => s + x.qty, 0); return q > (l.bar ? Shelf.left(l.code, l.bar) : oldStock(l.code, l.size)); };
const oldStock = (code, size) => (((Shelf.byCode.get(code) || {}).sizes || []).find(s => String(s.label) === size) || {}).stock || 0;
function sideShell(){ // boxes are drawn once per payment mode, so typing is never interrupted
  const p = B.pay, f = (k, l, x = '') => `<label>${l}<input data-pay="${k}" value="${esc(p[k])}" inputmode="decimal" ${x}></label>`, who = sellers();
  $('#side').innerHTML = `<h2>Salesman</h2><div class="chips" id="sm">${who.length ? who.map(s => `<button class="chip ${s.staffId === B.sm ? 'on' : ''}" data-sm="${s.staffId}">${esc(s.name)}</button>`).join('') : '<span class="muted">No staff added yet. The owner adds them.</span>'}</div>
   <label>Discount on the whole bill<span class="row" style="flex-wrap:nowrap;margin-top:3px"><input id="bd" value="${esc(B.disc)}" inputmode="decimal"><select id="bt" style="width:70px" aria-label="Discount type"><option>₹</option><option ${B.discType === '%' ? 'selected' : ''}>%</option></select></span></label>
   <div id="sum"></div><div class="chips" id="modes">${['Cash', 'UPI', 'Card', 'Split'].map(m => `<button class="chip ${m === p.mode ? 'on' : ''}" data-m="${m}">${m}</button>`).join('')}</div>
   <div class="grid">${p.mode === 'Split' ? f('cash', 'Cash ₹') + f('upi', 'UPI ₹') + f('card', 'Card ₹') : ''}${['Cash', 'Split'].includes(p.mode) ? f('received', 'Cash received ₹', 'placeholder="Exact"') : ''}${['Card', 'Split'].includes(p.mode) ? `<label>Card slip, last 4 digits<input data-pay="ref" value="${esc(p.ref)}" maxlength="4" inputmode="numeric"></label>` : ''}</div>
   <div id="qr" class="center"></div>${['UPI', 'Split'].includes(p.mode) ? `<label id="okl" style="margin:10px 0;font-size:15px"><input type="checkbox" data-ok ${p.ok ? 'checked' : ''}> I checked: the UPI money has arrived</label>` : ''}<div id="change"></div><div id="need"></div><button class="main big" id="save">Save and print (F8)</button>`;
  $$('[data-sm]').forEach(b => b.onclick = () => { B.sm = B.sm === b.dataset.sm ? '' : b.dataset.sm; $$('[data-sm]').forEach(x => x.classList.toggle('on', x.dataset.sm === B.sm)); changed(); });
  $$('[data-m]').forEach(b => b.onclick = () => { B.pay = { ...newBill().pay, mode: b.dataset.m }; sideShell(); changed(); const n = $('[data-pay]'); if (n) n.focus(); });
  $$('[data-pay]').forEach(i => i.oninput = () => { p[i.dataset.pay] = i.value.trim(); if (i.dataset.pay === 'upi' && p.ok){ p.ok = false; $('[data-ok]').checked = false; } changed(); }); if ($('[data-ok]')) $('[data-ok]').onchange = e => { p.ok = e.target.checked; changed(); };
  $('#bd').oninput = e => { B.disc = e.target.value.trim(); changed(); }; $('#bt').onchange = e => { B.discType = e.target.value; changed(); }; $('#save').onclick = () => saveBill();
}
const over = (b, c) => c.maxOff > Bill.LIMIT || c.off > c.gross * Bill.LIMIT / 100 + .01;
const allowed = (b, c) => { const a = asks[b.id]; return !!a && a.status === 'yes' && a.okRev === Bill.billMark(b) && a.total === c.total; };
let shownTotal = null;
function billSide(){
  if (!$('#sum') || !B) return; const c = Bill.calcBill(B), y = Bill.calcPay(B.pay, c.total);
  if (B.pay.mode === 'UPI' && B.pay.ok && shownTotal !== null && shownTotal !== c.total){ B.pay.ok = false; if ($('[data-ok]')) $('[data-ok]').checked = false; } shownTotal = c.total; // a new amount needs a new look at the phone
  c.L.forEach((x, i) => { const tr = $(`[data-l="${i}"]`), l = B.lines[i]; if (!tr) return; $('[data-net]', tr).textContent = C.money(C.r2(x.gross - x.off)); $('[data-z]', tr).innerHTML = shortOf(l) ? ' <span class="tag w">No stock shown. Check the size and sticker</span>' : ''; });
  $('#sum').innerHTML = `<div class="total" style="margin:12px 0 4px"><span>${UNIT(c.pairs)}</span><b>${C.money(c.gross)}</b>${c.off ? `<span>Discount (${C.r2(c.gross ? c.off / c.gross * 100 : 0)}%)</span><b>− ${C.money(c.off)}</b>` : ''}${c.roundOff ? `<span>Round-off</span><b>${C.money(c.roundOff)}</b>` : ''}</div><div class="pay"><span>To pay</span><b id="topay">${C.money(c.total)}</b></div>`;
  $('#change').innerHTML = y.change ? `<div class="box g pay"><span>Give back</span><b>${C.money(y.change)}</b></div>` : '';
  const up = y.upi, q = $('#qr'), want = up && Shelf.shop.upi ? Bill.upiLink(Shelf.shop.upi, up, 'SR Shoes') : ''; if (q.dataset.q !== want){ q.dataset.q = want; if (want){ const g = qrcode(0, 'M'); g.addData(want); g.make(); q.innerHTML = g.createSvgTag({ cellSize: 4, margin: 8, scalable: true }) + `<div><b>${C.money(up)}</b> to ${esc(Shelf.shop.upi)}</div>`; } else q.innerHTML = ''; }
  const a = asks[B.id], mark = Bill.billMark(B), need = over(B, c) && B.lines.length; let msg = '', btn = 'Save and print (F8)';
  if (need && !allowed(B, c)){ const same = a && a.rev === mark; btn = same && a.status === 'asked' ? 'Waiting for the owner' : 'Ask the owner (F8)'; msg = `<div class="box ${same && a.status === 'no' ? 'b' : ''}">${same && a.status === 'no' ? 'The owner said no to this discount.' : same && a.status === 'asked' ? 'The owner has been asked. You can put this bill on hold (F4) and serve the next customer.' : `More than ${Bill.LIMIT}% discount needs the owner’s yes.`}</div>`; if (me.role === 'owner'){ msg = `<div class="box">More than ${Bill.LIMIT}% discount. As the owner you can save it.</div>`; btn = 'Save and print (F8)'; } }
  else if (need) msg = '<div class="box g">The owner said yes to this discount.</div>';
  $('#need').innerHTML = msg; $('#save').textContent = btn; $('#save').disabled = saving || btn.startsWith('Waiting');
  const g = bagsOf(B), auto = !B.bags; $('#bags').innerHTML = `<div class="row"><b>Carry bag</b>${['Small', 'Medium', 'Large'].map(s => `<button class="chip ${g[s] ? 'on' : ''}" data-bag="${s}">${s}${g[s] > 1 ? ' × ' + g[s] : ''}</button>`).join('')}<button class="chip ${!Object.keys(g).length && B.lines.length ? 'on' : ''}" data-bag="">No bag</button><span class="muted small">${auto ? 'Picked by itself. Tap to change' : 'Tap again for one more'}</span></div>`;
  $$('[data-bag]').forEach(b => b.onclick = () => { const s = b.dataset.bag; if (!s) B.bags = {}; else if (!B.bags) B.bags = { [s]: 1 }; else B.bags = { ...B.bags, [s]: Math.min(9, (B.bags[s] || 0) + 1) }; changed(); });
}

/* ---------- finding and adding ---------- */
const nameOf = i => [i.brand, i.article, (i.colours || []).join('/')].filter(Boolean).join(' ');
function shelfIndex(){ if (Shelf.index) return Shelf.index; const own = Object.values(Shelf.map).filter(i => i.code !== 'BAG'), old = Shelf.cat.filter(p => !Shelf.map[p.id]);
  return Shelf.index = C.searchIndex([...own.map(i => ({ code: i.code, t: nameOf(i) + i.code })), ...old.map(p => ({ code: p.id, t: [p.displayName, p.rawName, p.brand, p.color, p.id].join('') }))], x => x.t); }
const itemOf = code => Shelf.map[code] || (Shelf.byCode.has(code) ? fromCatalog(Shelf.byCode.get(code)) : null);
function hits(){
  const t = $('#scan').value, words = t.toLowerCase().split(/\s+/).map(C.key).filter(Boolean), box = $('#hits'); if (words.join('').length < 2 || /^\d{5,}$/.test(t.trim())) return box.classList.add('hidden');
  const L = C.search(shelfIndex(), words, 12).map(x => itemOf(x.code)); box.classList.toggle('hidden', !L.length);
  box.innerHTML = L.map(i => `<button data-pick="${esc(i.code)}">${i.img ? `<img class="th" src="${esc(i.img)}" loading="lazy" alt="">` : '<span class="th"></span>'}<span><b>${esc(nameOf(i))}</b><br><span class="muted small">${esc(i.code)}</span></span></button>`).join(''); $$('[data-pick]', box).forEach(b => b.onclick = () => pickSize(b.dataset.pick));
}
function scanned(text){
  const t = text.trim(); if (!t) return; const clear = () => { $('#scan').value = ''; $('#hits').classList.add('hidden'); };
  if (Shelf.bars.has(t)){ clear(); const code = Shelf.bars.get(t); if (code === 'BAG') return; return addBatch(code, t); }
  const code = t.toUpperCase(); if (itemOf(code) && code !== 'BAG'){ clear(); return pickSize(code); }
  if (/^\d{6,}$/.test(t)){ clear(); beep(); return toast('Barcode ' + t + ' is not known. Type the name or code', true); }
  const first = $('#hits [data-pick]'); if (first && !$('#hits').classList.contains('hidden')) return first.click(); beep(); toast('Nothing found for “' + t + '”', true);
}
function addLine(n){
  const l = B.lines.find(x => !n.unknown && (n.bar ? x.bar === n.bar : !x.bar && x.code === n.code && x.size === n.size && x.rate === n.rate)); if (l){ l.qty++; picked = B.lines.indexOf(l); } else { B.lines.push({ id: rid(), qty: 1, disc: '', discType: '%', ...n }); picked = B.lines.length - 1; }
  if (document.activeElement && $('#lines').contains(document.activeElement)) document.activeElement.blur(); store1(); billLines(); $('#scan').focus(); const x = B.lines[picked]; if (shortOf(x)){ beep(); toast(`${x.name}, size ${x.size}: no stock shown. Check the size and sticker. You can still sell it`, true); }
}
const lineOf = i => ({ code: i.code, name: nameOf(i), type: i.type || (['Socks', 'Belts', 'Wallets', 'Kiwi', 'Lace'].includes(i.category) ? 'Accessories' : 'Footwear'), category: i.category || '', gender: i.gender || '', img: i.img || '' });
function addBatch(code, bar){ const i = Shelf.map[code], b = i.batches[bar]; addLine({ ...lineOf(i), bar, size: b.s, mrp: b.m, rate: b.r }); }
/* Sizes bought in this app first, then the old SiBi stock from the catalog list. */
async function pickSize(code){
  const i = itemOf(code), p = Shelf.byCode.get(code), order = Object.values(C.SIZE_LISTS).flat(), pos = s => { const n = order.indexOf(s); return n < 0 ? 999 + (parseFloat(s) || 0) : n; }, bs = Object.entries(i.batches || {}).map(([bar, b]) => ({ bar, size: b.s, mrp: b.m, rate: b.r, q: Shelf.left(code, bar) })).sort((a, b) => pos(a.size) - pos(b.size) || a.mrp - b.mrp);
  const old = ((p && p.sizes) || []).filter(s => typeof s === 'object').map(s => ({ bar: '', size: String(s.label), mrp: 0, rate: s.price || p.priceMin || 0, q: s.stock || 0 })), any = (p && p.priceMin) || (bs[0] || {}).rate || 0, two = new Set(bs.map(b => b.mrp)).size > 1; let own = '';
  const btn = (s, n, k) => `<button value="${k}${n}" class="sz ${s.q > 0 ? '' : 'none'}" ${s.rate ? '' : 'disabled'}><b>${esc(s.size)}</b><span>${s.q > 0 ? s.q + ' left' : 'no stock'}</span><span>${s.rate ? C.money(s.rate) : 'no rate'}</span>${s.mrp && two ? `<span>MRP ${C.money(s.mrp)}</span>` : ''}</button>`;
  const v = await ask(`<h2>${esc(nameOf(i))} <span class="muted small">${esc(code)}</span></h2>${i.img ? `<img src="${esc(i.img)}" alt="" style="max-height:150px;border-radius:9px">` : ''}${bs.length ? `<p class="muted small">Pick the size${two ? ' and the MRP printed on the box' : ''}</p><div class="sizes">${bs.map((s, n) => btn(s, n, 'b')).join('')}</div>` : ''}${old.length ? `<p class="muted small">${bs.length ? 'Old stock (SiBi sticker)' : 'Pick the size'}</p><div class="sizes">${old.map((s, n) => btn(s, n, 'o')).join('')}</div>` : ''}
    <div class="row" style="margin-top:14px">${any ? `<input id="osz" placeholder="Other size" style="width:120px" aria-label="Other size"><button value="own">Add at ${C.money(any)}</button>` : ''}<span style="flex:1"></span><button value="">Cancel</button></div>`, d => { if ($('#osz', d)) $('#osz', d).oninput = e => own = e.target.value.trim(); const f = $('.sz:not(.none):not(:disabled)', d); if (f) f.focus(); });
  if (view !== 'billing') return; $('#scan').value = ''; $('#hits').classList.add('hidden'); $('#scan').focus(); if (!v) return;
  if (v === 'own') return own ? addLine({ ...lineOf(i), bar: '', size: own.toUpperCase(), mrp: 0, rate: any, old: true }) : toast('Type the size', true);
  const n = +v.slice(1); if (v[0] === 'b') return addBatch(code, bs[n].bar); addLine({ ...lineOf(i), bar: '', size: old[n].size, mrp: 0, rate: old[n].rate, old: true });
}
/* Instead of SiBi's Dummy Product: what was sold is written down and goes on the owner's list. */
async function unknownShoe(){
  const f = { name: '', size: '', rate: '' }; let file = null;
  const v = await ask(`<h2>Shoe not in the system</h2><p class="muted">The owner sees every one of these in the day’s list.</p><div class="grid"><label>Brand, name and colour<input data-u="name" required minlength="4"></label><label>Size<input data-u="size" required></label><label>Price ₹<input data-u="rate" inputmode="decimal" required></label></div><label style="margin-top:10px">Photo of the shoe or box<input type="file" id="uf" accept="image/*" capture="environment"></label><div class="row" style="margin-top:14px"><button class="main" value="yes">Add to bill</button><button value="" formnovalidate>Cancel</button></div>`, d => { $$('[data-u]', d).forEach(i => i.oninput = () => f[i.dataset.u] = i.value.trim()); $('#uf', d).onchange = e => file = e.target.files[0]; });
  if (!v) return $('#scan') && $('#scan').focus(); if (!C.okNum(f.rate) || C.num(f.rate) <= 0) return toast('Type the price as a number. Nothing was added', true);
  await busy(null, async () => { const photo = file ? await shrink(file, 400000) : ''; addLine({ code: '', bar: '', name: C.tidy(f.name), size: f.size.toUpperCase(), mrp: 0, rate: C.r2(C.num(f.rate)), type: 'Footwear', category: '', gender: '', img: '', unknown: true, pic: photo }); });
}

/* ---------- hold ---------- */
async function holdKey(){
  if (B.lines.length){ B.held = true; await Box.put('open', JSON.parse(JSON.stringify(B))); held.push(B); B = newBill(); picked = 0; drawBill(); return toast('Bill put on hold'); }
  if (!held.length) return toast('No bill is on hold');
  const v = await ask(`<h2>Bills on hold</h2>${held.map((h, i) => { const c = Bill.calcBill(h), a = asks[h.id]; return `<div class="row" style="padding:9px 0;border-bottom:1px solid var(--line)"><span style="flex:1"><b>${C.money(c.total)}</b> · ${esc(h.lines.map(l => l.name + ' ' + l.size).join(', ').slice(0, 90))}<br><span class="muted small">${new Date(h.t).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}${h.name ? ', ' + esc(h.name) : ''}</span> ${a && a.rev === Bill.billMark(h) ? { asked: '<span class="tag w">Owner asked</span>', yes: '<span class="tag">Owner said yes</span>', no: '<span class="tag b">Owner said no</span>' }[a.status] || '' : ''}</span><button class="main" value="o${i}">Open</button><button class="link danger" value="d${i}">Drop</button></div>`; }).join('')}<div class="row" style="margin-top:12px"><button value="">Close</button></div>`);
  if (!v || view !== 'billing') return; const h = held[+v.slice(1)];
  if (v[0] === 'd'){ if (!await sure('Drop this bill? Nothing was sold and no stock changes.', 'Drop')) return; await Box.del('open', h.id); held = held.filter(x => x !== h); if (asks[h.id] && asks[h.id].status === 'asked' && !me.offline) col('discasks').doc(h.id).update({ status: 'dropped', by: me.staffId }).catch(() => {}); return drawBill(); }
  held = held.filter(x => x !== h); B = h; B.held = false; picked = B.lines.length - 1; store1(); drawBill();
}

/* ---------- saving ---------- */
async function askDiscount(c){
  if (me.offline || !navigator.onLine) throw { message: 'No internet. A discount above ' + Bill.LIMIT + '% has to wait. Lower the discount or put the bill on hold' };
  const own = me.role === 'owner', rev = Bill.billMark(B), was = asks[B.id]; if (!own && was && was.rev === rev && was.status === 'asked') return toast('The owner has been asked already'); const rec = { status: own ? 'yes' : 'asked', rev, total: c.total, gross: c.gross, off: c.off, day: today(), by: me.staffId, byName: me.name, at: FV.serverTimestamp(), lines: B.lines.map((l, i) => ({ code: l.code, bar: l.bar, name: l.name, size: l.size, qty: l.qty, rate: l.rate, net: c.L[i].net })) }; if (own) rec.okRev = rev;
  await timeout(col('discasks').doc(B.id).set(rec), 8000); asks[B.id] = { ...rec }; if (!own) toast('Sent to the owner');
}
async function saveBill(){
  if (saving || !B) return; const c = Bill.calcBill(B), P = Bill.billProblems(B), need = over(B, c) && !allowed(B, c);
  const stop1 = need && me.role !== 'owner' ? P.filter(p => ['scan', 'disc'].includes(p.at))[0] : P[0]; // the discount can be asked before the payment is typed
  if (stop1){ toast(stop1.t, true); const el = { scan: '#scan', disc: '#bd', mobile: '#mobile', upiok: '[data-ok]', sm: '#sm button' }[stop1.at] || `[data-pay=${stop1.at}]`; if ($(el)) $(el).focus(); return; }
  saving = true; billSide();
  try {
    if (need){ await askDiscount(c); if (me.role !== 'owner') return; }
    const y = Bill.calcPay(B.pay, c.total), sm = sellers().find(s => s.staffId === B.sm), sold = {}, photos = {}, take = (code, bar, q) => { const s = sold[code] = sold[code] || {}; s[bar] = (s[bar] || 0) + q; };
    if (!sm) throw { message: 'Pick the salesman again' };
    const lines = B.lines.map((l, i) => { const x = c.L[i], zero = shortOf(l); if (l.bar) take(l.code, l.bar, l.qty); if (l.pic) photos[l.id] = l.pic; return { id: l.id, code: l.code, bar: l.bar, name: l.name, type: l.type, category: l.category, gender: l.gender, size: l.size, mrp: l.mrp, rate: l.rate, qty: l.qty, off: x.off, share: x.share, net: x.net, zero, old: !!l.old, unknown: !!l.unknown, photo: !!l.pic }; });
    const bags = { ...bagsOf(B) }, bagStock = Object.entries((Shelf.map.BAG || {}).batches || {}); Object.entries(bags).forEach(([s, q]) => { const b = bagStock.find(([, x]) => x.s === s); if (b) take('BAG', b[0], q); });
    const rec = { uid: B.id, rev: Bill.billMark(B), by: me.staffId, byName: me.name, sm: sm.staffId, smName: sm.name, mobile: B.mobile, name: B.name, from: B.from, lines, gross: c.gross, off: c.off, billOff: c.billOff, roundOff: c.roundOff, total: c.total, pairs: c.pairs, maxOff: c.maxOff, pay: y, bags, sold, madeAt: new Date().toISOString(), day: today(), offline: !navigator.onLine || !!me.offline, photos };
    await Box.saveBill(rec, B.id); // from here the bill exists, whatever happens to the internet or the printer
    till.last = rec.seq; const change = y.change; B = newBill(); picked = 0; shownTotal = null; await countUnsent(); saving = false; if (view === 'billing') drawBill();
    toast(`${rec.no} saved${change ? '. Give back ' + C.money(change) : ''}`); sendBills(); printBill(rec);
  } catch (e){ console.error(e); toast(why(e), true); } finally { saving = false; if (view === 'billing') billSide(); }
}

/* ---------- receipt, 80 mm roll ---------- */
const madeOn = b => new Date(b.madeAt).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
function receipt(b, dup){
  const s = Shelf.shop, row = (l, r, x = '') => `<div class="rr ${x}"><span>${l}</span><span>${r}</span></div>`, p = b.pay;
  return `<div class="rc"><div class="c"><b class="nm">SR SHOES</b><br>${esc(s.address || 'Amrutdham, Nashik')}<br>${s.phone ? 'Phone ' + esc(s.phone) : ''}</div>${/^TR/.test(b.no) ? '<div class="c bx"><b>TRIAL, NOT A REAL BILL</b></div>' : '<div class="c"><b>CASH MEMO</b></div>'}${dup ? '<div class="c"><b>DUPLICATE</b></div>' : ''}${b.cancelled ? '<div class="c"><b>CANCELLED</b></div>' : ''}
  ${row('<b>' + esc(b.no) + '</b>', madeOn(b))}${row('Salesman: ' + esc(b.smName.split(' ')[0]), 'By: ' + esc(b.byName.split(' ')[0]))}${b.name || b.mobile ? row(esc(b.name), esc(b.mobile)) : ''}<hr>
  ${b.lines.map(l => `<div>${esc(l.name)}${l.size ? ', size ' + esc(l.size) : ''}</div>${row(`${l.qty} × ${C.money(l.rate)}${l.mrp > l.rate ? ' (MRP ' + C.money(l.mrp) + ')' : ''}`, C.money(C.r2(l.rate * l.qty)))}${l.off ? row('Discount', '− ' + C.money(l.off)) : ''}`).join('')}<hr>
  ${row(UNIT(b.pairs), C.money(b.gross))}${b.off ? row('Total discount', '− ' + C.money(b.off)) : ''}${b.roundOff ? row('Round-off', C.money(b.roundOff)) : ''}${row('<b>TOTAL</b>', '<b>' + C.money(b.total) + '</b>', 'tt')}
  ${p.cash ? row('Cash', C.money(p.cash)) : ''}${p.upi ? row('UPI', C.money(p.upi)) : ''}${p.card ? row('Card', C.money(p.card)) : ''}${p.change ? row('Received ' + C.money(p.received), 'Returned ' + C.money(p.change)) : ''}<hr><div class="c">${esc(s.footer || 'Size exchange within 7 days with this bill.')}<br>srshoes.in</div></div>`;
}
function printBill(b, dup){
  const box = $('#print'); box.innerHTML = receipt(b, dup); box.classList.add('measure'); const h = Math.ceil(box.firstElementChild.getBoundingClientRect().height * 25.4 / 96) + 6; box.classList.remove('measure');
  box.insertAdjacentHTML('afterbegin', `<style>@page{size:80mm ${Math.max(h, 80)}mm;margin:0}</style>`); setTimeout(() => window.print(), 50);
}

/* ---------- keys and scanner ---------- */
let keys = { t: 0, s: '', el: null, was: '' };
document.addEventListener('keydown', e => {
  if (view !== 'billing' || !me || !B || dlg.open || !$('#scan')) return; const el = e.target, scan = $('#scan');
  if (e.key === 'F2'){ e.preventDefault(); scan.focus(); scan.select(); return; } if (e.key === 'F4'){ e.preventDefault(); return void holdKey(); } if (e.key === 'F8'){ e.preventDefault(); if (!e.repeat) saveBill(); return; }
  if (e.key === 'F9'){ e.preventDefault(); return toast('Exchange and return come in the next part'); }
  // A scanner types a whole number in a flash. Wherever the cursor is, it is a scan, not a price or a mobile number.
  if (/^[0-9]$/.test(e.key)){ if (e.timeStamp - keys.t > 60 || keys.el !== el) keys = { s: '', el, was: el.value }; keys.s += e.key; keys.t = e.timeStamp; }
  if (e.key === 'Enter'){
    const fast = keys.s.length >= 8 && e.timeStamp - keys.t < 60 && el !== scan;
    if (fast && el.tagName === 'INPUT' && Shelf.bars.has(keys.s)){ e.preventDefault(); el.value = keys.was; el.dispatchEvent(new Event('input')); const s = keys.s; keys.s = ''; return scanned(s); }
    if (el === scan){ e.preventDefault(); return scanned(scan.value); }
    if (el.tagName === 'INPUT' && el.type !== 'checkbox'){ e.preventDefault(); el.blur(); billLines(); scan.focus(); return; }
  }
  if (el === scan && !scan.value && ['ArrowUp', 'ArrowDown', 'Delete'].includes(e.key) && B.lines.length){ e.preventDefault(); if (e.key === 'Delete') return dropLine(picked); picked = Math.max(0, Math.min(B.lines.length - 1, picked + (e.key === 'ArrowUp' ? -1 : 1))); return $$('[data-l]').forEach((x, i) => x.classList.toggle('on', i === picked)); }
  if (el === document.body && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) scan.focus();
}, true);
document.addEventListener('focusout', e => { if (view === 'billing' && e.target.closest && e.target.closest('#lines')) setTimeout(() => { if (view === 'billing' && B && !$('#lines').contains(document.activeElement)) billLines(); }); });

/* ---------- list of bills ---------- */
VIEWS.bills = async day => {
  day = day || today(); const own = me.role === 'owner' || me.role === 'accountant', local = unsent.filter(b => b.day === day); let L = [], err = '';
  const from = new Date(day + 'T00:00:00+05:30');
  if (me.offline || !navigator.onLine){ err = 'No internet, so only bills made on this PC are shown.'; L = (await Box.all('bills')).filter(b => b.day === day && b.sent); }
  else L = (await col('bills').where('day', '==', day).get()).docs.map(d => d.data()); if (view !== 'bills') return;
  L = [...local.filter(b => !L.some(x => x.no === b.no)), ...L].sort((a, b) => b.madeAt < a.madeAt ? -1 : 1);
  const live = L.filter(b => !b.cancelled), sum = f => live.reduce((s, b) => s + f(b), 0);
  app.innerHTML = `<div class="row"><h1>Bills</h1><span style="flex:1"></span><input type="date" id="dy" value="${day}" max="${today()}" style="width:170px" aria-label="Day"><form id="bf" class="row"><input id="bn" placeholder="Bill no." style="width:130px" aria-label="Bill number"><button>Find</button></form>${canBill() && till ? '<button class="main" data-go="billing">New bill</button>' : ''}</div>${err ? `<div class="box">${err}</div>` : ''}
   ${own ? `<div class="card"><b>${live.length}</b> bills · <b>${sum(b => b.pairs)}</b> pairs · Sales <b>${C.money(sum(b => b.total))}</b> · Discount ${C.money(sum(b => b.off))}<br><span class="muted">Cash ${C.money(sum(b => b.pay.cash))} · UPI ${C.money(sum(b => b.pay.upi))} · Card ${C.money(sum(b => b.pay.card))}</span></div>` : ''}
   <div class="card scroll">${L.length ? `<table><tr><th>No.</th><th>Time</th><th class="right">Pairs</th><th class="right">Total</th><th>Paid by</th><th>Salesman</th></tr>${L.map(b => `<tr><td style="white-space:nowrap"><button class="link" data-go="bill" data-arg="${esc(b.no)}">${esc(b.no)}</button> ${b.cancelled ? '<span class="tag b">Cancelled</span>' : unsent.some(x => x.no === b.no) ? '<span class="tag w">Not sent yet</span>' : ''}</td><td>${new Date(b.madeAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</td><td class="right">${b.pairs}</td><td class="right">${C.money(b.total)}</td><td>${esc(b.pay.mode)}</td><td>${esc(b.smName)}</td></tr>`).join('')}</table>` : '<p class="muted">No bills on this day.</p>'}</div>`;
  $('#dy').onchange = e => go('bills', e.target.value); $('#bf').onsubmit = e => { e.preventDefault(); let n = $('#bn').value.trim().toUpperCase(); if (n) go('bill', /^\d+$/.test(n) ? (till ? till.series : SERIES) + '-' + n : n); };
};
VIEWS.bill = async no => {
  let b = unsent.find(x => x.no === no); const waiting = !!b; if (!b){ if (me.offline || !navigator.onLine) b = await Box.get('bills', no); else { const s = await col('bills').doc(no).get(); b = s.exists ? s.data() : null; } }
  if (!b){ toast('No bill with number ' + no, true); return go('bills'); }
  const on = !waiting && !me.offline && navigator.onLine && !b.cancelled, pics = on && can.books() && b.lines.some(l => l.photo) ? await Promise.all(b.lines.filter(l => l.photo).map(l => col('billphotos').doc(no + '_' + l.id).get())) : [], fresh = b.at && b.at.toMillis && Date.now() - b.at.toMillis() < 864e5;
  app.innerHTML = `<div class="row"><h1>${esc(b.no)}</h1>${b.cancelled ? '<span class="tag b">Cancelled</span>' : waiting ? '<span class="tag w">Not sent yet</span>' : ''}<span style="flex:1"></span><button data-go="bills" data-arg="${b.day}">Back</button>${on && fresh && me.role !== 'accountant' ? '<button id="pm">Correct payment mode</button>' : ''}${on && can.owner() ? '<button id="cb" class="danger link">Cancel bill</button>' : ''}<button id="rp" class="main">Print again</button></div>
   ${b.cancelled ? `<div class="box b"><b>Cancelled by ${esc(b.cancelled.byName)}, ${when(b.cancelled.at)}:</b> ${esc(b.cancelled.reason)}</div>` : ''}${b.payFix ? `<div class="box">Payment corrected by ${esc(b.payFix.byName)}, ${when(b.payFix.at)}. Before: ${esc(payText(b.payFix.was))}</div>` : ''}
   <p class="muted">${madeOn(b)}. Made by ${esc(b.byName)}, salesman ${esc(b.smName)}${b.name || b.mobile ? `, customer ${esc(b.name)} ${esc(b.mobile)}` : ''}${b.from !== 'Shop' ? ', from ' + esc(b.from) : ''}${b.offline ? ', made without internet' : ''}.</p>
   <div class="card scroll"><table><tr><th>Code</th><th>Item</th><th>Size</th><th class="right">Qty</th><th class="right">Rate</th><th class="right">Paid</th></tr>${b.lines.map(l => `<tr><td>${esc(l.code || '–')}</td><td>${esc(l.name)}${l.unknown ? ' <span class="tag b">Not in the system</span>' : l.zero ? ' <span class="tag w">No stock shown</span>' : ''}</td><td>${esc(l.size)}</td><td class="right">${l.qty}</td><td class="right">${C.money(l.rate)}</td><td class="right">${C.money(l.net)}</td></tr>`).join('')}</table></div>
   <div class="card"><b>${UNIT(b.pairs)}</b> · Total <b>${C.money(b.total)}</b>${b.off ? ' after ' + C.money(b.off) + ' discount' : ''} · ${esc(payText(b.pay))}<br><span class="muted small">Carry bags: ${esc(Object.entries(b.bags).map(([s, q]) => s + ' ' + q).join(', ') || 'none')}</span></div>${pics.filter(p => p.exists).map(p => `<div class="card"><img src="${esc(p.data().img)}" alt="Shoe" style="max-width:320px"></div>`).join('')}`;
  $('#rp').onclick = () => printBill(b, true);
  if ($('#cb')) $('#cb').onclick = async e => { const reason = await askReason('Cancel ' + esc(no) + '?', `<p>All <b>${b.pairs}</b> pairs go back into stock. The number stays in the list, marked Cancelled. This can’t be undone.</p><div class="box">Give the customer back: ${esc(payText(b.pay))}.</div>`, 'Cancel this bill'); if (!reason) return; await busy(e.target, async () => { await cancelBill(no, reason); toast(no + ' cancelled. Stock is back'); go('bill', no); }); };
  if ($('#pm')) $('#pm').onclick = e => fixPay(b, e.target);
};
const payText = p => [p.cash && 'Cash ' + C.money(p.cash), p.upi && 'UPI ' + C.money(p.upi), p.card && 'Card ' + C.money(p.card)].filter(Boolean).join(' + ') || C.money(0);
const cancelBill = (no, reason) => allOrNothing(async tx => {
  const ref = col('bills').doc(no), s = await tx.get(ref), b = s.data(); if (b.cancelled) throw { message: 'This bill is already cancelled' };
  const codes = Object.keys(b.sold), its = await Promise.all(codes.map(c => tx.get(col('items').doc(c))));
  its.forEach((x, i) => { const batches = JSON.parse(JSON.stringify(x.data().batches)); Object.entries(b.sold[codes[i]]).forEach(([k, q]) => batches[k].q += q); tx.update(x.ref, { batches, updatedAt: FV.serverTimestamp() }); });
  tx.update(ref, { cancelled: { reason, by: me.staffId, byName: me.name, at: FV.serverTimestamp() } }); tx.set(col('log').doc('b_' + no), log('billcancel', `Cancelled bill ${no}, ${UNIT(b.pairs)}, ${C.money(b.total)}, made by ${b.byName}: ${reason}`, { no }));
});
async function fixPay(b, btn){
  const p = { cash: '', upi: '', card: '' }; ['cash', 'upi', 'card'].forEach(k => p[k] = b.pay[k] ? String(b.pay[k]) : '');
  const v = await ask(`<h2>Correct payment, ${esc(b.no)}</h2><p>Bill total <b>${C.money(b.total)}</b>. The three must add up to it.</p><div class="grid">${[['cash', 'Cash ₹'], ['upi', 'UPI ₹'], ['card', 'Card ₹']].map(([k, l]) => `<label>${l}<input data-f="${k}" value="${p[k]}" inputmode="decimal"></label>`).join('')}</div><p class="muted small">The change is written in the owner’s list.</p><div class="row"><button class="main" value="yes">Save</button><button value="">Cancel</button></div>`, d => $$('[data-f]', d).forEach(i => i.oninput = () => p[i.dataset.f] = i.value.trim())); if (!v) return;
  const n = { cash: C.num(p.cash), upi: C.num(p.upi), card: C.num(p.card) }, used = Object.entries(n).filter(x => x[1]); if (!Object.values(p).every(C.okNum) || C.r2(n.cash + n.upi + n.card) !== b.total) return toast('The amounts must add up to ' + C.money(b.total) + '. Nothing was changed', true);
  if (['cash', 'upi', 'card'].every(k => n[k] === b.pay[k])) return toast('Nothing was changed');
  await busy(btn, async () => { await allOrNothing(async tx => { const ref = col('bills').doc(b.no), was = (await tx.get(ref)).data(), k = ((was.payFix || {}).n || 0) + 1; if (was.cancelled) throw { message: 'This bill was cancelled' }; const pay = { mode: used.length > 1 ? 'Split' : { cash: 'Cash', upi: 'UPI', card: 'Card' }[(used[0] || ['cash'])[0]], ...n, received: n.cash, change: 0, ref: '' };
    tx.update(ref, { pay, payFix: { n: k, by: me.staffId, byName: me.name, at: FV.serverTimestamp(), was: was.pay } }); tx.set(col('log').doc('b_' + b.no + '_' + k), log('payfix', `${b.no}: payment corrected from ${payText(was.pay)} to ${payText(pay)}`, { no: b.no })); }); toast('Payment corrected'); go('bill', b.no); });
}

/* ---------- owner: discounts waiting, and setting up billing ---------- */
let discs = [];
const discCards = async () => (await Promise.all(discs.map(async a => { const cs = await Promise.all(a.lines.map(l => l.bar ? col('costs').doc(l.code).get() : null)), cost = cs.map((s, i) => { const k = s && s.exists ? s.data()[a.lines[i].bar] : null; return k && k.q > 0 ? k.v / k.q : 0; });
  return `<div class="card"><b>Discount of ${C.money(a.off)} (${Math.round(a.off / a.gross * 100)}%)</b>, asked by ${esc(a.byName)} ${when(a.at)}<div class="scroll"><table><tr><th>Item</th><th class="right">Rate</th><th class="right">Pays</th><th class="right">Your cost</th></tr>${a.lines.map((l, i) => `<tr><td>${esc(l.name)}<br><span class="muted small">${esc(l.code)} size ${esc(l.size)}${l.qty > 1 ? ' × ' + l.qty : ''}</span></td><td class="right">${C.money(l.rate)}</td><td class="right ${cost[i] && l.net < cost[i] * l.qty ? 'bad' : ''}"><b>${C.money(l.net)}</b></td><td class="right">${cost[i] ? C.money(cost[i] * l.qty) : 'not known'}</td></tr>`).join('')}</table></div><p>Bill ${C.money(a.gross)}, customer pays <b>${C.money(a.total)}</b></p><div class="row"><button class="main" data-dy="${a.id}">Approve</button><button data-dn="${a.id}">Say no</button></div></div>`; }))).join('');
function discButtons(){ const set = (id, yes, btn) => busy(btn, async () => { const a = discs.find(x => x.id === id), b = db.batch(); if (!a) return; b.update(col('discasks').doc(id), { status: yes ? 'yes' : 'no', okRev: yes ? a.rev : '', answeredAt: FV.serverTimestamp() }); b.set(col('log').doc(), log('discount', `${yes ? 'Approved' : 'Refused'} discount of ${C.money(a.off)} on ${C.money(a.gross)}, asked by ${a.byName}`)); await b.commit(); toast(yes ? 'Approved' : 'Refused'); });
  $$('[data-dy]').forEach(b => b.onclick = () => set(b.dataset.dy, true, b)); $$('[data-dn]').forEach(b => b.onclick = () => set(b.dataset.dn, false, b)); }
const shopCard = mine => `<div class="card"><h2>Billing</h2>${!mine ? '<p class="muted">Approve this computer first to make bills on it.</p>' : till ? `<div class="box g">This computer makes bills. Last number: ${esc(till.series)}-${till.last}.</div>` : `<p class="muted">${LIVE ? '' : 'For the trial, bills are numbered TR-1001, TR-1002 and so on. The real SR-1001 starts when you stop SiBi.'}</p><button class="main" id="bs">Start billing on this computer</button>`}
  <form id="sf1" style="margin-top:14px"><div class="grid">${[['address', 'Address on the bill', 'Amrutdham, Nashik'], ['phone', 'Phone on the bill', ''], ['upi', 'Shop UPI ID (for the QR)', ''], ['footer', 'Words under the bill', 'Size exchange within 7 days with this bill.']].map(([k, l, d]) => `<label>${l}<input data-s="${k}" value="${esc(Shelf.shop[k] ?? d)}"></label>`).join('')}</div><div class="row" style="margin-top:12px"><button>Save details</button></div></form></div>`;
function shopButtons(){
  if ($('#bs')) $('#bs').onclick = e => busy(e.target, async () => { const all = await col('series').get(), id = ['', 'B', 'C', 'D', 'E', 'F'].map(x => SERIES + x).find(x => !all.docs.some(d => d.id === x)), device = store.get('device'); if (!id) throw { message: 'Too many counters' }; const b = db.batch(); b.set(col('series').doc(id), { last: 1000, device, active: true, at: FV.serverTimestamp() }); b.set(col('log').doc(), log('staff', 'Billing started on a computer, numbers from ' + id + '-1001')); await b.commit(); till = { series: id, last: 1000, device }; await Box.meta('till', till); toast('Billing is ready'); go('staff'); });
  $('#sf1').onsubmit = e => { e.preventDefault(); const x = { ...Shelf.shop }; $$('[data-s]').forEach(i => x[i.dataset.s] = i.value.trim()); if (x.upi && !/^[\w.\-]+@[a-zA-Z0-9]+$/.test(x.upi)) return toast('Check the UPI ID. It looks like name@bank', true);
    busy($('button', e.target), async () => { const b = db.batch(); b.set(col('settings').doc('shop'), x); b.set(col('log').doc(), log('staff', 'Changed the bill details' + (x.upi !== (Shelf.shop.upi || '') ? ', UPI ID now ' + (x.upi || 'empty') : ''))); await b.commit(); Shelf.shop = x; await Box.meta('shop', x); toast('Saved'); }); };
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(e => console.warn('offline copy', e.message));
