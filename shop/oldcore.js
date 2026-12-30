/* Old stock from SiBi: reads the rows copied from Excel and works out what to bring in. Nothing is written here. */
(function (root) {
  const C = typeof module !== 'undefined' ? require('./core.js') : root.Core;
  const FIELDS = [['bar', 'Barcode on the sticker', true], ['code', 'Item code', true], ['name', 'Name', true], ['size', 'Size', true], ['qty', 'Stock quantity', true], ['rate', 'Selling price', true], ['mrp', 'MRP'], ['cost', 'Purchase cost'], ['brand', 'Brand'], ['cat', 'Category']];
  const ALIAS = { bar: ['barcode', 'barcodeno', 'barcodenumber', 'ean', 'stickerno'], code: ['code', 'itemcode', 'productcode', 'codeno'], name: ['name', 'itemname', 'productname'], size: ['size', 'desc', 'description'], qty: ['stock', 'closingstock', 'qty', 'quantity', 'balance'], rate: ['rate', 'salerate', 'sellingprice', 'saleprice'], mrp: ['mrp'], cost: ['cost', 'purchaserate', 'purchaseprice', 'costprice'], brand: ['brand', 'company'], cat: ['category', 'group', 'itemgroup'] };
  // Same rule as the customer catalog: N100X8 is item N100 in size 8.
  const baseCode = code => String(code).trim().replace(/X(\d+(\.\d+)?(K|XL)?|XXL|XL|[SML])$/i, '').toUpperCase();
  function sizeOf(text, code){
    const t = String(text ?? '').trim(), m = t.match(/(\d+(?:\.\d+)?)(\s*K)?\s*$/i); if (m) return m[1] + (m[2] ? 'K' : '');
    const x = String(code).trim().match(/X(\d+(?:\.\d+)?K?|XXL|XL|[SML])$/i); return x ? x[1].toUpperCase() : /^(XS|S|M|L|XL|XXL|free size)$/i.test(t) ? t : '';
  }
  // Codes whose ending is not the real size (SiBi's list of 30 Dec 2026). Without a size here, SiBi's name and size columns disagree: ask.
  const ODD = Object.fromEntries('N7549X5:3 N7549X3:5 N7481X11:11K N7481X12:12K N7481X13:13K N7469X14:1 N7473X11:11K N7473X12:12K N7473X13:13K N7654X5:4 N7654X7:5 N7654X8:7 N4641X10:1 N050X12K N050X13K N5895X10:1 N6014X6:7 N5208X5:10 N1759X17:19 N1767X13:12 N693X6 N693X7 N693X8 N693X9 N1687X7:5 N3275X10:9 N2051X7:9 N2541X9:10 N2548X8:9 N3260X7K:8K N3261X7K:9K N7607X10:6 N6824X10:6 N6038X11:10 N5160X8:9 N3384X9:9K N8250X9 N7698X81:8 N6571X6:10 N7369X9:8 N7369X8:9 N7974X4:2 N7974X2:3 N7974X3:4 N6656X11:11K N6656X12:12K N6656X13:13K N8704X11:11K N8704X12:12K N8704X13:13K N8711X11:11K N8711X12:12K N8711X13:13K N1207X37 N1207X39 N1207X40 N1119X38 N1119X39 N1119X40 N1119X41 N2254X36:37 N223X4 N223X5 N223X6 N223X7 N250X37 N250X38 N250X39'.split(' ').map(x => { const [c, z] = x.split(':'); return [c, z || '']; }));
  const stickerSize = code => { const c = String(code).trim().toUpperCase(); return c in ODD ? ODD[c] : sizeOf('', c); };
  function cells(text){ // copied from Excel: tabs between cells, quotes round a cell that has a line break
    const rows = [[]]; let cell = '', q = false, s = String(text || '').replace(/\r\n?/g, '\n');
    for (let i = 0; i < s.length; i++){ const ch = s[i]; if (q){ if (ch === '"' && s[i + 1] === '"'){ cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; } else if (ch === '"' && !cell) q = true; else if (ch === '\t' || ch === '\n'){ rows[rows.length - 1].push(cell.trim()); cell = ''; if (ch === '\n') rows.push([]); } else cell += ch; }
    rows[rows.length - 1].push(cell.trim()); return rows;
  }
  function parse(text){
    const L = cells(text).filter(r => r.some(Boolean)), hits = r => r.filter(c => Object.values(ALIAS).some(a => a.includes(C.key(c)))).length;
    let h = -1, best = 1; L.slice(0, 15).forEach((r, i) => { if (hits(r) > best){ best = hits(r); h = i; } });
    const head = h < 0 ? (L[0] || []).map((_, i) => 'Column ' + (i + 1)) : L[h], guess = {}; if (h >= 0) Object.entries(ALIAS).forEach(([k, a]) => { const i = a.map(x => head.findIndex(c => C.key(c) === x)).find(i => i >= 0); if (i !== undefined) guess[k] = i; });
    // SiBi puts the MRP heading over an empty column: take the filled column without a heading right after it
    const body = L.slice(h + 1), full = i => body.some(r => r[i]);
    if (h >= 0) Object.keys(guess).forEach(k => { let i = guess[k]; if (full(i)) return; while (++i < Math.max(...body.map(r => r.length), 0) && !head[i]) if (full(i)){ guess[k] = i; return; } });
    return { head, rows: body, guess };
  }
  /* items: what the app has now. sold: { barcode: pairs sold in the app after the file was made }. next: the app's next sticker number. */
  function plan(rows, col, { items = {}, sold = {}, next = 10000001 } = {}){
    const bad = [], notes = [], seen = {}, owner = {}, out = {}, skipped = new Set(), at = (r, k) => col[k] === undefined || col[k] === '' ? '' : String(r[col[k]] ?? '').trim(), n = s => C.num(String(s).replace(/[₹,\s]/g, ''));
    Object.values(items).forEach(i => Object.keys(i.batches || {}).forEach(b => owner[b] = i.code));
    const mine = c => items[c] && Object.values(items[c].batches || {}).some(b => !b.old), no = (r, text) => bad.push({ code: at(r, 'code'), bar: at(r, 'bar'), name: at(r, 'name'), text });
    rows.forEach(r => {
      const raw = at(r, 'code'), bar = at(r, 'bar').toUpperCase(), code = baseCode(raw), qt = at(r, 'qty'), q = n(qt);
      if (!raw && !bar) return; // a total line or an empty line
      if (!raw) return no(r, 'No item code'); if (!bar) return no(r, 'No barcode');
      if (/^\d(\.\d+)?E\+\d+$/.test(bar)) return no(r, 'Excel has shortened this barcode. Make the column “Text” in Excel and copy again');
      if (!/^[A-Z0-9-]{3,30}$/.test(bar)) return no(r, 'This barcode has a space or a sign the app can’t use');
      if (!/^[A-Z0-9_.-]{1,40}$/.test(code)) return no(r, 'This item code has a sign the app can’t use');
      if (/^S\d+$/.test(code) || code === 'BAG') return no(r, 'This item code is like the app’s own codes');
      if (/^\d{8}$/.test(bar) && +bar >= next && +bar < 20000000) return no(r, 'This barcode could be given to a new sticker later');
      if (!/^-?\d+(\.0+)?$/.test(qt.replace(/,/g, ''))) return no(r, qt ? 'The quantity is not a whole number' : 'No quantity');
      if (mine(code)){ skipped.add(code); return no(r, 'Also bought in this app. Count these pairs and correct the stock by hand, so nothing is added twice'); }
      if (owner[bar] && owner[bar] !== code) return no(r, `This barcode is already on ${owner[bar]}`);
      const x = { code, bar, s: sizeOf(at(r, 'size'), raw), q, m: n(at(r, 'mrp')), r: n(at(r, 'rate')) || n(at(r, 'mrp')), cost: n(at(r, 'cost')), name: at(r, 'name'), brand: at(r, 'brand'), cat: at(r, 'cat'), row: r }; (seen[bar] = seen[bar] || []).push(x);
    });
    Object.entries(seen).forEach(([bar, L]) => { const x = L[0];
      if (L.some(y => y.code !== x.code || y.s !== x.s || y.r !== x.r || y.m !== x.m)) return L.forEach(y => no(y.row, 'The same barcode is on different items, sizes or prices'));
      const q = L.reduce((t, y) => t + y.q, 0), note = t => notes.push({ code: x.code, bar, name: x.name, text: t }); if (L.length > 1) note(`${L.length} lines with this barcode were added together`);
      if (q < 0) note(`SiBi shows ${q}. Brought in as 0`); if (!x.s) note('No size found'); if (!x.r) note('No selling price: it must be typed on the bill'); if (x.m && x.r > x.m) note('Selling price is more than the MRP');
      const it = out[x.code] = out[x.code] || { code: x.code, name: x.name, brand: x.brand, cat: x.cat, batches: {}, cost: {} }, s = sold[bar] || 0; if (s) note(`${s} sold in the app after the file was made, so ${Math.max(0, q)} − ${s}`);
      it.batches[bar] = { s: x.s || 'No size', m: x.m, r: x.r, q: Math.max(0, q) - s, mo: '', p: 'OLD', old: true }; if (x.cost) it.cost[bar] = x.cost; });
    // An earlier import had it, this file does not
    Object.values(items).forEach(i => { if (skipped.has(i.code) || mine(i.code)) return; Object.entries(i.batches || {}).forEach(([bar, b]) => { if (!b.old || (out[i.code] && out[i.code].batches[bar]) || bad.some(x => x.bar.toUpperCase() === bar)) return; const it = out[i.code] = out[i.code] || { code: i.code, keep: true, batches: {}, cost: {} }, s = sold[bar] || 0; it.batches[bar] = { ...b, q: -s }; if (b.q !== -s) notes.push({ code: i.code, bar, name: i.article || '', text: `Not in this file any more. Set from ${b.q} to ${-s}` }); }); });
    const L = Object.values(out), B = L.flatMap(i => Object.values(i.batches));
    return { items: out, bad, notes, stats: { items: L.length, bars: B.length, pairs: B.reduce((t, b) => t + b.q, 0), rows: rows.length } };
  }
  const api = { stickerSize, FIELDS, cells, parse, plan, baseCode, sizeOf };
  if (typeof module !== 'undefined') module.exports = api; else root.Old = api;
})(typeof self !== 'undefined' ? self : this);
