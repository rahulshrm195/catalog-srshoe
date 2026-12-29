/* SR Shoes shop app: brings the old SiBi stock in with the barcodes already on the boxes. Owner only.
   It writes only items that came from SiBi. It can be repeated with a newer file: the stock is set, never added. */
VIEWS.oldstock = async () => {
  if (!can.owner() || offNow()) return go('home');
  await Promise.all([loadCatalog(), loadItems(true)]); const cn = await col('counters').doc('main').get(); if (view !== 'oldstock') return;
  const next = ((cn.exists && cn.data().barcode) || 10000000) + 1, local = new Date(Date.now() + 19800000).toISOString().slice(0, 16); let F = null, P = null, cut = 0;
  app.innerHTML = `<h1>Old stock from SiBi</h1><div class="card"><p>In SiBi, export the stock list with barcodes to Excel. In Excel select everything, copy, and paste it here. You see the result first; nothing is saved until you press the last button.</p>
    <div class="box">Do this when the shop is closed and the shop PC shows no unsent bills. Codes that were also bought in this app are left out, so no pair is added twice.</div>
    <label>When was the file made?<input type="datetime-local" id="ct" value="${local}" max="${local}"></label><label>Paste here<textarea id="px" rows="5" spellcheck="false"></textarea></label></div><div id="cols"></div><div id="res"></div>`;
  const list = (t, L, tone) => L.length ? `<div class="card scroll"><h2>${t}: ${L.length}</h2><table><tr><th>Code</th><th>Barcode</th><th>Name</th><th>What</th></tr>${L.slice(0, 200).map(x => `<tr><td>${esc(x.code)}</td><td>${esc(x.bar)}</td><td>${esc(x.name)}</td><td>${esc(x.text)}</td></tr>`).join('')}</table>${L.length > 200 ? `<p class="muted">First 200 of ${L.length}.</p>` : ''}</div>` : '';
  const drawCols = () => { P = null; $('#res').innerHTML = ''; $('#cols').innerHTML = !F || !F.rows.length ? '' : `<div class="card"><h2>${F.rows.length} rows. Check the columns</h2><div class="grid">${Old.FIELDS.map(([k, t, must]) => `<label>${t}${must ? ' *' : ''}<select data-c="${k}"><option value="">Not in the file</option>${F.head.map((h, i) => `<option value="${i}" ${F.guess[k] === i ? 'selected' : ''}>${esc(h || 'Column ' + (i + 1))}${F.rows[0][i] ? ': ' + esc(String(F.rows[0][i]).slice(0, 24)) : ''}</option>`).join('')}</select></label>`).join('')}</div><p class="muted small">If the sticker shows the item code as its barcode, pick the same column for both.</p><button class="main" id="ck">Check</button></div>`;
    $$('[data-c]').forEach(s => s.onchange = () => { F.guess[s.dataset.c] = s.value === '' ? undefined : +s.value; P = null; $('#res').innerHTML = ''; }); if ($('#ck')) $('#ck').onclick = e => busy(e.target, check); };
  $('#px').oninput = e => { F = Old.parse(e.target.value); drawCols(); }; $('#ct').onchange = () => { P = null; $('#res').innerHTML = ''; };
  async function check(){
    const miss = Old.FIELDS.filter(([k, , must]) => must && F.guess[k] === undefined); if (miss.length) throw { message: 'Pick the column for: ' + miss.map(x => x[1]).join(', ') };
    cut = Date.parse($('#ct').value + ':00+05:30'); if (!cut || cut > Date.now() + 6e4) throw { message: 'Type when the file was made' }; 
    // Bills made in the app after the file: SiBi's figure does not know them yet. By the PC's own time, because a bill made without internet is sent later.
    const shot = () => JSON.stringify(Object.values(items).map(i => Object.values(i.batches || {}).map(b => b.q))); let sold, was = ''; await loadItems(true);
    for (let i = 0; was !== (was = shot()); i++){ if (i === 4) throw { message: 'Bills are being made right now. Do this when the shop is closed' }; sold = {}; (await col('bills').where('madeAt', '>', new Date(cut).toISOString()).get({ source: 'server' })).docs.map(d => d.data()).filter(Bill.counts).forEach(b => Object.values(b.sold || {}).forEach(s => Object.entries(s).forEach(([k, q]) => sold[k] = (sold[k] || 0) + q))); await loadItems(true); } // read again until nothing was sold in between
    P = Old.plan(F.rows, F.guess, { items, sold, next }); P.was = Object.fromEntries(Object.values(items).flatMap(i => Object.entries(i.batches || {}).map(([k, b]) => [k, b.q]))); const s = P.stats, inCat = Object.keys(P.items).filter(c => catalog.some(p => p.id === c)).length;
    $('#res').innerHTML = `<div class="card"><h2>Result, nothing saved yet</h2><p>Coming in: <b>${s.items}</b> item codes, <b>${s.bars}</b> barcodes, <b>${s.pairs}</b> pairs. Found in the customer catalog, with photo and category: ${inCat} of ${s.items}. Rows left out: <b>${P.bad.length}</b>.</p><p class="muted">Compare the pairs with SiBi’s own total, and scan a few boxes after saving.</p>${s.items ? '<button class="main" id="sv">Save this stock</button>' : ''}</div>${list('Left out', P.bad)}${list('Please check', P.notes)}`;
    if ($('#sv')) $('#sv').onclick = e => save(e.target);
  }
  async function save(btn){
    if (!await sure(`Set the stock of <b>${P.stats.items}</b> old items to <b>${P.stats.pairs}</b> pairs?${P.bad.length ? ` Rows left out: ${P.bad.length}.` : ''}`, 'Save this stock')) return;
    await busy(btn, async () => { try { const L = Object.values(P.items), T = FV.serverTimestamp(); let done = 0, left = [];
      for (let i = 0; i < L.length; i += 20){ const part = L.slice(i, i + 20); btn.textContent = `Saving ${i} of ${L.length}`; let late = [];
        await allOrNothing(async tx => { late = []; const now = await Promise.all(part.map(x => tx.get(col('items').doc(x.code))));
          now.forEach((d, j) => { const x = part[j], w = d.exists ? d.data() : {}, old = w.batches || {}, batches = {}; if (Object.values(old).some(b => !b.old)) return late.push(x.code); // bought in the app a moment ago
            // a sale made since the check moves the figure by the same pairs
            Object.entries(x.batches).forEach(([k, b]) => batches[k] = { ...b, q: b.q + (old[k] ? old[k].q - (P.was[k] || 0) : 0) });
            const p = catalog.find(c => c.id === x.code), f = p ? fromCatalog(p) : {}, it = w.article ? {} : { type: 'Footwear', article: f.article || x.name || x.code, brand: f.brand || (C.match(x.brand || '', lists.brands).exact || ''), category: f.category || (categories.includes(x.cat) ? x.cat : ''), style: '', gender: f.gender || '', colours: f.colours || [], sizeList: '', rack: '', img: f.img || '', design: '', lastPurchase: '' };
            tx.set(col('items').doc(x.code), { ...w, ...it, old: true, batches: { ...old, ...batches }, updatedAt: T });
            const cost = Object.fromEntries(Object.entries(x.cost).map(([k, c]) => { const q = Math.max(1, x.batches[k].q); return [k, { v: C.r2(c * q), q }]; })); if (Object.keys(cost).length) tx.set(col('costs').doc(x.code), cost, { merge: true }); }); });
        left.push(...late); done += part.length - late.length; }
      await col('log').add(log('oldstock', `Old stock from SiBi: ${done} items, ${P.stats.pairs} pairs, file of ${new Date(cut).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}. ${P.bad.length + left.length} left out`));
      toast(`Saved. Items: ${done}${left.length ? `. Left out, bought in the app just now: ${left.join(', ')}` : ''}`); go('stock'); }
      catch (e){ throw { message: `Stopped. ${why(e)}. Press Check again; what was already saved is not added twice` }; } finally { P = null; items = null; index = null; if ($('#res')) $('#res').innerHTML = ''; } });
  }
};
