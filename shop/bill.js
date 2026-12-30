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
async function rememberPin(u, email, pin){ const L = await Box.meta('locks') || {}, salt = rid() + rid(), { uid, name, role, staffId, active, bills = null } = me; L[u] = { email, salt, mark: await pinMark(salt, pin), me: { uid, name, role, staffId, active, bills }, bad: 0 }; await Box.meta('locks', L); }
async function offlineLogin(u, pin){
  const L = await Box.meta('locks') || {}, x = L[u]; if (!x) throw { message: 'No internet. This login has not been used on this PC before, so it needs the internet' };
  if (x.until > Date.now()) throw { message: 'Too many wrong tries. Wait a few minutes' };
  if (await pinMark(x.salt, pin) !== x.mark){ x.bad++; const out = x.bad >= 5; if (out){ x.bad = 0; x.until = Date.now() + 3e5; } await Box.meta('locks', L); badLogin(u, out); throw { message: 'Wrong PIN or password' }; }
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
let till = null, unsent = [], sendErr = '', asks = {}; const canBill = () => Bill.mayBill(me) && !!store.get('device');
async function billStart(){ // from what this PC has; needs no internet
  await dayStart(); await Shelf.load(); till = await Box.meta('till') || null; sibiSeen = new Map((await Box.all('bills')).filter(b => b.sibi && Bill.counts(b)).map(b => [C.key(b.sibi), b.no])); await countUnsent(); if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
}
async function billConnect(){ // with internet
  dayConnect(); sendNotes(); await Shelf.settings(); const dev = store.get('device');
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
const netTag = () => { const n = unsent.length, off = !navigator.onLine || (me && me.offline); return n && !off && !Bill.mayBill(me) ? `<span class="tag w">${n} bill${n === 1 ? '' : 's'} not sent yet: someone who makes bills must log in</span>` : sendErr ? `<span class="tag b" title="${esc(sendErr)}">${n} bill${n === 1 ? '' : 's'} could not be sent: ${esc(sendErr)}</span>` : off ? `<span class="tag w">No internet${n ? ` · ${n} bill${n === 1 ? '' : 's'} not sent yet` : ''}</span>` : n ? `<span class="tag w">Sending ${n} bill${n === 1 ? '' : 's'}</span>` : ''; };

/* ---------- sending bills, oldest first ---------- */
let sending = false;
async function sendBills(){
  if (sending || !me || me.offline || !auth.currentUser || !Bill.mayBill(me)) return; sending = true;
  try { for (;;){ const o = (await Box.all('out')).sort((a, b) => a.n - b.n)[0]; if (!o || !me || me.offline) break; const rec = await Box.get('bills', o.no); await sendBill(rec);
      await Box.tx(['bills', 'out'], x => { const g = x.bills.get(rec.no); g.onsuccess = () => { x.bills.put({ ...rec, ...g.result, cd: rec.cd, sent: true, photos: {}, ...(rec.dup ? { dup: rec.dup } : {}) }); x.out.delete(o.n); }; }); /* read again: a pair may have come back meanwhile */ sendErr = ''; await countUnsent(); if (rec.dup){ beep(); toast(notCounted(rec), true); } } }
  catch (e){ if (!noNet(e) && me){ console.warn('send bill', e.code || e.message); sendErr = why(e); } header(); }
  finally { sending = false; }
}
setInterval(() => unsent.length && sendBills(), 15000);
/* The same SiBi number on two counters. Each number is claimed once, by a line in the owner's log that nobody can write twice, so of two bills
   sent at the same moment only one gets it. The other is kept whole for the owner, but no stock, cash or udhaar moves for it. */
const notCounted = b => b.dup.reason === 'back' ? `${b.no} is not counted, because ${b.dup.of} is not counted. The owner sees both` : `${b.no} is not counted: SiBi bill ${b.dup.sibi || b.sibi} is already on ${b.dup.of}. If this was another sale, make the bill again with the right SiBi number`;
async function sibiUse(key, uid){ const L = (await col('bills').where('sibiKey', '==', key).get({ source: 'server' })).docs.map(d => d.data()).filter(b => b.uid !== uid); return { other: L.find(Bill.counts), n: L.filter(b => b.cancelled).length }; }
async function sendBill(rec){
  for (let i = 0; ; i++){
    const use = rec.sibiKey ? await sibiUse(rec.sibiKey, rec.uid) : {}, src = rec.back && rec.back.no ? await col('bills').doc(rec.back.no).get({ source: 'server' }) : null, dead = src && src.exists && src.data().dup;
    if (use.other || dead) return sendUncounted(rec, use.other ? use.other.no : rec.back.no, use.other ? 'sibi' : 'back');
    try { return await sendCounted(rec, rec.sibiKey ? `sibi_${rec.sibiKey}_${use.n}` : ''); } catch (e){ if (e.code !== 'permission-denied' || !rec.sibiKey || i) throw e; } // perhaps another counter took the number just now: look again
  }
}
const sendUncounted = (rec, of, reason) => allOrNothing(async tx => {
  const { photos, sent, ret, retTotal, lastRet, dup, cd, ...b } = rec, ref = col('bills').doc(rec.no), [old, main] = await Promise.all([tx.get(ref), tx.get(col('drawer').doc('main'))]);
  if (old.exists){ const o = old.data(); if (o.uid !== b.uid) throw { message: 'number ' + b.no + ' is already used by another bill. Ask the owner' }; rec.cd = o.cd; if (o.dup) rec.dup = { of: o.dup.of, reason: o.dup.reason, sibi: o.dup.sibi }; return; }
  const u = Bill.uncounted(b, of, reason), T = FV.serverTimestamp(); u.cd = rec.cd = main.data().openDay;
  tx.set(ref, { ...u, sentBy: me.staffId, at: T }); tx.update(col('series').doc(b.series), { last: b.seq }); if (!u.cd) tx.update(col('drawer').doc('left'), { left: FV.increment(0), last: b.no });
  Object.entries(photos || {}).forEach(([k, img]) => tx.set(col('billphotos').doc(b.no + '_' + k), { img })); rec.dup = { of, reason, sibi: b.sibi };
});
async function sendCounted(rec, claim){
  const { photos, sent, ret, retTotal, lastRet, dup, ...b } = rec, ref = col('bills').doc(rec.no), sref = col('series').doc(rec.series), k = b.back, p = b.pay, g = b.give, doc = (c, id) => id ? col(c).doc(id) : null;
  await allOrNothing(async tx => {
    const codes = Object.keys(b.sold), get = r => r ? tx.get(r) : null, cust = p.due || g.due ? doc('customers', b.mobile) : null;
    const [old, main, from, note, cu, ...its] = await Promise.all([get(ref), get(col('drawer').doc('main')), get(doc('bills', k && k.no)), get(doc('notes', p.note && p.noteNo)), get(cust), ...codes.map(c => get(col('items').doc(c)))]);
    if (old.exists){ if (old.data().uid === b.uid){ const o = old.data(); rec.cd = o.cd; if (o.dup) rec.dup = { of: o.dup.of, reason: o.dup.reason, sibi: o.dup.sibi }; return; } throw { message: 'number ' + b.no + ' is already used by another bill. Ask the owner' }; } // sent before, only the answer was lost
    b.cd = rec.cd = main.data().openDay; const T = FV.serverTimestamp();
    if (claim){ b.sibiClaim = claim; tx.set(col('log').doc(claim), log('sibino', `SiBi bill ${b.sibi} is on ${b.no}`, { no: b.no, key: b.sibiKey })); }
    tx.set(ref, { ...b, sentBy: me.staffId, at: T }); tx.update(sref, { last: b.seq });
    if (!b.cd) tx.update(col('drawer').doc('left'), { left: FV.increment(C.r2(p.cash - g.cash)), last: b.no }); // the day is closed: this cash belongs to the next opening
    its.forEach((s, i) => { const batches = JSON.parse(JSON.stringify(s.data().batches)); Object.entries(b.sold[codes[i]]).forEach(([k, q]) => batches[k].q -= q); tx.update(s.ref, { batches, lastBill: b.no, updatedAt: T }); });
    Object.entries(photos || {}).forEach(([k, img]) => tx.set(col('billphotos').doc(b.no + '_' + k), { img }));
    if (k && k.no){ const o = from.data(), r = { ...(o.ret || {}) }; Object.entries(k.q).forEach(([x, q]) => r[x] = (r[x] || 0) + q); tx.update(from.ref, { ret: r, retTotal: C.r2((o.retTotal || 0) + k.total), lastRet: b.no }); }
    if (k && k.old && !k.again) tx.set(col('oldrets').doc(k.old), { bill: b.no, at: T });
    if (k) k.lines.filter(l => l.cond === 'Damaged').forEach(l => tx.set(col('damaged').doc(b.no + '_' + l.k), { bill: b.no, day: b.day, code: l.code, bar: l.bar, name: l.name, size: l.size, q: l.q, paid: l.p, status: 'new', byName: b.byName, at: T }));
    if (note) tx.update(note.ref, { usedIn: b.no, usedAt: T });
    if (g.note) tx.set(col('notes').doc('CN-' + b.no), noteOf(b, T));
    if (cu) tx.update(cu.ref, { bal: C.r2(cu.data().bal + p.due - g.due), last: b.no });
    const L = b.lines, notes = [...L.filter(l => l.unknown).map(l => `Not in the system: ${l.name}, size ${l.size}, ${C.money(l.rate)}${l.photo ? '' : ' (no photo)'}`), ...L.filter(l => l.zero).map(l => `Sold without stock: ${l.name} (${l.code}), size ${l.size}, ${l.qty}`),
      ...(k ? k.lines.filter(l => l.nosticker || l.cond === 'Damaged' || !k.no).map(l => `Came back${k.no ? '' : k.old ? ' on SiBi bill ' + k.old : ' without a bill'}: ${l.name}, size ${l.size}, ${C.money(l.p)}${l.cond === 'Damaged' ? ', damaged' : ''}${l.nosticker ? ', sticker missing' : ''}`) : [])];
    if (notes.length) tx.set(col('log').doc(), log('check', `${b.no}: check these shoes. Bill by ${b.byName}`, { changes: notes, no: b.no }));
  });
}
const noteOf = (b, at) => { const until = b.pay.note ? b.pay.noteUntil : Bill.addDays(b.day, Bill.NOTE_DAYS); return { no: 'CN-' + b.no, bill: b.no, amount: b.give.note, day: b.day, until, exp: firebase.firestore.Timestamp.fromDate(new Date(until + 'T23:59:59+05:30')), usedIn: '', mobile: b.mobile, name: b.name, at }; };

/* ---------- the bill on screen ---------- */
let B = null, held = [], picked = 0, saving = false, sibiSeen = new Map();
const askSibi = () => !LIVE && Shelf.shop.askSibi !== false; // in the trial every bill carries the number of the real bill in SiBi
const goneLine = l => ({ name: l.name, code: l.code, size: l.size, qty: l.qty, net: C.r2(l.rate * l.qty) });
function cleared(b, how){ const L = [...b.lines.map(goneLine), ...(b.gone || [])], back = b.back ? Bill.taken(b).map(l => ({ name: l.name + ' (coming back)', size: l.size, qty: l.take })) : []; if (!L.length && !back.length) return; const amount = C.r2(L.reduce((s, l) => s + l.net, 0)); trace('cleared', `${how}: ${[...L, ...back].map(l => `${l.name} ${l.size}${l.qty > 1 ? ' × ' + l.qty : ''}`).join(', ').slice(0, 600)}`, { amount }); }
const newBill = () => ({ id: rid() + rid(), lines: [], disc: '', discType: '₹', sm: '', mobile: '', name: '', from: 'Shop', pay: { mode: 'Cash', received: '', cash: '', upi: '', card: '', ref: '', uref: '', ok: false }, sibi: '', noSibi: false, gone: [], bags: null, back: null, note: null, give: 'note', held: false, by: me.staffId, t: Date.now() });
const bagsOf = b => b.bags || Bill.autoBags(b.lines), sellers = () => Object.values(people).filter(p => p.active && !p.replaced && ['counter', 'purchase', 'manager'].includes(p.role)).sort((a, b) => a.name.localeCompare(b.name));
const store1 = () => B && (B.lines.length || B.back ? Box.put('open', JSON.parse(JSON.stringify(B))) : Box.del('open', B.id)).catch(e => toast(why(e), true));
const changed = () => { store1(); billSide(); };
VIEWS.billing = async () => {
  if (!till) { app.innerHTML = `<h1>Billing</h1><div class="card"><p>${store.get('device') ? 'Billing is not started on this computer yet.' : 'Billing works only on the shop PC.'}</p><p class="muted">The owner starts it once, under Staff and shop PC, on the counter computer.</p></div>`; return; }
  const open = (await Box.all('open')).sort((a, b) => a.t - b.t); if (!B || !open.some(x => x.id === B.id)) B = open.find(x => !x.held && x.by === me.staffId) || newBill();
  B.held = false; held = open.filter(x => x.id !== B.id); picked = B.lines.length - 1; if (view !== 'billing') return; const g = await dayGate(); if (view === 'billing' && !g) drawBill();
};
const practising = () => !LIVE && !!B && B.noSibi; // a practice bill: everything works on screen, nothing is counted anywhere
function drawBill(){
  app.innerHTML = `<div class="row"><h1>Bill</h1>${LIVE ? '' : '<span class="tag w">Trial: also make the real bill in SiBi</span>'}<span style="flex:1"></span><button id="bk">Exchange or return (F9)</button><button id="hold"></button><button data-go="bills">Bills</button></div><div class="box b hidden" id="prac"><b>PRACTICE.</b> This bill is not a sale. No stock, cash or udhaar changes, and it gets no bill number. Take no money.</div>${drawer && !drawer.openDay && !me.offline ? '<div class="box">The day is closed. Cash from this bill is counted in the next opening.</div>' : ''}
  <div class="till"><div><div class="card"><label>Scan the sticker, or type a name or code <span class="small">(F2)</span><input id="scan" autocomplete="off" placeholder="Scan or type"></label><div class="res hidden" id="hits"></div><button class="link" id="unk">Shoe not in the system</button></div>
    <div id="back"></div><div class="card scroll" id="lines"></div>
    <div class="card"><div class="grid"><label>Customer mobile (optional)<input id="mobile" inputmode="numeric" maxlength="10" value="${esc(B.mobile)}"><span id="owes" class="small"></span></label><label>Customer name (optional)<input id="cname" value="${esc(B.name)}" autocomplete="off"></label><label>Sale from<select id="from"><option>Shop</option><option ${B.from === 'srshoes.in' ? 'selected' : ''}>srshoes.in</option></select></label></div><div class="chips" id="cfound"></div></div>
    <div class="card hidden" id="hist"></div><div class="card" id="bags"></div></div><div class="side"><div class="card" id="side"></div></div></div>`;
  $('#scan').oninput = hits; $('#unk').onclick = unknownShoe; $('#hold').onclick = holdKey; $('#bk').onclick = () => startBack();
  $('#mobile').oninput = async e => { B.mobile = e.target.value.trim(); changed(); showHist(); loadCust(B.mobile); if (/^\d{10}$/.test(B.mobile) && !B.name){ const b = B, x = (await Box.all('bills')).filter(r => r.mobile === b.mobile && r.name).pop(); if (x && B === b && !B.name){ B.name = $('#cname').value = x.name; store1(); } } };
  $('#cname').oninput = e => { B.name = e.target.value.trim(); store1(); findName(B.name); }; loadCust(B.mobile); $('#from').onchange = e => { B.from = e.target.value; store1(); };
  sideShell(); drawBack(); billLines(); $('#scan').focus();
}
/* A long bill is not drawn again for every scan: a new pair adds one row, a second pair changes one box. */
const lineRow = (l, i) => `<tr data-l="${i}" class="${i === picked ? 'on' : ''}"><td>${l.img ? `<img class="th" src="${esc(l.img)}" alt="" onerror="this.style.visibility='hidden'">` : ''}</td><td><b>${esc(l.name)}</b><br><span class="muted small">${esc(l.code || 'not in the system')}</span><span data-z></span></td><td><b>${esc(l.size)}</b></td><td class="right">${l.mrp ? C.money(l.mrp) : '–'}</td><td class="right">${C.money(l.rate)}</td>
    <td><input data-lq value="${l.qty}" inputmode="numeric" aria-label="Quantity" style="width:52px"></td><td><span class="row" style="flex-wrap:nowrap;gap:4px"><select data-lt aria-label="Discount type" style="width:58px"><option>%</option><option ${l.discType === '₹' ? 'selected' : ''}>₹</option></select><input data-ld value="${esc(l.disc)}" inputmode="decimal" aria-label="Discount" style="width:64px"></span></td><td class="right"><b data-net></b></td><td><button class="link danger" data-lx aria-label="Remove ${esc(l.name)}">Remove</button></td></tr>`;
const rowsNow = () => { const t = $('#lines tbody'); return t && t.rows.length === B.lines.length + 1 ? t.rows : null; }; // first row is the heading
function mark(i){ const R = rowsNow(); if (!R) return; const was = mark.el; if (was && was.isConnected) was.classList.remove('on'); else $$('#lines tr.on').forEach(x => x.classList.remove('on')); picked = i; mark.el = R[i + 1]; if (mark.el) mark.el.classList.add('on'); }
function lineEvents(box){
  const at = e => { const tr = e.target.closest('[data-l]'); return tr ? +tr.dataset.l : -1; };
  box.onclick = e => { const i = at(e); if (i < 0) return; if (e.target.closest('[data-lx]')) return dropLine(i); mark(i); };
  box.oninput = e => { const i = at(e), l = B.lines[i], d = e.target.dataset; if (!l) return; if (d.lq !== undefined) l.qty = /^\d+$/.test(e.target.value.trim()) ? +e.target.value : 0; else if (d.ld !== undefined) l.disc = e.target.value.trim(); else return; changed(); };
  box.onchange = e => { const l = B.lines[at(e)]; if (l && e.target.dataset.lt !== undefined){ l.discType = e.target.value; changed(); const d = box.querySelector(`[data-l="${at(e)}"] [data-ld]`); d.focus(); d.select(); } };
}
const lastQty = new WeakMap(); // the last good quantity of each line: an empty or 0 quantity goes back to it
function billLines(){
  const box = $('#lines'); if (!box || !B) return; if (box.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return billSide(); // don't pull the box away while someone types in it
  const zero = B.lines.filter(l => !(l.qty >= 1)); zero.forEach(l => l.qty = lastQty.get(l) || 1); B.lines.forEach(l => lastQty.set(l, l.qty)); if (zero.length){ store1(); beep(); toast(`Quantity can’t be 0. ${zero[0].name} is back to ${zero[0].qty}. To take it off, press Remove`, true); }
  B.lines.forEach(l => l.top = Math.max(l.top || 0, l.qty)); // a quantity made smaller later is noted on the bill
  $('#hold').textContent = B.lines.length || B.back ? 'Hold (F4)' : `On hold: ${held.length} (F4)`;
  box.innerHTML = B.lines.length ? `<table class="bl"><tbody><tr><th></th><th>Item</th><th>Size</th><th class="right">MRP</th><th class="right">Rate</th><th>Qty</th><th>Discount</th><th class="right">Amount</th><th></th></tr>${B.lines.map(lineRow).join('')}</tbody></table>` : `<p class="muted center" style="padding:26px 0">${B.back ? 'No new pair yet' : 'Scan the first pair'}</p>`;
  mark.el = null; lineEvents(box);
  billSide();
}
function dropLine(i){ (B.gone = B.gone || []).push(goneLine(B.lines[i])); B.lines.splice(i, 1); if (!B.lines.length && !B.back){ cleared(B, 'Bill cleared, every item was taken off'); store1(); B = newBill(); shownTotal = null; return drawBill(); } // the next customer must not get this one's discount or salesman
  picked = Math.min(picked, B.lines.length - 1); store1(); if (document.activeElement) document.activeElement.blur(); billLines(); $('#scan').focus(); }
const useKey = l => l.bar || l.code + '|' + l.size, usedNow = () => { const m = new Map(); B.lines.forEach(l => m.set(useKey(l), (m.get(useKey(l)) || 0) + l.qty)); return m; };
const shortOf = (l, use = usedNow()) => { if (l.unknown) return false; const q = use.get(useKey(l)); return q > (l.bar ? Shelf.left(l.code, l.bar) : oldStock(l.code, l.size)); };
const oldStock = (code, size) => (((Shelf.byCode.get(code) || {}).sizes || []).find(s => String(s.label) === size) || {}).stock || 0;
function sideShell(){ // boxes are drawn once per payment mode, so typing is never interrupted
  const p = B.pay, f = (k, l, x = '') => `<label>${l}<input data-pay="${k}" value="${esc(p[k])}" inputmode="decimal" ${x}></label>`, who = sellers();
  $('#side').innerHTML = `<h2>Salesman</h2><div class="chips" id="sm">${who.length ? who.map(s => `<button class="chip ${s.staffId === B.sm ? 'on' : ''}" data-sm="${s.staffId}">${esc(s.name)}</button>`).join('') : '<span class="muted">No staff added yet. The owner adds them.</span>'}</div>
   <label>Discount on the whole bill<span class="row" style="flex-wrap:nowrap;margin-top:3px"><select id="bt" style="width:70px" aria-label="Discount type"><option>₹</option><option ${B.discType === '%' ? 'selected' : ''}>%</option></select><input id="bd" value="${esc(B.disc)}" aria-label="Discount on the whole bill" inputmode="decimal"></span></label>
   <div id="sum"></div><div id="give"></div><div id="paybox"><div class="chips" id="modes">${['Cash', 'UPI', 'Card', 'Split', 'Udhaar'].map(m => `<button class="chip ${m === p.mode ? 'on' : ''}" data-m="${m}">${m}</button>`).join('')}</div>
   <div class="grid">${p.mode === 'Split' || p.mode === 'Udhaar' ? f('cash', p.mode === 'Udhaar' ? 'Paid now, cash ₹' : 'Cash ₹') + f('upi', 'UPI ₹') + f('card', 'Card ₹') : ''}${['Cash', 'Split', 'Udhaar'].includes(p.mode) ? f('received', 'Cash received ₹', 'placeholder="Exact"') : ''}${['UPI', 'Split', 'Udhaar'].includes(p.mode) ? `<label>UPI reference, last 6 digits<input data-pay="uref" value="${esc(p.uref || '')}" maxlength="6" inputmode="numeric" placeholder="If you can see it"></label>` : ''}${['Card', 'Split', 'Udhaar'].includes(p.mode) ? `<label>Card slip, last 4 digits<input data-pay="ref" value="${esc(p.ref)}" maxlength="4" inputmode="numeric"></label>` : ''}</div>
   <div id="qr" class="center"></div>${['UPI', 'Split', 'Udhaar'].includes(p.mode) ? `<label id="okl" style="margin:10px 0;font-size:15px"><input type="checkbox" data-ok ${p.ok ? 'checked' : ''}> I checked: the UPI money has arrived</label>` : ''}</div><div id="change"></div><div id="need"></div>${askSibi() ? `<label>SiBi bill number<input id="sb" value="${esc(B.sibi || '')}" autocomplete="off" ${B.noSibi ? 'disabled' : ''}></label>` : ''}${LIVE ? '' : `<label style="margin:8px 0 12px"><input type="checkbox" id="nsb" ${B.noSibi ? 'checked' : ''}> Practice bill, for learning only</label>`}<button class="main big" id="save">Save and print (F8)</button><button class="link" id="cn"></button>`;
  $$('[data-sm]').forEach(b => b.onclick = () => { B.sm = B.sm === b.dataset.sm ? '' : b.dataset.sm; $$('[data-sm]').forEach(x => x.classList.toggle('on', x.dataset.sm === B.sm)); changed(); });
  $$('[data-m]').forEach(b => b.onclick = () => { B.pay = { ...newBill().pay, mode: b.dataset.m }; sideShell(); changed(); const n = $('[data-pay]'); if (n) n.focus(); });
  $$('[data-pay]').forEach(i => i.oninput = () => { p[i.dataset.pay] = i.value.trim(); if (i.dataset.pay === 'upi' && p.ok){ p.ok = false; $('[data-ok]').checked = false; } changed(); }); if ($('[data-ok]')) $('[data-ok]').onchange = e => { p.ok = e.target.checked; changed(); };
  $('#bd').oninput = e => { B.disc = e.target.value.trim(); changed(); }; $('#bt').onchange = e => { B.discType = e.target.value; changed(); $('#bd').focus(); $('#bd').select(); }; // first % or ₹, then the figure
  if ($('#sb')) $('#sb').oninput = e => { B.sibi = e.target.value.trim(); store1(); clearTimeout(sibiLook.t); sibiLook.t = setTimeout(sibiLook, 400); };
  if ($('#nsb')) $('#nsb').onchange = e => { B.noSibi = e.target.checked; if ($('#sb')){ $('#sb').disabled = B.noSibi; if (B.noSibi) B.sibi = $('#sb').value = ''; } changed(); }; $('#save').onclick = () => saveBill(); $('#cn').onclick = () => B.note ? (B.note = null, changed()) : useNote();
}
/* While the number is typed: is it already on a bill of another counter? The database checks again when the bill is sent. */
async function sibiLook(){ const k = B && !B.noSibi ? C.key(B.sibi) : ''; if (!k || sibiSeen.has(k) || offNow()) return; const u = await timeout(sibiUse(k, B.id), 3000).catch(() => null); if (u && u.other){ sibiSeen.set(k, u.other.no); if (B && C.key(B.sibi) === k){ beep(); toast(`SiBi bill ${B.sibi} is already on ${u.other.no}. Check the number`, true); } } }
const needsOf = b => Bill.ownerNeeds(b, today(), custs[b.mobile]);
const allowed = (b, z) => { const a = asks[b.id]; return !!a && a.status === 'yes' && a.okRev === Bill.billMark(b) && a.total === z.c.total; };
const GIVE = { note: 'Credit note', due: 'Less udhaar', cash: 'Cash', upi: 'UPI' };
let shownTotal = null;
function billSide(){
  if (!$('#sum') || !B) return; const cu = custs[B.mobile]; if (B.give === 'due' && cu && cu.bal < Bill.settle(B).left) B.give = 'note';
  const z = Bill.settle(B), c = z.c, y = z.y;
  if (B.pay.mode === 'UPI' && B.pay.ok && shownTotal !== null && shownTotal !== z.amt){ B.pay.ok = false; if ($('[data-ok]')) $('[data-ok]').checked = false; } shownTotal = z.amt; // a new amount needs a new look at the phone
  const R = rowsNow(), use = usedNow(); if (R) c.L.forEach((x, i) => { const tr = R[i + 1], l = B.lines[i], net = C.money(C.r2(x.gross - x.off)), none = shortOf(l, use); if (tr._net !== net) $('[data-net]', tr).textContent = tr._net = net; if (tr._none !== none){ tr._none = none; $('[data-z]', tr).innerHTML = none ? ' <span class="tag w">No stock shown. Check the size and sticker</span>' : ''; } });
  $('#sum').innerHTML = `<div class="total" style="margin:12px 0 4px"><span>${UNIT(c.pairs)}</span><b>${C.money(c.gross)}</b>${c.off ? `<span>Discount (${C.r2(c.gross ? c.off / c.gross * 100 : 0)}%)</span><b>− ${C.money(c.off)}</b>` : ''}${c.roundOff ? `<span>Round-off</span><b>${C.money(c.roundOff)}</b>` : ''}${z.back ? `<span>Coming back</span><b>− ${C.money(z.back)}</b>` : ''}${z.note ? `<span>Credit note ${esc(B.note.no)}</span><b>− ${C.money(z.note)}</b>` : ''}</div><div class="pay"><span>${z.left ? 'We give back' : 'To pay'}</span><b id="topay">${C.money(z.left || z.amt)}</b></div>`;
  $('#paybox').classList.toggle('hidden', !z.amt && !!(B.back || B.note)); $('#owes').innerHTML = cu && cu.bal ? `<b class="bad">Owes ${C.money(cu.bal)}</b>` : '';
  $('#give').innerHTML = !z.left ? '' : B.note ? `<p class="muted small">The rest becomes a new credit note, valid until ${nice(B.note.until)}.</p>` : `<div class="chips">${Object.entries(GIVE).filter(([k]) => k !== 'due' || (cu && cu.bal >= z.left)).map(([k, l]) => `<button class="chip ${k === z.how ? 'on' : ''}" data-give="${k}">${l}</button>`).join('')}</div>`;
  $$('[data-give]').forEach(b => b.onclick = () => { B.give = b.dataset.give; changed(); }); $('#cn').textContent = B.note ? 'Take off the credit note' : 'Customer has a credit note'; $('#cn').classList.toggle('hidden', !B.lines.length && !B.note);
  $('#change').innerHTML = y.change ? `<div class="box g pay"><span>Give back</span><b>${C.money(y.change)}</b></div>` : y.due > 0 && z.amt ? `<div class="box pay"><span>Goes on udhaar</span><b>${C.money(y.due)}</b></div>` : '';
  const up = z.amt ? y.upi : 0, q = $('#qr'), want = LIVE && up && Shelf.shop.upi ? Bill.upiLink(Shelf.shop.upi, up, 'SR Shoes') : ''; if (q.dataset.q !== want){ q.dataset.q = want; if (want){ const g = qrcode(0, 'M'); g.addData(want); g.make(); q.innerHTML = g.createSvgTag({ cellSize: 4, margin: 8, scalable: true }) + `<div><b>${C.money(up)}</b> to ${esc(Shelf.shop.upi)}</div>`; } else q.innerHTML = ''; } if (!LIVE) q.innerHTML = up ? '<p class="muted small">Trial: no payment code here, so the customer never pays twice. Take the money once, with the SiBi bill.</p>' : '';
  const pr = practising(), a = asks[B.id], mark = Bill.billMark(B), N = needsOf(B), need = N.length > 0; let msg = '', btn = pr ? 'Save practice bill (F8)' : 'Save and print (F8)'; $('#prac').classList.toggle('hidden', !pr); const why1 = `<ul>${N.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
  if (need && pr) msg = `<div class="box">On a real bill this needs the owner’s yes:${why1}</div>`;
  else if (need && !allowed(B, z)){ const same = a && a.rev === mark; btn = same && a.status === 'asked' ? 'Waiting for the owner' : 'Ask the owner (F8)'; msg = `<div class="box ${same && a.status === 'no' ? 'b' : ''}">${same && a.status === 'no' ? 'The owner said no.' : same && a.status === 'asked' ? 'The owner has been asked. You can put this bill on hold (F4) and serve the next customer.' : 'This needs the owner’s yes:' + why1}</div>`; if (me.role === 'owner'){ msg = `<div class="box">As the owner you can save this:${why1}</div>`; btn = 'Save and print (F8)'; } }
  else if (need) msg = '<div class="box g">The owner said yes to this bill.</div>';
  $('#need').innerHTML = msg; $('#save').textContent = btn; $('#save').disabled = saving || btn.startsWith('Waiting');
  const g = bagsOf(B), auto = !B.bags, bagKey = JSON.stringify([g, auto, !B.lines.length]); if ($('#bags').dataset.k === bagKey) return; $('#bags').dataset.k = bagKey; $('#bags').innerHTML = `<div class="row"><b>Carry bag</b>${['Small', 'Medium', 'Large'].map(s => `<button class="chip ${g[s] ? 'on' : ''}" data-bag="${s}">${s}${g[s] > 1 ? ' × ' + g[s] : ''}</button>`).join('')}<button class="chip ${!Object.keys(g).length && B.lines.length ? 'on' : ''}" data-bag="">No bag</button><span class="muted small">${auto ? 'Picked by itself. Tap to change' : 'Tap again for one more'}</span></div>`;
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
/* The old sticker carries SiBi's own code: N9096X2 is shoe N9096 in size 2. The price comes from the catalog list. */
function oldSticker(text){
  const t = String(text).trim().toUpperCase(), code = Old.baseCode(t); if (code === t || !itemOf(code) || itemOf(t)) return null; const size = Old.stickerSize(t), p = Shelf.byCode.get(code);
  const known = Object.values((Shelf.map[code] || {}).batches || {}).some(b => b.old), s = known ? null : ((p && p.sizes) || []).find(s => typeof s === 'object' && String(s.label).toUpperCase() === size && s.price > 0);
  return { code, size, line: s ? { ...lineOf(itemOf(code)), bar: '', size: String(s.label), mrp: 0, rate: s.price, old: true } : null };
}
function scanned(text){
  let t = text.trim(); if (!t) return; if (!Shelf.bars.has(t) && Shelf.bars.has(t.toUpperCase())) t = t.toUpperCase(); const clear = () => { $('#scan').value = ''; $('#hits').classList.add('hidden'); };
  if (/^CN-/i.test(t)){ clear(); return useNote(t.toUpperCase()); } if (/^(TR|SR)[A-F]?-\d+$/i.test(t)){ clear(); return startBack(t.toUpperCase()); }
  if (B.back && B.back.mode === 'back' && Shelf.bars.has(t)){ clear(); return backScan(t); }
  if (Shelf.bars.has(t)){ clear(); const code = Shelf.bars.get(t); if (code === 'BAG') return; return addBatch(code, t); }
  const code = t.toUpperCase(); if (itemOf(code) && code !== 'BAG'){ clear(); return pickSize(code); }
  const o = oldSticker(t); if (o){ clear(); if (B.back && B.back.mode === 'back') return backMark(B.back.lines.find(x => !x.bar && x.code === o.code && x.size === o.size), nameOf(itemOf(o.code)), o.size);
    if (o.line) return addLine(o.line); beep(); toast(`${o.size ? `Size ${o.size} of this shoe is not in the list` : 'The size on this sticker is not clear'}. Look at the box and pick the size`, true); return pickSize(o.code); }
  if (/^\d{6,}$/.test(t)){ clear(); beep(); return toast('Barcode ' + t + ' is not known. Type the name or code', true); }
  const first = $('#hits [data-pick]'); if (first && !$('#hits').classList.contains('hidden')) return first.click(); beep(); $('#scan').select(); toast('Nothing found for “' + t + '”', true); // the next scan replaces it
}
function addLine(n){
  const l = B.lines.find(x => !n.unknown && (n.bar ? x.bar === n.bar : !x.bar && x.code === n.code && x.size === n.size && x.rate === n.rate)); if (l){ l.qty++; picked = B.lines.indexOf(l); } else { B.lines.push({ id: rid(), qty: 1, disc: '', discType: '%', ...n }); picked = B.lines.length - 1; }
  if (document.activeElement && $('#lines').contains(document.activeElement)) document.activeElement.blur(); store1(); const t = $('#lines tbody'), x = B.lines[picked], added = t && t.rows.length === B.lines.length; x.top = Math.max(x.top || 0, x.qty);
  if (added){ const on = picked; t.insertAdjacentHTML('beforeend', lineRow(x, picked)); mark(on); billSide(); } else if (rowsNow()){ $('[data-lq]', rowsNow()[picked + 1]).value = x.qty; mark(picked); billSide(); } else billLines(); if (document.activeElement !== $('#scan')) $('#scan').focus({ preventScroll: true }); if (shortOf(x)){ beep(); toast(`${x.name}, size ${x.size}: no stock shown. Check the size and sticker. You can still sell it`, true); }
}
const lineOf = i => ({ code: i.code, name: nameOf(i), type: i.type || (['Socks', 'Belts', 'Wallets', 'Kiwi', 'Lace'].includes(i.category) ? 'Accessories' : 'Footwear'), category: i.category || '', gender: i.gender || '', img: i.img || '' });
function addBatch(code, bar){ const i = Shelf.map[code], b = i.batches[bar]; addLine({ ...lineOf(i), bar, size: b.s, mrp: b.m, rate: b.r }); }
/* Sizes bought in this app first, then the old SiBi stock from the catalog list. */
async function pickSize(code){
  const i = itemOf(code), p = Shelf.byCode.get(code), order = Object.values(C.SIZE_LISTS).flat(), pos = s => { const n = order.indexOf(s); return n < 0 ? 999 + (parseFloat(s) || 0) : n; }, bs = Object.entries(i.batches || {}).map(([bar, b]) => ({ bar, size: b.s, mrp: b.m, rate: b.r, q: Shelf.left(code, bar) })).sort((a, b) => pos(a.size) - pos(b.size) || a.mrp - b.mrp);
  const old = (Object.values(i.batches || {}).some(b => b.old) ? [] : (p && p.sizes) || []).filter(s => typeof s === 'object').map(s => ({ bar: '', size: String(s.label), mrp: 0, rate: s.price || p.priceMin || 0, q: s.stock || 0 })), any = (p && p.priceMin) || (bs[0] || {}).rate || 0, two = new Set(bs.map(b => b.mrp)).size > 1; let own = '';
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
  if (B.lines.length || B.back){ B.held = true; await Box.put('open', JSON.parse(JSON.stringify(B))); held.push(B); B = newBill(); picked = 0; drawBill(); return toast('Bill put on hold'); }
  if (!held.length) return toast('No bill is on hold');
  const v = await ask(`<h2>Bills on hold</h2>${held.map((h, i) => { const z = Bill.settle(h), a = asks[h.id]; return `<div class="row" style="padding:9px 0;border-bottom:1px solid var(--line)"><span style="flex:1"><b>${C.money(z.net)}</b> · ${h.back ? 'Exchange or return. ' : ''}${esc(h.lines.map(l => l.name + ' ' + l.size).join(', ').slice(0, 90))}<br><span class="muted small">${new Date(h.t).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}${h.name ? ', ' + esc(h.name) : ''}</span> ${a && a.rev === Bill.billMark(h) ? { asked: '<span class="tag w">Owner asked</span>', yes: '<span class="tag">Owner said yes</span>', no: '<span class="tag b">Owner said no</span>' }[a.status] || '' : ''}</span><button class="main" value="o${i}">Open</button><button class="link danger" value="d${i}">Drop</button></div>`; }).join('')}<div class="row" style="margin-top:12px"><button value="">Close</button></div>`);
  if (!v || view !== 'billing') return; const h = held[+v.slice(1)];
  if (v[0] === 'd'){ if (!await sure('Drop this bill? Nothing was sold and no stock changes.', 'Drop')) return; await Box.del('open', h.id); cleared(h, 'Bill on hold was dropped'); held = held.filter(x => x !== h); if (asks[h.id] && asks[h.id].status === 'asked' && !me.offline) col('discasks').doc(h.id).update({ status: 'dropped', by: me.staffId }).catch(() => {}); return drawBill(); }
  held = held.filter(x => x !== h); B = h; B.held = false; picked = B.lines.length - 1; store1(); drawBill();
}

/* ---------- saving ---------- */
const offNow = () => me.offline || !navigator.onLine;
async function askDiscount(z, N){
  if (offNow()) throw { message: 'No internet. The owner’s yes is needed, so this has to wait. Change the bill or put it on hold' };
  const c = z.c, own = me.role === 'owner', rev = Bill.billMark(B), was = asks[B.id]; if (!own && was && was.rev === rev && was.status === 'asked') return toast('The owner has been asked already');
  const rec = { status: own ? 'yes' : 'asked', rev, total: c.total, gross: c.gross, off: c.off, back: z.back, refund: C.r2(z.give.cash + z.give.upi), due: z.y.due, why: N, day: today(), by: me.staffId, byName: me.name, at: FV.serverTimestamp(), lines: B.lines.map((l, i) => ({ code: l.code, bar: l.bar, name: l.name, size: l.size, qty: l.qty, rate: l.rate, net: c.L[i].net })),
    backLines: Bill.taken(B).map(l => ({ code: l.code, name: l.name, size: l.size, q: l.take, p: l.p, cond: l.cond })), from: B.back ? B.back.no || (B.back.old ? 'SiBi ' + B.back.old : 'no bill') : '', cust: [B.name, B.mobile].filter(Boolean).join(' ') }; if (own) rec.okRev = rev;
  await timeout(col('discasks').doc(B.id).set(rec), 8000); asks[B.id] = { ...rec }; if (!own) toast('Sent to the owner');
}
/* Credit needs the internet: the note must still be unused and the balance must be today's. */
async function creditCheck(z){
  const k = B.back && Bill.taken(B).length ? B.back : null, credit = B.note || z.give.note || z.give.due || z.give.cash || z.give.upi || z.y.due > 0;
  if (offNow()){ if (credit || (k && k.src !== 'bill')) throw { message: z.left ? 'No internet. Only an exchange for the same or a higher price can be done now. Credit notes and money back have to wait' : 'No internet. Udhaar, credit notes and old SiBi bills have to wait' }; return; }
  if (B.note){ const n = await timeout(col('notes').doc(B.note.no).get({ source: 'server' }), 8000), p = noteProblem(n); if (p){ B.note = null; throw { message: p }; } }
  if (z.y.due > 0 || z.give.due){ const ref = col('customers').doc(B.mobile), s = await timeout(ref.get({ source: 'server' }), 8000); if (!s.exists) await timeout(ref.set({ mobile: B.mobile, name: B.name, limit: 0, bal: 0, last: '', at: FV.serverTimestamp() }), 8000);
    const now = s.exists ? s.data() : { bal: 0, limit: 0, name: B.name }, was = custs[B.mobile] || { bal: 0, limit: 0 }; custs[B.mobile] = now; if (now.bal !== was.bal || now.limit !== was.limit) throw { message: `${now.name} owes ${C.money(now.bal)} now. Check and save again` }; }
}
let savedAt = 0;
/* Goes only into the practice list on this PC, and one line into the owner's log. It never becomes a bill, so nothing can count it by mistake. */
async function savePractice(z){
  const c = z.c, sm = sellers().find(s => s.staffId === B.sm), T = Bill.taken(B); saving = true; billSide();
  try { const rec = { practice: true, ...ptsOn(B.mobile), uid: B.id, by: me.staffId, byName: me.name, smName: sm ? sm.name : '', mobile: B.mobile, name: B.name, from: B.from, lines: B.lines.map((l, i) => ({ id: l.id, code: l.code, bar: l.bar, name: l.name, size: l.size, mrp: l.mrp, rate: l.rate, qty: l.qty, off: c.L[i].off, net: c.L[i].net })), gross: c.gross, off: c.off, billOff: c.billOff, roundOff: c.roundOff, total: c.total, pairs: c.pairs, pay: { ...z.y, mode: z.amt ? z.y.mode : '', note: z.note, noteNo: B.note ? B.note.no : '' }, give: z.give, madeAt: new Date().toISOString(), day: today() };
    if (T.length) rec.back = { no: B.back.no || '', old: B.back.old || '', total: z.back, lines: T.map(l => ({ name: l.name, size: l.size, q: l.take, p: l.p })) };
    await Box.savePractice(rec, B.id); savedAt = Date.now(); trace('practice', `Practice bill by ${me.name}: ${[...rec.lines.map(l => `${l.name} ${l.size}${l.qty > 1 ? ' × ' + l.qty : ''}`), ...T.map(l => `${l.name} ${l.size} (coming back)`)].join(', ').slice(0, 500)}. Not counted anywhere`, { amount: c.total, pno: rec.no });
    B = newBill(); picked = 0; shownTotal = null; saving = false; if (view === 'billing') drawBill(); toast('Practice bill saved. Nothing was sold'); printBill(rec);
  } catch (e){ toast(why(e), true); } finally { saving = false; if (view === 'billing') billSide(); }
}
VIEWS.practice = async () => {
  app.innerHTML = '<p class="muted center">Loading…</p>'; const own = can.owner() && !offNow(), L = own ? (await col('log').where('type', '==', 'practice').get()).docs.map(d => d.data({ serverTimestamps: 'estimate' })).filter((l, i, a) => a.findIndex(x => x.nid === l.nid) === i).map(l => ({ t: l.madeAt, who: l.whoName, text: l.text.replace(/^Practice bill by .*?: /, ''), total: l.amount })) : ((await Box.meta('practice') || {}).list || []).map(b => ({ t: b.madeAt, who: b.byName, text: b.lines.map(l => `${l.name} ${l.size}${l.qty > 1 ? ' × ' + l.qty : ''}`).join(', ') + (b.back ? '. Came back: ' + b.back.lines.map(l => l.name + ' ' + l.size).join(', ') : ''), total: b.total }));
  if (view !== 'practice') return; L.sort((a, b) => a.t < b.t ? 1 : -1);
  app.innerHTML = `<div class="row"><h1>Practice bills</h1><span style="flex:1"></span><button data-go="bills">Back</button></div><p class="muted">Made only for learning. They are not in the sales, stock, cash, udhaar, SiBi comparison or reports.${own ? '' : ' This list is kept on this PC.'}</p><div class="card scroll">${L.length ? `<table><tr><th>Time</th><th>Made by</th><th>Items</th><th class="right">Total</th></tr>${L.slice(0, 200).map(x => `<tr><td style="white-space:nowrap">${new Date(x.t).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</td><td>${esc(x.who)}</td><td>${esc(x.text)}</td><td class="right">${C.money(x.total)}</td></tr>`).join('')}</table>` : '<p class="muted">No practice bills yet.</p>'}</div>`;
};
async function saveBill(){
  if (saving || !B || (!B.lines.length && !B.back && Date.now() - savedAt < 2000)) return; // a second press of F8 must not hide “saved, give back ₹…”
  const z = Bill.settle(B), c = z.c, P = Bill.billProblems(B), N = needsOf(B), need = !practising() && N.length && !allowed(B, z);
  const stop1 = need && me.role !== 'owner' ? P.filter(p => ['scan', 'disc', 'back', 'give', 'note'].includes(p.at) || (p.at === 'mobile' && z.y.due > 0))[0] : P[0]; // the owner can be asked before the payment is typed
  if (stop1){ toast(stop1.t, true); const el = { scan: '#scan', disc: '#bd', mobile: B.mobile && !B.name ? '#cname' : '#mobile', upiok: '[data-ok]', sm: '#sm button', back: '#back select', give: '[data-give]', note: '#cn' }[stop1.at] || `[data-pay=${stop1.at}]`; if ($(el)) $(el).focus(); return; }
  if (practising()) return savePractice(z);
  if (askSibi()){ const k = C.key(B.sibi), was = k && sibiSeen.get(k), stop2 = t => { toast(t, true); if ($('#sb')) $('#sb').focus(); }; if (!k) return stop2('Type the SiBi bill number, or tick “Practice bill”');
    if (was){ const s = offNow() ? null : await timeout(col('bills').doc(was).get(), 5000).catch(() => null); if (!s || !s.exists || Bill.counts(s.data())) return stop2(`SiBi bill ${B.sibi} was already entered as ${was}`); } if (saving || !B) return; }
  saving = true; billSide();
  try {
    await creditCheck(z); if (need){ await askDiscount(z, N); if (me.role !== 'owner') return; }
    const sm = sellers().find(s => s.staffId === B.sm), sold = {}, photos = {}, take = (code, bar, q) => { const s = sold[code] = sold[code] || {}; s[bar] = (s[bar] || 0) + q; };
    if (!sm && B.lines.length) throw { message: 'Pick the salesman again' };
    const lines = B.lines.map((l, i) => { const x = c.L[i], zero = shortOf(l); if (l.bar) take(l.code, l.bar, l.qty); if (l.pic) photos[l.id] = l.pic; return { id: l.id, code: l.code, bar: l.bar, name: l.name, type: l.type, category: l.category, gender: l.gender, size: l.size, mrp: l.mrp, rate: l.rate, qty: l.qty, off: x.off, share: x.share, net: x.net, zero, old: !!l.old, unknown: !!l.unknown, photo: !!l.pic }; });
    const bags = { ...bagsOf(B) }, bagStock = Object.entries((Shelf.map.BAG || {}).batches || {}); Object.entries(bags).forEach(([s, q]) => { const b = bagStock.find(([, x]) => x.s === s); if (b) take('BAG', b[0], q); });
    const T = Bill.taken(B); T.forEach(l => { if (l.bar && l.cond !== 'Damaged' && Shelf.map[l.code]) take(l.code, l.bar, -l.take); }); // good pairs go back into stock, damaged ones to the damaged list
    Object.entries(sold).forEach(([c, s]) => { Object.keys(s).forEach(k => s[k] || delete s[k]); if (!Object.keys(s).length) delete sold[c]; });
    const pay = { ...z.y, uref: z.y.upi ? String(B.pay.uref || '').replace(/\D/g, '') : '', mode: z.amt ? z.y.mode : '', note: z.note, noteNo: B.note ? B.note.no : '', noteUntil: B.note ? B.note.until : '' };
    const rec = { uid: B.id, rev: Bill.billMark(B), by: me.staffId, byName: me.name, sm: sm ? sm.staffId : '', smName: sm ? sm.name : '', mobile: B.mobile, name: B.name, from: B.from, lines, gross: c.gross, off: c.off, billOff: c.billOff, roundOff: c.roundOff, total: c.total, pairs: c.pairs, maxOff: c.maxOff, pay, give: z.give, can: Bill.canReturn(lines), bags, sold, madeAt: new Date().toISOString(), day: today(), offline: offNow(), photos, sibi: askSibi() ? B.sibi : '', sibiKey: askSibi() ? C.key(B.sibi) : '', noSibi: false, gone: Watch.goneOf(B.gone, B.lines), ...ptsOn(B.mobile) };
    if (T.length) rec.back = { no: B.back.no || '', old: B.back.old || '', again: !!B.back.again, day: B.back.day || '', total: z.back, q: Object.fromEntries(T.map(l => [l.k, l.take])), lines: T.map(l => ({ k: l.k, code: l.code, bar: l.bar, name: l.name, size: l.size, q: l.take, p: l.p, cond: l.cond, nosticker: !!l.nosticker })) };
    await Box.saveBill(rec, B.id); savedAt = Date.now(); // from here the bill exists, whatever happens to the internet or the printer
    if (rec.sibi) sibiSeen.set(C.key(rec.sibi), rec.no); till.last = rec.seq; const change = pay.change; delete custs[rec.mobile]; delete hists[rec.mobile]; B = newBill(); picked = 0; shownTotal = null; await countUnsent(); saving = false; if (view === 'billing') drawBill();
    toast(`${rec.no} saved${change ? '. Give back ' + C.money(change) : rec.give.cash ? '. Give back ' + C.money(rec.give.cash) : ''}`); sendBills(); printBill(rec);
  } catch (e){ if (!e.message || e.stack) console.error(e); toast(why(e), true); } finally { saving = false; if (view === 'billing') billSide(); }
}

/* ---------- receipt, 80 mm roll ---------- */
const madeOn = b => new Date(b.madeAt).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const gave = b => C.r2(b.give.cash + b.give.upi + b.give.note + b.give.due);
function receipt(b, dup){
  const g = b.give, s = Shelf.shop, row = (l, r, x = '') => `<div class="rr ${x}"><span>${l}</span><span>${r}</span></div>`, p = b.pay;
  return `<div class="rc"><div class="c"><b class="nm">SR SHOES</b><br>${esc(s.address || 'Amrutdham, Nashik')}<br>${s.phone ? 'Phone ' + esc(s.phone) : ''}</div>${b.practice ? '<div class="c bx"><b class="nm">PRACTICE</b><br><b>NOT A BILL. NOTHING WAS SOLD</b></div>' : /^TR/.test(b.no) ? '<div class="c bx"><b>TRIAL, NOT A REAL BILL</b><br>Do not give to the customer</div>' : '<div class="c"><b>CASH MEMO</b></div>'}${dup ? '<div class="c"><b>DUPLICATE</b></div>' : ''}${b.cancelled ? '<div class="c"><b>CANCELLED</b></div>' : b.dup ? '<div class="c"><b>NOT COUNTED</b></div>' : ''}
  ${row('<b>' + esc(b.no) + '</b>', madeOn(b))}${row(b.smName ? 'Salesman: ' + esc(b.smName.split(' ')[0]) : '', 'By: ' + esc(b.byName.split(' ')[0]))}${b.name || b.mobile ? row(esc(b.name), esc(b.mobile)) : ''}<hr>
  ${b.sibi ? row('SiBi bill', esc(b.sibi)) : ''}${b.lines.map(l => `<div>${esc(l.name)}${l.size ? ', size ' + esc(l.size) : ''}</div>${row(`${l.qty} × ${C.money(l.rate)}${l.mrp > l.rate ? ' (MRP ' + C.money(l.mrp) + ')' : ''}`, C.money(C.r2(l.rate * l.qty)))}${l.off ? row('Discount', '− ' + C.money(l.off)) : ''}`).join('')}<hr>
  ${b.back ? `<div><b>CAME BACK</b>${b.back.no ? ' from ' + esc(b.back.no) : b.back.old ? ' from old bill ' + esc(b.back.old) : ''}</div>${b.back.lines.map(l => `<div>${esc(l.name)}, size ${esc(l.size)}</div>${row(l.q + ' × ' + C.money(l.p), '− ' + C.money(C.r2(l.q * l.p)))}`).join('')}<hr>` : ''}
  ${b.pairs ? row((b.back ? 'New: ' : '') + UNIT(b.pairs), C.money(b.gross)) : ''}${b.off ? row('Total discount', '− ' + C.money(b.off)) : ''}${b.roundOff ? row('Round-off', C.money(b.roundOff)) : ''}${b.back ? (b.pairs && b.total !== b.gross ? row('New pairs', C.money(b.total)) : '') + row('Came back', '− ' + C.money(b.back.total)) : ''}${p.note ? row('Credit note ' + esc(p.noteNo), '− ' + C.money(p.note)) : ''}${row(`<b>${gave(b) ? 'WE OWE YOU' : b.back || p.note ? 'TO PAY' : 'TOTAL'}</b>`, '<b>' + C.money(gave(b) || C.r2(p.cash + p.upi + p.card + p.due)) + '</b>', 'tt')}
  ${p.cash ? row('Cash', C.money(p.cash)) : ''}${p.upi ? row('UPI', C.money(p.upi)) : ''}${p.card ? row('Card', C.money(p.card)) : ''}${p.change ? row('Received ' + C.money(p.received), 'Returned ' + C.money(p.change)) : ''}${p.due ? row('<b>On udhaar</b>', '<b>' + C.money(p.due) + '</b>') : ''}${g.cash ? row('Paid back in cash', C.money(g.cash)) : ''}${g.upi ? row('Paid back by UPI', C.money(g.upi)) : ''}${g.due ? row('Taken off udhaar', C.money(g.due)) : ''}${b.pts ? row('Your points on ' + nice(b.pts.at), '<b>' + esc(b.pts.n) + '</b>') : ''}<hr><div class="c">${esc(s.footer || 'Size exchange within 7 days with this bill.')}</div>${b.practice ? '<div class="c">On a real bill, the barcode for an exchange is printed here.</div>' : `<div class="bc">${C.barcodeSvg(b.no)}</div>`}<div class="c web">srshoes.in</div>${g.note && !b.practice ? `<hr><div class="c bx"><b class="nm">CREDIT NOTE</b><br><b>CN-${esc(b.no)}</b><br><b class="nm">${C.money(g.note)}</b><br>Use once, by ${nice(noteOf(b, 0).until)}</div><div class="bc">${C.barcodeSvg('CN-' + b.no)}</div>` : ''}</div>`;
}
const printBill = (b, dup) => printSlip(receipt(b, dup));
/* No page length here: the printer's own paper is 210 mm long, and Windows puts a shorter page in the middle of it, which leaves a blank top. */
function printSlip(html){ $('#print').innerHTML = '<style>@page{margin:0}</style>' + html; setTimeout(() => window.print(), 50); }

/* ---------- keys and scanner ---------- */
let keys = { t: 0, s: '', el: null, was: '' };
document.addEventListener('keydown', e => {
  if (view !== 'billing' || !me || !B || dlg.open || !$('#scan')) return; const el = e.target, scan = $('#scan');
  if (e.key === 'F2'){ e.preventDefault(); scan.focus(); scan.select(); return; } if (e.key === 'F4'){ e.preventDefault(); return void holdKey(); } if (e.key === 'F8'){ e.preventDefault(); if (!e.repeat) saveBill(); return; }
  if (e.key === 'F9'){ e.preventDefault(); return void startBack(); }
  // A scanner types a whole code in a flash. Wherever the cursor is, it is a scan, not a price or a mobile number.
  if (/^[0-9a-z.]$/i.test(e.key)){ if (e.timeStamp - keys.t > 60 || keys.el !== el) keys = { s: '', el, was: el.value }; keys.s += e.key; keys.t = e.timeStamp; }
  if (e.key === 'Enter'){
    const fast = keys.s.length >= 5 && e.timeStamp - keys.t < 60 && el !== scan;
    if (fast && el.tagName === 'INPUT' && ((keys.s.length >= 8 && Shelf.bars.has(keys.s)) || oldSticker(keys.s))){ e.preventDefault(); el.value = keys.was; el.dispatchEvent(new Event('input', { bubbles: true })); const s = keys.s; keys.s = ''; return scanned(s); }
    if (el === scan){ e.preventDefault(); return scanned(scan.value); }
    if (el.tagName === 'INPUT' && el.type !== 'checkbox'){ e.preventDefault(); el.blur(); billLines(); scan.focus(); return; }
  }
  if (el === scan && !scan.value && ['ArrowUp', 'ArrowDown', 'Delete'].includes(e.key) && B.lines.length){ e.preventDefault(); if (e.key === 'Delete') return dropLine(picked); picked = Math.max(0, Math.min(B.lines.length - 1, picked + (e.key === 'ArrowUp' ? -1 : 1))); return mark(picked); }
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
  const live = L.filter(Bill.counts), full = b => b.dup && b.dup.bill ? { ...b.dup.bill, dup: b.dup, cancelled: b.cancelled } : b, sum = f => live.reduce((s, b) => s + f(b), 0);
  app.innerHTML = `<div class="row"><h1>Bills</h1><span style="flex:1"></span><input type="date" id="dy" value="${day}" max="${today()}" style="width:170px" aria-label="Day"><form id="bf" class="row"><input id="bn" placeholder="Bill no., mobile, ₹" style="width:170px" aria-label="Bill number, mobile or amount"><button>Find</button></form>${LIVE ? '' : '<button data-go="practice">Practice bills</button>'}${canBill() && till ? '<button class="main" data-go="billing">New bill</button>' : ''}</div>${err ? `<div class="box">${err}</div>` : ''}${unsent.length ? `<div class="box">${unsent.length} ${unsent.length === 1 ? 'bill is' : 'bills are'} only on this PC until the internet is back. If that takes long, keep a copy: <button class="link" id="us">Save unsent bills to a file</button></div>` : ''}
   ${own ? `<div class="card"><b>${live.length}</b> bills · <b>${sum(b => b.pairs)}</b> pairs · Sales <b>${C.money(sum(b => b.total))}</b>${sum(b => b.back ? 1 : 0) ? ' · Came back ' + C.money(sum(b => b.back ? b.back.total : 0)) : ''} · Discount ${C.money(sum(b => b.off))}<br><span class="muted">Cash ${C.money(sum(b => b.pay.cash - b.give.cash))} · UPI ${C.money(sum(b => b.pay.upi - b.give.upi))} · Card ${C.money(sum(b => b.pay.card))}${sum(b => b.pay.due) ? ' · Udhaar ' + C.money(sum(b => b.pay.due)) : ''}</span></div>` : ''}
   <div class="card scroll">${L.length ? `<table><tr><th>No.</th><th>Time</th><th class="right">Pairs</th><th class="right">Total</th><th>Paid by</th><th>Salesman</th></tr>${L.map(full).map(b => `<tr><td style="white-space:nowrap"><button class="link" data-go="bill" data-arg="${esc(b.no)}">${esc(b.no)}</button> ${b.cancelled ? '<span class="tag b">Cancelled</span>' : unsent.some(x => x.no === b.no) ? '<span class="tag w">Not sent yet</span>' : b.dup ? '<span class="tag b">Not counted</span>' : ''}${b.back ? ' <span class="tag">Exchange</span>' : ''}${b.retTotal ? ' <span class="tag w">Pair came back</span>' : ''}</td><td>${new Date(b.madeAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</td><td class="right">${b.pairs}</td><td class="right">${C.money(b.total)}</td><td>${esc(b.pay.mode || (b.give.note ? 'Credit note' : b.give.cash || b.give.upi ? 'Money back' : 'Even'))}</td><td>${esc(b.smName)}</td></tr>`).join('')}</table>` : '<p class="muted">No bills on this day.</p>'}</div>`;
  if ($('#us')) $('#us').onclick = e => busy(e.target, saveUnsent); $('#dy').onchange = e => go('bills', e.target.value); $('#bf').onsubmit = e => { e.preventDefault(); const t = $('#bn').value; if (t.trim()) busy(null, async () => { const L = await findBills(t); if (L.length === 1) return go('bill', L[0].no); if (!L.length) return toast('No bill found', true); const no = await pickBill(L); if (no) go('bill', no); }); };
};
VIEWS.bill = async no => {
  let b = unsent.find(x => x.no === no); const waiting = !!b; if (!b){ if (me.offline || !navigator.onLine) b = await Box.get('bills', no); else { const s = await col('bills').doc(no).get(); b = s.exists ? s.data() : null; } }
  if (!b){ toast('No bill with number ' + no, true); return go('bills'); }
  if (b.dup && b.dup.bill) b = { ...b.dup.bill, dup: b.dup, cancelled: b.cancelled };
  const on = !waiting && !me.offline && navigator.onLine && Bill.counts(b), pics = on && can.books() && b.lines.some(l => l.photo) ? await Promise.all(b.lines.filter(l => l.photo).map(l => col('billphotos').doc(no + '_' + l.id).get())) : [], fresh = b.cd && drawer && b.cd === drawer.openDay && b.pay.cash + b.pay.upi + b.pay.card > 0;
  app.innerHTML = `<div class="row"><h1>${esc(b.no)}</h1>${b.cancelled ? '<span class="tag b">Cancelled</span>' : waiting ? '<span class="tag w">Not sent yet</span>' : b.dup ? '<span class="tag b">Not counted</span>' : ''}<span style="flex:1"></span><button data-go="bills" data-arg="${b.day}">Back</button>${Bill.counts(b) && canBill() && till ? '<button id="xb">Exchange or return</button>' : ''}${on && fresh && me.role !== 'accountant' ? '<button id="pm">Correct payment mode</button>' : ''}${on && can.owner() ? '<button id="cb" class="danger link">Cancel bill</button>' : ''}<button id="rp" class="main">Print again</button></div>
   ${b.dup ? `<div class="box b">${esc(notCounted(b))}. It is not in the sales, stock, cash or udhaar.</div>` : ''}${b.cancelled ? `<div class="box b"><b>Cancelled by ${esc(b.cancelled.byName)}, ${when(b.cancelled.at)}:</b> ${esc(b.cancelled.reason)}</div>` : ''}${b.payFix ? `<div class="box">Payment corrected by ${esc(b.payFix.byName)}, ${when(b.payFix.at)}. Before: ${esc(payText(b.payFix.was))}</div>` : ''}
   <p class="muted">${madeOn(b)}. Made by ${esc(b.byName)}, ${b.smName ? 'salesman ' + esc(b.smName) : 'no new pair'}${b.name || b.mobile ? `, customer ${esc(b.name)} ${esc(b.mobile)}` : ''}${b.from !== 'Shop' ? ', from ' + esc(b.from) : ''}${b.offline ? ', made without internet' : ''}${b.sibi ? '. SiBi bill ' + esc(b.sibi) : b.noSibi ? '. Practice bill, not in SiBi' : ''}${b.pay.uref ? '. UPI reference ' + esc(b.pay.uref) : ''}.</p>${can.books() && (b.gone || []).length ? `<div class="box">Taken off before saving: ${esc(b.gone.map(g => `${g.name} ${g.size} × ${g.qty}, ${C.money(g.net)}`).join('; '))}</div>` : ''}
   ${b.back ? `<div class="card scroll"><h2>Came back${b.back.no ? ` from <button class="link" data-go="bill" data-arg="${esc(b.back.no)}">${esc(b.back.no)}</button>` : b.back.old ? ' from SiBi bill ' + esc(b.back.old) : ', no bill'}</h2><table>${b.back.lines.map(l => `<tr><td>${esc(l.code || '–')}</td><td>${esc(l.name)}${l.nosticker ? ' <span class="tag w">Sticker missing</span>' : ''}</td><td>${esc(l.size)}</td><td>${esc(l.cond)}</td><td class="right">${l.q} × ${C.money(l.p)}</td></tr>`).join('')}</table></div>` : ''}${b.retTotal ? `<div class="box">Came back in ${esc(b.lastRet || 'another bill')}: ${esc(b.lines.filter(l => b.ret[l.bar || l.id]).map(l => l.name + ' size ' + l.size + ' × ' + b.ret[l.bar || l.id]).join(', '))}.</div>` : ''}
   <div class="card scroll ${b.lines.length ? '' : 'hidden'}"><table><tr><th>Code</th><th>Item</th><th>Size</th><th class="right">Qty</th><th class="right">Rate</th><th class="right">Paid</th></tr>${b.lines.map(l => `<tr><td>${esc(l.code || '–')}</td><td>${esc(l.name)}${l.unknown ? ' <span class="tag b">Not in the system</span>' : l.zero ? ' <span class="tag w">No stock shown</span>' : ''}</td><td>${esc(l.size)}</td><td class="right">${l.qty}</td><td class="right">${C.money(l.rate)}</td><td class="right">${C.money(l.net)}</td></tr>`).join('')}</table></div>
   <div class="card"><b>${UNIT(b.pairs)}</b> · Total <b>${C.money(b.total)}</b>${b.off ? ' after ' + C.money(b.off) + ' discount' : ''}${b.back ? `, less ${C.money(b.back.total)} for pairs that came back` : ''}${gave(b) ? ` · We gave ${esc(giveText(b.give))}` : ''} · ${esc(payText(b.pay))}<br><span class="muted small">Carry bags: ${esc(Object.entries(b.bags).map(([s, q]) => s + ' ' + q).join(', ') || 'none')}</span></div>${pics.filter(p => p.exists).map(p => `<div class="card"><img src="${esc(p.data().img)}" alt="Shoe" style="max-width:320px"></div>`).join('')}`;
  $('#rp').onclick = () => { printBill(b, true); trace('reprint', `${b.no} was printed again`, { no: b.no, amount: b.total }); }; if ($('#xb')) $('#xb').onclick = async () => { await go('billing'); if ($('#scan')) startBack(no); };
  if ($('#cb')) $('#cb').onclick = async e => { const reason = await askReason('Cancel ' + esc(no) + '?', `<p>${b.pairs ? `All <b>${b.pairs}</b> pairs go back into stock. ` : ''}${b.back ? 'The pairs that came back go to the customer again. ' : ''}The number stays in the list, marked Cancelled. This can’t be undone.</p><div class="box">${b.pay.cash + b.pay.upi + b.pay.card ? `Give the customer back: ${esc(payText({ ...b.pay, note: 0, due: 0 }))}.` : ''}${b.give.cash + b.give.upi ? ` Take from the customer: ${esc(giveText({ ...b.give, note: 0, due: 0 }))}.` : ''}${b.pay.due || b.give.due ? ' The udhaar is put right by itself.' : ''}${b.pay.note ? ' The credit note can be used again.' : ''}${b.give.note ? ' Take the credit note slip back; it stops working.' : ''}</div>`, 'Cancel this bill'); if (!reason) return; await busy(e.target, async () => { await cancelBill(no, reason); toast(no + ' cancelled. Stock is back'); go('bill', no); }); };
  if ($('#pm')) $('#pm').onclick = e => fixPay(b, e.target);
};
const payText = p => [p.cash && 'Cash ' + C.money(p.cash), p.upi && 'UPI ' + C.money(p.upi), p.card && 'Card ' + C.money(p.card), p.note && 'Credit note ' + C.money(p.note), p.due && 'Udhaar ' + C.money(p.due)].filter(Boolean).join(' + ') || C.money(0);
const giveText = g => [g.cash && C.money(g.cash) + ' in cash', g.upi && C.money(g.upi) + ' by UPI', g.note && 'a credit note of ' + C.money(g.note), g.due && C.money(g.due) + ' off the udhaar'].filter(Boolean).join(', ');
const cancelBill = (no, reason) => allOrNothing(async tx => {
  const ref = col('bills').doc(no), s = await tx.get(ref), b = s.data(), k = b.back, g = b.give, p = b.pay; if (b.cancelled) throw { message: 'This bill is already cancelled' };
  if (b.retTotal) throw { message: `Pairs from this bill came back in ${b.lastRet}. Cancel that bill first` };
  const codes = Object.keys(b.sold), get = r => r ? tx.get(r) : null, [main, from, made, used, cu, ...its] = await Promise.all([get(col('drawer').doc('main')), get(k && k.no ? col('bills').doc(k.no) : null), get(g.note ? col('notes').doc('CN-' + no) : null), get(p.note ? col('notes').doc(p.noteNo) : null), get(p.due || g.due ? col('customers').doc(b.mobile) : null), ...codes.map(c => get(col('items').doc(c)))]);
  if (made && made.data().usedIn) throw { message: `The credit note of this bill was used in ${made.data().usedIn}. Cancel that bill first` };
  const cd = main.data().openDay, dm = k ? await Promise.all(k.lines.filter(l => l.cond === 'Damaged').map(l => tx.get(col('damaged').doc(no + '_' + l.k)))) : [], T = FV.serverTimestamp();
  if (dm.some(d => d.exists && d.data().status !== 'new')) throw { message: 'A damaged pair of this bill was already dealt with, so it can’t go back to the customer' };
  its.forEach((x, i) => { const batches = JSON.parse(JSON.stringify(x.data().batches)); Object.entries(b.sold[codes[i]]).forEach(([k, q]) => batches[k].q += q); tx.update(x.ref, { batches, updatedAt: T }); });
  if (from){ const r = { ...from.data().ret }; Object.entries(k.q).forEach(([x, q]) => { r[x] -= q; if (!r[x]) delete r[x]; }); tx.update(from.ref, { ret: r, retTotal: C.r2(from.data().retTotal - k.total) }); }
  if (k && k.old && !k.again) tx.delete(col('oldrets').doc(k.old)); dm.forEach(d => d.exists && tx.update(d.ref, { status: 'cancelled' }));
  if (made) tx.update(made.ref, { void: true }); if (used) tx.update(used.ref, { usedIn: '' }); if (cu) tx.update(cu.ref, { bal: C.r2(cu.data().bal - p.due + g.due) });
  if (!cd) tx.update(col('drawer').doc('left'), { left: FV.increment(C.r2(g.cash - p.cash)) });
  tx.update(ref, { cancelled: { reason, cd, by: me.staffId, byName: me.name, at: T } }); tx.set(col('log').doc('b_' + no), log('billcancel', `Cancelled bill ${no}, ${UNIT(b.pairs)}, ${C.money(b.total)}, made by ${b.byName}: ${reason}`, { no }));
});
async function fixPay(b, btn){
  const sum3 = C.r2(b.pay.cash + b.pay.upi + b.pay.card);
  const p = { cash: '', upi: '', card: '' }; ['cash', 'upi', 'card'].forEach(k => p[k] = b.pay[k] ? String(b.pay[k]) : '');
  const v = await ask(`<h2>Correct payment, ${esc(b.no)}</h2><p>The three must add up to <b>${C.money(sum3)}</b>.</p><div class="grid">${[['cash', 'Cash ₹'], ['upi', 'UPI ₹'], ['card', 'Card ₹']].map(([k, l]) => `<label>${l}<input data-f="${k}" value="${p[k]}" inputmode="decimal"></label>`).join('')}</div><p class="muted small">The change is written in the owner’s list.</p><div class="row"><button class="main" value="yes">Save</button><button value="">Cancel</button></div>`, d => $$('[data-f]', d).forEach(i => i.oninput = () => p[i.dataset.f] = i.value.trim())); if (!v) return;
  const n = { cash: C.num(p.cash), upi: C.num(p.upi), card: C.num(p.card) }, used = Object.entries(n).filter(x => x[1]); if (!Object.values(p).every(C.okNum) || C.r2(n.cash + n.upi + n.card) !== sum3) return toast('The amounts must add up to ' + C.money(sum3) + '. Nothing was changed', true);
  if (['cash', 'upi', 'card'].every(k => n[k] === b.pay[k])) return toast('Nothing was changed');
  await busy(btn, async () => { await allOrNothing(async tx => { const ref = col('bills').doc(b.no), was = (await tx.get(ref)).data(), k = ((was.payFix || {}).n || 0) + 1; if (was.cancelled) throw { message: 'This bill was cancelled' }; const pay = { ...was.pay, mode: was.pay.due ? 'Udhaar' : used.length > 1 ? 'Split' : { cash: 'Cash', upi: 'UPI', card: 'Card' }[(used[0] || ['cash'])[0]], ...n, received: n.cash, change: 0, ref: '' };
    tx.update(ref, { pay, payFix: { n: k, by: me.staffId, byName: me.name, at: FV.serverTimestamp(), was: was.pay } }); tx.set(col('log').doc('b_' + b.no + '_' + k), log('payfix', `${b.no}: payment corrected from ${payText(was.pay)} to ${payText(pay)}`, { no: b.no })); }); toast('Payment corrected'); go('bill', b.no); });
}

/* ---------- owner: discounts waiting, and setting up billing ---------- */
let discs = [];
const discCards = async () => (await Promise.all(discs.map(async a => { const cs = await Promise.all(a.lines.map(l => l.bar ? col('costs').doc(l.code).get() : null)), cost = cs.map((s, i) => { const k = s && s.exists ? s.data()[a.lines[i].bar] : null; return k && k.q > 0 ? k.v / k.q : 0; });
  return `<div class="card"><b>${esc(a.why.join('. '))}</b><br><span class="muted">Asked by ${esc(a.byName)} ${when(a.at)}${a.cust ? ', customer ' + esc(a.cust) : ''}</span>${a.backLines.length ? `<p><b>Coming back</b> (${esc(a.from)})</p><ul>${a.backLines.map(l => `<li>${esc(l.name)} size ${esc(l.size)}, ${l.q} × ${C.money(l.p)}, ${esc(l.cond)}</li>`).join('')}</ul>` : ''}<div class="scroll ${a.lines.length ? '' : 'hidden'}"><table><tr><th>Item</th><th class="right">Rate</th><th class="right">Pays</th><th class="right">Your cost</th></tr>${a.lines.map((l, i) => `<tr><td>${esc(l.name)}<br><span class="muted small">${esc(l.code)} size ${esc(l.size)}${l.qty > 1 ? ' × ' + l.qty : ''}</span></td><td class="right">${C.money(l.rate)}</td><td class="right ${cost[i] && l.net < cost[i] * l.qty ? 'bad' : ''}"><b>${C.money(l.net)}</b></td><td class="right">${cost[i] ? C.money(cost[i] * l.qty) : 'not known'}</td></tr>`).join('')}</table></div><p>${a.lines.length ? `Shoes ${C.money(a.gross)}, after discount <b>${C.money(a.total)}</b>. ` : ''}${a.back ? `Coming back ${C.money(a.back)}. ` : ''}${a.refund ? `Money back <b>${C.money(a.refund)}</b>. ` : ''}${a.due ? `On udhaar <b>${C.money(a.due)}</b>.` : ''}</p><div class="row"><button class="main" data-dy="${a.id}">Approve</button><button data-dn="${a.id}">Say no</button></div></div>`; }))).join('');
function discButtons(){ const set = (id, yes, btn) => busy(btn, async () => { const a = discs.find(x => x.id === id), b = db.batch(); if (!a) return; b.update(col('discasks').doc(id), { status: yes ? 'yes' : 'no', okRev: yes ? a.rev : '', answeredAt: FV.serverTimestamp() }); b.set(col('log').doc(), log('discount', `${yes ? 'Approved' : 'Refused'}, asked by ${a.byName}: ${a.why.join('. ')}`)); await b.commit(); toast(yes ? 'Approved' : 'Refused'); });
  $$('[data-dy]').forEach(b => b.onclick = () => set(b.dataset.dy, true, b)); $$('[data-dn]').forEach(b => b.onclick = () => set(b.dataset.dn, false, b)); }
const shopCard = mine => `<div class="card"><h2>Billing</h2>${!mine ? '<p class="muted">Approve this computer first to make bills on it.</p>' : till ? `<div class="box g">This computer makes bills. Last number: ${esc(till.series)}-${till.last}.</div>` : `<p class="muted">${LIVE ? '' : 'For the trial, bills are numbered TR-1001, TR-1002 and so on. The real SR-1001 starts when you stop SiBi.'}</p><button class="main" id="bs">Start billing on this computer</button>`}
  <form id="sf1" style="margin-top:14px"><div class="grid">${[['address', 'Address on the bill', 'Amrutdham, Nashik'], ['phone', 'Phone on the bill', ''], ['upi', 'Shop UPI ID (for the QR)', ''], ['footer', 'Words under the bill', 'Size exchange within 7 days with this bill.'], ['opens', 'Shop opens at (24 hours)', '09:00'], ['closes', 'Shop closes at (24 hours)', '22:30']].map(([k, l, d]) => `<label>${l}<input data-s="${k}" value="${esc(Shelf.shop[k] ?? d)}"></label>`).join('')}</div>${LIVE ? '' : `<label style="margin-top:10px"><input type="checkbox" id="asb" ${askSibi() ? 'checked' : ''}> Trial: ask for the SiBi bill number on every bill</label>`}<div class="row" style="margin-top:12px"><button>Save details</button></div></form></div>`;
function shopButtons(){
  if ($('#bs')) $('#bs').onclick = e => busy(e.target, async () => { const all = await col('series').get(), id = ['', 'B', 'C', 'D', 'E', 'F'].map(x => SERIES + x).find(x => !all.docs.some(d => d.id === x)), device = store.get('device'); if (!id) throw { message: 'Too many counters' }; const b = db.batch(); if (!(await col('drawer').doc('main').get()).exists){ b.set(col('drawer').doc('main'), { openDay: '', lastDay: '' }); b.set(col('drawer').doc('left'), { left: 0, last: '', first: true }); } b.set(col('series').doc(id), { last: 1000, device, active: true, at: FV.serverTimestamp() }); b.set(col('log').doc(), log('staff', 'Billing started on a computer, numbers from ' + id + '-1001')); await b.commit(); till = { series: id, last: 1000, device }; await Box.meta('till', till); toast('Billing is ready'); go('staff'); });
  $('#sf1').onsubmit = e => { e.preventDefault(); const x = { ...Shelf.shop }; $$('[data-s]').forEach(i => x[i.dataset.s] = i.value.trim()); if (x.upi && !/^[\w.\-]+@[a-zA-Z0-9]+$/.test(x.upi)) return toast('Check the UPI ID. It looks like name@bank', true); if (![x.opens, x.closes].every(t => clockOr(t, ''))) return toast('Type the shop times like 09:30 or 22:00', true); if ($('#asb')) x.askSibi = $('#asb').checked;
    busy($('button', e.target), async () => { const b = db.batch(); b.set(col('settings').doc('shop'), x); b.set(col('log').doc(), log('staff', 'Changed the bill details' + (x.upi !== (Shelf.shop.upi || '') ? ', UPI ID now ' + (x.upi || 'empty') : ''))); await b.commit(); Shelf.shop = x; await Box.meta('shop', x); toast('Saved'); }); };
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(e => console.warn('offline copy', e.message));
