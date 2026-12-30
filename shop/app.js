/* SR Shoes shop app: staff logins and purchase entry (billing is in bill.js). The database rules in firestore-shop.rules do the real protecting. */
const VERSION = '0.12.0';
firebase.initializeApp({ apiKey: 'AIzaSyBtt5-5BfxTLUxjGWwS1kSGxY6d6heF0ng', authDomain: 'sr-shoes.firebaseapp.com', projectId: 'sr-shoes', messagingSenderId: '80079081348', appId: '1:80079081348:web:508c19766d6bdf5fbf57d1' });
const LOCAL = location.hostname === 'localhost'; // tests only: a local copy of the database, never the real one
const auth = firebase.auth(), db = firebase.firestore();
const PORT = LOCAL ? +localStorage.getItem('testPort') || 0 : 0; if (LOCAL){ auth.useEmulator('http://localhost:' + (9099 + PORT), { disableWarnings: true }); db.useEmulator('localhost', 8080 + PORT); }
const C = Core, FV = firebase.firestore.FieldValue, col = n => db.collection('erp_' + n);
const $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const app = $('#app'), dlg = $('#dlg');
const store = { get(k, d){ try { return JSON.parse(localStorage.getItem('shop.' + k)) ?? d; } catch { return d; } }, set(k, v){ localStorage.setItem('shop.' + k, JSON.stringify(v)); } };
const today = () => new Date(Date.now() + 19800000).toISOString().slice(0, 10); // India date
const when = t => t && t.toDate ? t.toDate().toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
const nice = d => d ? new Date(d + 'T00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '';
const rid = () => crypto.getRandomValues(new Uint32Array(2)).reduce((s, n) => s + n.toString(36), '');
const ROLE = { owner: 'Owner', manager: 'Manager', counter: 'Counter staff', purchase: 'Purchase staff', stock: 'Stock counting staff', accountant: 'Accountant' };

let me = null, subs = [], people = {}, lists = {}, suppliers = [], catalog = null, items = null, categories = C.CATEGORIES;
let counts = [], approvals = [], D = null;

function toast(t, bad){ const e = $('#toast'); e.textContent = t; e.className = 'on' + (bad ? ' b' : ''); clearTimeout(toast.t); toast.t = setTimeout(() => e.className = '', bad ? 6000 : 3000); }
const why = e => ({ 'permission-denied': 'Not allowed for this login', 'unavailable': 'No internet. Try again', 'auth/network-request-failed': 'No internet. Try again', 'auth/invalid-credential': 'Wrong PIN or password', 'auth/invalid-login-credentials': 'Wrong PIN or password', 'auth/wrong-password': 'Wrong PIN or password', 'auth/user-not-found': 'Wrong PIN or password', 'auth/too-many-requests': 'Too many wrong tries. Wait a few minutes', 'auth/operation-not-allowed': 'Email/Password sign-in is not switched on in Firebase yet' }[e.code] || e.message);
const pending = new Set(); // saves still on their way; Lock waits for them
async function busy(btn, fn){ if (btn) btn.disabled = true; const job = (async () => fn())(); pending.add(job); try { return await job; } catch (e){ console.error(e); toast(why(e), true); } finally { pending.delete(job); if (btn) btn.disabled = false; } }
/* A save that reads and writes together. When two people save at the same moment the database may refuse the slower one with
   "not allowed" because its figures are a moment old, so read again and retry before believing it. */
async function allOrNothing(fn){ for (let i = 0; ; i++) try { return await db.runTransaction(fn); } catch (e){ if (e.code !== 'permission-denied' || i === 2) throw e; await new Promise(r => setTimeout(r, 200 + Math.random() * 400)); } }
function ask(html, onOpen){ // resolves with the value of the button pressed, or null
  return new Promise(done => { dlg.innerHTML = `<form method="dialog">${html}</form>`; dlg.returnValue = ''; dlg.onclose = () => { done(dlg.returnValue || null); dlg.innerHTML = ''; }; dlg.showModal(); if (onOpen) onOpen(dlg); });
}
const sure = (text, yes = 'Yes', no = 'Cancel') => ask(`<p>${text}</p><div class="row"><button class="main" value="yes">${esc(yes)}</button><button value="">${esc(no)}</button></div>`).then(v => v === 'yes');
const log = (type, text, extra = {}) => ({ type, text, by: me.staffId, byName: me.name, at: FV.serverTimestamp(), day: today(), ...extra });
const can = { buy: () => ['owner', 'manager', 'purchase'].includes(me.role) || (me.role === 'counter' && me.buyUntil && me.buyUntil.toMillis() > Date.now()), owner: () => me.role === 'owner', books: () => ['owner', 'accountant'].includes(me.role) };

/* ---------- login ---------- */
function loginScreen(err){
  $('#top').classList.add('hidden'); if (dlg.open) dlg.close();
  const known = store.get('people', []); let pick = null;
  const draw = () => {
    app.innerHTML = `<div class="login card"><h1>SR Shoes</h1><p class="muted">${pick ? 'Hello ' + esc(pick.name) : known.length ? 'Tap your name' : 'Log in'}</p>
      ${err ? `<div class="box b">${esc(err)}</div>` : ''}
      ${!pick && known.length ? `<div class="people">${known.map((p, i) => `<button data-i="${i}">${esc(p.name)}</button>`).join('')}</div><button class="link" id="other">Someone else</button>` : `
      <form id="lf">${pick && !pick.other ? '' : '<label>User ID or email<input id="lu" autocomplete="username" autocapitalize="none" required></label>'}
      <label style="margin-top:10px">PIN or password<input id="lp" type="password" class="pin" autocomplete="${store.get('device') ? 'new-password' : 'current-password'}" required></label>
      <div class="row" style="margin-top:14px"><button class="main">Log in</button>${known.length ? '<button type="button" id="back">Back</button>' : ''}</div></form>`}
      <p class="muted small">v${VERSION}</p></div>`;
    $$('[data-i]', app).forEach(b => b.onclick = () => { pick = known[b.dataset.i]; err = ''; draw(); });
    if ($('#other')) $('#other').onclick = () => { pick = { name: '', other: true }; err = ''; draw(); };
    if ($('#back')) $('#back').onclick = () => { pick = null; draw(); };
    const f = $('#lf'); if (!f) return;
    ($('#lu') || $('#lp')).focus();
    f.onsubmit = e => { e.preventDefault(); const u = (pick && pick.u) || $('#lu').value.trim().toLowerCase(), p = $('#lp').value;
      busy($('button.main', f), async () => {
        let email = u; const pc = store.get('device') && !u.includes('@'); if (pc && !navigator.onLine) return offlineLogin(u, p);
        try {
        if (!u.includes('@')){ const s = await timeout(col('logins').doc(u).get(), 8000); if (!s.exists) throw { message: 'Wrong user ID or PIN', wrong: true }; email = s.data().email; }
        // A shop PC forgets the login when the browser closes; the owner's own phone stays logged in.
        await auth.setPersistence(firebase.auth.Auth.Persistence[u.includes('@') && !store.get('device') ? 'LOCAL' : 'SESSION']);
        loginScreen.typed = true; loginScreen.u = u; loginScreen.key = pc ? { u, email, p } : null; await auth.signInWithEmailAndPassword(email, p);
        } catch (e){ if (pc && noNet(e)) return offlineLogin(u, p); if (e.wrong || /^auth\/(invalid|wrong|user|too-many)/.test(e.code || '')) badLogin(u, e.code === 'auth/too-many-requests'); throw e; }
      }); };
  };
  draw();
}
function stop(){ leave(); view = ''; /* nothing is drawn until the first screen is chosen, so a tap can't be undone by it */ orders = []; receipts = []; R = null; clearTimeout(rt); rt = 0; O = null; OW = null; clearTimeout(ot); ot = 0; away = null; B = null; held = []; asks = {}; discs = []; cashAsks = []; FX = null; catalog = null; subs.forEach(f => f()); subs = []; me = null; items = null; D = null; counts = []; approvals = []; suppliers = []; }
const ready = new Promise(r => document.readyState === 'loading' ? addEventListener('DOMContentLoaded', r) : r());
auth.onAuthStateChanged(async u => {
  await ready; if (joining && u && me && me.offline) return; // the internet came back during a bill; rejoin() carries on
  stop(); if (!u) return loginScreen(loginScreen.msg && [loginScreen.msg, loginScreen.msg = ''][0]);
  app.innerHTML = '<p class="muted center">Opening…</p>';
  try {
    const seen = store.get('device') && Object.values(await Box.meta('locks') || {}).find(x => x.me.uid === u.uid); let s;
    try { s = await timeout(col('users').doc(u.uid).get(), seen ? 8000 : 30000); } catch (e){ if (!seen || !noNet(e)) throw e; me = { ...seen.me, offline: true }; return await start(); } // page opened again without internet
    if (!s.exists) return notSetUp(u);
    me = { uid: u.uid, ...s.data() };
    if (!me.active){ loginScreen.msg = 'This login is switched off. Ask the owner.'; return auth.signOut(); }
    if (!['owner', 'accountant'].includes(me.role)) await openSession(u);
    if (loginScreen.u && store.get('device')){ const k = store.get('people', []).filter(p => p.staffId !== me.staffId); k.push({ u: loginScreen.u, name: me.name, staffId: me.staffId }); store.set('people', k.sort((a, b) => a.name.localeCompare(b.name))); }
    const k = loginScreen.key; loginScreen.key = null; if (k) rememberPin(k.u, k.email, k.p).catch(e => console.warn('pin', e.message));
    await start();
  } catch (e){ console.error(e);
    if (e.code === 'permission-denied') return notSetUp(u);
    loginScreen.msg = why(e); auth.signOut(); }
});
async function openSession(u){
  const t = await u.getIdTokenResult(), ref = col('sessions').doc(u.uid + '_' + Math.floor(new Date(t.authTime) / 1000)), dev = store.get('device');
  const no = { message: 'Staff can log in only on the shop PC. Ask the owner to approve this computer.' };
  if (!dev) throw no;
  if (!(await ref.get()).exists) await ref.set({ device: dev, at: FV.serverTimestamp() }).catch(() => { throw no; });
}
function notSetUp(u){
  app.innerHTML = `<div class="login card"><h1>Not set up yet</h1><p>This login has no role in the shop app.</p>
    <p class="muted">If you are the owner, copy this ID and follow the set-up steps:</p><p><code id="uid">${esc(u.uid)}</code></p>
    <div class="row"><button class="main" id="cp">Copy ID</button><button id="re">Try again</button><button id="out">Log out</button></div></div>`;
  $('#cp').onclick = () => navigator.clipboard.writeText(u.uid).then(() => toast('Copied')); $('#re').onclick = () => location.reload(); $('#out').onclick = () => auth.signOut();
}
/* Shop PC locks after 2 minutes without use. The entry being typed is kept. */
let last = Date.now(); ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(e => addEventListener(e, () => last = Date.now(), { passive: true }));
setInterval(() => { if (me && store.get('device') && Date.now() - last > (window.LOCK_MS || 120000)){ last = Date.now(); loginScreen.msg = 'Locked after 2 minutes without use'; lock(); } }, 1000);

/* ---------- start and home ---------- */
const listen = (q, fn) => subs.push(q.onSnapshot(fn, e => console.warn('listen', e.code)));
async function start(){
  await billStart().catch(e => console.warn('billing', e.message));
  if (me.offline){ lists = JSON.parse(JSON.stringify(C.LISTS)); people = {}; (await Box.meta('people') || []).forEach(p => people[p.uid] = p); header(); noteLogin(); return go('home'); }
  await connect(); noteLogin(); go(await firstView());
}
async function connect(){
  const jobs = [col('users').get().then(s => { people = {}; s.forEach(d => people[d.id] = { uid: d.id, ...d.data() }); }), col('lists').get().then(s => { lists = JSON.parse(JSON.stringify(C.LISTS)); s.forEach(d => lists[d.id] = d.data().items); })];
  if (can.buy() || can.books()) jobs.push(loadSuppliers());
  await Promise.all(jobs);
  const redraw = () => { if (['home', 'counting', 'approvals'].includes(view)) VIEWS[view](); header(); };
  if (me.role !== 'accountant') listen(col('counts').where('status', '==', 'waiting'), s => { counts = s.docs.map(d => ({ id: d.id, ...d.data() })); redraw(); });
  if (can.owner()) listen(col('approvals').where('status', '==', 'asked'), s => { approvals = s.docs.map(d => ({ id: d.id, ...d.data() })); redraw(); });
  if (can.owner()) listen(col('discasks').where('status', '==', 'asked'), s => { discs = s.docs.map(d => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) })); redraw(); });
  rcConnect(redraw); orderConnect(redraw); await billConnect(); header();
}
const loadSuppliers = () => col('suppliers').get().then(s => { suppliers = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => a.name.localeCompare(b.name)); });
function header(){
  const h = $('#top'); if (!me) return; h.classList.remove('hidden');
  h.innerHTML = `<b>SR Shoes</b>${LIVE ? '' : '<span class="tag w">TRIAL</span>'}<button class="link" id="hm">Home</button><span class="sp"></span>${netTag()}<span class="small">${esc(me.name)} · ${ROLE[me.role]}</span><button id="lk">Lock</button>`;
  $('#hm').onclick = () => go('home'); $('#lk').onclick = lock;
}
let view = 'home';
const VIEWS = {};
let viewSubs = []; const leave = () => { viewSubs.forEach(f => f()); viewSubs = []; };
function go(v, arg){
  if (view === 'entry' && v !== 'entry' && fixing()){ // a correction lives only on this screen
    if (FX.dirty) return sure('Leave without saving this correction?', 'Leave').then(ok => { if (ok){ FX = null; D = null; go(v, arg); } });
    FX = null; D = null; }
  flush(); leave(); view = v; scrollTo(0, 0); $('#print').innerHTML = ''; return busy(null, async () => VIEWS[v](arg)); }
const myCounts = () => counts.filter(c => c.sentBy !== me.staffId);
function home(){
  const t = (v, name, text, n) => `<button class="tile" data-go="${v}"><b>${name}${n ? `<span class="badge">${n}</span>` : ''}</b><span>${text}</span></button>`;
  if (me.offline){ app.innerHTML = `<h1>Hello ${esc(me.name.split(' ')[0])}</h1><div class="box">No internet. You can make bills; they are sent by themselves when the internet is back.</div><div class="tiles">${canBill() ? t('billing', 'Billing', 'Make a bill') : ''}${t('bills', 'Bills', 'Bills made on this PC')}</div>`; return; }
  app.innerHTML = `<h1>Hello ${esc(me.name.split(' ')[0])}</h1><p class="muted">${nice(today())}</p><div id="mine">${can.owner() ? badge.mine : ''}</div>${dayBanner()}${rcBanner()}<h2 class="sect">Counter</h2><div class="tiles">
    ${canBill() ? t('billing', 'Billing', needsOpening() ? 'Open the day first' : 'Make a bill') : ''}${Bill.mayBill(me) || can.books() ? t('bills', 'Bills', 'Find, exchange, print again') : ''}
    ${dayTiles(t)}</div>
    <h2 class="sect">Store work</h2><div class="tiles">${me.role !== 'accountant' ? t('receive', 'Receive goods', 'New cartons, step by step', receipts.length) : ''}
    ${can.buy() ? t('purchases', 'Purchases', 'Saved bills, stickers, quick entry') : can.books() ? t('purchases', 'Purchases', 'Supplier bills entered') : ''}
    ${can.buy() || can.books() ? t('orders', 'Orders to suppliers', 'What was ordered, what came', orderBadge()) : ''}
    ${me.role !== 'accountant' ? t('counting', 'Count boxes', 'Check pairs received', myCounts().length) : ''}
    ${me.role !== 'accountant' ? t('stock', 'Items and stock', 'Items bought in this app') : ''}
    ${can.buy() || can.books() ? t('suppliers', 'Suppliers', can.owner() ? 'Add and edit' : can.buy() ? 'Add and see' : 'Names and details') : ''}</div>
    ${can.books() ? `<h2 class="sect">${can.owner() ? 'Owner' : 'Reports'}</h2><div class="tiles">` : '<div>'}
    ${can.owner() ? t('watch', 'Security and exceptions', 'Cancelled bills, discounts, cash, logins', badge.n) + t('sibi', 'Compare with SiBi', 'Check each day against SiBi') : ''}
    ${can.books() ? t('perf', 'Shop performance', 'Target, sales, busy hours, salesmen') : ''}
    ${can.owner() ? t('approvals', 'Approvals', 'Discounts, returns, advances, purchases', approvals.length + discs.length + cashAsks.filter(x => x.status === 'asked').length) : ''}
    ${can.owner() ? t('oldstock', 'Old stock from SiBi', 'Bring in stock with its old stickers') : ''}
    ${can.owner() ? t('today', 'Today’s list', 'New prices, payments, shoes to check') + t('logins', 'Logins', 'Who logged in, when, on which computer') + t('staff', 'Staff and shop PC', 'Logins, roles, PINs') + t('custimport', 'Customers from SiBi', 'Bring in points and past bills') : ''}</div>
    <p class="muted small">Trial version ${VERSION}. SiBi, Hisab and the catalog keep running as usual; nothing here changes them.</p>`; watchBadge();
}
VIEWS.home = home;
document.addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b) go(b.dataset.go, b.dataset.arg); });

/* ---------- staff and shop PC (owner) ---------- */
VIEWS.staff = async () => {
  const [us, dv] = await Promise.all([col('users').get(), col('devices').get()]);
  people = {}; us.forEach(d => people[d.id] = { uid: d.id, ...d.data() });
  const L = Object.values(people).filter(p => !p.replaced).sort((a, b) => a.name.localeCompare(b.name)), dev = store.get('device');
  const mine = dev && dv.docs.some(d => d.id === dev && d.data().active);
  app.innerHTML = `<h1>Staff and shop PC</h1><div class="card"><div class="row"><h2>Staff logins</h2><span style="flex:1"></span><button class="main" id="add">Add staff</button></div>
    <div class="scroll"><table><tr><th>Name</th><th>User ID</th><th>Role</th><th>Status</th><th></th></tr>${L.map(p => `<tr><td>${esc(p.name)}</td><td>${esc(p.username || '–')}</td><td>${ROLE[p.role]}${p.role !== 'accountant' && !Bill.mayBill(p) ? ' <span class="tag w">No billing</span>' : ''}${p.buyUntil && p.buyUntil.toMillis() > Date.now() ? ' <span class="tag">Purchase today</span>' : ''}</td>
      <td>${p.active ? '<span class="tag">On</span>' : '<span class="tag b">Off</span>'}</td><td class="right">${p.uid === me.uid ? '' : `<button class="link" data-ed="${p.uid}">Change</button>`}</td></tr>`).join('')}</table></div></div>
    <div class="card"><h2>Shop PC</h2><p class="muted">Staff can log in only on a computer you approve here.</p>
    ${mine ? '<div class="box g">This computer is approved as a shop PC.</div>' : '<button class="main" id="pc">Approve this computer as the shop PC</button>'}
    <table>${dv.docs.map(d => `<tr><td>${esc(d.data().name)}</td><td class="muted small">since ${when(d.data().at)}</td><td>${d.data().active ? '<span class="tag">On</span>' : '<span class="tag b">Off</span>'}</td><td class="right"><button class="link" data-dv="${d.id}" data-on="${d.data().active ? 1 : ''}">${d.data().active ? 'Switch off' : 'Switch on'}</button></td></tr>`).join('')}</table></div>${shopCard(mine)}${backupCard()}`; shopButtons(); $('#bu').onclick = e => busy(e.target, () => backup($('#bph').checked)); $('#bf2').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) busy(null, () => sendFile(f)); };
  $('#add').onclick = () => staffForm();
  $$('[data-ed]').forEach(b => b.onclick = () => staffForm(people[b.dataset.ed]));
  $$('[data-dv]').forEach(b => b.onclick = () => busy(b, async () => { const w = db.batch(), d = dv.docs.find(x => x.id === b.dataset.dv); w.update(d.ref, { active: !b.dataset.on }); w.set(col('log').doc(), log('device', `Computer “${d.data().name}” was switched ${b.dataset.on ? 'off' : 'on'}`)); await w.commit(); go('staff'); }));
  if ($('#pc')) $('#pc').onclick = async () => {
    let name = 'Counter PC'; const v = await ask(`<h2>Approve this computer</h2><p class="muted">Do this only on the PC in the shop, not on your own phone or laptop.</p><label>Name<input id="dn" value="Counter PC"></label><div class="row" style="margin-top:14px"><button class="main" value="yes">Approve</button><button value="">Cancel</button></div>`, d => $('#dn', d).oninput = e => name = e.target.value);
    if (!v) return; const id = [...crypto.getRandomValues(new Uint8Array(24))].map(b => b.toString(16).padStart(2, '0')).join('');
    await busy(null, async () => { const w = db.batch(), n = name.trim() || 'Counter PC'; w.set(col('devices').doc(id), { name: n, active: true, at: FV.serverTimestamp() }); w.set(col('log').doc(), log('device', `Computer “${n}” was approved`)); await w.commit(); store.set('device', id); toast('Approved'); go('staff'); });
  };
};
/* A new login is made through a second connection so the owner stays logged in. A forgotten PIN gets a new login account for the same person. */
async function makeAccount(username, pin){
  const second = firebase.apps.find(a => a.name === 'maker') || firebase.initializeApp(firebase.app().options, 'maker'), a2 = second.auth();
  if (LOCAL && !makeAccount.done){ a2.useEmulator('http://localhost:' + (9099 + PORT), { disableWarnings: true }); makeAccount.done = 1; }
  await a2.setPersistence(firebase.auth.Auth.Persistence.NONE);
  const email = `${username}.${rid()}@staff.srshoe.in`, r = await a2.createUserWithEmailAndPassword(email, pin); await a2.signOut();
  return { uid: r.user.uid, email };
}
async function staffForm(p){
  const f = { name: p ? p.name : '', username: p ? p.username : '', role: p ? p.role : 'counter', active: p ? p.active : true, pin: '', pin2: '', day: false }, dflt = r => ({ bills: Bill.mayBill({ role: r }), catalog: ['manager', 'purchase'].includes(r) }); Object.assign(f, dflt(f.role), p ? { bills: Bill.mayBill(p), catalog: p.catalog ?? dflt(p.role).catalog } : {});
  const day = p && p.buyUntil && p.buyUntil.toMillis() > Date.now();
  const v = await ask(`<h2>${p ? esc(p.name) : 'Add staff'}</h2><div class="grid"><label>Full name<input data-k="name" value="${esc(f.name)}" required></label>
    <label>User ID (short, no spaces)<input data-k="username" value="${esc(f.username)}" ${p ? 'disabled' : ''} autocapitalize="none" pattern="[a-z0-9]{3,20}" title="3 to 20 small letters or numbers" required></label>
    <label>Role<select data-k="role">${Object.entries(ROLE).filter(([k]) => k !== 'owner').map(([k, n]) => `<option value="${k}" ${k === f.role ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <label>${p ? 'New PIN (leave empty to keep)' : '6-digit PIN'}<input data-k="pin" type="password" inputmode="numeric" pattern="\\d{6}" title="6 digits" autocomplete="new-password" ${p ? '' : 'required'}></label>
    <label>PIN again<input data-k="pin2" type="password" inputmode="numeric" autocomplete="new-password"></label></div>
    <p><label><input type="checkbox" data-k="bills"> May make bills, take udhaar and close the day</label></p><p><label><input type="checkbox" data-k="catalog"> May update the customer catalog (daily stock import)</label></p>
    ${p ? `<p><label><input type="checkbox" data-k="active" ${f.active ? 'checked' : ''}> Login is on</label></p><p><label><input type="checkbox" data-k="day" ${day ? 'checked' : ''}> Allow purchase entry until tonight</label></p>` : ''}
    <div class="row" style="margin-top:14px"><button class="main" value="yes">Save</button><button value="" formnovalidate>Cancel</button></div>`, d => { f.day = !!day;
    const tick = () => { const no = ['accountant', 'stock'].includes(f.role); ['bills', 'catalog'].forEach(k => { const c = $(`[data-k=${k}]`, d); c.checked = f[k] && !no; c.disabled = no; }); }; tick();
    $$('[data-k]', d).forEach(i => i.oninput = () => { f[i.dataset.k] = i.type === 'checkbox' ? i.checked : i.value.trim(); if (i.dataset.k === 'role'){ Object.assign(f, dflt(f.role)); tick(); } }); });
  if (!v) return;
  if (f.pin && f.pin !== f.pin2) return toast('The two PINs are different. Nothing was saved', true);
  if (f.pin && (/^(\d)\1+$/.test(f.pin) || '01234567890 09876543210'.includes(f.pin))) return toast('That PIN is too easy to guess. Nothing was saved', true);
  await busy(null, async () => {
    const until = f.day && f.role === 'counter' ? firebase.firestore.Timestamp.fromDate(new Date(today() + 'T23:59:59+05:30')) : null;
    const rec = { name: f.name, username: f.username.toLowerCase(), role: f.role, active: f.active, bills: !['accountant', 'stock'].includes(f.role) && f.bills, catalog: !['accountant', 'stock'].includes(f.role) && f.catalog, buyUntil: until, staffId: p ? p.staffId : rid() };
    const b = db.batch();
    if (!p && (await col('logins').doc(rec.username).get()).exists) throw { message: 'That user ID is already used' };
    if (f.pin){ const a = await makeAccount(rec.username, f.pin); b.set(col('users').doc(a.uid), rec); b.set(col('logins').doc(rec.username), { email: a.email }); if (p) b.update(col('users').doc(p.uid), { active: false, replaced: true }); }
    else b.update(col('users').doc(p.uid), rec);
    b.set(col('log').doc(), log('staff', (p ? 'Changed' : 'Added') + ' login: ' + rec.name + ', ' + ROLE[rec.role] + (rec.bills ? ', may make bills' : ', no billing') + (rec.catalog ? ', may update the catalog' : '') + (rec.active ? '' : ', switched off') + (p && f.pin ? ', new PIN' : '')));
    await b.commit(); toast('Saved'); go('staff');
  });
}

/* ---------- suppliers ---------- */
VIEWS.suppliers = async () => {
  await loadSuppliers();
  app.innerHTML = `<div class="row"><h1>Suppliers</h1><span style="flex:1"></span>${can.buy() ? '<button class="main" id="add">Add supplier</button>' : ''}</div><div class="card scroll">${suppliers.length ? `<table><tr><th>Name</th><th>Mobile</th><th>GSTIN</th><th>Bank or UPI</th><th></th></tr>${suppliers.map(s => `<tr><td>${esc(s.name)}</td><td>${esc(s.mobile)}</td><td>${esc(s.gstin)}</td><td>${esc(s.bank)}</td><td class="right"><button class="link" data-go="supplier" data-arg="${s.id}">Account</button>${can.owner() ? `<button class="link" data-ed="${s.id}">Change</button>` : ''}</td></tr>`).join('')}</table>` : `<p class="muted">No suppliers yet. ${can.buy() ? 'Add the first one.' : 'Purchase staff or the owner add them.'}</p>`}</div>`;
  if ($('#add')) $('#add').onclick = async () => { if (await supplierForm()) go('suppliers'); }; $$('[data-ed]').forEach(b => b.onclick = async () => { if (await supplierForm(suppliers.find(s => s.id === b.dataset.ed))) go('suppliers'); });
};
/* Gives back the saved supplier, or nothing. Purchase staff can add one; bank details and changes are the owner's. */
async function supplierForm(s){
  const own = can.owner(), f = { name: '', mobile: '', gstin: '', bank: '', ...(s || {}) };
  const v = await ask(`<h2>${s ? 'Change supplier' : 'Add supplier'}</h2><div class="grid"><label>Name<input data-k="name" value="${esc(f.name)}" required></label><label>Mobile<input data-k="mobile" value="${esc(f.mobile)}" inputmode="numeric"></label><label>GSTIN<input data-k="gstin" value="${esc(f.gstin)}" pattern="[0-9A-Za-z]{15}" title="15 letters and numbers"></label></div>${own ? `<label style="margin-top:10px">Bank account or UPI ID<textarea data-k="bank" rows="2">${esc(f.bank)}</textarea></label>` : ''}<div class="row" style="margin-top:14px"><button class="main" value="yes">Save</button><button value="" formnovalidate>Cancel</button></div>`, d => $$('[data-k]', d).forEach(i => i.oninput = () => f[i.dataset.k] = i.value.trim()));
  if (!v || !f.name) return; const m = C.match(f.name, suppliers.filter(x => x.id !== f.id).map(x => x.name));
  if (m.exact) return toast('This supplier is already in the list', true);
  if (m.near && !await sure(`“${esc(m.near)}” is already in the list. Add “${esc(f.name)}” as a different supplier?`, 'Yes, different')) return;
  return busy(null, async () => { const ref = s ? col('suppliers').doc(s.id) : col('suppliers').doc(), b = db.batch(); const { id, ...rec } = f; rec.gstin = rec.gstin.toUpperCase(); if (!s) Object.assign(rec, { by: me.staffId, byName: me.name, at: FV.serverTimestamp() });
    b.set(ref, rec); b.set(s ? col('log').doc() : col('log').doc('s_' + ref.id), log('supplier', (s ? 'Changed' : 'Added') + ' supplier: ' + rec.name));
    try { await b.commit(); } catch (e){ throw !own && e.code === 'permission-denied' ? { message: 'Staff can add suppliers only after the owner has published the new Firebase rules' } : e; }
    await loadSuppliers(); toast('Supplier saved'); return { id: ref.id, name: rec.name }; });
}

/* ---------- items ---------- */
/* Only items changed since the last time are downloaded; the rest are kept in this browser. Purchase costs are never in them. */
async function loadItems(force){ if (!items || force) items = { ...await Shelf.refresh() }; return items; }
const readable = s => String(s).replace(/_/g, ' ');
/* The published catalog list: a few documents hold every item in stock. Read only. Loaded again when a newer one is published. */
let catalogT, catalogJob = null; // one load at a time, and the list changes only when the new one is complete
const loadCatalog = () => catalogJob = catalogJob || readCatalog().finally(() => catalogJob = null);
async function readCatalog(){
  const c = db.collection('catalog_products');
  try {
    const m = await c.doc('__snapshot_meta').get(), t = m.exists ? m.data().t : 0; if (catalog && t === catalogT) return catalog;
    const set = await c.doc('__settings').get(); if (set.exists && set.data().categories) categories = [...set.data().categories, 'Other'].filter((x, i, a) => a.indexOf(x) === i);
    // Every part must be from the same publish; if someone publishes while we read, read again.
    for (let n = 0; ; n++){
      const a = await c.doc('__snapshot_0').get(); if (!a.exists) return catalog = [];
      const all = [a, ...await Promise.all(Array.from({ length: a.data().of - 1 }, (_, i) => c.doc('__snapshot_' + (i + 1)).get()))];
      if (all.every(d => d.exists && d.data().t === a.data().t)){ const L = JSON.parse(all.map(d => d.data().data).join('')); catalogT = a.data().t; return catalog = L; }
      if (n === 2) throw new Error('catalog changed while loading');
      await new Promise(r => setTimeout(r, 1000));
    }
  } catch (e){ console.warn('catalog', e.message); catalog = null; return []; }
}
function fromCatalog(p){
  const b = C.match(p.brand || p.autoBrand || '', lists.brands), cols = String(p.color || p.colorHint || '').split(/[/,&+]| and /i).map(x => C.match(x, lists.colours).exact).filter(Boolean);
  return { code: p.id, article: readable(p.displayName || p.rawName || p.id), brand: b.exact || '', category: categories.includes(p.category) ? p.category : '', gender: C.GENDERS.includes(p.gender || p.autoGender) ? (p.gender || p.autoGender) : '', colours: cols.slice(0, 4), img: (p.images || [])[0] || '', old: true };
}
const stockOf = it => Object.values(it.batches || {}).reduce((s, b) => s + b.q, 0);
VIEWS.stock = async () => {
  await loadItems(true); const all = C.searchIndex(Object.values(items), i => [i.brand, i.article, ...(i.colours || []), i.code].join(''));
  app.innerHTML = `<h1>Items and stock</h1><p class="muted">What was bought in this app, and old stock brought in from SiBi.</p><label>Search or scan<input id="q" placeholder="Name, code or barcode"></label><div class="card scroll" id="r"></div>`;
  const draw = () => { const q = C.key($('#q').value), bar = $('#q').value.trim(), L = all.filter(e => !q || e.k.includes(q) || (e.x.batches || {})[bar]).slice(0, 100).map(e => e.x);
    $('#r').innerHTML = L.length ? `<table><tr><th>Code</th><th>Item</th><th>Size: quantity</th><th>MRP</th><th>Selling</th><th class="right">Total</th></tr>${L.map(i => { const by = {}; const bs0 = Object.values(i.batches || {}), live = bs0.filter(b => b.q); (live.length ? live : bs0).forEach(b => { const k = b.m + '|' + b.r; (by[k] = by[k] || []).push(b); });
      return Object.entries(by).map(([k, bs], n) => `<tr><td>${n ? '' : esc(i.code)}</td><td>${n ? '' : esc([i.brand, i.article].filter(Boolean).join(' ')) + '<br><span class="muted small">' + esc((i.colours || []).join(' / ')) + '</span>'}</td><td>${bs.map(b => `${esc(b.s)}: <b>${b.q}</b>`).join(' &nbsp; ')}</td><td>${bs[0].m ? C.money(bs[0].m) : '–'}</td><td>${bs[0].r ? C.money(bs[0].r) : '–'}</td><td class="right">${n ? '' : stockOf(i)}</td></tr>`).join(''); }).join('')}</table>` : '<p class="muted">Nothing found.</p>'; };
  $('#q').oninput = draw; draw(); $('#q').focus();
};

/* ---------- purchases list ---------- */
const PAGE = 50;
VIEWS.purchases = async () => {
  const buy = can.buy(), first = col('purchases').orderBy('at', 'desc');
  const [ps, ds] = await Promise.all([first.limit(PAGE).get(), buy ? col('drafts').get() : { docs: [] }]);
  const st = await Promise.all(ds.docs.map(d => Promise.all([col('counts').doc(d.id).get(), col('approvals').doc(d.id).get()])));
  const state = i => { const c = st[i][0].data(), a = st[i][1].data(), x = ds.docs[i].data().d, rev = C.billRev(x), cr = C.goodsRev(x); return a && a.rev === rev && a.status === 'asked' ? '<span class="tag w">Waiting for owner</span>' : a && a.rev === rev && a.status === 'no' ? '<span class="tag b">Owner said no</span>' : a && a.okRev === rev ? '<span class="tag">Owner approved</span>' : !c ? '<span class="tag w">Draft</span>' : c.rev !== cr ? '<span class="tag b">Changed, count again</span>' : c.status === 'waiting' ? '<span class="tag w">Boxes being counted</span>' : '<span class="tag">Counted</span>'; };
  app.innerHTML = `<div class="row"><h1>Purchases</h1><span style="flex:1"></span>${buy ? '<button class="main" data-go="receive">Receive goods, step by step</button><button id="new">New purchase (quick entry)</button>' : ''}</div>
    ${ds.docs.length ? `<div class="card scroll"><h2>Not finished</h2><table>${ds.docs.map((d, i) => { const x = d.data().d; return `<tr><td>${esc(x.supplierName || '–')}</td><td>Bill ${esc(x.billNo)}</td><td>${esc(d.data().byName)}</td><td>${state(i)}</td><td class="right"><button class="link" data-op="${d.id}">Open</button></td></tr>`; }).join('')}</table></div>` : ''}
    <div class="card scroll"><h2>Saved</h2><form id="pf" class="row" style="margin-bottom:10px"><select id="fs" style="width:220px" aria-label="Supplier"><option value="">All suppliers</option>${suppliers.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select><input id="fb" placeholder="Supplier bill no." style="width:170px"><button>Find</button></form><div id="pl"></div></div>`;
  let list = ps.docs, more = ps.docs.length === PAGE;
  const draw = () => { $('#pl').innerHTML = list.length ? `<table><tr><th>No.</th><th>Supplier</th><th>Bill</th><th>Date</th><th class="right">Pairs</th><th class="right">Total</th><th>Payment</th><th>By</th><th></th></tr>${list.map(d => { const p = d.data(); return `<tr><td>${esc(p.no)}${p.cancelled ? ' <span class="tag b">Cancelled</span>' : p.fix ? ' <span class="tag w">Corrected</span>' : ''}</td><td>${esc(p.supplierName)}</td><td>${esc(p.billNo)}</td><td>${nice(p.billDate)}</td><td class="right">${p.pairs}</td><td class="right">${C.money(p.paperTotal)}</td><td>${esc(p.pay.status)}</td><td>${esc(p.byName)}</td><td class="right"><button class="link" data-go="purchase" data-arg="${d.id}">Open</button></td></tr>`; }).join('')}</table>${more ? '<button id="older" style="margin-top:10px">Show older</button>' : ''}` : '<p class="muted">No purchases found.</p>';
    if ($('#older')) $('#older').onclick = e => busy(e.target, async () => { const n = await first.startAfter(list[list.length - 1]).limit(PAGE).get(); list = [...list, ...n.docs]; more = n.docs.length === PAGE; draw(); }); };
  draw();
  $('#pf').onsubmit = e => { e.preventDefault(); const sup = $('#fs').value, no = C.key($('#fb').value);
    busy($('button', e.target), async () => {
      if (!sup && !no){ list = ps.docs; more = ps.docs.length === PAGE; return draw(); }
      const r = await (no ? col('purchases').where('billNoKey', '==', no) : col('purchases').where('supplierId', '==', sup)).get();
      list = r.docs.filter(d => !sup || d.data().supplierId === sup).sort((a, b) => b.data().at.toMillis() - a.data().at.toMillis()); more = false; draw(); }); };
  if ($('#new')) $('#new').onclick = () => { D = blank(); go('entry'); };
  $$('[data-op]').forEach(b => b.onclick = () => busy(b, async () => {
    const s = await col('drafts').doc(b.dataset.op).get(); if (!s.exists){ toast('This entry was saved or deleted on another screen', true); return go('purchases'); }
    const x = s.data(); if (x.by !== me.staffId && x.at && Date.now() - x.at.toMillis() < 180000 && !await sure(`<b>${esc(x.byName)}</b> was typing in this entry less than 3 minutes ago. Open it anyway?`, 'Open')) return;
    opened(s.id, x); D = { ...x.d, id: s.id }; go('entry'); }));
};
VIEWS.purchase = async id => {
  const [s, cost] = await Promise.all([col('purchases').doc(id).get(), can.books() ? col('purchase_costs').doc(id).get() : null]), p = s.data();
  const hist = can.books() && p.fix ? (await col('fixes').where('purchase', '==', id).get()).docs.map(x => x.data()).sort((a, b) => b.n - a.n) : [];
  const ph = can.books() && p.photo ? await col('photos').doc(id + '_' + p.photo).get() : null; // the bill photo shows purchase rates
  const k = cost && cost.exists ? cost.data().rows : null;
  app.innerHTML = `<div class="row"><h1>${esc(p.no)} · ${esc(p.supplierName)}</h1><span style="flex:1"></span>${p.cancelled ? '<span class="tag b">Cancelled</span>' : `${can.owner() && cost.exists ? '<button id="fx">Correct</button><button id="cx" class="danger link">Cancel purchase</button>' : ''}${p.grn ? '<button id="gw">Send on WhatsApp</button>' : ''}<button id="gp">Print GRN</button><button id="st" class="main">Print stickers</button>`}</div>
    ${p.fix ? `<div class="box ${p.cancelled ? 'b' : ''}"><b>${p.cancelled ? 'Cancelled' : 'Corrected'} by ${esc(p.fix.byName)}, ${when(p.fix.at)}:</b> ${esc(p.fix.reason)}</div>` : ''}
    <p class="muted">Bill ${esc(p.billNo)} of ${nice(p.billDate)}, received ${nice(p.recDate)}.${p.order ? ` Order <button class="link" data-go="order" data-arg="${esc(p.order)}">${esc(p.orderNo)}</button>.` : ''}${p.rcv ? ` <button class="link" data-go="rcv" data-arg="${id}">See how it was received</button>.` : ''} Entered by ${esc(p.byName)}, boxes counted by ${esc(p.countedByName || 'nobody (owner entry)')}.</p>
    ${p.reason ? `<div class="box">Saved with a difference, approved by the owner: ${esc(p.reason)}</div>` : ''}
    <div class="card scroll"><table><tr><th>Code</th><th>Item</th><th>Sizes</th><th class="right">Pairs</th><th class="right">MRP</th><th class="right">Selling</th>${k ? '<th class="right">Real cost</th>' : ''}</tr>${p.lines.map((l, i) => `<tr><td>${esc(l.code)}</td><td>${esc(l.name)}</td><td>${l.moves.map(m => esc(m.size) + ': ' + m.qty).join(', ')}</td><td class="right">${l.qty}</td><td class="right">${l.mrp ? C.money(l.mrp) : '–'}</td><td class="right">${l.sell ? C.money(l.sell) : '–'}</td>${k ? `<td class="right">${C.money(k[i].real)}</td>` : ''}</tr>`).join('')}</table></div>
    ${p.grn ? `<div class="card"><h2>Checks when the goods came</h2><p>Counted twice on opening: <b>${p.grn.counted}</b>. Quality checks fine: <b>${Object.values(p.grn.qc).filter(x => x.r === 'pass').length} of ${Object.keys(p.grn.qc).length}</b>.</p>${C.grnIssues(p.grn).length ? `<ul>${C.grnIssues(p.grn).map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p class="ok">No problems found.</p>'}${p.grn.remarks ? `<p>Remarks: ${esc(p.grn.remarks)}</p>` : ''}</div>` : ''}
    <div class="card"><b>${p.pairs}</b> pairs or pieces · Bill total <b>${C.money(p.paperTotal)}</b> · ${esc(p.pay.status)}${p.pay.status !== 'Unpaid' ? ` ${C.money(p.pay.amount)} by ${esc(p.pay.mode)} ${esc(p.pay.ref)}` : ''}</div>${ph && ph.exists ? `<div class="card"><h2>Bill photo</h2><img src="${esc(ph.data().img)}" alt="Supplier bill" style="max-width:100%"></div>` : ''}${hist.length ? `<div class="card"><h2>History of changes</h2>${hist.map(h => `<p><b>${when(h.at)}, ${esc(h.byName)}:</b> ${esc(h.reason)}</p><ul>${h.changes.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`).join('')}</div>` : ''}`;
  if ($('#st')) $('#st').onclick = () => go('stickers', p);
  if ($('#gw')) $('#gw').onclick = () => open('https://wa.me/?text=' + encodeURIComponent(C.grnText(p, nice)), '_blank', 'noopener');
  if ($('#gp')) $('#gp').onclick = () => { $('#print').innerHTML = grnSheet(p); setTimeout(() => window.print(), 50); };
  if ($('#cx')) $('#cx').onclick = e => cancelPurchase(id, p, e.target);
  if ($('#fx')) $('#fx').onclick = () => { const copy = () => JSON.parse(JSON.stringify(cost.data().entry)); D = copy(); FX = { id, no: p.no, rev: p.rev || 0, was: copy(), dirty: false }; go('entry'); };
};

/* A4 sheet of what came, one row per size: also used to type the same goods into SiBi. No purchase prices on it. */
const grnSheet = p => `<style>@page{size:A4;margin:12mm}</style><div class="a4"><h1>SR SHOES · Goods received ${esc(p.no)}</h1><p>${esc(p.supplierName)}, bill <b>${esc(p.billNo)}</b> of ${nice(p.billDate)}. Received ${nice(p.recDate)}. On the bill ${p.paperPairs}, came <b>${p.pairs}</b>.</p><table><tr><th>Item</th><th>Code</th><th>Size</th><th>Pairs</th><th>MRP</th><th>Selling</th><th>Done</th></tr>${p.lines.flatMap(l => l.moves.map(m => `<tr><td>${esc(l.name)}</td><td>${esc(l.code)}</td><td>${esc(m.size)}</td><td>${m.qty}</td><td>${l.mrp ? C.money(l.mrp) : ''}</td><td>${l.sell ? C.money(l.sell) : ''}</td><td>☐</td></tr>`)).join('')}</table>${p.grn ? `<p><b>Problems:</b> ${C.grnIssues(p.grn).map(esc).join('; ') || 'none found'}${p.grn.remarks ? '. Remarks: ' + esc(p.grn.remarks) : ''}</p>` : ''}<p>Entered by ${esc(p.byName)}, boxes counted by ${esc(p.countedByName || 'nobody (owner entry)')}.</p><p style="margin-top:14mm">Signature: ______________________</p></div>`;

/* ---------- purchase entry ---------- */
const todo = d => [...C.problems(d, today()), ...(fixing() ? [] : C.grnProblems(d))];
const blankRow = () => ({ rid: rid(), colours: [], mrp: '', rate: '', sell: '', q: {} });
const blankArt = () => ({ aid: rid(), type: 'Footwear', article: '', brand: '', category: '', style: '', gender: '', sizes: '', rack: '', gst: '', incl: false, disc: '', img: '', rows: [blankRow()] });
const blank = () => ({ id: rid() + rid(), salt: rid() + rid(), supplierId: '', supplierName: '', billNo: '', billDate: '', recDate: today(), paperPairs: '', paperTotal: '', freight: '', disc: '', discType: '₹', pay: { status: '', amount: '', mode: '', ref: '' }, photo: '', grn: {}, articles: [blankArt()] });
/* The entry saves itself to the locked database, never on the PC: it holds purchase rates. */
let kt = 0; const saveNote = t => { if ($('#sv')) $('#sv').textContent = t; };
const NOT_YET = 'Not saved yet: no internet. Keep this page open';
const keep = () => { if (fixing()){ FX.dirty = true; return saveNote('Not saved until you press Save correction'); } clearTimeout(kt); if (!late) saveNote('Saving…'); kt = setTimeout(autosave, window.SAVE_MS || 2000); };
const autosave = () => writes.size ? keep() : flush(); // one at a time; without internet the latest typing waits here
async function flush(){ if (rt) rSave().catch(() => {}); if (ot) oSave().catch(() => {}); if (kt && D && !clash) saveDraft().catch(() => {}); await Promise.allSettled([...writes, oJob, rJob]); }
/* Every save carries the next version number and this screen's own ID. The rules refuse a save made on top of an older version,
   so two people in one entry can't overwrite each other without seeing it. */
const TAB = rid(); let base = { id: '', v: 0, tab: '' }, ver = 0, clash = false, closing = false, late = false; const writes = new Set();
const opened = (id, x) => { base = { id, v: x.v || 0, tab: x.tab || '' }; ver = base.v; };
function saveDraft(){
  clearTimeout(kt); kt = 0; if (fixing()) return Promise.resolve(); if (clash) return Promise.reject({ message: 'This entry was changed on another screen. Choose which one to keep' });
  const id = D.id; if (base.id !== id) opened(id, {});
  const slow = setTimeout(() => { late = true; saveNote(NOT_YET); }, window.SLOW_MS || 4000);
  const p = col('drafts').doc(id).set({ d: JSON.parse(JSON.stringify(D)), by: me.staffId, byName: me.name, at: FV.serverTimestamp(), v: ++ver, tab: TAB })
    .then(() => { if (writes.size === 1){ late = false; if (!kt) saveNote('Saved'); } }, async e => { console.warn('save draft', e.code); saveNote('Not saved: ' + why(e)); setTimeout(() => recheck(id)); throw e; })
    .finally(() => { clearTimeout(slow); writes.delete(p); if (!writes.size) late = false; });
  writes.add(p); return p;
}
const recheck = id => D && D.id === id && !closing && col('drafts').doc(id).get({ source: 'server' }).then(s => seen(s, true), () => {});
function seen(s, refused){ // the entry as it is in the database now
  if (!D || D.id !== s.id || base.id !== s.id || clash || closing || s.metadata.hasPendingWrites) return;
  if (!s.exists){ if (ver && !writes.size && !s.metadata.fromCache){ clearTimeout(kt); kt = 0; D = null; toast('This entry was saved or deleted on another screen', true); if (view === 'entry') go('purchases'); } return; }
  const x = s.data(); if (x.tab === TAB){ if (refused) ver = x.v; return; }
  if (x.v > base.v || (x.v === base.v && x.tab !== base.tab)) return twoScreens(s.id, x);
}
async function twoScreens(id, x){
  clash = true; clearTimeout(kt); kt = 0; saveNote('Not saved: changed on another screen');
  try {
    let v; while (!v && D && D.id === id){ while (dlg.open) await new Promise(r => setTimeout(r, 200)); if (D && D.id === id) v = await ask(`<h2>${esc(x.byName)} changed this entry on another screen</h2><p>Only one of the two can be kept. Speak to ${esc(x.byName)} first if you are not sure.</p><div class="row"><button class="main" value="theirs">Open the other one</button><button value="mine">Keep mine, replace the other</button></div>`); }
    if (!D || D.id !== id) return;
    const s = await col('drafts').doc(id).get(); if (s.exists){ x = s.data(); opened(id, x); } clash = false;
    if (v === 'mine') return await saveDraft();
    if (s.exists) D = { ...x.d, id }; if (view === 'entry') drawEntry();
  } catch (e){ toast(why(e), true); } finally { clash = false; }
}
async function lock(){ if (fixing() && FX.dirty) loginScreen.msg = (loginScreen.msg ? loginScreen.msg + '. ' : '') + 'The correction to ' + FX.no + ' was not saved'; await Promise.race([Promise.allSettled([flush(), ...pending]), new Promise(r => setTimeout(r, 5000))]); if (auth.currentUser) return auth.signOut(); const m = loginScreen.msg; loginScreen.msg = ''; stop(); loginScreen(m); }
document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
addEventListener('beforeunload', e => { if (kt || ot || rt || (OW && view === 'orderedit') || writes.size || unsent.length || (fixing() && FX.dirty)){ flush(); e.preventDefault(); } });
const opt = (L, v, empty = 'Pick') => `<option value="">${empty}</option>` + L.map(x => `<option ${x === v ? 'selected' : ''}>${esc(x)}</option>`).join('');
let E = { count: null, appr: null, rcv: null };
/* A delivery recorded step by step by another person counts as the box count, as long as nothing about the goods was changed. */
const rcvd = (d, pairs) => { const r = d.rcv && E.rcv; return !!r && r.status === 'done' && r.stock.by !== me.staffId && r.stock.rev === C.goodsRev(d) && r.stock.pairs === pairs; };
VIEWS.entry = async () => {
  await Promise.all([loadCatalog(), loadItems()]);
  if (fixing()){ E = { count: null, appr: null }; if (view === 'entry') drawEntry(); return; }
  const rs = D.rcv ? await col('receipts').doc(D.id).get() : null;
  const [c, a] = await Promise.all([col('counts').where(firebase.firestore.FieldPath.documentId(), '==', D.id).get(), col('approvals').where(firebase.firestore.FieldPath.documentId(), '==', D.id).get()]);
  E = { count: c.docs[0] ? c.docs[0].data() : null, appr: a.docs[0] ? a.docs[0].data() : null, rcv: rs && rs.exists ? rs.data() : null };
  const id = D.id; if (view !== 'entry') return;
  viewSubs.push(col('counts').doc(id).onSnapshot(s => { if (view === 'entry' && D && D.id === id){ E.count = s.exists ? s.data() : null; totals(); } }, () => {}));
  viewSubs.push(col('approvals').doc(id).onSnapshot(s => { if (view === 'entry' && D && D.id === id){ E.appr = s.exists ? s.data() : null; totals(); } }, () => {}));
  viewSubs.push(col('drafts').doc(id).onSnapshot(s => { if (view === 'entry') seen(s); }, () => {}));
  drawEntry();
};
function drawEntry(){
  const g = D.grn = D.grn || {}, qc = g.qc = g.qc || {}, nw = !fixing();
  const d = D, f = (k, label, extra = '') => `<label>${label}<input data-d="${k}" value="${esc(d[k])}" ${extra}></label>`;
  app.innerHTML = `<div class="row"><h1>${fixing() ? 'Correct ' + esc(FX.no) : 'Purchase entry'}</h1><span style="flex:1"></span><span class="muted small" id="sv">${fixing() ? '' : 'Saves by itself while you type'}</span></div>${fixing() ? '<div class="box">Change only what is wrong. Stock changes when you press Save correction, and the old version is kept. For a wrong article name, brand or “For”, press “Not this article?”.</div>' : ''}${catalog ? '' : '<div class="box">The catalog list could not be loaded, so old articles may not show in the search. Go Home and open the entry again before adding a new article.</div>'}
  <datalist id="l-brands">${lists.brands.map(x => `<option value="${esc(x)}">`).join('')}</datalist><datalist id="l-styles">${lists.styles.map(x => `<option value="${esc(x)}">`).join('')}</datalist><datalist id="l-racks">${lists.racks.map(x => `<option value="${esc(x)}">`).join('')}</datalist>
  ${d.rcv && !fixing() ? `<div class="box g"><b>From Receive goods.</b> The articles, pairs and checks are filled in. Type the bill rates, selling prices, category, total and payment. <button class="link" data-go="rcv" data-arg="${d.id}">See the delivery</button></div>` : d.order && !fixing() ? `<div class="box g">For order <b>${esc(d.orderNo)}</b>. The boxes show what was ordered and has not come yet. Change them to what the supplier’s bill says.</div>` : ''}
  <div class="card"><h2>1. Bill details</h2><div class="grid">
    <label>Supplier<select data-d="supplierId"><option value="">Pick</option>${suppliers.map(s => `<option value="${s.id}" ${s.id === d.supplierId ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>
    ${f('billNo', 'Supplier bill no.')}${f('billDate', 'Bill date', `type="date" max="${today()}"`)}${f('recDate', 'Received date', `type="date" max="${today()}"`)}${f('paperPairs', 'Pairs or pieces on bill', 'inputmode="numeric"')}
    <label>Bill photo<input type="file" id="ph" accept="image/*"><span id="phs" class="small">${d.photo ? 'Photo added' : ''}</span></label></div>
    <button class="link" id="as" style="margin-top:8px">+ Add a new supplier</button></div>
  ${nw ? `<div class="card" data-grn><h2>2. Open the boxes and count</h2><p class="muted small">Check for wet or crushed boxes, keep each article together, and count all pairs twice. Don’t count carry bags.</p><div class="grid"><label>First count<input data-g="c1" value="${esc(g.c1)}" inputmode="numeric"></label><label>Second count<input data-g="c2" value="${esc(g.c2)}" inputmode="numeric"></label></div><p id="gc" style="margin:10px 0 0"></p></div>` : ''}
  <h2>${nw ? 3 : 2}. Articles</h2><div id="arts">${d.articles.map(artHtml).join('')}</div><button id="aa">+ Add article</button>
  <div class="card"><h2>${nw ? 4 : 3}. Bill total and payment</h2><div class="grid">
    <label>Discount on whole bill<span class="row" style="flex-wrap:nowrap;margin-top:3px"><input data-d="disc" value="${esc(d.disc)}" inputmode="decimal"><select data-d="discType" style="width:70px"><option ${d.discType === '₹' ? 'selected' : ''}>₹</option><option ${d.discType === '%' ? 'selected' : ''}>%</option></select></span></label>
    ${f('freight', 'Freight and packing ₹', 'inputmode="decimal"')}${f('paperTotal', 'Total on paper bill ₹', 'inputmode="decimal"')}
    <label>Payment<select data-p="status">${opt(['Unpaid', 'Part paid', 'Paid'], d.pay.status)}</select></label>
    ${d.pay.status && d.pay.status !== 'Unpaid' ? `${d.pay.status === 'Part paid' ? `<label>Amount paid ₹<input data-p="amount" value="${esc(d.pay.amount)}" inputmode="decimal"></label>` : ''}<label>Paid by<select data-p="mode">${opt(['Cash', 'Cash from owner', 'UPI', 'Bank', 'Cheque'], d.pay.mode)}</select></label><label>Reference no.<input data-p="ref" value="${esc(d.pay.ref)}"></label>` : ''}</div>
    <div class="total"  id="tot" style="margin-top:14px"></div></div>${nw ? `<div class="card" data-grn><h2>5. Check the bill and the quality</h2><p class="muted small">One person reads the article, MRP, colour, size and pairs from the shoes. The other ticks each line on the paper bill.</p>
    <div class="grid"><label>Bill check<select data-g="bill"><option value="">Pick</option><option value="ok" ${g.bill === 'ok' ? 'selected' : ''}>Bill is right</option><option value="issue" ${g.bill === 'issue' ? 'selected' : ''}>Something is wrong</option></select></label></div><label id="gi">What is wrong on the bill? One line for each<textarea data-g="issues" rows="3" placeholder="650047: MRP on the shoe 245, on the bill 259">${esc(g.issues)}</textarea></label>
    <div id="gq">${C.QC.map(([k, name, sub]) => { const x = qc[k] || {}; return `<div class="qc"><span><b>${name}</b>${sub ? `<br><span class="muted small">${sub}</span>` : ''}</span><select data-qc="${k}" aria-label="${name}"><option value="">Pick</option><option value="pass" ${x.r === 'pass' ? 'selected' : ''}>Fine</option><option value="fail" ${x.r === 'fail' ? 'selected' : ''}>Problem</option></select><input data-qn="${k}" value="${esc(x.note)}" placeholder="What is wrong, on which shoes?" aria-label="${name}: what is wrong"></div>`; }).join('')}</div>
    <label>Remarks (optional)<input data-g="remarks" value="${esc(g.remarks)}"></label></div>` : ''}<div id="foot" class="stick"></div>`;
  totals();
}
const sizesOf = a => C.SIZE_LISTS[a.sizes] || C.SIZE_LISTS[C.SIZE_FOR[a.gender]] || [];
const sizeName = a => a.sizes || (a.type === 'Footwear' ? C.SIZE_FOR[a.gender] || '' : '');
function artHtml(a, i){
  const lk = a.lock || {}, dis = k => lk[k] ? 'disabled' : '', bag = a.type === 'Carry bags', sz = sizesOf(a), sets = C.SIZE_SETS[sizeName(a)], w = (k, l, x = '') => `<label>${l}<input data-a="${k}" value="${esc(a[k])}" ${x}></label>`, s = (k, l, L, e) => `<label>${l}<select data-a="${k}" ${dis(k)}>${opt(L, a[k], e)}</select></label>`;
  return `<div class="card" data-aid="${a.aid}"><div class="row"><h2>Article ${i + 1}</h2>${lk.article ? '<span class="tag">Already in the shop</span><button class="link" data-do="unlock">Not this article?</button>' : ''}<span style="flex:1"></span>${D.articles.length > 1 ? '<button class="link danger" data-do="delart">Remove article</button>' : ''}</div>
  <div class="grid"><label>Item type<select data-a="type" ${dis('article')}>${C.TYPES.map(t => `<option ${t === a.type ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
  ${bag ? '' : `<label>Article no. or name<input data-a="article" value="${esc(a.article)}" autocomplete="off" ${dis('article')}></label><label>Brand<input data-a="brand" list="l-brands" value="${esc(a.brand)}" ${dis('brand')}></label>${s('category', 'Category', categories)}${a.type === 'Footwear' ? `<label>Style<input data-a="style" list="l-styles" value="${esc(a.style)}"></label>${s('gender', 'For', C.GENDERS)}` : ''}<label>Size list<select data-a="sizes">${opt(Object.keys(C.SIZE_LISTS).filter(x => x !== 'Carry bag'), sizeName(a))}</select></label><label>Rack<input data-a="rack" list="l-racks" value="${esc(a.rack)}"></label>`}
  ${w('disc', 'Discount % on bill rate', 'inputmode="decimal"')}${w('gst', 'GST %', 'inputmode="decimal"')}<label>Rates on the bill are<select data-a="incl"><option value="">before GST</option><option value="1" ${a.incl ? 'selected' : ''}>includes GST</option></select></label></div><div class="res hidden" data-res></div>
  ${sz.length ? `<div class="scroll" style="margin-top:12px"><table class="g"><tr>${bag ? '' : '<th>Colour</th><th>MRP ₹</th>'}<th>Bill rate ₹</th>${bag ? '' : '<th>Sell at ₹</th>'}${sz.map(x => `<th class="c">${esc(x)}</th>`).join('')}<th class="right">Pairs</th><th class="right">Cost ₹</th><th></th></tr>
  ${a.rows.map(r => `<tr data-rid="${r.rid}">${bag ? '' : `<td><button class="cbtn" data-do="colour">${r.colours.length ? esc(r.colours.join(' / ')) : r.shade ? 'Pick colour<br><span class="muted small">' + esc(r.shade) + '</span>' : a.type === 'Footwear' ? 'Pick colour' : 'Colour (optional)'}${r.code ? `<br><span class="muted small">${esc(r.code)}</span>` : ''}</button></td><td class="n"><input data-r="mrp" value="${esc(r.mrp)}" inputmode="decimal"></td>`}<td class="n"><input data-r="rate" value="${esc(r.rate)}" inputmode="decimal"></td>${bag ? '' : `<td class="n"><input data-r="sell" value="${esc(r.sell)}" inputmode="decimal"></td>`}
    ${sz.map(x => `<td class="q"><input data-q="${esc(x)}" value="${esc(r.q[x])}" inputmode="numeric" aria-label="Size ${esc(x)}"></td>`).join('')}<td class="right"><b data-t="qty"></b></td><td class="right" data-t="cost"></td>
    <td style="white-space:nowrap">${sets ? `<select data-set style="width:112px"><option value="">Size set</option>${Object.keys(sets).map(k => `<option>${k}</option>`).join('')}</select>` : ''}${bag ? '' : '<button class="link" data-do="copy">Copy</button>'}${a.rows.length > 1 ? '<button class="link danger" data-do="del">Remove</button>' : ''}</td></tr>`).join('')}</table></div>${bag ? '' : '<button class="link" data-do="addrow">+ Add colour</button>'}` : '<p class="muted small">Pick who it is for, or the size list, to see the size boxes.</p>'}</div>`;
}
const find = el => { const a = D.articles.find(x => x.aid === el.closest('[data-aid]')?.dataset.aid), r = a && a.rows.find(x => x.rid === el.closest('[data-rid]')?.dataset.rid); return { a, r }; };
function redrawArt(a){ const el = $(`[data-aid="${a.aid}"]`), t = document.createElement('div'); t.innerHTML = artHtml(a, D.articles.indexOf(a)); el.replaceWith(t.firstElementChild); totals(); }
function totals(){
  if (view !== 'entry' || !D || !$('#tot')) return;
  const c = C.calc(D), P = todo(D), W = C.warnings(D);
  if (!fixing()){ const g = D.grn || {}, n1 = C.num(g.c1), n2 = C.num(g.c2), on = C.num(D.paperPairs), got = C.boxedPairs(D), bags = c.pairs - got, any = C.boxed(D).length, shoe = C.boxed(D).some(a => a.type === 'Footwear');
    $$('[data-grn]').forEach(x => x.classList.toggle('hidden', !any)); $('#gi').classList.toggle('hidden', g.bill !== 'issue'); $('#gq').classList.toggle('hidden', !shoe); $$('[data-qn]').forEach(x => x.classList.toggle('hidden', ((g.qc || {})[x.dataset.qn] || {}).r !== 'fail'));
    $('#gc').innerHTML = !n1 || !n2 ? '' : n1 !== n2 ? '<span class="bad">✗ The two counts are different. Count again</span>' : `<span class="ok">✓ Counts match.</span>${on && !bags && on !== n1 ? ` <span class="bad">The bill says ${on}: ${Math.abs(on - n1)} ${on > n1 ? 'short' : 'extra'}.</span>` : ''} Typed under Articles: <b>${got}</b>${got < n1 ? `, still to type: <b>${n1 - got}</b>` : got > n1 ? ` <span class="bad">(${got - n1} too many)</span>` : ' <span class="ok">✓</span>'}`; }
  c.rows.forEach(r => { const t = $(`[data-rid="${r.rid}"]`); if (!t) return; $('[data-t=qty]', t).textContent = r.qty || ''; $('[data-t=cost]', t).textContent = r.cost ? r.cost.toFixed(2) : ''; });
  const mark = (ok, on) => !on ? '' : ok ? ' <span class="ok">✓ matches</span>' : ' <span class="bad">✗ does not match</span>';
  $('#tot').innerHTML = `<span>Pairs or pieces</span><b>${c.pairs}${mark(c.pairsOk, C.num(D.paperPairs))}</b><span>Goods</span><b>${C.money(c.goods)}</b>${c.off ? `<span>Discount</span><b>− ${C.money(c.off)}</b>` : ''}<span>GST</span><b>${C.money(c.gst)}</b>${c.freight ? `<span>Freight</span><b>${C.money(c.freight)}</b>` : ''}${c.roundOff ? `<span>Round-off</span><b>${C.money(c.roundOff)}</b>` : ''}<span>Calculated total</span><b>${C.money(c.total)}${mark(c.totalOk, c.paper)}</b>`;
  const n = E.count, a = E.appr, own = can.owner(), same = c.pairsOk && c.totalOk, rc = rcvd(D, c.pairs), stale = !rc && n && n.rev !== C.goodsRev(D), rev = C.billRev(D);
  const wrong = n && n.status === 'done' ? D.articles.flatMap(x => x.rows.map(r => ({ x, r, got: (n.counted || {})[r.rid] ?? 0, q: C.qtyOf(r) }))).filter(z => z.got !== z.q) : [];
  const counted = own || rc || (n && n.status === 'done' && !stale && n.pairs === c.pairs && !wrong.length);
  const okd = a && a.status === 'yes' && a.okRev === rev, asked = a && a.status === 'asked' && a.rev === rev;
  let msg = '', btn = '';
  if (P.length) msg = `<div class="box"><b>Still to fill (${P.length})</b><ul>${P.slice(0, 4).map(p => `<li>${esc(p)}</li>`).join('')}</ul></div>`;
  else if (stale && !own){ msg = '<div class="box b">The articles, colours, sizes, MRP or quantities were changed after this went for counting. The boxes must be counted again.</div>'; btn = '<button class="main" id="resend">Send for a new count</button>'; }
  else if (n && n.status === 'waiting' && !own && !rc){ msg = '<div class="box">Waiting for another staff member to log in and count the boxes.</div>'; btn = '<button id="recall">Take back to change</button>'; }
  else if (!own && !n && !rc) { msg = `<div class="box ${D.rcv ? '' : 'g'}">${!D.rcv ? 'Ready.' : E.rcv && E.rcv.stock.by === me.staffId ? 'You recorded this stock yourself.' : 'The articles, sizes or pairs are not the same as in the delivery any more.'} Another person now counts the boxes before stock is added.</div>`; btn = '<button class="main" id="send">Send for box count</button>'; }
  else if (!counted){ msg = `<div class="box b"><b>${esc(n.countedByName)} counted ${n.pairs}; this entry has ${c.pairs}</b><ul>${wrong.map(z => `<li>${esc(z.x.article || z.x.type)} ${esc(z.r.colours.join(' / '))}: counted ${z.got}, entered ${z.q}</li>`).join('')}</ul>Check the boxes. Correct the entry, or ask for a new count.</div>`; btn = '<button id="recall">Count again</button>'; }
  else if (!same && !okd && !own){ msg = asked ? '<div class="box">Waiting for the owner’s answer.</div>' : `<div class="box b">${a && a.status === 'no' && a.rev === rev ? 'The owner said no. ' : a && a.status !== 'no' ? 'The entry was changed after it went to the owner, so ask again. ' : ''}The entry does not match the paper bill. Correct it, or send it to the owner with a reason.</div>`; btn = '<button class="main" id="askow">Ask the owner</button>'; }
  else { msg = `<div class="box g">${counted && !own ? (rc ? 'Stock recorded by ' + esc(E.rcv.stock.byName) : 'Boxes counted by ' + esc(n.countedByName)) + '. ' : ''}Ready to add to stock.</div>`; btn = '<button class="main" id="post">Save and add stock</button>'; }
  if (fixing()){ msg = P.length ? msg : ''; btn = P.length ? '' : '<button class="main" id="sf">Save correction</button>'; }
  // Leave the buttons alone when nothing changed: redrawing them on blur would swallow the click that caused it.
  const foot = msg + (W.length ? `<div class="box">${W.map(esc).join('<br>')}</div>` : '') + `<div class="row">${btn}${fixing() ? '<button id="sx">Stop correcting</button>' : '<button id="sd">Save draft</button><span style="flex:1"></span><button class="danger link" id="dd">Delete entry</button>'}</div>`;
  if ($('#foot').dataset.html === foot) return; $('#foot').dataset.html = foot; $('#foot').innerHTML = foot;
  if (fixing()){ if ($('#sf')) $('#sf').onclick = e => saveFix(e.target); $('#sx').onclick = () => go('purchase', FX.id); return; }
  $('#sd').onclick = e => busy(e.target, async () => { await saveDraft(); toast('Draft saved'); go('purchases'); });
  $('#dd').onclick = async () => { if (!await sure('Delete this entry? This can’t be undone.', 'Delete')) return; await busy(null, async () => { const b = db.batch(); ['drafts', 'counts', 'approvals'].forEach(n => b.delete(col(n).doc(D.id))); if (D.photo && !D.rcv) b.delete(col('photos').doc(D.id + '_' + D.photo)); b.set(col('log').doc(), log('draft', 'Deleted unsaved purchase: ' + (D.supplierName || 'no supplier') + ' bill ' + D.billNo)); clearTimeout(kt); kt = 0; closing = true; try { await b.commit(); D = null; go('purchases'); } finally { closing = false; } }); };
  if ($('#send')) $('#send').onclick = e => busy(e.target, sendCount);
  if ($('#resend')) $('#resend').onclick = e => busy(e.target, async () => { await col('counts').doc(D.id).delete(); await sendCount(); });
  if ($('#recall')) $('#recall').onclick = e => busy(e.target, async () => { await col('counts').doc(D.id).delete(); toast('You can change the entry now'); });
  if ($('#askow')) $('#askow').onclick = askOwner;
  if ($('#post')) $('#post').onclick = e => post(e.target);
}
/* One shoe, one code. Finds rows whose picked code differs from the code this brand, article, person and colour already has. */
async function oneCode(){
  const rows = D.articles.flatMap(a => a.type === 'Carry bags' ? [] : a.rows.map(r => ({ a, r, k: C.itemKey(a, r.colours) }))), ks = [...new Set(rows.map(z => z.k))], has = {};
  (await Promise.all(ks.map(k => col('itemkeys').doc(k).get()))).forEach((s, i) => { if (s.exists) has[ks[i]] = s.data().code; });
  let changed = false;
  for (const { a, r, k } of rows){
    if (!r.code || r.sep) continue; const to = has[k] = has[k] || r.code; if (to === r.code) continue;
    const v = await ask(`<h2>One shoe, two codes</h2><p><b>${esc([a.brand, a.article, r.colours.join(' / ')].join(' '))}</b> is already in the shop as <b>${esc(to)}</b>. This row has <b>${esc(r.code)}</b>. Two codes would split its stock.</p><div class="row"><button class="main" value="use">Use ${esc(to)}</button>${can.owner() ? '<button value="sep">Different shoes, keep both</button>' : ''}<button value="">Cancel</button></div>${can.owner() ? '' : '<p class="muted small">If they really are different shoes, ask the owner to save this entry.</p>'}`);
    if (!v) return 'stop'; if (v === 'sep') r.sep = true; else { r.code = to; changed = to; } keep();
  }
  if (changed) drawEntry(); return changed;
}
async function sendCount(){
  if ((await col('billkeys').doc(C.billKey(D.supplierId, D.billNo, D.billDate)).get()).exists) throw { message: 'This supplier’s bill number is already entered. Check the bill' };
  if (await oneCode() === 'stop') return;
  await saveDraft();
  await col('counts').doc(D.id).set({ status: 'waiting', rev: C.goodsRev(D), sentBy: me.staffId, sentByName: me.name, sentAt: FV.serverTimestamp(), supplier: D.supplierName, billNo: D.billNo,
    rows: D.articles.flatMap(a => a.rows.map(r => ({ rid: r.rid, name: a.type === 'Carry bags' ? 'Carry bags' : [a.brand, a.article].filter(Boolean).join(' '), colour: r.colours.join(' / '), mrp: C.num(r.mrp), sizes: Object.keys(r.q).filter(s => C.num(r.q[s])) }))) });
  toast('Sent. Another person can count now');
}
async function askOwner(){
  let t = ''; const v = await ask('<h2>Ask the owner</h2><label>Reason, for example “2 pairs short, supplier will send”<textarea id="rs" rows="3" required></textarea></label><div class="row" style="margin-top:12px"><button class="main" value="yes">Send</button><button value="" formnovalidate>Cancel</button></div>', d => $('#rs', d).oninput = e => t = e.target.value.trim());
  if (!v || !t) return; const c = C.calc(D);
  await busy(null, async () => { await saveDraft(); await col('approvals').doc(D.id).set({ status: 'asked', rev: C.billRev(D), reason: t, supplier: D.supplierName, billNo: D.billNo, pairs: c.pairs, paperPairs: C.num(D.paperPairs), paperTotal: c.paper, calcTotal: c.total, photo: D.photo || '', by: me.staffId, byName: me.name, at: FV.serverTimestamp() }); toast('Sent to the owner'); });
}
/* ---------- shared by a new purchase and a correction ---------- */
const flatten = d => d.articles.flatMap(a => a.rows.map(r => { const bag = a.type === 'Carry bags'; return { a, r, bag, k: bag ? '' : C.itemKey(a, r.colours), code: bag ? 'BAG' : r.code || '' }; }));
/* One code per item: a code already used for this brand, article and colour wins, then one picked in this same bill, then a new one. */
function giveCodes(flat, keys, ks, n){
  const codeOf = {}, known = new Set(); ks.forEach((x, i) => { if (x.exists){ codeOf[keys[i]] = x.data().code; known.add(keys[i]); } });
  flat.forEach(z => { if (z.code && z.k && !codeOf[z.k]) codeOf[z.k] = z.code; });
  flat.forEach(z => { if (!z.code) z.code = codeOf[z.k] = codeOf[z.k] || 'S' + (++n.item); });
  const odd = flat.find(z => z.k && z.code !== codeOf[z.k] && !z.r.sep); if (odd) throw { message: `${odd.a.article} already has code ${codeOf[odd.k]}, not ${odd.code}. Nothing was saved. Press save again` };
  return { codeOf, known };
}
/* Adds the bought pairs to the items in "now" and works out lines, costs and new prices.
   "was" is only for a correction: selling prices this purchase had before, so a price changed later elsewhere is left alone. */
function stockIn(d, c, flat, now, n, no, was){
  const other = flat.find(z => z.k && now[z.code] && C.itemKey(now[z.code], now[z.code].colours) !== z.k); if (other) throw { message: `Code ${other.code} already belongs to ${now[other.code].article} ${now[other.code].colours.join(' / ')}. Remove that row and pick the article again` };
  const costs = {}, names = {}, prices = [], month = d.recDate.slice(0, 7);
  const lines = flat.map(({ a, r, bag, code }) => {
    const row = c.rows.find(x => x.rid === r.rid), w = now[code] || {}, a0 = was && was.arts[a.aid] || {}, ch = k => was && a[k] && a[k] !== a0[k] ? a[k] : '';
    // An item already in the shop keeps its own name, brand and colours, whatever was typed here.
    const it = { type: w.type || a.type, article: w.article || (bag ? 'Carry bag' : a.article.trim()), brand: w.brand || (bag ? '' : a.brand), category: ch('category') || w.category || a.category || (bag ? 'Carry bags' : ''), style: ch('style') || w.style || a.style || '', gender: w.gender || a.gender || '', colours: w.colours && w.colours.length ? w.colours : r.colours, sizeList: w.sizeList || sizeName(a), rack: a.rack || w.rack || '', img: w.img || a.img || '' };
    const add = C.addToBatches(w.batches || {}, bag ? { ...r, mrp: 0, sell: 0 } : r, () => String(++n.barcode), { mo: month, p: no });
      if (was) add.moves.forEach(m => { if (m.old != null && was.sell[m.id] === C.num(r.sell)){ add.batches[m.id].r = m.old; m.old = C.num(r.sell); } });
    now[code] = { ...w, ...it, design: w.design || a.aid, old: !!(w.old || (r.code && !/^S/.test(r.code))), batches: add.batches, lastPurchase: d.id, updatedAt: FV.serverTimestamp() };
    const k = costs[code] = costs[code] || {}; add.moves.forEach(m => { k[m.id] = k[m.id] || { v: 0, q: 0 }; k[m.id].v += row.real * m.qty; k[m.id].q += m.qty; });
    const name = names[code] = [it.brand, it.article, it.colours.join('/')].filter(Boolean).join(' ');
    if (!bag && add.moves.some(m => m.old !== C.num(r.sell))) prices.push({ code, name, mrp: C.num(r.mrp), sell: C.num(r.sell), cost: row.real, old: (add.moves.find(m => m.old != null) || {}).old ?? null });
    return { ol: r.ol || '', code, name, type: it.type, brand: it.brand, article: it.article, colours: it.colours, qty: row.qty, mrp: bag ? 0 : C.num(r.mrp), sell: bag ? 0 : C.num(r.sell), moves: add.moves.map(({ id, size, qty }) => ({ id, size, qty })) };
  });
  return { lines, costs, names, prices };
}
function billFields(d, c){
  const amount = d.pay.status === 'Paid' ? c.paper : d.pay.status === 'Part paid' ? C.num(d.pay.amount) : 0;
  return { supplierId: d.supplierId, supplierName: d.supplierName, billNo: d.billNo.trim(), billNoKey: C.key(d.billNo), billKey: C.billKey(d.supplierId, d.billNo, d.billDate), billDate: d.billDate, recDate: d.recDate, pairs: c.pairs, paperPairs: C.num(d.paperPairs), calcTotal: c.total, paperTotal: c.paper, goodsRev: C.goodsRev(d), billRev: C.billRev(d), photo: d.photo || '',
    order: d.order || '', orderNo: d.orderNo || '', pay: { status: d.pay.status, amount, mode: amount ? d.pay.mode : '', ref: amount ? String(d.pay.ref || '').trim() : '' } };
}
/* Purchase prices, and the whole entry as typed so the owner can open it again to correct it. Purchase staff can't read this. */
function costFields(d, c, flat){
  const entry = JSON.parse(JSON.stringify(d)); entry.articles.forEach(a => { a.lock = { article: true, brand: true, gender: true }; a.rows.forEach(r => { const z = flat.find(x => x.r.rid === r.rid); if (!z.bag){ r.code = z.code; r.fix = true; } }); });
  return { entry, goods: c.goods, off: c.off, gst: c.gst, freight: c.freight, roundOff: c.roundOff, rows: flat.map(z => { const w = c.rows.find(x => x.rid === z.r.rid); return { rate: C.num(z.r.rate), disc: C.num(z.a.disc), gst: C.num(z.a.gst), incl: !!z.a.incl, cost: C.r2(w.cost), real: w.real }; }) };
}
async function post(btn){
  const d = JSON.parse(JSON.stringify(D)), c = C.calc(d), own = can.owner(), same = c.pairsOk && c.totalOk, P = todo(d); if (P.length) return toast(P[0], true);
  let fix = 'stop'; await busy(btn, async () => fix = await oneCode()); if (fix === 'stop') return;
  if (fix) return toast('Item code changed to ' + fix + '. Check the entry and save again');
  d.articles.forEach((a, i) => a.rows.forEach((r, j) => r.sep = D.articles[i].rows[j].sep || false));
  const goodsRev = C.goodsRev(d), billRev = C.billRev(d), byRcv = rcvd(d, c.pairs), hasCount = byRcv || E.count && E.count.status === 'done' && E.count.rev === goodsRev && E.count.pairs === c.pairs;
  let reason = E.appr && E.appr.okRev === billRev && !same ? E.appr.reason : '';
  if (own && !same){ let t = ''; const v = await ask(`<h2>Does not match the paper bill</h2><p>Pairs: ${c.pairs} entered, ${esc(d.paperPairs)} on bill. Total: ${C.money(c.total)} calculated, ${C.money(c.paper)} on bill.</p><label>Reason<textarea id="rs" rows="2" required></textarea></label><div class="row" style="margin-top:12px"><button class="main" value="yes">Save anyway</button><button value="" formnovalidate>Cancel</button></div>`, x => $('#rs', x).oninput = e => t = e.target.value.trim()); if (!v || !t) return; reason = t; }
  if (!await sure(`Add <b>${c.pairs}</b> pairs or pieces from <b>${esc(d.supplierName)}</b>, bill <b>${esc(d.billNo)}</b>, total <b>${C.money(c.paper)}</b> to stock?${own && !hasCount ? '<br><b class="bad">Nobody has counted these boxes. This will be written in the day’s list.</b>' : ''}<br><span class="muted">Only the owner can correct it afterwards.</span>`, 'Add to stock')) return;
  await busy(btn, async () => { closing = true; try {
    // The same number in the year before or after is allowed, but only knowingly.
    const near = await Promise.all([-1, 1].map(n => col('billkeys').doc(C.billKey(d.supplierId, d.billNo, d.billDate, n)).get())), repeat = near.some(x => x.exists);
    if (repeat && !await sure('This supplier already has a bill with this number in another financial year. Is this really a different bill? The owner will see it in the day’s list.', 'Yes, different bill')) return;
    clearTimeout(kt); kt = 0; if (base.id !== d.id) opened(d.id, {});
    if (own && !same) await col('approvals').doc(d.id).set({ status: 'yes', rev: billRev, okRev: billRev, reason, supplier: d.supplierName, billNo: d.billNo, pairs: c.pairs, paperPairs: C.num(d.paperPairs), paperTotal: c.paper, calcTotal: c.total, photo: d.photo || '', by: me.staffId, byName: me.name, at: FV.serverTimestamp() });
    let now;
    const saved = await allOrNothing(async tx => {
      const pref = col('purchases').doc(d.id), bkey = C.billKey(d.supplierId, d.billNo, d.billDate), bk = col('billkeys').doc(bkey), cr = col('counters').doc('main');
      const flat = flatten(d);
      const keys = [...new Set(flat.map(z => z.k).filter(Boolean))];
      const rr = d.rcv ? await tx.get(col('receipts').doc(d.id)) : null; if (rr && (!rr.exists || rr.data().status !== 'done')) throw { message: 'This delivery was opened again. Finish it under Receive goods first' };
      const [ps, dr, bs, cs, cnt, apr, ...ks] = await Promise.all([tx.get(pref), tx.get(col('drafts').doc(d.id)), tx.get(bk), tx.get(cr), tx.get(col('counts').doc(d.id)), tx.get(col('approvals').doc(d.id)), ...keys.map(k => tx.get(col('itemkeys').doc(k)))]);
      if (ps.exists) throw { message: 'This purchase is already saved' };
      const x = dr.exists && dr.data(); if (x ? x.tab !== TAB && !(x.v === base.v && x.tab === base.tab) : base.v) throw { message: 'This entry was changed or deleted on another screen. Open it again from Purchases' };
      if (bs.exists) throw { message: 'This supplier’s bill number is already entered. Check the bill' };
      const dm = d.pay.mode === 'Cash' && d.pay.status !== 'Unpaid' ? await tx.get(col('drawer').doc('main')) : null, day0 = dm && dm.exists ? dm.data().openDay : '';
      if (dm && dm.exists && !day0) throw { message: 'The day is not open, so cash can’t leave the drawer. Open the day first, or pick “Cash from owner”' };
      const n = cs.exists ? cs.data() : { purchase: 1000, item: 1000, barcode: 10000000 }; n.purchase++;
      const { codeOf, known } = giveCodes(flat, keys, ks, n);
      const codes = [...new Set(flat.map(z => z.code))], is = await Promise.all(codes.map(x => tx.get(col('items').doc(x))));
      now = {}; is.forEach((x, i) => now[codes[i]] = x.exists ? x.data() : null);
      const { lines, costs, names, prices } = stockIn(d, c, flat, now, n, 'P-' + n.purchase);
      const rec = { no: 'P-' + n.purchase, ...billFields(d, c), grn: C.grnKeep(d), codes, lines, reason, rev: 0, countedByName: byRcv ? E.rcv.stock.byName : hasCount ? E.count.countedByName : '', ...(d.rcv ? { rcv: true } : {}), by: me.staffId, byName: me.name, at: FV.serverTimestamp() }, amount = rec.pay.amount;
      tx.set(pref, rec); tx.set(bk, { purchase: d.id }); tx.set(cr, n);
      tx.set(col('purchase_costs').doc(d.id), costFields(d, c, flat));
      const avg = [];
      codes.forEach(code => { const k = {}, L = Object.values(costs[code]), one = C.r2(L.reduce((x, v) => x + v.v, 0) / L.reduce((x, v) => x + v.q, 0)); avg.push({ code, name: names[code], cost: one });
        Object.entries(costs[code]).forEach(([id, v]) => k[id] = { v: FV.increment(C.r2(v.v)), q: FV.increment(v.q) });
        tx.set(col('items').doc(code), now[code]); tx.set(col('costs').doc(code), { ...k, h: FV.arrayUnion({ p: rec.no, c: one, t: Date.now() }), lastPurchase: d.id }, { merge: true }); });
      keys.filter(k => !known.has(k)).forEach(k => tx.set(col('itemkeys').doc(k), { code: codeOf[k], purchase: d.id }));
      if (rr) tx.update(rr.ref, { status: 'saved', no: rec.no, v: rr.data().v + 1, tab: TAB, by: me.staffId, byName: me.name, at: FV.serverTimestamp() });
      tx.delete(col('drafts').doc(d.id));
      // A count or question nobody answered is no longer needed; it must not stay on anyone's list.
      if (cnt.exists && cnt.data().status === 'waiting') tx.delete(cnt.ref);
      if (apr.exists && apr.data().status === 'asked') tx.delete(apr.ref);
      const notes = [own && !hasCount ? 'saved by the owner without a box count' : '', reason ? 'did not match the paper bill: ' + reason : '', ...C.grnIssues(C.grnKeep(d)), repeat ? 'same bill number exists in another year' : '', ...flat.filter(z => z.r.sep).map(z => `${z.code} kept separate from ${codeOf[z.k]}`)].filter(Boolean);
      tx.set(col('log').doc('p_' + d.id), log('purchase', `${rec.no}: ${rec.supplierName}, bill ${rec.billNo}, ${rec.pairs} pairs, ${C.money(rec.paperTotal)}${notes.length ? ' (' + notes.join('; ') + ')' : ''}`, { ref: d.id, no: rec.no, costs: avg }));
      if (prices.length) tx.set(col('log').doc(), log('price', `${prices.length} new or changed selling price${prices.length > 1 ? 's' : ''} in ${rec.no}`, { prices }));
      if (day0) tx.set(col('cash').doc('pb_' + d.id), { type: 'supplier', dir: 'out', amount, mode: 'Cash', ref: '', note: rec.no, purchase: d.id, supplierId: d.supplierId, supplierName: d.supplierName, status: 'paid', cd: day0, day: today(), by: me.staffId, byName: me.name, at: FV.serverTimestamp() }); // it came out of the shop's drawer
      if (amount) tx.set(col('log').doc(), log('payment', `Paid ${rec.supplierName} ${C.money(amount)} by ${rec.pay.mode}${rec.pay.ref ? ', ref ' + rec.pay.ref : ''} (${rec.no})`));
      return rec;
    });
    if (items) Object.entries(now).forEach(([code, x]) => items[code] = { ...x, code }); index = null;
    D = null; toast(saved.no + ' saved. Stock added'); if (saved.order) await orderCheck(saved.order).catch(e => console.warn('order', e.message)); go('stickers', saved);
    } finally { closing = false; }
  });
}
/* ---------- owner corrects or cancels a saved purchase ---------- */
let FX = null; // the correction being typed: { id, no, rev, was, dirty }. Kept only on this screen until it is saved.
const fixing = () => !!(FX && D && FX.id === D.id);
async function askReason(title, html, yes){
  let t = ''; const v = await ask(`<h2>${title}</h2>${html}<label>Reason<textarea id="rs" rows="2" required></textarea></label><div class="row" style="margin-top:12px"><button class="main" value="yes">${yes}</button><button value="" formnovalidate>Go back</button></div>`, x => $('#rs', x).oninput = e => t = e.target.value.trim());
  if (v && !t) toast('Type the reason. Nothing was saved', true); return v ? t : '';
}
async function saveFix(btn){
  const P = C.problems(D, today()); if (P.length) return toast(P[0], true);
  let code = 'stop'; await busy(btn, async () => code = await oneCode()); if (code === 'stop') return;
  if (code) return toast('Item code changed to ' + code + '. Check the entry and save again');
  const d = JSON.parse(JSON.stringify(D)), c = C.calc(d), L = C.changes(FX.was, d); if (!L.length) return toast('Nothing was changed');
  const reason = await askReason('Correct ' + esc(FX.no), `<ul>${L.map(x => `<li>${esc(x)}</li>`).join('')}</ul>${c.pairsOk && c.totalOk ? '' : `<div class="box b">Still does not match the paper bill. Pairs: ${c.pairs} entered, ${esc(d.paperPairs)} on bill. Total: ${C.money(c.total)} calculated, ${C.money(c.paper)} on bill.</div>`}`, 'Save correction'); if (!reason) return;
  const was0 = FX.was; await busy(btn, async () => { const { rec, redo } = await applyFix(FX.id, FX.rev, d, reason, L); D = null; FX = null; const cashOf = x => x.pay.mode === 'Cash' ? (x.pay.status === 'Paid' ? C.num(x.paperTotal) : x.pay.status === 'Part paid' ? C.num(x.pay.amount) : 0) : 0, moved = C.r2(cashOf(d) - cashOf(was0)); toast(rec.no + ' corrected' + (moved && drawer ? `. The cash paid changed by ${C.money(Math.abs(moved))}: enter it in Cash as Owner’s correction` : ''), !!moved && !!drawer); if (redo.length) go('stickers', { ...rec, lines: redo, redo: true }); else go('purchase', rec.id); });
}
async function cancelPurchase(id, p, btn){
  const reason = await askReason('Cancel ' + esc(p.no) + '?', `<p>All <b>${p.pairs}</b> pairs or pieces go out of stock and the bill number can be entered again. The purchase stays in the list, marked Cancelled. This can’t be undone.</p>${p.pay.amount ? `<div class="box">Paid amount on it: ${C.money(p.pay.amount)}. It stays in the supplier’s account as paid.</div>` : ''}`, 'Cancel this purchase'); if (!reason) return;
  await busy(btn, async () => { await applyFix(id, p.rev || 0, null, reason, [`Cancelled: ${p.pairs} pairs, ${C.money(p.paperTotal)}`]); toast(p.no + ' cancelled. Stock taken out'); go('purchase', id); });
}
/* Takes the old stock and cost out and puts the corrected ones in, all in one save. d = null cancels the purchase. */
async function applyFix(id, rev, d, reason, changes){
  const c = d && C.calc(d); let now;
  if (d) for (const n of [-1, 1]) if (C.billKey(d.supplierId, d.billNo, d.billDate) !== C.billKey(FX.was.supplierId, FX.was.billNo, FX.was.billDate)){
    const near = await col('billkeys').doc(C.billKey(d.supplierId, d.billNo, d.billDate, n)).get(); if (near.exists && near.data().purchase !== id && !await sure('This supplier already has a bill with this number in another financial year. Is this really a different bill?', 'Yes, different bill')) throw { message: 'Nothing was saved' }; }
  const out = await allOrNothing(async tx => {
    const pref = col('purchases').doc(id), cref = col('purchase_costs').doc(id), cr = col('counters').doc('main'), flat = d ? flatten(d) : [], keys = [...new Set(flat.map(z => z.k).filter(Boolean))], bill = d ? billFields(d, c) : {};
    const [ps, pc, cs, ...ks] = await Promise.all([tx.get(pref), tx.get(cref), tx.get(cr), ...keys.map(k => tx.get(col('itemkeys').doc(k)))]), was = ps.data(), wc = pc.data();
    if (was.cancelled || (was.rev || 0) !== rev) throw { message: 'This purchase was corrected or cancelled on another screen. Open it again' };
    if (d && bill.billKey !== was.billKey && (await tx.get(col('billkeys').doc(bill.billKey))).exists) throw { message: 'This supplier’s bill number is already entered. Check the bill' };
    const n = cs.data(), { codeOf, known } = giveCodes(flat, keys, ks, n), codes = [...new Set(flat.map(z => z.code))], all = [...new Set([...was.codes, ...codes])];
    const [is, xs] = await Promise.all(['items', 'costs'].map(t => Promise.all(all.map(x => tx.get(col(t).doc(x))))));
    now = {}; is.forEach((x, i) => now[all[i]] = x.exists ? JSON.parse(JSON.stringify(x.data())) : null);
    // Old stock and cost out.
    const oldQ = {}, sell = {}, money = {}, add = (code, id, v, q) => { const k = (money[code] = money[code] || {}), m = k[id] = k[id] || { v: 0, q: 0 }; m.v += v; m.q += q; }, outBy = {};
    was.lines.forEach((l, i) => l.moves.forEach(m => { now[l.code].batches[m.id].q -= m.qty; oldQ[m.id] = (oldQ[m.id] || 0) + m.qty; sell[m.id] = l.sell; const o = (outBy[l.code] = outBy[l.code] || {}); o[m.id] = (o[m.id] || 0) + wc.rows[i].real * m.qty; add(l.code, m.id, 0, -m.qty); }));
    Object.entries(outBy).forEach(([code, o]) => Object.entries(o).forEach(([id, v]) => add(code, id, -C.r2(v), 0)));
    // Corrected stock and cost in.
    const arts = {}; if (d) FX.was.articles.forEach(a => arts[a.aid] = a);
    const { lines, costs, names, prices } = d ? stockIn(d, c, flat, now, n, was.no, { sell, arts }) : { lines: was.lines, costs: {}, names: {}, prices: [] };
    Object.entries(costs).forEach(([code, o]) => Object.entries(o).forEach(([id, v]) => add(code, id, C.r2(v.v), v.q)));
    all.forEach(code => Object.entries(now[code].batches).forEach(([id, b]) => { if (b.q < 0 && money[code][id]) throw { message: `${now[code].brand || ''} ${now[code].article}, size ${b.s}: ${-b.q} of these pairs are already sold or gone, so they can’t be taken out. Nothing was saved` }; }));
    const fix = { n: rev + 1, reason, by: me.staffId, byName: me.name, at: firebase.firestore.Timestamp.now() }, avg = [];
    const rec = d ? { ...was, ...bill, lines, codes, reason: c.pairsOk && c.totalOk ? '' : reason, rev: rev + 1, fix } : { ...was, cancelled: true, rev: rev + 1, fix };
    tx.set(pref, rec); if (d) tx.set(cref, costFields(d, c, flat));
    // The version before this one is kept for good.
    tx.set(col('fixes').doc(id + '_' + (rev + 1)), { purchase: id, no: was.no, n: rev + 1, reason, changes, before: was, costsBefore: wc, by: me.staffId, byName: me.name, at: FV.serverTimestamp() });
    if (!d || bill.billKey !== was.billKey) tx.delete(col('billkeys').doc(was.billKey)); if (d && bill.billKey !== was.billKey) tx.set(col('billkeys').doc(bill.billKey), { purchase: id });
    if (d) tx.set(cr, n);
    all.forEach((code, i) => {
      const x = xs[i].exists ? xs[i].data() : {}, h = (x.h || []).filter(e => e.p !== was.no), before = (x.h || []).find(e => e.p === was.no), k = {};
      if (costs[code]){ const L = Object.values(costs[code]), one = C.r2(L.reduce((a, v) => a + v.v, 0) / L.reduce((a, v) => a + v.q, 0)); h.push({ p: was.no, c: one, t: before ? before.t : was.at.toMillis() }); avg.push({ code, name: names[code], cost: one }); }
      Object.entries(money[code] || {}).forEach(([id, m]) => { const o = x[id] || { v: 0, q: 0 }; k[id] = { v: C.r2(o.v + m.v), q: o.q + m.q }; });
      tx.set(col('costs').doc(code), { ...k, h: h.sort((a, b) => a.t - b.t), lastPurchase: id }, { merge: true }); tx.set(col('items').doc(code), { ...now[code], updatedAt: FV.serverTimestamp() });
    });
    keys.filter(k => !known.has(k)).forEach(k => tx.set(col('itemkeys').doc(k), { code: codeOf[k], purchase: id }));
    tx.set(col('log').doc('p_' + id + '_' + (rev + 1)), log('fix', `${d ? 'Corrected' : 'Cancelled'} ${was.no}, ${was.supplierName}, bill ${was.billNo}: ${reason}`, { ref: id, no: was.no, changes, costs: avg }));
    if (prices.length) tx.set(col('log').doc(), log('price', `${prices.length} selling price${prices.length > 1 ? 's' : ''} changed by correcting ${was.no}`, { prices }));
    // Stickers to print again: more pairs than before, a new MRP, or a new selling price.
    const redo = lines.map(l => ({ ...l, moves: l.moves.map(m => ({ ...m, qty: l.sell !== sell[m.id] ? m.qty : Math.max(0, m.qty - (oldQ[m.id] || 0)) })).filter(m => m.qty) })).filter(l => l.type !== 'Carry bags' && l.moves.length);
    return { rec: { ...rec, id }, redo: d ? redo : [] };
  });
  if (items) Object.entries(now).forEach(([code, x]) => items[code] = { ...x, code }); index = null; return out;
}
/* typing, picking and keyboard in the entry screen */
app.addEventListener('input', e => {
  if (view !== 'entry' || !D) return; const el = e.target, s = el.dataset, { a, r } = find(el);
  if (s.d) D[s.d] = el.value; else if (s.g) (D.grn = D.grn || {})[s.g] = el.value; else if (s.qc || s.qn){ const q = (D.grn = D.grn || {}).qc = D.grn.qc || {}, k = s.qc || s.qn; q[k] = { r: '', note: '', ...q[k], [s.qc ? 'r' : 'note']: el.value }; } else if (s.p) D.pay[s.p] = el.value; else if (s.q !== undefined && r) { if (el.value.trim()) r.q[s.q] = el.value.trim(); else delete r.q[s.q]; } else if (s.r && r) r[s.r] = el.value; else if (s.a && a) a[s.a] = s.a === 'incl' ? !!el.value : el.value; else return;
  if (s.a === 'article') searchArt(el, a); keep(); if (el.tagName !== 'SELECT') totals();
});
app.addEventListener('change', async e => {
  if (view !== 'entry' || !D) return; const el = e.target, s = el.dataset, { a, r } = find(el);
  if (el.id === 'ph' && el.files[0]) return busy(null, async () => { const img = await shrink(el.files[0]), was = D.photo, id = D.id, now = rid(); await col('photos').doc(id + '_' + now).set({ img }); if (!D || D.id !== id) return; // a new photo is a new document, so an approval always belongs to the photo the owner saw
    D.photo = now; $('#phs').textContent = 'Photo added'; totals(); if (fixing()) return keep(); await saveDraft(); if (was) await col('photos').doc(id + '_' + was).delete(); });
  if (s.d === 'supplierId'){ D.supplierName = (suppliers.find(x => x.id === el.value) || {}).name || ''; }
  if (s.p === 'status'){ keep(); return drawEntry(); }
  if (s.set !== undefined && r && el.value){ r.q = { ...C.SIZE_SETS[sizeName(a)][el.value] }; keep(); return redrawArt(a); }
  if (a && ['brand', 'style', 'rack'].includes(s.a)){ const v = await fromList(s.a === 'brand' ? 'brands' : s.a === 'style' ? 'styles' : 'racks', el.value); a[s.a] = v; el.value = v; }
  if (a && s.a === 'type'){ const n = blankArt(); Object.assign(a, { ...n, aid: a.aid, type: el.value, article: el.value === 'Carry bags' ? 'Carry bag' : '', sizes: el.value === 'Carry bags' ? 'Carry bag' : el.value === 'Accessories' ? 'One size' : '' }); keep(); return redrawArt(a); }
  if (a && ['gender', 'sizes'].includes(s.a)){ if (s.a === 'gender') a.sizes = ''; const ok = sizesOf(a); a.rows.forEach(x => Object.keys(x.q).forEach(k => ok.includes(k) || delete x.q[k])); keep(); return redrawArt(a); }
  keep(); totals();
});
/* A value from a kept list; a new one is added only after a yes, and misspellings are caught. */
async function fromList(name, text){
  const v = C.tidy(text); if (!v) return ''; const m = C.match(v, lists[name]); if (m.exact) return m.exact; const buy = can.buy();
  if (m.near){ const x = await ask(`<p>Did you mean <b>${esc(m.near)}</b>?</p><div class="row"><button class="main" value="near">Yes, ${esc(m.near)}</button><button value="new">No, add “${esc(v)}”</button><button value="">Cancel</button></div>`); if (x === 'near') return m.near; if (!x) return ''; }
  else if (!await sure(`“${esc(v)}” is not in the list. Add it?`, 'Add')) return '';
  if (!buy) return v; // purchase staff add it to the list with the rates
  return await busy(null, async () => { const ref = col('lists').doc(name);
    lists[name] = await allOrNothing(async tx => { const s = await tx.get(ref), L = s.exists ? s.data().items : C.LISTS[name]; const out = L.includes(v) ? L : [...L, v]; tx.set(ref, { items: out }); tx.set(col('log').doc(), log('list', 'Added to ' + name + ': ' + v)); return out; }); return v; }) || '';
}
/* Articles matching the typed words: the shop's own first, then the old catalog. */
function findArts(text){
  const words = text.toLowerCase().split(/\s+/).map(C.key).filter(Boolean); if (words.join('').length < 2) return [];
  if (!index || index.items !== items || index.catalog !== catalog) index = { items, catalog, mine: C.searchIndex(Object.values(items || {}).filter(i => i.code !== 'BAG'), i => [i.brand, i.article, ...(i.colours || []), i.code].join('')), old: C.searchIndex((catalog || []).filter(p => !(items || {})[p.id]), p => [p.displayName, p.rawName, p.brand, p.color, p.id].join('')) };
  const own = C.search(index.mine, words, 12); return [...own, ...C.search(index.old, words, 12 - own.length).map(fromCatalog)].slice(0, 12);
}
const hitsHtml = L => L.map((i, n) => `<button data-hit="${n}">${i.img ? `<img class="th" src="${esc(i.img)}" loading="lazy" alt="">` : '<span class="th"></span>'}<span><b>${esc([i.brand, i.article].filter(Boolean).join(' '))}</b><br><span class="muted small">${esc(i.code)} · ${esc((i.colours || []).join(' / ') || 'colour not set')}</span></span></button>`).join('');
let index = null; // ready-made search text; made again after new items or a new catalog
function searchArt(el, a, done = () => { keep(); redrawArt(a); }){
  const box = $('[data-res]', el.closest('[data-aid]')), L = findArts(el.value); box.classList.toggle('hidden', !L.length); if (!L.length) return;
  box.innerHTML = '<div class="muted small" style="padding:6px 12px">Already in the shop? Pick it. If not, keep typing the new name.</div>' + hitsHtml(L);
  $$('[data-hit]', box).forEach(b => b.onclick = () => { const i = L[b.dataset.hit]; Object.assign(a, { type: i.type || (['Socks', 'Belts', 'Wallets', 'Kiwi', 'Lace'].includes(i.category) ? 'Accessories' : 'Footwear'), article: i.article, brand: i.brand || '', category: i.category || '', style: i.style || '', gender: i.gender || '', sizes: i.sizeList || '', rack: i.rack || '', img: i.img || '', lock: { article: true, brand: !!i.brand, gender: !!i.gender } });
    if (a.type === 'Accessories' && !a.sizes) a.sizes = 'One size'; const bs = Object.values(i.batches || {}), l = bs[bs.length - 1]; let w = a.rows.find(x => !C.qtyOf(x) && !x.code); if (!w){ w = blankRow(); a.rows.push(w); }
    Object.assign(w, { code: i.code, fix: (i.colours || []).length > 0, colours: i.colours || [], mrp: l ? String(l.m) : w.mrp, sell: l ? String(l.r) : w.sell }); done(); });
}
app.addEventListener('click', async e => {
  if (view !== 'entry' || !D) return; const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'as'){ const d = D, s = await supplierForm(); if (s && D === d && view === 'entry'){ D.supplierId = s.id; D.supplierName = s.name; keep(); drawEntry(); } return; }
  if (b.id === 'aa'){ const prev = D.articles[D.articles.length - 1], n = blankArt(); Object.assign(n, { gst: prev.gst, incl: prev.incl, disc: prev.disc }); D.articles.push(n); keep(); drawEntry(); $(`[data-aid="${n.aid}"] [data-a=article]`)?.focus(); return; }
  const act = b.dataset.do; if (!act) return; const { a, r } = find(b);
  if (act === 'delart'){ if (await sure('Remove this article?', 'Remove')){ D.articles = D.articles.filter(x => x !== a); keep(); drawEntry(); } return; }
  if (act === 'addrow') a.rows.push(blankRow());
  if (act === 'copy') a.rows.splice(a.rows.indexOf(r) + 1, 0, { ...r, rid: rid(), ol: '', shade: '', code: '', fix: false, colours: [], q: { ...r.q } });
  if (act === 'del') a.rows = a.rows.filter(x => x !== r);
  if (act === 'colour'){ const v = await pickColours(r.colours); if (!v) return; if (C.colourKey(v) !== C.colourKey(r.colours) && r.fix){ r.code = ''; r.fix = false; } r.colours = v; }
  if (act === 'unlock'){ if (!await sure('Use this as a different, new article? Its old item code will not be used.', 'Yes, new article')) return; a.lock = {}; a.img = ''; a.rows.forEach(x => { x.code = ''; x.fix = false; }); }
  keep(); redrawArt(a);
  if (act === 'colour') $(`[data-rid="${r.rid}"] [data-r=mrp]`)?.focus();
});
async function pickColours(now){
  let sel = [...now], add = '';
  const v = await ask(`<h2>Colours, main colour first (up to 4)</h2><input id="cq" placeholder="Type to find, Enter to pick" autocomplete="off"><p id="cs"></p><div class="chips" id="cc"></div><div class="row"><button class="main" value="ok" id="cok">Done</button><button value="">Cancel</button><button value="add" id="cadd" class="hidden"></button></div>`, d => {
    const draw = () => { const q = C.key($('#cq', d).value), L = lists.colours.filter(x => C.key(x).includes(q)); $('#cs', d).innerHTML = sel.length ? '<b>' + esc(sel.join(' / ')) + '</b>' : '<span class="muted">None picked</span>';
      $('#cc', d).innerHTML = L.map(x => `<button type="button" class="chip ${sel.includes(x) ? 'on' : ''}">${esc(x)}</button>`).join(''); add = C.tidy($('#cq', d).value); const na = $('#cadd', d); na.classList.toggle('hidden', !add || !!C.match(add, lists.colours).exact); na.textContent = 'Add “' + add + '” to the list';
      $$('.chip', d).forEach(b => b.onclick = () => { const x = b.textContent; sel = sel.includes(x) ? sel.filter(y => y !== x) : sel.length < 4 ? [...sel, x] : sel; $('#cq', d).value = ''; $('#cq', d).focus(); draw(); }); };
    $('#cq', d).oninput = draw; $('#cq', d).onkeydown = e => { if (e.key !== 'Enter') return; e.preventDefault(); const q = $('#cq', d).value; if (!q) return $('#cok', d).click(); const m = C.match(q, lists.colours), x = m.exact || lists.colours.find(y => C.key(y).startsWith(C.key(q))) || m.near; if (x){ if (!sel.includes(x) && sel.length < 4) sel.push(x); $('#cq', d).value = ''; draw(); } };
    draw(); $('#cq', d).focus(); });
  if (v === 'add'){ const x = await fromList('colours', add); if (x && !sel.includes(x) && sel.length < 4) sel.push(x); return pickColours(sel); }
  return v === 'ok' ? sel : null;
}
app.addEventListener('keydown', e => {
  if (!(view === 'entry' && D) && view !== 'rcv') return; const el = e.target;
  if (e.key === 'Enter' && ['INPUT', 'SELECT'].includes(el.tagName)){ e.preventDefault(); const L = $$('input:not([type=file]),select,.cbtn', app).filter(x => x.offsetParent && !x.disabled && x.dataset.set === undefined); const n = L[L.indexOf(el) + 1]; if (n){ n.focus(); if (n.select) n.select(); } }
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key) && el.closest('table.g') && el.tagName === 'INPUT'){
    const td = el.closest('td'), tr = td.parentElement; let t;
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown'){ const o = e.key === 'ArrowUp' ? tr.previousElementSibling : tr.nextElementSibling; t = o && o.children[td.cellIndex]; } else { if (el.value && el.selectionStart !== (e.key === 'ArrowLeft' ? 0 : el.value.length)) return; t = e.key === 'ArrowLeft' ? td.previousElementSibling : td.nextElementSibling; }
    const i = t && $('input', t); if (i){ e.preventDefault(); i.focus(); i.select(); }
  }
});
function shrink(file, max = 800000){ return new Promise((ok, no) => { const i = new Image(); i.onload = () => { let s = Math.min(1, 1600 / Math.max(i.width, i.height)), q = .7, out; do { const c = document.createElement('canvas'); c.width = i.width * s; c.height = i.height * s; c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); out = c.toDataURL('image/jpeg', q); s *= .8; q = .6; } while (out.length > max); URL.revokeObjectURL(i.src); ok(out); }; i.onerror = () => no({ message: 'Could not read that photo' }); i.src = URL.createObjectURL(file); }); }

/* ---------- box count by a second person ---------- */
VIEWS.counting = () => {
  const L = myCounts(), own = counts.length - L.length;
  app.innerHTML = `<h1>Count boxes</h1><p class="muted">Count the pairs that came, colour by colour, and type what you find.</p>${own ? `<div class="box">${own} purchase you entered yourself is waiting. Someone else must count it.</div>` : ''}${L.length ? L.map(c => `<div class="card row"><div><b>${esc(c.supplier)}</b><br><span class="muted">Bill ${esc(c.billNo)}, sent by ${esc(c.sentByName)} ${when(c.sentAt)}</span></div><span style="flex:1"></span><button class="main" data-go="count" data-arg="${c.id}">Start counting</button></div>`).join('') : '<div class="card muted">Nothing to count now.</div>'}`;
};
VIEWS.count = id => {
  const c = counts.find(x => x.id === id); if (!c) return go('counting');
  app.innerHTML = `<h1>${esc(c.supplier)} · bill ${esc(c.billNo)}</h1><form id="cf" class="card"><table><tr><th>Article</th><th>Colour</th><th>MRP</th><th>Pairs counted</th></tr>${c.rows.map(r => `<tr><td>${esc(r.name)}<br><span class="muted small">Sizes ${esc(r.sizes.join(', '))}</span></td><td>${esc(r.colour)}</td><td>${r.mrp ? C.money(r.mrp) : '–'}</td><td><input data-c="${r.rid}" inputmode="numeric" pattern="\\d+" title="Whole number" required style="width:100px"></td></tr>`).join('')}</table><div class="row" style="margin-top:14px"><button class="main">Save my count</button><button type="button" data-go="counting">Back</button></div></form>`;
  $('[data-c]').focus();
  $('#cf').onsubmit = e => { e.preventDefault(); const counted = {}; $$('[data-c]').forEach(i => counted[i.dataset.c] = parseInt(i.value, 10)); const pairs = Object.values(counted).reduce((a, b) => a + b, 0);
    busy($('button.main', e.target), async () => { const b = db.batch(); b.update(col('counts').doc(id), { status: 'done', counted, pairs, countedBy: me.staffId, countedByName: me.name, countedAt: FV.serverTimestamp() }); b.set(col('log').doc(), log('count', `Counted ${pairs} pairs: ${c.supplier}, bill ${c.billNo}`)); await b.commit(); toast('Count saved. Thank you'); go('home'); }); };
};

/* ---------- owner: approvals and today's list ---------- */
VIEWS.approvals = async () => {
  const L = await Promise.all(approvals.map(async a => { const x = await col('drafts').doc(a.id).get(), d = x.exists ? x.data().d : null; return { a, d, ok: d && C.billRev(d) === a.rev }; }));
  if (view !== 'approvals') return;
  const card = ({ a, d, ok }) => { const c = ok && C.calc(d); return `<div class="card"><b>${esc(a.supplier)}, bill ${esc(a.billNo)}</b><p>${esc(a.byName)}: “${esc(a.reason)}”</p><table><tr><th></th><th>Entered</th><th>On paper bill</th></tr><tr><td>Pairs</td><td>${a.pairs}</td><td>${a.paperPairs}</td></tr><tr><td>Total</td><td>${C.money(a.calcTotal)}</td><td>${C.money(a.paperTotal)}</td></tr></table>
    ${ok && d.grn && C.grnIssues(d.grn).length ? `<div class="box"><b>Found while receiving</b><ul>${C.grnIssues(d.grn).map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}${ok ? `<p class="muted small">Bill date ${nice(d.billDate)}. ${esc(d.pay.status)}${d.pay.status !== 'Unpaid' ? ' by ' + esc(d.pay.mode) + ' ' + esc(d.pay.ref) : ''}.${c.off ? ' Discount ' + C.money(c.off) + '.' : ''} GST ${C.money(c.gst)}.${c.freight ? ' Freight ' + C.money(c.freight) + '.' : ''}</p><div class="scroll"><table><tr><th>Item</th><th>Sizes</th><th class="right">Bill rate</th><th class="right">MRP</th><th class="right">Selling</th></tr>${d.articles.flatMap(x => x.rows.map(r => `<tr><td>${esc([x.brand, x.article].filter(Boolean).join(' '))}<br><span class="muted small">${esc(r.colours.join(' / '))} ${esc(r.code || '')}</span></td><td>${Object.entries(r.q).map(([z, q]) => esc(z) + ': ' + esc(q)).join(', ')}</td><td class="right">${C.money(C.num(r.rate))}</td><td class="right">${r.mrp ? C.money(C.num(r.mrp)) : '–'}</td><td class="right">${r.sell ? C.money(C.num(r.sell)) : '–'}</td></tr>`)).join('')}</table></div>
    <div class="row" style="margin-top:12px"><button class="main" data-y="${a.id}">Approve</button><button data-n="${a.id}">Say no</button>${d.photo ? `<button class="link" data-ph="${a.id}_${d.photo}">See bill photo</button>` : ''}</div>` : '<div class="box">This entry was changed after it was sent. It must be sent to you again.</div>'}</div>`; };
  const dc = await discCards(); if (view !== 'approvals') return;
  const cc = cashCards(); app.innerHTML = `<h1>Approvals</h1>${dc}${cc}${L.length || dc || cc ? L.map(card).join('') : '<div class="card muted">Nothing is waiting for you.</div>'}`; discButtons(); cashButtons();
  // okRev is the entry shown on this screen, so a later change can never ride on this answer.
  const set = (id, status) => busy(null, async () => { const { a } = L.find(x => x.a.id === id), b = db.batch(); b.update(col('approvals').doc(id), { status, okRev: status === 'yes' ? a.rev : '', answeredAt: FV.serverTimestamp() }); b.set(col('log').doc(), log('approval', (status === 'yes' ? 'Approved' : 'Refused') + ' purchase with a difference: ' + a.supplier + ', bill ' + a.billNo)); await b.commit(); approvals = approvals.filter(x => x.id !== id); toast(status === 'yes' ? 'Approved' : 'Refused'); go('approvals'); });
  $$('[data-y]').forEach(b => b.onclick = () => set(b.dataset.y, 'yes')); $$('[data-n]').forEach(b => b.onclick = () => set(b.dataset.n, 'no'));
  $$('[data-ph]').forEach(b => b.onclick = () => busy(b, async () => { const p = await col('photos').doc(b.dataset.ph).get(); if (!p.exists) toast('This photo was replaced. Ask for the entry to be sent again', true); else ask(`<img src="${esc(p.data().img)}" alt="Supplier bill" style="max-width:100%"><button value="">Close</button>`); }));
};
VIEWS.today = async day => {
  day = day || today(); const from = new Date(day + 'T00:00:00+05:30'); // by the server's time, so a wrong date on a PC can't hide a line
  const s = await col('log').where('at', '>=', from).where('at', '<', new Date(+from + 864e5)).orderBy('at', 'desc').get(), L = s.docs.map(d => d.data({ serverTimestamps: 'estimate' })).filter(l => !['login', 'review', 'sibi', 'sibino', 'practice'].includes(l.type));
  // Cost against the purchase before this one. Only the owner's screen can read costs.
  const codes = [...new Set(L.flatMap(l => (l.costs || []).map(x => x.code)))], H = {}; (await Promise.all(codes.map(x => col('costs').doc(x).get()))).forEach(d => H[d.id] = d.exists ? d.data().h || [] : []);
  L.forEach(l => l.up = (l.costs || []).map(x => { const h = H[x.code].slice().sort((a, b) => a.t - b.t), i = h.findIndex(z => z.p === l.no), was = i > 0 ? h[i - 1].c : 0; return { ...x, was }; }).filter(x => x.was && x.cost > x.was * 1.1));
  const ups = l => l.up.length ? `<div class="box b"><b>Purchase cost went up by more than 10%</b><ul>${l.up.map(x => `<li>${esc(x.code)} ${esc(x.name)}: ${C.money(x.was)} → ${C.money(x.cost)} (+${Math.round((x.cost / x.was - 1) * 100)}%)</li>`).join('')}</ul></div>` : '';
  app.innerHTML = `<div class="row"><h1>Day’s list</h1><span style="flex:1"></span><input type="date" id="dy" value="${day}" max="${today()}" style="width:170px"></div>${L.length ? L.map(l => `<div class="card"><b>${esc(l.text)}</b><br><span class="muted small">${esc(l.byName)}, ${when(l.at)}</span>${l.changes ? `<ul>${l.changes.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}${ups(l)}${l.prices ? `<div class="scroll"><table><tr><th>Code</th><th>Item</th><th class="right">Cost</th><th class="right">MRP</th><th class="right">Selling</th><th class="right">Before</th></tr>${l.prices.map(p => `<tr><td>${esc(p.code)}</td><td>${esc(p.name)}</td><td class="right">${C.money(p.cost)}</td><td class="right">${C.money(p.mrp)}</td><td class="right ${p.sell < p.cost ? 'bad' : ''}">${C.money(p.sell)}</td><td class="right">${p.old == null ? 'new' : C.money(p.old)}</td></tr>`).join('')}</table></div>` : ''}</div>`).join('') : '<div class="card muted">Nothing recorded on this day.</div>'}`;
  $('#dy').onchange = e => go('today', e.target.value);
};

/* ---------- stickers ---------- */
VIEWS.stickers = p => {
  const sizes = { '50 × 25 mm': [50, 25], '38 × 25 mm': [38, 25], '50 × 38 mm': [50, 38], '75 × 38 mm': [75, 38] }; let pick = store.get('sticker', '50 × 25 mm');
  const L = p.lines.filter(l => l.type !== 'Carry bags').flatMap(l => l.moves.map(m => ({ ...l, ...m, n: m.qty })));
  const one = s => { const [w, h] = sizes[pick]; return `<div class="st" style="width:${w}mm;height:${h}mm"><div class="t">${esc(C.shortName(s))}</div><div class="m"><span>Size <b>${esc(s.size)}</b></span><span>MRP <b>${esc(C.money(s.mrp))}</b></span></div>${C.barcodeSvg(s.id)}<div class="c"><span>${s.id}</span><span>${s.sell < s.mrp ? 'Our price ' + esc(C.money(s.sell)) : ''}</span><span>${esc(s.code)}</span></div></div>`; };
  const draw = () => {
    app.innerHTML = `<div class="row"><h1>Stickers for ${esc(p.no)}</h1><span style="flex:1"></span><button data-go="purchases">Done</button></div>${p.redo ? '<div class="box b">The correction changed these pairs. Remove their old stickers and put on new ones.</div>' : ''}${L.length ? `<div class="card"><div class="row"><label>Sticker size<select id="ss" style="width:170px;display:block">${Object.keys(sizes).map(k => `<option ${k === pick ? 'selected' : ''}>${k}</option>`).join('')}</select></label><button class="main" id="pr"></button></div>
      <div class="scroll"><table><tr><th>Item</th><th>Size</th><th>MRP</th><th>Stickers</th></tr>${L.map((s, i) => `<tr><td>${esc(s.name)}</td><td>${esc(s.size)}</td><td>${C.money(s.mrp)}</td><td><input data-n="${i}" value="${s.n}" inputmode="numeric" style="width:76px"></td></tr>`).join('')}</table></div></div><div class="card"><h2>How it looks</h2><div class="preview">${L.slice(0, 3).map(one).join('')}</div></div>` : '<div class="card muted">Carry bags don’t need stickers.</div>'}`;
    if (!L.length) return; const cnt = () => $('#pr').textContent = 'Print ' + L.reduce((a, s) => a + s.n, 0) + ' stickers'; cnt();
    $('#ss').onchange = e => { pick = e.target.value; store.set('sticker', pick); draw(); };
    $$('[data-n]').forEach(i => i.oninput = () => { L[i.dataset.n].n = Math.min(500, Math.max(0, parseInt(i.value, 10) || 0)); cnt(); });
    $('#pr').onclick = () => { const [w, h] = sizes[pick]; $('#print').innerHTML = `<style>@page{size:${w}mm ${h}mm;margin:0}</style>` + L.flatMap(s => Array(s.n).fill(one(s))).join(''); window.print(); };
  }; draw();
};
