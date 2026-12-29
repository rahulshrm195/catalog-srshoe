/* What the shop PC keeps by itself, so billing never waits for the internet: items without purchase costs, bills, open bills. */
const Box = (() => {
  let db; const STORES = { items: 'code', cat: 'id', bills: 'no', open: 'id', out: 'n', meta: 'k' };
  const open = () => db ? Promise.resolve(db) : new Promise((ok, no) => {
    const r = indexedDB.open('sr-shop', 1);
    r.onupgradeneeded = () => Object.entries(STORES).forEach(([s, keyPath]) => r.result.createObjectStore(s, { keyPath, autoIncrement: s === 'out' }));
    r.onsuccess = () => { db = r.result; db.onclose = () => db = null; ok(db); }; r.onerror = () => no({ message: 'This browser can’t keep bills on the PC: ' + r.error.message });
  });
  /* One all-or-nothing write. "strict": it is on the disk, not only in memory, before we go on. */
  async function tx(stores, fn){ const d = await open(); return new Promise((ok, no) => {
    const t = d.transaction(stores, 'readwrite', { durability: 'strict' }); let out; const fail = () => no({ message: 'Could not save on this PC: ' + ((t.error || {}).message || 'unknown reason') });
    t.oncomplete = () => ok(out); t.onabort = fail; t.onerror = fail; fn(Object.fromEntries(stores.map(s => [s, t.objectStore(s)])), v => out = v, t); }); }
  const read = async (s, fn) => { const d = await open(); return new Promise((ok, no) => { const r = fn(d.transaction(s).objectStore(s)); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); };
  return { tx, all: s => read(s, x => x.getAll()), get: (s, k) => read(s, x => x.get(k)),
    put: (s, rows) => tx([s], o => [].concat(rows).forEach(r => o[s].put(r))), del: (s, k) => tx([s], o => o[s].delete(k)),
    replace: (s, rows) => tx([s], o => { o[s].clear(); rows.forEach(r => o[s].put(r)); }),
    meta: async (k, v) => v === undefined ? ((await read('meta', x => x.get(k))) || {}).v : tx(['meta'], o => o.meta.put({ k, v })),
    push: (k, x) => tx(['meta'], o => { const g = o.meta.get(k); g.onsuccess = () => o.meta.put({ k, v: [...((g.result || {}).v || []), x].slice(-2000) }); }),
    drop: (k, f) => tx(['meta'], o => { const g = o.meta.get(k); g.onsuccess = () => o.meta.put({ k, v: ((g.result || {}).v || []).filter(x => !f(x)) }); }),
    /* A practice bill gets its own number and goes only into the practice list. Nothing here is ever sent as a bill. */
    savePractice: (rec, openId) => tx(['meta', 'open'], (o, done) => { const g = o.meta.get('practice'); g.onsuccess = () => { const p = (g.result || {}).v || { last: 0, list: [] }; p.last++; rec.no = 'PRACTICE-' + p.last; p.list = [...p.list, rec].slice(-300); o.meta.put({ k: 'practice', v: p }); o.open.delete(openId); done(rec); }; }),
    /* Gives the bill the next number and stores it, in one step: no number is skipped or used twice, even if the power goes. */
    saveBill: (rec, openId) => tx(['meta', 'bills', 'out', 'open'], (o, done, t) => { const g = o.meta.get('till'); g.onsuccess = () => {
      const m = g.result && g.result.v; if (!m) return t.abort(); m.last++; rec.series = m.series; rec.seq = m.last; rec.no = m.series + '-' + m.last; rec.device = m.device;
      o.meta.put({ k: 'till', v: m }); o.bills.put(rec);
      if (rec.back && rec.back.no){ const w = o.bills.get(rec.back.no); w.onsuccess = () => { const b = w.result; if (!b) return; b.ret = b.ret || {}; Object.entries(rec.back.q).forEach(([k, q]) => b.ret[k] = (b.ret[k] || 0) + q); b.retTotal = (b.retTotal || 0) + rec.back.total; b.lastRet = rec.no; o.bills.put(b); }; } // so the same pair can't come back twice without internet either
      o.out.add({ type: 'bill', no: rec.no }); o.open.delete(openId); done(rec); }; }) };
})();
