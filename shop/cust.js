/* SR Shoes shop app: the customer's points and past bills while billing, and bringing customers in from SiBi. The reading and adding up is in custcore.js. */

/* ---------- while billing ---------- */
const hists = {};
async function loadHist(m){
  try { const L = (await col('bills').where('mobile', '==', m).get()).docs.map(d => d.data()); hists[m] = L; } catch (e){ console.warn('past bills', e.message); return; }
  showHist();
}
const ptsText = c => c && c.pts !== undefined ? `<b>${C.num(c.pts)}</b> points <span class="muted small">(SiBi, ${nice(c.ptsAt)})</span>` : '';
const histRows = L => `<table><tr><th>Date</th><th>Bill</th><th class="right">Value</th><th class="right">Discount</th></tr>${L.map(x => `<tr><td>${nice(x.d)}</td><td>${x.old ? 'SiBi ' + esc(x.no) : `<button class="link" data-go="bill" data-arg="${esc(x.no)}">${esc(x.no)}</button>`}</td><td class="right">${C.money(x.v)}</td><td class="right">${x.off ? C.money(x.off) : '–'}</td></tr>`).join('')}</table>`;
const histSum = h => `<div class="stats"><div class="stat"><span>Bills</span><b>${h.n}</b></div><div class="stat"><span>Bought for</span><b>${C.money(h.v)}</b></div><div class="stat"><span>Last came</span><b>${nice(h.last)}</b></div><div class="stat"><span>Usual discount</span><b>${h.pct}%</b><small>${C.money(h.off)} in all</small></div></div>`;
function showHist(){
  const box = $('#hist'); if (!box || !B) return; const m = B.mobile, c = custs[m], L = hists[m]; box.classList.toggle('hidden', !L || !c); if (!L || !c){ box.innerHTML = ''; return; }
  const h = Cust.history(c, L), p = ptsText(c);
  box.innerHTML = h.n || p ? `<div class="row"><h2>${esc(c.name || B.name || 'This customer')}</h2><span style="flex:1"></span>${p}</div>${h.n ? histSum(h) + `<div class="scroll" id="hl">${histRows(h.L.slice(0, 5))}</div>${h.n > 5 ? `<button class="link" id="hm2">Show all ${h.n} bills</button>` : ''}` : '<p class="muted">No past bills found.</p>'}` : '<p class="muted">New customer: no past bills found for this number.</p>';
  if ($('#hm2')) $('#hm2').onclick = () => { $('#hl').innerHTML = histRows(h.L.slice(0, 200)); $('#hm2').remove(); };
}
/* Typing a name finds customers brought in from SiBi. The number is shown in full only after picking. */
let nameT = 0;
function findName(text){
  clearTimeout(nameT); const box = $('#cfound'), k = C.key(text); if (!box) return; if (k.length < 3 || /^\d{10}$/.test(B.mobile) || offNow()){ box.innerHTML = ''; return; }
  nameT = setTimeout(async () => { const b = B; try {
    const L = (await col('customers').where('key', '>=', k).where('key', '<', k + '\uf8ff').limit(6).get()).docs.map(d => d.data()); if (view !== 'billing' || B !== b || C.key(B.name) !== k || !$('#cfound')) return;
    $('#cfound').innerHTML = L.map((c, i) => `<button type="button" class="chip" data-cf="${i}">${esc(c.name)} ${Cust.hide(c.mobile)}</button>`).join('');
    $$('[data-cf]').forEach(x => x.onclick = () => { const c = L[x.dataset.cf]; B.mobile = $('#mobile').value = c.mobile; B.name = $('#cname').value = c.name; $('#cfound').innerHTML = ''; changed(); loadCust(c.mobile); });
  } catch (e){ console.warn('find customer', e.message); } }, 350);
}
/* The points printed on the bill are the ones known when it was made. */
const ptsOn = m => { const c = custs[m]; return m && c && c.pts !== undefined ? { pts: { n: C.num(c.pts), at: c.ptsAt } } : {}; };

/* ---------- bringing them in, owner only ---------- */
VIEWS.custimport = async () => {
  if (!can.owner() || offNow()) return go('home'); let F = null, P = null;
  app.innerHTML = `<h1>Customers from SiBi</h1><div class="card"><p>Two lists can be brought in, one after the other. Copy everything in Excel and paste it here:</p><ol><li><b>Customer list with points</b>: mobile number, name, points.</li><li><b>Sales report</b> for a long time, for example the last 12 months: gives each customer’s past bills.</li></ol><p class="muted">You see the result first. It can be done again with a newer list: points are replaced and no bill is added twice. SiBi itself is not changed, and stock and udhaar stay as they are.</p>
    <label>Points are as on<input type="date" id="pd" value="${today()}" max="${today()}"></label><label>Paste here<textarea id="px" rows="5" spellcheck="false"></textarea></label></div><div id="cols"></div><div id="res"></div>`;
  const clear = () => { P = null; $('#res').innerHTML = ''; };
  const draw = () => { clear(); if (!F || !F.rows.length){ $('#cols').innerHTML = ''; return; }
    $('#cols').innerHTML = `<div class="card"><h2>${F.kind === 'sales' ? 'Sales report' : 'Customer list'}, ${F.rows.length} rows. Check the columns</h2><div class="grid"><label>This is<select id="kd"><option value="list">Customer list with points</option><option value="sales" ${F.kind === 'sales' ? 'selected' : ''}>Sales report</option></select></label>${Cust.FIELDS[F.kind].map(([k, t, must]) => `<label>${t}${must ? ' *' : ''}<select data-c="${k}"><option value="">Not in the list</option>${F.head.map((h, i) => `<option value="${i}" ${F.guess[k] === i ? 'selected' : ''}>${esc(h || 'Column ' + (i + 1))}${F.rows[0][i] ? ': ' + esc(String(F.rows[0][i]).slice(0, 24)) : ''}</option>`).join('')}</select></label>`).join('')}</div><button class="main" id="ck">Check</button></div>`;
    $('#kd').onchange = e => { F.kind = e.target.value; draw(); }; $$('[data-c]').forEach(s => s.onchange = () => { F.guess[s.dataset.c] = s.value === '' ? undefined : +s.value; clear(); }); $('#ck').onclick = check; };
  $('#px').oninput = e => { F = Cust.read(e.target.value); draw(); }; $('#pd').onchange = clear;
  function check(){
    const miss = Cust.FIELDS[F.kind].filter(([k, , must]) => must && F.guess[k] === undefined); if (miss.length) return toast('Pick the column for: ' + miss.map(x => x[1]).join(', '), true);
    P = Cust.plan(F, today()); const s = P.stats, b = P.bad, sales = F.kind === 'sales', top = Object.entries(P.out).slice(0, 5);
    $('#res').innerHTML = `<div class="card"><h2>Result, nothing saved yet</h2><p><b>${s.customers}</b> customers${sales ? `, <b>${s.bills}</b> bills worth <b>${C.money(s.value)}</b>` : F.guess.pts === undefined ? '. <span class="bad">No points column picked</span>' : `, <b>${s.points}</b> points in all`}.</p>
      <ul>${b.mobile ? `<li>${b.mobile} rows left out: no proper mobile number</li>` : ''}${b.date ? `<li>${b.date} rows left out: the date could not be read</li>` : ''}${b.amount ? `<li>${b.amount} rows left out: the amount could not be read</li>` : ''}${b.points ? `<li>${b.points} rows: the points could not be read</li>` : ''}${s.twice ? `<li>${s.twice} ${sales ? 'bills were in the list twice, taken once' : 'rows with a number that is already there; their points were added together'}</li>` : ''}</ul>
      <div class="scroll"><table><tr><th>Name</th><th>Mobile</th><th class="right">${sales ? 'Bills' : 'Points'}</th></tr>${top.map(([m, c]) => `<tr><td>${esc(c.name || '–')}</td><td>${m}</td><td class="right">${sales ? Object.keys(c.bills).length : c.pts ?? '–'}</td></tr>`).join('')}</table></div>${s.customers > 5 ? '<p class="muted">The first 5 are shown. Compare them with SiBi.</p>' : ''}${s.customers ? '<button class="main" id="sv">Save these customers</button>' : ''}</div>`;
    if ($('#sv')) $('#sv').onclick = e => save(e.target);
  }
  async function save(btn){
    const L = Object.entries(P.out), s = P.stats, sales = F.kind === 'sales', at = $('#pd').value || today(); if (!await sure(`Save <b>${s.customers}</b> customers?`, 'Save')) return;
    await busy(btn, async () => { let i = 0; try {
      for (; i < L.length; i += 50){ btn.textContent = `Saving ${i} of ${L.length}`; const part = L.slice(i, i + 50);
        await allOrNothing(async tx => { const now = await Promise.all(part.map(([m]) => tx.get(col('customers').doc(m))));
          part.forEach(([m, c], j) => { const w = now[j].exists ? now[j].data() : null, name = (w && w.name) || c.name || m; // udhaar, limit and a name typed in the app are never touched
            tx.set(col('customers').doc(m), { ...(w ? {} : { mobile: m, limit: 0, bal: 0, last: '', at: FV.serverTimestamp() }), name, key: C.key(name), ...(c.pts !== undefined ? { pts: c.pts, ptsAt: at } : {}), ...(c.bills ? { sibiBills: c.bills } : {}) }, { merge: true }); }); }); }
      await col('log').add(log('customers', sales ? `Past bills from SiBi: ${s.bills} bills of ${s.customers} customers` : `Customers from SiBi: ${s.customers}, ${s.points} points as on ${nice(at)}`)); toast(`Saved. Customers: ${s.customers}`); Object.keys(custs).forEach(k => delete custs[k]); go('custimport'); }
      catch (e){ throw { message: `Stopped after ${i} customers. ${e.code === 'resource-exhausted' ? 'The free daily limit of the database is used up. Paste the same list again tomorrow' : why(e) + '. Press Save again'}; nothing is added twice` }; } });
  }
};
