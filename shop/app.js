/* SR Shoes shop app. Step 1: staff logins and purchase entry. The database rules in firestore-shop.rules do the real protecting. */
const VERSION = '0.1.1';
firebase.initializeApp({ apiKey: 'AIzaSyBtt5-5BfxTLUxjGWwS1kSGxY6d6heF0ng', authDomain: 'sr-shoes.firebaseapp.com', projectId: 'sr-shoes', messagingSenderId: '80079081348', appId: '1:80079081348:web:508c19766d6bdf5fbf57d1' });
const LOCAL = location.hostname === 'localhost'; // tests only: a local copy of the database, never the real one
const auth = firebase.auth(), db = firebase.firestore();
if (LOCAL){ auth.useEmulator('http://localhost:9099', { disableWarnings: true }); db.useEmulator('localhost', 8080); }
const C = Core, FV = firebase.firestore.FieldValue, col = n => db.collection('erp_' + n);
const $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const app = $('#app'), dlg = $('#dlg');
const store = { get(k, d){ try { return JSON.parse(localStorage.getItem('shop.' + k)) ?? d; } catch { return d; } }, set(k, v){ localStorage.setItem('shop.' + k, JSON.stringify(v)); }, del(k){ localStorage.removeItem('shop.' + k); } };
const today = () => new Date(Date.now() + 19800000).toISOString().slice(0, 10); // India date
const when = t => t && t.toDate ? t.toDate().toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
const nice = d => d ? new Date(d + 'T00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '';
const rid = () => crypto.getRandomValues(new Uint32Array(2)).reduce((s, n) => s + n.toString(36), '');
const ROLE = { owner: 'Owner', manager: 'Manager', counter: 'Counter staff', purchase: 'Purchase staff', accountant: 'Accountant' };

let me = null, subs = [], people = {}, lists = {}, suppliers = [], catalog = null, items = null, categories = C.CATEGORIES;
let counts = [], approvals = [], D = null;

function toast(t, bad){ const e = $('#toast'); e.textContent = t; e.className = 'on' + (bad ? ' b' : ''); clearTimeout(toast.t); toast.t = setTimeout(() => e.className = '', bad ? 6000 : 3000); }
const why = e => ({ 'permission-denied': 'Not allowed for this login', 'unavailable': 'No internet. Try again', 'auth/network-request-failed': 'No internet. Try again', 'auth/invalid-credential': 'Wrong PIN or password', 'auth/invalid-login-credentials': 'Wrong PIN or password', 'auth/wrong-password': 'Wrong PIN or password', 'auth/user-not-found': 'Wrong PIN or password', 'auth/too-many-requests': 'Too many wrong tries. Wait a few minutes', 'auth/operation-not-allowed': 'Email/Password sign-in is not switched on in Firebase yet' }[e.code] || e.message);
async function busy(btn, fn){ if (btn) btn.disabled = true; try { return await fn(); } catch (e){ console.error(e); toast(why(e), true); } finally { if (btn) btn.disabled = false; } }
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
      <label style="margin-top:10px">PIN or password<input id="lp" type="password" class="pin" autocomplete="current-password" required></label>
      <div class="row" style="margin-top:14px"><button class="main">Log in</button>${known.length ? '<button type="button" id="back">Back</button>' : ''}</div></form>`}
      <p class="muted small">v${VERSION}</p></div>`;
    $$('[data-i]', app).forEach(b => b.onclick = () => { pick = known[b.dataset.i]; err = ''; draw(); });
    if ($('#other')) $('#other').onclick = () => { pick = { name: '', other: true }; err = ''; draw(); };
    if ($('#back')) $('#back').onclick = () => { pick = null; draw(); };
    const f = $('#lf'); if (!f) return;
    ($('#lu') || $('#lp')).focus();
    f.onsubmit = e => { e.preventDefault(); const u = (pick && pick.u) || $('#lu').value.trim().toLowerCase(), p = $('#lp').value;
      busy($('button.main', f), async () => {
        let email = u;
        if (!u.includes('@')){ const s = await col('logins').doc(u).get(); if (!s.exists) throw { message: 'Wrong user ID or PIN' }; email = s.data().email; }
        // A shop PC forgets the login when the browser closes; the owner's own phone stays logged in.
        await auth.setPersistence(firebase.auth.Auth.Persistence[u.includes('@') && !store.get('device') ? 'LOCAL' : 'SESSION']);
        loginScreen.u = u; await auth.signInWithEmailAndPassword(email, p);
      }); };
  };
  draw();
}
function stop(){ subs.forEach(f => f()); subs = []; me = null; items = null; D = null; counts = []; approvals = []; suppliers = []; }
auth.onAuthStateChanged(async u => {
  stop(); if (!u) return loginScreen(loginScreen.msg && [loginScreen.msg, loginScreen.msg = ''][0]);
  app.innerHTML = '<p class="muted center">Opening…</p>';
  try {
    const s = await col('users').doc(u.uid).get();
    if (!s.exists) return notSetUp(u);
    me = { uid: u.uid, ...s.data() };
    if (!me.active){ loginScreen.msg = 'This login is switched off. Ask the owner.'; return auth.signOut(); }
    if (!['owner', 'accountant'].includes(me.role)) await openSession(u);
    if (loginScreen.u && store.get('device')){ const k = store.get('people', []).filter(p => p.staffId !== me.staffId); k.push({ u: loginScreen.u, name: me.name, staffId: me.staffId }); store.set('people', k.sort((a, b) => a.name.localeCompare(b.name))); }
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
setInterval(() => { if (me && store.get('device') && Date.now() - last > (window.LOCK_MS || 120000)){ loginScreen.msg = 'Locked after 2 minutes without use'; auth.signOut(); } }, 1000);

/* ---------- start and home ---------- */
const listen = (q, fn) => subs.push(q.onSnapshot(fn, e => console.warn('listen', e.code)));
async function start(){
  const jobs = [col('users').get().then(s => { people = {}; s.forEach(d => people[d.id] = { uid: d.id, ...d.data() }); }), col('lists').get().then(s => { lists = JSON.parse(JSON.stringify(C.LISTS)); s.forEach(d => lists[d.id] = d.data().items); })];
  if (can.buy() || can.books()) jobs.push(loadSuppliers());
  await Promise.all(jobs);
  const redraw = () => { if (view === 'home') home(); header(); };
  if (me.role !== 'accountant') listen(col('counts').where('status', '==', 'waiting'), s => { counts = s.docs.map(d => ({ id: d.id, ...d.data() })); redraw(); });
  if (can.owner()) listen(col('approvals').where('status', '==', 'asked'), s => { approvals = s.docs.map(d => ({ id: d.id, ...d.data() })); redraw(); });
  header(); go('home');
}
const loadSuppliers = () => col('suppliers').get().then(s => { suppliers = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => a.name.localeCompare(b.name)); });
function header(){
  const h = $('#top'); if (!me) return; h.classList.remove('hidden');
  h.innerHTML = `<b>SR Shoes</b><button class="link" id="hm">Home</button><span class="sp"></span><span class="small">${esc(me.name)} · ${ROLE[me.role]}</span><button id="lk">Lock</button>`;
  $('#hm').onclick = () => go('home'); $('#lk').onclick = () => auth.signOut();
}
let view = 'home';
const VIEWS = {};
function go(v, arg){ view = v; scrollTo(0, 0); $('#print').innerHTML = ''; return busy(null, async () => VIEWS[v](arg)); }
const myCounts = () => counts.filter(c => c.sentBy !== me.staffId);
function home(){
  const t = (v, name, text, n) => `<button class="tile" data-go="${v}"><b>${name}${n ? `<span class="badge">${n}</span>` : ''}</b><span>${text}</span></button>`;
  app.innerHTML = `<h1>Hello ${esc(me.name.split(' ')[0])}</h1><p class="muted">${nice(today())}</p><div class="tiles">
    ${can.owner() ? t('approvals', 'Approvals', 'Purchases that don’t match the bill', approvals.length) : ''}
    ${can.buy() ? t('purchases', 'Purchases', 'Enter supplier bills, print stickers') : can.books() ? t('purchases', 'Purchases', 'Supplier bills entered') : ''}
    ${me.role !== 'accountant' ? t('counting', 'Count boxes', 'Check pairs received', myCounts().length) : ''}
    ${me.role !== 'accountant' ? t('stock', 'Items and stock', 'Items bought in this app') : ''}
    ${can.buy() || can.books() ? t('suppliers', 'Suppliers', can.owner() ? 'Add and edit' : 'Names and details') : ''}
    ${can.owner() ? t('today', 'Today’s list', 'New prices, payments, additions') + t('staff', 'Staff and shop PC', 'Logins, roles, PINs') : ''}</div>
    <p class="muted small">Trial version ${VERSION}. SiBi, Hisab and the catalog keep running as usual; nothing here changes them.</p>`;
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
    <div class="scroll"><table><tr><th>Name</th><th>User ID</th><th>Role</th><th>Status</th><th></th></tr>${L.map(p => `<tr><td>${esc(p.name)}</td><td>${esc(p.username || '–')}</td><td>${ROLE[p.role]}${p.buyUntil && p.buyUntil.toMillis() > Date.now() ? ' <span class="tag">Purchase today</span>' : ''}</td>
      <td>${p.active ? '<span class="tag">On</span>' : '<span class="tag b">Off</span>'}</td><td class="right">${p.uid === me.uid ? '' : `<button class="link" data-ed="${p.uid}">Change</button>`}</td></tr>`).join('')}</table></div></div>
    <div class="card"><h2>Shop PC</h2><p class="muted">Staff can log in only on a computer you approve here.</p>
    ${mine ? '<div class="box g">This computer is approved as a shop PC.</div>' : '<button class="main" id="pc">Approve this computer as the shop PC</button>'}
    <table>${dv.docs.map(d => `<tr><td>${esc(d.data().name)}</td><td class="muted small">since ${when(d.data().at)}</td><td>${d.data().active ? '<span class="tag">On</span>' : '<span class="tag b">Off</span>'}</td><td class="right"><button class="link" data-dv="${d.id}" data-on="${d.data().active ? 1 : ''}">${d.data().active ? 'Switch off' : 'Switch on'}</button></td></tr>`).join('')}</table></div>`;
  $('#add').onclick = () => staffForm();
  $$('[data-ed]').forEach(b => b.onclick = () => staffForm(people[b.dataset.ed]));
  $$('[data-dv]').forEach(b => b.onclick = () => busy(b, async () => { await col('devices').doc(b.dataset.dv).update({ active: !b.dataset.on }); go('staff'); }));
  if ($('#pc')) $('#pc').onclick = async () => {
    let name = 'Counter PC'; const v = await ask(`<h2>Approve this computer</h2><p class="muted">Do this only on the PC in the shop, not on your own phone or laptop.</p><label>Name<input id="dn" value="Counter PC"></label><div class="row" style="margin-top:14px"><button class="main" value="yes">Approve</button><button value="">Cancel</button></div>`, d => $('#dn', d).oninput = e => name = e.target.value);
    if (!v) return; const id = [...crypto.getRandomValues(new Uint8Array(24))].map(b => b.toString(16).padStart(2, '0')).join('');
    await busy(null, async () => { await col('devices').doc(id).set({ name: name.trim() || 'Counter PC', active: true, at: FV.serverTimestamp() }); store.set('device', id); toast('Approved'); go('staff'); });
  };
};
/* A new login is made through a second connection so the owner stays logged in. A forgotten PIN gets a new login account for the same person. */
async function makeAccount(username, pin){
  const second = firebase.apps.find(a => a.name === 'maker') || firebase.initializeApp(firebase.app().options, 'maker'), a2 = second.auth();
  if (LOCAL && !makeAccount.done){ a2.useEmulator('http://localhost:9099', { disableWarnings: true }); makeAccount.done = 1; }
  await a2.setPersistence(firebase.auth.Auth.Persistence.NONE);
  const email = `${username}.${rid()}@staff.srshoe.in`, r = await a2.createUserWithEmailAndPassword(email, pin); await a2.signOut();
  return { uid: r.user.uid, email };
}
async function staffForm(p){
  const f = { name: p ? p.name : '', username: p ? p.username : '', role: p ? p.role : 'counter', active: p ? p.active : true, pin: '', pin2: '', day: false };
  const day = p && p.buyUntil && p.buyUntil.toMillis() > Date.now();
  const v = await ask(`<h2>${p ? esc(p.name) : 'Add staff'}</h2><div class="grid"><label>Full name<input data-k="name" value="${esc(f.name)}" required></label>
    <label>User ID (short, no spaces)<input data-k="username" value="${esc(f.username)}" ${p ? 'disabled' : ''} autocapitalize="none" pattern="[a-z0-9]{3,20}" title="3 to 20 small letters or numbers"></label>
    <label>Role<select data-k="role">${Object.entries(ROLE).filter(([k]) => k !== 'owner').map(([k, n]) => `<option value="${k}" ${k === f.role ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <label>${p ? 'New PIN (leave empty to keep)' : '6-digit PIN'}<input data-k="pin" type="password" inputmode="numeric" pattern="\\d{6}" title="6 digits" autocomplete="new-password" ${p ? '' : 'required'}></label>
    <label>PIN again<input data-k="pin2" type="password" inputmode="numeric" autocomplete="new-password"></label></div>
    ${p ? `<p><label><input type="checkbox" data-k="active" ${f.active ? 'checked' : ''}> Login is on</label></p><p><label><input type="checkbox" data-k="day" ${day ? 'checked' : ''}> Allow purchase entry until tonight</label></p>` : ''}
    <div class="row" style="margin-top:14px"><button class="main" value="yes">Save</button><button value="" formnovalidate>Cancel</button></div>`, d => { f.day = !!day; $$('[data-k]', d).forEach(i => i.oninput = () => f[i.dataset.k] = i.type === 'checkbox' ? i.checked : i.value.trim()); });
  if (!v) return;
  if (f.pin && f.pin !== f.pin2) return toast('The two PINs are different. Nothing was saved', true);
  if (f.pin && (/^(\d)\1+$/.test(f.pin) || '01234567890 09876543210'.includes(f.pin))) return toast('That PIN is too easy to guess. Nothing was saved', true);
  await busy(null, async () => {
    const until = f.day && f.role === 'counter' ? firebase.firestore.Timestamp.fromDate(new Date(today() + 'T23:59:59+05:30')) : null;
    const rec = { name: f.name, username: f.username.toLowerCase(), role: f.role, active: f.active, buyUntil: until, staffId: p ? p.staffId : rid() };
    const b = db.batch();
    if (!p && (await col('logins').doc(rec.username).get()).exists) throw { message: 'That user ID is already used' };
    if (f.pin){ const a = await makeAccount(rec.username, f.pin); b.set(col('users').doc(a.uid), rec); b.set(col('logins').doc(rec.username), { email: a.email }); if (p) b.update(col('users').doc(p.uid), { active: false, replaced: true }); }
    else b.update(col('users').doc(p.uid), rec);
    b.set(col('log').doc(), log('staff', (p ? 'Changed' : 'Added') + ' login: ' + rec.name + ', ' + ROLE[rec.role] + (rec.active ? '' : ', switched off') + (p && f.pin ? ', new PIN' : '')));
    await b.commit(); toast('Saved'); go('staff');
  });
}

/* ---------- suppliers ---------- */
VIEWS.suppliers = async () => {
  await loadSuppliers();
  app.innerHTML = `<div class="row"><h1>Suppliers</h1><span style="flex:1"></span>${can.owner() ? '<button class="main" id="add">Add supplier</button>' : ''}</div><div class="card scroll">${suppliers.length ? `<table><tr><th>Name</th><th>Mobile</th><th>GSTIN</th><th>Bank or UPI</th><th></th></tr>${suppliers.map(s => `<tr><td>${esc(s.name)}</td><td>${esc(s.mobile)}</td><td>${esc(s.gstin)}</td><td>${esc(s.bank)}</td><td class="right">${can.owner() ? `<button class="link" data-ed="${s.id}">Change</button>` : ''}</td></tr>`).join('')}</table>` : `<p class="muted">No suppliers yet. ${can.owner() ? 'Add the first one.' : 'The owner adds them.'}</p>`}</div>`;
  if ($('#add')) $('#add').onclick = () => supplierForm(); $$('[data-ed]').forEach(b => b.onclick = () => supplierForm(suppliers.find(s => s.id === b.dataset.ed)));
};
async function supplierForm(s){
  const f = { name: '', mobile: '', gstin: '', bank: '', ...(s || {}) };
  const v = await ask(`<h2>${s ? 'Change supplier' : 'Add supplier'}</h2><div class="grid"><label>Name<input data-k="name" value="${esc(f.name)}" required></label><label>Mobile<input data-k="mobile" value="${esc(f.mobile)}" inputmode="numeric"></label><label>GSTIN<input data-k="gstin" value="${esc(f.gstin)}" pattern="[0-9A-Za-z]{15}" title="15 letters and numbers"></label></div><label style="margin-top:10px">Bank account or UPI ID<textarea data-k="bank" rows="2">${esc(f.bank)}</textarea></label><div class="row" style="margin-top:14px"><button class="main" value="yes">Save</button><button value="" formnovalidate>Cancel</button></div>`, d => $$('[data-k]', d).forEach(i => i.oninput = () => f[i.dataset.k] = i.value.trim()));
  if (!v || !f.name) return; const m = C.match(f.name, suppliers.filter(x => x.id !== f.id).map(x => x.name));
  if (m.exact) return toast('This supplier is already in the list', true);
  if (m.near && !await sure(`“${esc(m.near)}” is already in the list. Add “${esc(f.name)}” as a different supplier?`, 'Yes, different')) return;
  await busy(null, async () => { const ref = s ? col('suppliers').doc(s.id) : col('suppliers').doc(), b = db.batch(); const { id, ...rec } = f; rec.gstin = rec.gstin.toUpperCase();
    b.set(ref, rec); b.set(col('log').doc(), log('supplier', (s ? 'Changed' : 'Added') + ' supplier: ' + rec.name)); await b.commit(); toast('Saved'); go('suppliers'); });
}

/* ---------- items ---------- */
async function loadItems(force){ if (!items || force){ const s = await col('items').get(); items = {}; s.forEach(d => items[d.id] = { code: d.id, ...d.data() }); } return items; }
const readable = s => String(s).replace(/_/g, ' ');
/* The published catalog list: a few documents hold every item in stock. Read only. */
async function loadCatalog(){
  if (catalog) return catalog; const c = db.collection('catalog_products'); catalog = [];
  try {
    const set = await c.doc('__settings').get(); if (set.exists && set.data().categories) categories = [...set.data().categories, 'Other'].filter((x, i, a) => a.indexOf(x) === i);
    // Every part must be from the same publish; if someone publishes while we read, read again.
    for (let n = 0; ; n++){
      const a = await c.doc('__snapshot_0').get(); if (!a.exists) return catalog;
      const all = [a, ...await Promise.all(Array.from({ length: a.data().of - 1 }, (_, i) => c.doc('__snapshot_' + (i + 1)).get()))];
      if (all.every(d => d.exists && d.data().t === a.data().t)){ catalog = JSON.parse(all.map(d => d.data().data).join('')); break; }
      if (n === 2) throw new Error('catalog changed while loading');
      await new Promise(r => setTimeout(r, 1000));
    }
  } catch (e){ console.warn('catalog', e.message); catalog = null; return []; }
  return catalog;
}
function fromCatalog(p){
  const b = C.match(p.brand || p.autoBrand || '', lists.brands), cols = String(p.color || p.colorHint || '').split(/[/,&+]| and /i).map(x => C.match(x, lists.colours).exact).filter(Boolean);
  return { code: p.id, article: readable(p.displayName || p.rawName || p.id), brand: b.exact || '', category: categories.includes(p.category) ? p.category : '', gender: C.GENDERS.includes(p.gender || p.autoGender) ? (p.gender || p.autoGender) : '', colours: cols.slice(0, 4), img: (p.images || [])[0] || '', old: true };
}
const stockOf = it => Object.values(it.batches || {}).reduce((s, b) => s + b.q, 0);
VIEWS.stock = async () => {
  await loadItems(true); const all = Object.values(items);
  app.innerHTML = `<h1>Items and stock</h1><p class="muted">Only what was bought in this app. Old stock comes in when we switch from SiBi.</p><label>Search or scan<input id="q" placeholder="Name, code or barcode"></label><div class="card scroll" id="r"></div>`;
  const draw = () => { const q = C.key($('#q').value), L = all.filter(i => !q || C.key([i.brand, i.article, (i.colours || []).join(''), i.code].join('')).includes(q) || (i.batches || {})[$('#q').value.trim()]).slice(0, 100);
    $('#r').innerHTML = L.length ? `<table><tr><th>Code</th><th>Item</th><th>Size: quantity</th><th>MRP</th><th>Selling</th><th class="right">Total</th></tr>${L.map(i => { const by = {}; Object.values(i.batches || {}).forEach(b => { const k = b.m + '|' + b.r; (by[k] = by[k] || []).push(b); });
      return Object.entries(by).map(([k, bs], n) => `<tr><td>${n ? '' : esc(i.code)}</td><td>${n ? '' : esc([i.brand, i.article].filter(Boolean).join(' ')) + '<br><span class="muted small">' + esc((i.colours || []).join(' / ')) + '</span>'}</td><td>${bs.map(b => `${esc(b.s)}: <b>${b.q}</b>`).join(' &nbsp; ')}</td><td>${bs[0].m ? C.money(bs[0].m) : '–'}</td><td>${bs[0].r ? C.money(bs[0].r) : '–'}</td><td class="right">${n ? '' : stockOf(i)}</td></tr>`).join(''); }).join('')}</table>` : '<p class="muted">Nothing found.</p>'; };
  $('#q').oninput = draw; draw(); $('#q').focus();
};

/* ---------- purchases list ---------- */
VIEWS.purchases = async () => {
  const buy = can.buy();
  const [ps, ds, cs, as] = await Promise.all([col('purchases').orderBy('at', 'desc').limit(50).get(), buy ? col('drafts').get() : { docs: [] }, buy ? col('counts').get() : { docs: [] }, buy ? col('approvals').get() : { docs: [] }]);
  const cm = Object.fromEntries(cs.docs.map(d => [d.id, d.data()])), am = Object.fromEntries(as.docs.map(d => [d.id, d.data()]));
  const local = store.get('entry.' + me.staffId);
  const state = d => { const c = cm[d.id], a = am[d.id]; return a && a.status === 'asked' ? '<span class="tag w">Waiting for owner</span>' : a && a.status === 'no' ? '<span class="tag b">Owner said no</span>' : a && a.status === 'yes' ? '<span class="tag">Owner approved</span>' : !c ? '<span class="tag w">Draft</span>' : c.status === 'waiting' ? '<span class="tag w">Boxes being counted</span>' : '<span class="tag">Counted</span>'; };
  app.innerHTML = `<div class="row"><h1>Purchases</h1><span style="flex:1"></span>${buy ? '<button class="main" id="new">New purchase</button>' : ''}</div>
    ${local && !ds.docs.some(d => d.id === local.id) ? `<div class="box">An entry was not finished: ${esc(local.supplierName || 'no supplier yet')} ${esc(local.billNo)} <button class="link" id="cont">Continue</button><button class="link danger" id="drop">Delete</button></div>` : ''}
    ${ds.docs.length ? `<div class="card scroll"><h2>Not finished</h2><table>${ds.docs.map(d => { const x = { id: d.id, ...d.data().d }; return `<tr><td>${esc(x.supplierName || '–')}</td><td>Bill ${esc(x.billNo)}</td><td>${esc(d.data().byName)}</td><td>${state(x)}</td><td class="right"><button class="link" data-op="${d.id}">Open</button></td></tr>`; }).join('')}</table></div>` : ''}
    <div class="card scroll"><h2>Saved</h2>${ps.docs.length ? `<table><tr><th>No.</th><th>Supplier</th><th>Bill</th><th>Date</th><th class="right">Pairs</th><th class="right">Total</th><th>Payment</th><th>By</th><th></th></tr>${ps.docs.map(d => { const p = d.data(); return `<tr><td>${esc(p.no)}</td><td>${esc(p.supplierName)}</td><td>${esc(p.billNo)}</td><td>${nice(p.billDate)}</td><td class="right">${p.pairs}</td><td class="right">${C.money(p.paperTotal)}</td><td>${esc(p.pay.status)}</td><td>${esc(p.byName)}</td><td class="right"><button class="link" data-go="purchase" data-arg="${d.id}">Open</button></td></tr>`; }).join('')}</table>` : '<p class="muted">No purchases saved yet.</p>'}</div>`;
  if ($('#new')) $('#new').onclick = async () => { if (local && !ds.docs.some(d => d.id === local.id) && !await sure('The unfinished entry will be deleted. Start a new one?', 'Start new')) return; D = blank(); keep(); go('entry'); };
  if ($('#cont')) $('#cont').onclick = () => { D = local; go('entry'); };
  if ($('#drop')) $('#drop').onclick = async () => { if (await sure('Delete the unfinished entry?', 'Delete')){ store.del('entry.' + me.staffId); go('purchases'); } };
  $$('[data-op]').forEach(b => b.onclick = () => { D = { ...ds.docs.find(d => d.id === b.dataset.op).data().d, id: b.dataset.op }; go('entry'); });
};
VIEWS.purchase = async id => {
  const [s, cost, ph] = await Promise.all([col('purchases').doc(id).get(), can.books() ? col('purchase_costs').doc(id).get() : null, can.books() ? col('photos').doc(id).get() : null]); // the bill photo shows purchase rates
  const p = s.data(), k = cost && cost.exists ? cost.data().rows : null;
  app.innerHTML = `<div class="row"><h1>${esc(p.no)} · ${esc(p.supplierName)}</h1><span style="flex:1"></span><button id="st" class="main">Print stickers</button></div>
    <p class="muted">Bill ${esc(p.billNo)} of ${nice(p.billDate)}, received ${nice(p.recDate)}. Entered by ${esc(p.byName)}, boxes counted by ${esc(p.countedByName || 'nobody (owner entry)')}.</p>
    ${p.reason ? `<div class="box">Saved with a difference, approved by the owner: ${esc(p.reason)}</div>` : ''}
    <div class="card scroll"><table><tr><th>Code</th><th>Item</th><th>Sizes</th><th class="right">Pairs</th><th class="right">MRP</th><th class="right">Selling</th>${k ? '<th class="right">Real cost</th>' : ''}</tr>${p.lines.map((l, i) => `<tr><td>${esc(l.code)}</td><td>${esc(l.name)}</td><td>${l.moves.map(m => esc(m.size) + ': ' + m.qty).join(', ')}</td><td class="right">${l.qty}</td><td class="right">${l.mrp ? C.money(l.mrp) : '–'}</td><td class="right">${l.sell ? C.money(l.sell) : '–'}</td>${k ? `<td class="right">${C.money(k[i].real)}</td>` : ''}</tr>`).join('')}</table></div>
    <div class="card"><b>${p.pairs}</b> pairs or pieces · Bill total <b>${C.money(p.paperTotal)}</b> · ${esc(p.pay.status)}${p.pay.status !== 'Unpaid' ? ` ${C.money(p.pay.amount)} by ${esc(p.pay.mode)} ${esc(p.pay.ref)}` : ''}</div>${ph && ph.exists ? `<div class="card"><h2>Bill photo</h2><img src="${esc(ph.data().img)}" alt="Supplier bill" style="max-width:100%"></div>` : ''}`;
  $('#st').onclick = () => go('stickers', p);
};

/* ---------- purchase entry ---------- */
const blankRow = () => ({ rid: rid(), colours: [], mrp: '', rate: '', sell: '', q: {} });
const blankArt = () => ({ aid: rid(), type: 'Footwear', article: '', brand: '', category: '', style: '', gender: '', sizes: '', rack: '', gst: '', incl: false, disc: '', img: '', rows: [blankRow()] });
const blank = () => ({ id: rid(), supplierId: '', supplierName: '', billNo: '', billDate: '', recDate: today(), paperPairs: '', paperTotal: '', freight: '', disc: '', discType: '₹', pay: { status: '', amount: '', mode: '', ref: '' }, photo: '', articles: [blankArt()] });
let kt; const keep = () => { clearTimeout(kt); const d = D, id = me.staffId; kt = setTimeout(() => { try { store.set('entry.' + id, { ...d, photo: '' }); } catch (e){ console.warn(e); } }, 250); };
const opt = (L, v, empty = 'Pick') => `<option value="">${empty}</option>` + L.map(x => `<option ${x === v ? 'selected' : ''}>${esc(x)}</option>`).join('');
let E = { count: null, appr: null };
VIEWS.entry = async () => {
  await Promise.all([loadCatalog(), loadItems()]);
  const [c, a] = await Promise.all([col('counts').where(firebase.firestore.FieldPath.documentId(), '==', D.id).get(), col('approvals').where(firebase.firestore.FieldPath.documentId(), '==', D.id).get()]);
  E = { count: c.docs[0] ? c.docs[0].data() : null, appr: a.docs[0] ? a.docs[0].data() : null };
  const id = D.id;
  subs.push(col('counts').doc(id).onSnapshot(s => { if (view === 'entry' && D && D.id === id){ E.count = s.exists ? s.data() : null; totals(); } }, () => {}));
  subs.push(col('approvals').doc(id).onSnapshot(s => { if (view === 'entry' && D && D.id === id){ E.appr = s.exists ? s.data() : null; totals(); } }, () => {}));
  drawEntry();
};
function drawEntry(){
  const d = D, f = (k, label, extra = '') => `<label>${label}<input data-d="${k}" value="${esc(d[k])}" ${extra}></label>`;
  app.innerHTML = `<div class="row"><h1>Purchase entry</h1><span style="flex:1"></span><span class="muted small">Saved on this PC while you type</span></div>
  <datalist id="l-brands">${lists.brands.map(x => `<option value="${esc(x)}">`).join('')}</datalist><datalist id="l-styles">${lists.styles.map(x => `<option value="${esc(x)}">`).join('')}</datalist><datalist id="l-racks">${lists.racks.map(x => `<option value="${esc(x)}">`).join('')}</datalist>
  <div class="card"><h2>1. Bill details</h2><div class="grid">
    <label>Supplier<select data-d="supplierId"><option value="">Pick</option>${suppliers.map(s => `<option value="${s.id}" ${s.id === d.supplierId ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>
    ${f('billNo', 'Supplier bill no.')}${f('billDate', 'Bill date', `type="date" max="${today()}"`)}${f('recDate', 'Received date', `type="date" max="${today()}"`)}${f('paperPairs', 'Pairs or pieces on bill', 'inputmode="numeric"')}
    <label>Bill photo<input type="file" id="ph" accept="image/*"><span id="phs" class="small">${d.photo ? 'Photo added' : ''}</span></label></div>
    ${suppliers.length ? '' : '<div class="box">No suppliers yet. The owner adds suppliers first.</div>'}</div>
  <h2>2. Articles</h2><div id="arts">${d.articles.map(artHtml).join('')}</div><button id="aa">+ Add article</button>
  <div class="card"><h2>3. Bill total and payment</h2><div class="grid">
    <label>Discount on whole bill<span class="row" style="flex-wrap:nowrap;margin-top:3px"><input data-d="disc" value="${esc(d.disc)}" inputmode="decimal"><select data-d="discType" style="width:70px"><option ${d.discType === '₹' ? 'selected' : ''}>₹</option><option ${d.discType === '%' ? 'selected' : ''}>%</option></select></span></label>
    ${f('freight', 'Freight and packing ₹', 'inputmode="decimal"')}${f('paperTotal', 'Total on paper bill ₹', 'inputmode="decimal"')}
    <label>Payment<select data-p="status">${opt(['Unpaid', 'Part paid', 'Paid'], d.pay.status)}</select></label>
    ${d.pay.status && d.pay.status !== 'Unpaid' ? `${d.pay.status === 'Part paid' ? `<label>Amount paid ₹<input data-p="amount" value="${esc(d.pay.amount)}" inputmode="decimal"></label>` : ''}<label>Paid by<select data-p="mode">${opt(['Cash', 'UPI', 'Bank', 'Cheque'], d.pay.mode)}</select></label><label>Reference no.<input data-p="ref" value="${esc(d.pay.ref)}"></label>` : ''}</div>
    <div class="total" id="tot" style="margin-top:14px"></div></div><div id="foot" class="stick"></div>`;
  totals();
}
const sizesOf = a => C.SIZE_LISTS[a.sizes] || C.SIZE_LISTS[C.SIZE_FOR[a.gender]] || [];
const sizeName = a => a.sizes || (a.type === 'Footwear' ? C.SIZE_FOR[a.gender] || '' : '');
function artHtml(a, i){
  const bag = a.type === 'Carry bags', sz = sizesOf(a), sets = C.SIZE_SETS[sizeName(a)], w = (k, l, x = '') => `<label>${l}<input data-a="${k}" value="${esc(a[k])}" ${x}></label>`, s = (k, l, L, e) => `<label>${l}<select data-a="${k}">${opt(L, a[k], e)}</select></label>`;
  return `<div class="card" data-aid="${a.aid}"><div class="row"><h2>Article ${i + 1}</h2><span style="flex:1"></span>${D.articles.length > 1 ? '<button class="link danger" data-do="delart">Remove article</button>' : ''}</div>
  <div class="grid"><label>Item type<select data-a="type">${C.TYPES.map(t => `<option ${t === a.type ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
  ${bag ? '' : `<label>Article no. or name<input data-a="article" value="${esc(a.article)}" autocomplete="off"></label><label>Brand<input data-a="brand" list="l-brands" value="${esc(a.brand)}"></label>${s('category', 'Category', categories)}${a.type === 'Footwear' ? `<label>Style<input data-a="style" list="l-styles" value="${esc(a.style)}"></label>${s('gender', 'For', C.GENDERS)}` : ''}<label>Size list<select data-a="sizes">${opt(Object.keys(C.SIZE_LISTS).filter(x => x !== 'Carry bag'), sizeName(a))}</select></label><label>Rack<input data-a="rack" list="l-racks" value="${esc(a.rack)}"></label>`}
  ${w('disc', 'Discount % on bill rate', 'inputmode="decimal"')}${w('gst', 'GST %', 'inputmode="decimal"')}<label>Rates on the bill are<select data-a="incl"><option value="">before GST</option><option value="1" ${a.incl ? 'selected' : ''}>includes GST</option></select></label></div><div class="res hidden" data-res></div>
  ${sz.length ? `<div class="scroll" style="margin-top:12px"><table class="g"><tr>${bag ? '' : '<th>Colour</th><th>MRP ₹</th>'}<th>Bill rate ₹</th>${bag ? '' : '<th>Sell at ₹</th>'}${sz.map(x => `<th class="c">${esc(x)}</th>`).join('')}<th class="right">Pairs</th><th class="right">Cost ₹</th><th></th></tr>
  ${a.rows.map(r => `<tr data-rid="${r.rid}">${bag ? '' : `<td><button class="cbtn" data-do="colour">${r.colours.length ? esc(r.colours.join(' / ')) : a.type === 'Footwear' ? 'Pick colour' : 'Colour (optional)'}${r.code ? `<br><span class="muted small">${esc(r.code)}</span>` : ''}</button></td><td class="n"><input data-r="mrp" value="${esc(r.mrp)}" inputmode="decimal"></td>`}<td class="n"><input data-r="rate" value="${esc(r.rate)}" inputmode="decimal"></td>${bag ? '' : `<td class="n"><input data-r="sell" value="${esc(r.sell)}" inputmode="decimal"></td>`}
    ${sz.map(x => `<td class="q"><input data-q="${esc(x)}" value="${esc(r.q[x])}" inputmode="numeric" aria-label="Size ${esc(x)}"></td>`).join('')}<td class="right"><b data-t="qty"></b></td><td class="right" data-t="cost"></td>
    <td style="white-space:nowrap">${sets ? `<select data-set style="width:112px"><option value="">Size set</option>${Object.keys(sets).map(k => `<option>${k}</option>`).join('')}</select>` : ''}${bag ? '' : '<button class="link" data-do="copy">Copy</button>'}${a.rows.length > 1 ? '<button class="link danger" data-do="del">Remove</button>' : ''}</td></tr>`).join('')}</table></div>${bag ? '' : '<button class="link" data-do="addrow">+ Add colour</button>'}` : '<p class="muted small">Pick who it is for, or the size list, to see the size boxes.</p>'}</div>`;
}
const find = el => { const a = D.articles.find(x => x.aid === el.closest('[data-aid]')?.dataset.aid), r = a && a.rows.find(x => x.rid === el.closest('[data-rid]')?.dataset.rid); return { a, r }; };
function redrawArt(a){ const el = $(`[data-aid="${a.aid}"]`), t = document.createElement('div'); t.innerHTML = artHtml(a, D.articles.indexOf(a)); el.replaceWith(t.firstElementChild); totals(); }
function totals(){
  if (view !== 'entry' || !D || !$('#tot')) return;
  const c = C.calc(D), P = C.problems(D, today()), W = C.warnings(D);
  c.rows.forEach(r => { const t = $(`[data-rid="${r.rid}"]`); if (!t) return; $('[data-t=qty]', t).textContent = r.qty || ''; $('[data-t=cost]', t).textContent = r.cost ? r.cost.toFixed(2) : ''; });
  const mark = (ok, on) => !on ? '' : ok ? ' <span class="ok">✓ matches</span>' : ' <span class="bad">✗ does not match</span>';
  $('#tot').innerHTML = `<span>Pairs or pieces</span><b>${c.pairs}${mark(c.pairsOk, C.num(D.paperPairs))}</b><span>Goods</span><b>${C.money(c.goods)}</b>${c.off ? `<span>Discount</span><b>− ${C.money(c.off)}</b>` : ''}<span>GST</span><b>${C.money(c.gst)}</b>${c.freight ? `<span>Freight</span><b>${C.money(c.freight)}</b>` : ''}${c.roundOff ? `<span>Round-off</span><b>${C.money(c.roundOff)}</b>` : ''}<span>Calculated total</span><b>${C.money(c.total)}${mark(c.totalOk, c.paper)}</b>`;
  const n = E.count, a = E.appr, own = can.owner(), same = c.pairsOk && c.totalOk;
  const wrong = n && n.status === 'done' ? D.articles.flatMap(x => x.rows.map(r => ({ x, r, got: (n.counted || {})[r.rid] ?? 0, q: C.qtyOf(r) }))).filter(z => z.got !== z.q) : [];
  const counted = own || (n && n.status === 'done' && n.pairs === c.pairs && !wrong.length);
  const okd = a && a.status === 'yes' && a.pairs === c.pairs && a.paperPairs === C.num(D.paperPairs) && a.paperTotal === c.paper && a.calcTotal === c.total;
  let msg = '', btn = '';
  if (P.length) msg = `<div class="box"><b>Still to fill (${P.length})</b><ul>${P.slice(0, 4).map(p => `<li>${esc(p)}</li>`).join('')}</ul></div>`;
  else if (n && n.status === 'waiting' && !own){ msg = '<div class="box">Waiting for another staff member to log in and count the boxes.</div>'; btn = '<button id="recall">Take back to change</button>'; }
  else if (!own && !n) { msg = '<div class="box g">Ready. Another person now counts the boxes before stock is added.</div>'; btn = '<button class="main" id="send">Send for box count</button>'; }
  else if (!counted){ msg = `<div class="box b"><b>${esc(n.countedByName)} counted ${n.pairs}; this entry has ${c.pairs}</b><ul>${wrong.map(z => `<li>${esc(z.x.article || z.x.type)} ${esc(z.r.colours.join(' / '))}: counted ${z.got}, entered ${z.q}</li>`).join('')}</ul>Check the boxes. Correct the entry, or ask for a new count.</div>`; btn = '<button id="recall">Count again</button>'; }
  else if (!same && !okd && !own){ msg = a && a.status === 'asked' ? '<div class="box">Waiting for the owner’s answer.</div>' : `<div class="box b">${a && a.status === 'no' ? 'The owner said no. ' : ''}The entry does not match the paper bill. Correct it, or send it to the owner with a reason.</div>`; btn = '<button class="main" id="askow">Ask the owner</button>'; }
  else { msg = `<div class="box g">${counted && !own ? 'Boxes counted by ' + esc(n.countedByName) + '. ' : ''}Ready to add to stock.</div>`; btn = '<button class="main" id="post">Save and add stock</button>'; }
  // Leave the buttons alone when nothing changed: redrawing them on blur would swallow the click that caused it.
  const foot = msg + (W.length ? `<div class="box">${W.map(esc).join('<br>')}</div>` : '') + `<div class="row">${btn}<button id="sd">Save draft</button><span style="flex:1"></span><button class="danger link" id="dd">Delete entry</button></div>`;
  if ($('#foot').dataset.html === foot) return; $('#foot').dataset.html = foot; $('#foot').innerHTML = foot;
  $('#sd').onclick = e => busy(e.target, async () => { await saveDraft(); toast('Draft saved'); go('purchases'); });
  $('#dd').onclick = async () => { if (!await sure('Delete this entry? This can’t be undone.', 'Delete')) return; await busy(null, async () => { const b = db.batch(); b.delete(col('drafts').doc(D.id)); if (E.count) b.delete(col('counts').doc(D.id)); b.delete(col('photos').doc(D.id)); b.set(col('log').doc(), log('draft', 'Deleted unsaved purchase: ' + (D.supplierName || 'no supplier') + ' bill ' + D.billNo)); await b.commit(); store.del('entry.' + me.staffId); clearTimeout(kt); D = null; go('purchases'); }); };
  if ($('#send')) $('#send').onclick = e => busy(e.target, sendCount);
  if ($('#recall')) $('#recall').onclick = e => busy(e.target, async () => { await col('counts').doc(D.id).delete(); toast('You can change the entry now'); });
  if ($('#askow')) $('#askow').onclick = askOwner;
  if ($('#post')) $('#post').onclick = e => post(e.target);
}
async function saveDraft(){ const { photo, ...d } = D, b = db.batch(); b.set(col('drafts').doc(D.id), { d, by: me.staffId, byName: me.name, at: FV.serverTimestamp() }); if (photo) b.set(col('photos').doc(D.id), { img: photo }); await b.commit(); }
async function sendCount(){
  await saveDraft();
  await col('counts').doc(D.id).set({ status: 'waiting', sentBy: me.staffId, sentByName: me.name, sentAt: FV.serverTimestamp(), supplier: D.supplierName, billNo: D.billNo,
    rows: D.articles.flatMap(a => a.rows.map(r => ({ rid: r.rid, name: a.type === 'Carry bags' ? 'Carry bags' : [a.brand, a.article].filter(Boolean).join(' '), colour: r.colours.join(' / '), mrp: C.num(r.mrp), sizes: Object.keys(r.q).filter(s => C.num(r.q[s])) }))) });
  toast('Sent. Another person can count now');
}
async function askOwner(){
  let t = ''; const v = await ask('<h2>Ask the owner</h2><label>Reason, for example “2 pairs short, supplier will send”<textarea id="rs" rows="3" required></textarea></label><div class="row" style="margin-top:12px"><button class="main" value="yes">Send</button><button value="" formnovalidate>Cancel</button></div>', d => $('#rs', d).oninput = e => t = e.target.value.trim());
  if (!v || !t) return; const c = C.calc(D);
  await busy(null, async () => { await saveDraft(); await col('approvals').doc(D.id).set({ status: 'asked', reason: t, supplier: D.supplierName, billNo: D.billNo, pairs: c.pairs, paperPairs: C.num(D.paperPairs), paperTotal: c.paper, calcTotal: c.total, by: me.staffId, byName: me.name, at: FV.serverTimestamp() }); toast('Sent to the owner'); });
}
async function post(btn){
  const d = D, c = C.calc(d), own = can.owner(), same = c.pairsOk && c.totalOk; let reason = E.appr && E.appr.status === 'yes' && !same ? E.appr.reason : '';
  if (own && !same){ let t = ''; const v = await ask(`<h2>Does not match the paper bill</h2><p>Pairs: ${c.pairs} entered, ${esc(d.paperPairs)} on bill. Total: ${C.money(c.total)} calculated, ${C.money(c.paper)} on bill.</p><label>Reason<textarea id="rs" rows="2" required></textarea></label><div class="row" style="margin-top:12px"><button class="main" value="yes">Save anyway</button><button value="" formnovalidate>Cancel</button></div>`, x => $('#rs', x).oninput = e => t = e.target.value.trim()); if (!v || !t) return; reason = t; }
  if (!await sure(`Add <b>${c.pairs}</b> pairs or pieces from <b>${esc(d.supplierName)}</b>, bill <b>${esc(d.billNo)}</b>, total <b>${C.money(c.paper)}</b> to stock?<br><span class="muted">Only the owner can correct it afterwards.</span>`, 'Add to stock')) return;
  await busy(btn, async () => {
    if (own && !same) await col('approvals').doc(d.id).set({ status: 'yes', reason, supplier: d.supplierName, billNo: d.billNo, pairs: c.pairs, paperPairs: C.num(d.paperPairs), paperTotal: c.paper, calcTotal: c.total, by: me.staffId, byName: me.name, at: FV.serverTimestamp() });
    await loadItems(true);
    const saved = await db.runTransaction(async tx => {
      const pref = col('purchases').doc(d.id), bk = col('billkeys').doc(d.supplierId + '_' + C.key(d.billNo)), cr = col('counters').doc('main');
      const flat = d.articles.flatMap(a => a.rows.map(r => ({ a, r })));
      // Same article and colour already in the shop app: use its code instead of making a second one.
      flat.forEach(z => { z.code = z.a.type === 'Carry bags' ? 'BAG' : z.r.code || (Object.values(items).find(i => C.key(i.article) === C.key(z.a.article) && C.key(i.brand) === C.key(z.a.brand) && i.gender === (z.a.gender || '') && C.colourKey(i.colours) === C.colourKey(z.r.colours)) || {}).code || ''; });
      const codes = [...new Set(flat.map(z => z.code).filter(Boolean))];
      const [ps, bs, cs, ...is] = await Promise.all([tx.get(pref), tx.get(bk), tx.get(cr), ...codes.map(x => tx.get(col('items').doc(x)))]);
      if (ps.exists) throw { message: 'This purchase is already saved' };
      if (bs.exists) throw { message: 'This supplier’s bill number is already entered. Check the bill' };
      const n = cs.exists ? cs.data() : { purchase: 1000, item: 1000, barcode: 10000000 }; n.purchase++;
      const now = {}, costs = {}, fresh = {}; is.forEach((s, i) => now[codes[i]] = s.exists ? s.data() : null);
      const month = d.recDate.slice(0, 7), prices = [];
      const lines = flat.map(z => {
        const { a, r } = z, bag = a.type === 'Carry bags', row = c.rows.find(x => x.rid === r.rid);
        const fk = a.aid + '|' + C.colourKey(r.colours); let code = z.code || fresh[fk]; if (!code){ code = fresh[fk] = 'S' + (++n.item); }
        const was = now[code], info = bag ? { article: 'Carry bag', brand: '', category: 'Carry bags' } : { article: a.article.trim(), brand: a.brand, category: a.category };
        const add = C.addToBatches(was ? was.batches : {}, bag ? { ...r, mrp: 0, sell: 0 } : r, () => String(++n.barcode), { mo: month, p: 'P-' + n.purchase });
        now[code] = { ...(was || {}), type: a.type, ...info, style: a.style || '', gender: a.gender || '', colours: r.colours, sizeList: sizeName(a), rack: a.rack || (was && was.rack) || '', img: a.img || (was && was.img) || '', design: (was && was.design) || a.aid, old: !!((was && was.old) || (r.code && !/^S/.test(r.code))), batches: add.batches, lastPurchase: d.id, updatedAt: FV.serverTimestamp() };
        const k = costs[code] = costs[code] || {}; add.moves.forEach(m => { k[m.id] = k[m.id] || { v: 0, q: 0 }; k[m.id].v += row.real * m.qty; k[m.id].q += m.qty; });
        const name = [info.brand, info.article, r.colours.join('/')].filter(Boolean).join(' ');
        if (!bag && add.moves.some(m => m.old !== C.num(r.sell))) prices.push({ code, name, mrp: C.num(r.mrp), sell: C.num(r.sell), cost: row.real, old: (add.moves.find(m => m.old != null) || {}).old ?? null });
        return { code, name, type: a.type, brand: info.brand, article: info.article, colours: r.colours, qty: row.qty, mrp: bag ? 0 : C.num(r.mrp), sell: bag ? 0 : C.num(r.sell), moves: add.moves.map(({ id, size, qty }) => ({ id, size, qty })) };
      });
      const amount = d.pay.status === 'Paid' ? c.paper : d.pay.status === 'Part paid' ? C.num(d.pay.amount) : 0;
      const rec = { no: 'P-' + n.purchase, supplierId: d.supplierId, supplierName: d.supplierName, billNo: d.billNo.trim(), billDate: d.billDate, recDate: d.recDate, pairs: c.pairs, paperPairs: C.num(d.paperPairs), calcTotal: c.total, paperTotal: c.paper, reason,
        pay: { status: d.pay.status, amount, mode: amount ? d.pay.mode : '', ref: amount ? String(d.pay.ref || '').trim() : '' }, lines, countedByName: E.count && E.count.status === 'done' ? E.count.countedByName : '', by: me.staffId, byName: me.name, at: FV.serverTimestamp() };
      tx.set(pref, rec); tx.set(bk, { purchase: d.id }); tx.set(cr, n);
      tx.set(col('purchase_costs').doc(d.id), { goods: c.goods, off: c.off, gst: c.gst, freight: c.freight, roundOff: c.roundOff, rows: flat.map(z => { const w = c.rows.find(x => x.rid === z.r.rid); return { rate: C.num(z.r.rate), disc: C.num(z.a.disc), gst: C.num(z.a.gst), incl: !!z.a.incl, cost: C.r2(w.cost), real: w.real }; }) });
      Object.keys(costs).forEach(code => { tx.set(col('items').doc(code), now[code]); const k = {}; Object.entries(costs[code]).forEach(([id, v]) => k[id] = { v: FV.increment(C.r2(v.v)), q: FV.increment(v.q) }); tx.set(col('costs').doc(code), { ...k, lastPurchase: d.id }, { merge: true }); });
      tx.delete(col('drafts').doc(d.id));
      tx.set(col('log').doc(), log('purchase', `${rec.no}: ${rec.supplierName}, bill ${rec.billNo}, ${rec.pairs} pairs, ${C.money(rec.paperTotal)}`, { ref: d.id }));
      if (prices.length) tx.set(col('log').doc(), log('price', `${prices.length} new or changed selling prices in ${rec.no}`, { prices }));
      if (amount) tx.set(col('log').doc(), log('payment', `Paid ${rec.supplierName} ${C.money(amount)} by ${rec.pay.mode}${rec.pay.ref ? ', ref ' + rec.pay.ref : ''} (${rec.no})`));
      return rec;
    });
    clearTimeout(kt); store.del('entry.' + me.staffId); D = null; items = null; toast(saved.no + ' saved. Stock added'); go('stickers', saved);
  });
}
/* typing, picking and keyboard in the entry screen */
app.addEventListener('input', e => {
  if (view !== 'entry' || !D) return; const el = e.target, s = el.dataset, { a, r } = find(el);
  if (s.d) D[s.d] = el.value; else if (s.p) D.pay[s.p] = el.value; else if (s.q !== undefined && r) { if (el.value.trim()) r.q[s.q] = el.value.trim(); else delete r.q[s.q]; } else if (s.r && r) r[s.r] = el.value; else if (s.a && a) a[s.a] = s.a === 'incl' ? !!el.value : el.value; else return;
  if (s.a === 'article') searchArt(el, a); keep(); if (el.tagName !== 'SELECT') totals();
});
app.addEventListener('change', async e => {
  if (view !== 'entry' || !D) return; const el = e.target, s = el.dataset, { a, r } = find(el);
  if (el.id === 'ph' && el.files[0]) return busy(null, async () => { D.photo = await shrink(el.files[0]); await col('photos').doc(D.id).set({ img: D.photo }); $('#phs').textContent = 'Photo added'; });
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
  const v = C.tidy(text); if (!v) return ''; const m = C.match(v, lists[name]); if (m.exact) return m.exact;
  if (m.near){ const x = await ask(`<p>Did you mean <b>${esc(m.near)}</b>?</p><div class="row"><button class="main" value="near">Yes, ${esc(m.near)}</button><button value="new">No, add “${esc(v)}”</button><button value="">Cancel</button></div>`); if (x === 'near') return m.near; if (!x) return ''; }
  else if (!await sure(`“${esc(v)}” is not in the list. Add it?`, 'Add')) return '';
  return await busy(null, async () => { const ref = col('lists').doc(name);
    lists[name] = await db.runTransaction(async tx => { const s = await tx.get(ref), L = s.exists ? s.data().items : C.LISTS[name]; const out = L.includes(v) ? L : [...L, v]; tx.set(ref, { items: out }); tx.set(col('log').doc(), log('list', 'Added to ' + name + ': ' + v)); return out; }); return v; }) || '';
}
function searchArt(el, a){
  const box = $('[data-res]', el.closest('[data-aid]')), words = el.value.toLowerCase().split(/\s+/).map(C.key).filter(Boolean);
  if (words.join('').length < 2){ box.classList.add('hidden'); return; }
  const hit = t => { const k = C.key(t); return words.every(w => k.includes(w)); }, mine = Object.values(items || {}).filter(i => i.code !== 'BAG'), codes = new Set(mine.map(i => i.code));
  const L = [...mine.filter(i => hit(i.brand + i.article + (i.colours || []).join('') + i.code)), ...(catalog || []).filter(p => !codes.has(p.id) && hit([p.displayName, p.rawName, p.brand, p.color, p.id].join(' '))).slice(0, 12).map(fromCatalog)].slice(0, 12);
  box.classList.toggle('hidden', !L.length); box.innerHTML = '<div class="muted small" style="padding:6px 12px">Already in the shop? Pick it. If not, keep typing the new name.</div>' + L.map((i, n) => `<button data-hit="${n}">${i.img ? `<img class="th" src="${esc(i.img)}" loading="lazy" alt="">` : '<span class="th"></span>'}<span><b>${esc([i.brand, i.article].filter(Boolean).join(' '))}</b><br><span class="muted small">${esc(i.code)} · ${esc((i.colours || []).join(' / ') || 'colour not set')}</span></span></button>`).join('');
  $$('[data-hit]', box).forEach(b => b.onclick = () => { const i = L[b.dataset.hit]; Object.assign(a, { type: i.type || (['Socks', 'Belts', 'Wallets', 'Kiwi', 'Lace'].includes(i.category) ? 'Accessories' : 'Footwear'), article: i.article, brand: i.brand || '', category: i.category || '', style: i.style || '', gender: i.gender || '', sizes: i.sizeList || '', rack: i.rack || '', img: i.img || '' });
    if (a.type === 'Accessories' && !a.sizes) a.sizes = 'One size'; const bs = Object.values(i.batches || {}), l = bs[bs.length - 1]; let w = a.rows.find(x => !C.qtyOf(x) && !x.code); if (!w){ w = blankRow(); a.rows.push(w); }
    Object.assign(w, { code: i.code, colours: i.colours || [], mrp: l ? String(l.m) : w.mrp, sell: l ? String(l.r) : w.sell }); keep(); redrawArt(a); });
}
app.addEventListener('click', async e => {
  if (view !== 'entry' || !D) return; const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'aa'){ const prev = D.articles[D.articles.length - 1], n = blankArt(); Object.assign(n, { gst: prev.gst, incl: prev.incl, disc: prev.disc }); D.articles.push(n); keep(); drawEntry(); $(`[data-aid="${n.aid}"] [data-a=article]`)?.focus(); return; }
  const act = b.dataset.do; if (!act) return; const { a, r } = find(b);
  if (act === 'delart'){ if (await sure('Remove this article?', 'Remove')){ D.articles = D.articles.filter(x => x !== a); keep(); drawEntry(); } return; }
  if (act === 'addrow') a.rows.push(blankRow());
  if (act === 'copy') a.rows.splice(a.rows.indexOf(r) + 1, 0, { ...r, rid: rid(), code: '', colours: [], q: { ...r.q } });
  if (act === 'del') a.rows = a.rows.filter(x => x !== r);
  if (act === 'colour'){ const v = await pickColours(r.colours); if (!v) return; if (C.colourKey(v) !== C.colourKey(r.colours) && r.colours.length) r.code = ''; r.colours = v; }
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
  if (view !== 'entry' || !D) return; const el = e.target;
  if (e.key === 'Enter' && ['INPUT', 'SELECT'].includes(el.tagName)){ e.preventDefault(); const L = $$('input:not([type=file]),select,.cbtn', app).filter(x => x.offsetParent && x.dataset.set === undefined); const n = L[L.indexOf(el) + 1]; if (n){ n.focus(); if (n.select) n.select(); } }
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key) && el.closest('table.g') && el.tagName === 'INPUT'){
    const td = el.closest('td'), tr = td.parentElement; let t;
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown'){ const o = e.key === 'ArrowUp' ? tr.previousElementSibling : tr.nextElementSibling; t = o && o.children[td.cellIndex]; } else { if (el.value && el.selectionStart !== (e.key === 'ArrowLeft' ? 0 : el.value.length)) return; t = e.key === 'ArrowLeft' ? td.previousElementSibling : td.nextElementSibling; }
    const i = t && $('input', t); if (i){ e.preventDefault(); i.focus(); i.select(); }
  }
});
function shrink(file){ return new Promise((ok, no) => { const i = new Image(); i.onload = () => { let s = Math.min(1, 1600 / Math.max(i.width, i.height)), q = .7, out; do { const c = document.createElement('canvas'); c.width = i.width * s; c.height = i.height * s; c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); out = c.toDataURL('image/jpeg', q); s *= .8; q = .6; } while (out.length > 800000); URL.revokeObjectURL(i.src); ok(out); }; i.onerror = () => no({ message: 'Could not read that photo' }); i.src = URL.createObjectURL(file); }); }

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
VIEWS.approvals = () => {
  app.innerHTML = `<h1>Approvals</h1>${approvals.length ? approvals.map(a => `<div class="card"><b>${esc(a.supplier)}, bill ${esc(a.billNo)}</b><p>${esc(a.byName)}: “${esc(a.reason)}”</p><table><tr><th></th><th>Entered</th><th>On paper bill</th></tr><tr><td>Pairs</td><td>${a.pairs}</td><td>${a.paperPairs}</td></tr><tr><td>Total</td><td>${C.money(a.calcTotal)}</td><td>${C.money(a.paperTotal)}</td></tr></table><div class="row" style="margin-top:12px"><button class="main" data-y="${a.id}">Approve</button><button data-n="${a.id}">Say no</button></div></div>`).join('') : '<div class="card muted">Nothing is waiting for you.</div>'}`;
  const set = (id, status) => busy(null, async () => { const a = approvals.find(x => x.id === id), b = db.batch(); b.update(col('approvals').doc(id), { status, answeredAt: FV.serverTimestamp() }); b.set(col('log').doc(), log('approval', (status === 'yes' ? 'Approved' : 'Refused') + ' purchase with a difference: ' + a.supplier + ', bill ' + a.billNo)); await b.commit(); approvals = approvals.filter(x => x.id !== id); toast(status === 'yes' ? 'Approved' : 'Refused'); go('approvals'); });
  $$('[data-y]').forEach(b => b.onclick = () => set(b.dataset.y, 'yes')); $$('[data-n]').forEach(b => b.onclick = () => set(b.dataset.n, 'no'));
};
VIEWS.today = async day => {
  day = day || today(); const s = await col('log').where('day', '==', day).get(), L = s.docs.map(d => d.data()).sort((a, b) => b.at.toMillis() - a.at.toMillis());
  app.innerHTML = `<div class="row"><h1>Day’s list</h1><span style="flex:1"></span><input type="date" id="dy" value="${day}" max="${today()}" style="width:170px"></div>${L.length ? L.map(l => `<div class="card"><b>${esc(l.text)}</b><br><span class="muted small">${esc(l.byName)}, ${when(l.at)}</span>${l.prices ? `<div class="scroll"><table><tr><th>Code</th><th>Item</th><th class="right">Cost</th><th class="right">MRP</th><th class="right">Selling</th><th class="right">Before</th></tr>${l.prices.map(p => `<tr><td>${esc(p.code)}</td><td>${esc(p.name)}</td><td class="right">${C.money(p.cost)}</td><td class="right">${C.money(p.mrp)}</td><td class="right ${p.sell < p.cost ? 'bad' : ''}">${C.money(p.sell)}</td><td class="right">${p.old == null ? 'new' : C.money(p.old)}</td></tr>`).join('')}</table></div>` : ''}</div>`).join('') : '<div class="card muted">Nothing recorded on this day.</div>'}`;
  $('#dy').onchange = e => go('today', e.target.value);
};

/* ---------- stickers ---------- */
VIEWS.stickers = p => {
  const sizes = { '50 × 25 mm': [50, 25], '38 × 25 mm': [38, 25], '50 × 38 mm': [50, 38], '75 × 38 mm': [75, 38] }; let pick = store.get('sticker', '50 × 25 mm');
  const L = p.lines.filter(l => l.type !== 'Carry bags').flatMap(l => l.moves.map(m => ({ ...l, ...m, n: m.qty })));
  const one = s => { const [w, h] = sizes[pick]; return `<div class="st" style="width:${w}mm;height:${h}mm"><div class="t">${esc(C.shortName(s))}</div><div class="m"><span>Size <b>${esc(s.size)}</b></span><span>MRP <b>${esc(C.money(s.mrp))}</b></span></div>${C.barcodeSvg(s.id)}<div class="c"><span>${s.id}</span><span>${s.sell < s.mrp ? 'Our price ' + esc(C.money(s.sell)) : ''}</span><span>${esc(s.code)}</span></div></div>`; };
  const draw = () => {
    app.innerHTML = `<div class="row"><h1>Stickers for ${esc(p.no)}</h1><span style="flex:1"></span><button data-go="purchases">Done</button></div>${L.length ? `<div class="card"><div class="row"><label>Sticker size<select id="ss" style="width:170px;display:block">${Object.keys(sizes).map(k => `<option ${k === pick ? 'selected' : ''}>${k}</option>`).join('')}</select></label><button class="main" id="pr"></button></div>
      <div class="scroll"><table><tr><th>Item</th><th>Size</th><th>MRP</th><th>Stickers</th></tr>${L.map((s, i) => `<tr><td>${esc(s.name)}</td><td>${esc(s.size)}</td><td>${C.money(s.mrp)}</td><td><input data-n="${i}" value="${s.n}" inputmode="numeric" style="width:76px"></td></tr>`).join('')}</table></div></div><div class="card"><h2>How it looks</h2><div class="preview">${L.slice(0, 3).map(one).join('')}</div></div>` : '<div class="card muted">Carry bags don’t need stickers.</div>'}`;
    if (!L.length) return; const cnt = () => $('#pr').textContent = 'Print ' + L.reduce((a, s) => a + s.n, 0) + ' stickers'; cnt();
    $('#ss').onchange = e => { pick = e.target.value; store.set('sticker', pick); draw(); };
    $$('[data-n]').forEach(i => i.oninput = () => { L[i.dataset.n].n = Math.min(500, Math.max(0, parseInt(i.value, 10) || 0)); cnt(); });
    $('#pr').onclick = () => { const [w, h] = sizes[pick]; $('#print').innerHTML = `<style>@page{size:${w}mm ${h}mm;margin:0}</style>` + L.flatMap(s => Array(s.n).fill(one(s))).join(''); window.print(); };
  }; draw();
};
