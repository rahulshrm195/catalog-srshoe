#!/usr/bin/env node
/* Puts a backup file of the shop app into a LOCAL TEST COPY of the database, to prove that it can be brought back.
   It refuses to run against anything that is not on this computer, so it can never touch the real database.
   Use: FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node restore.js "SR Shoes backup 2026-12-29.json" */
const fs = require('fs'), path = require('path'), C = require(path.join(process.env.SHOP_DIR || path.join(__dirname, '..'), 'core.js')), host = process.env.FIRESTORE_EMULATOR_HOST || '';
if (!/^(127\.0\.0\.1|localhost):\d+$/.test(host)){ console.error('Stopped: this tool only writes to a test copy on this computer (FIRESTORE_EMULATOR_HOST).'); process.exit(2); }
const J = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), P = 'projects/' + (process.env.PROJECT || 'sr-shoes') + '/databases/(default)', A = J.areas;
const val = v => v === null ? { nullValue: null } : Array.isArray(v) ? { arrayValue: { values: v.map(val) } } : typeof v === 'object' ? (Object.keys(v).length === 1 && typeof v.time === 'string' && /^\d{4}-.*Z$/.test(v.time) ? { timestampValue: v.time } : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, val(x)])) } }) : typeof v === 'string' ? { stringValue: v } : typeof v === 'boolean' ? { booleanValue: v } : Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
// Which article has which code, and which supplier bills are entered. Until the new rules are published the app can't read these, so they are worked out again.
if (!A.billkeys) A.billkeys = Object.fromEntries(Object.entries(A.purchases || {}).filter(([, p]) => !p.cancelled && p.billKey).map(([id, p]) => [p.billKey, { purchase: id }]));
if (!A.itemkeys){ A.itemkeys = {}; const first = {}, num = p => +String(p.no).replace(/\D/g, ''), add = (k, code) => A.itemkeys[k] = A.itemkeys[k] || { code, purchase: first[code][0] };
  const all = [...Object.values(A.fixes || {}).map(f => [f.purchase, f.before]), ...Object.entries(A.purchases || {})]; // with every earlier version of a corrected purchase
  all.sort((a, b) => num(a[1]) - num(b[1])).forEach(([id, p]) => (p.codes || []).forEach(c => first[c] = first[c] || [id, num(p)]));
  const L = Object.entries(A.items || {}).filter(([c, i]) => i.type !== 'Carry bags' && first[c]).sort((a, b) => first[a[0]][1] - first[b[0]][1] || a[0].length - b[0].length || (a[0] < b[0] ? -1 : 1));
  L.forEach(([code, i]) => add(C.itemKey(i, i.colours), code));
  // names an article had before a correction still lead to the same code
  all.flatMap(([, p]) => p.lines || []).forEach(l => { const i = (A.items || {})[l.code]; if (i && i.type !== 'Carry bags' && first[l.code]) add(C.itemKey({ ...i, type: l.type, brand: l.brand, article: l.article }, l.colours), l.code); }); }
(async () => {
  const docs = Object.entries(A).flatMap(([n, L]) => Object.entries(L).map(([id, d]) => ({ update: { name: `${P}/documents/erp_${n}/${id}`, fields: val(d).mapValue.fields } })));
  Object.entries(J.catalog || {}).forEach(([id, d]) => docs.push({ update: { name: `${P}/documents/catalog_products/${id}`, fields: val(d).mapValue.fields } }));
  for (let i = 0; i < docs.length; i += 200){ const r = await fetch(`http://${host}/v1/${P}/documents:commit`, { method: 'POST', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ writes: docs.slice(i, i + 200) }) }); if (!r.ok) throw Error(await r.text()); }
  console.log(`${docs.length} records restored`); const u = ((J.pc || {}).unsent || []).length; if (u) console.log(`${u} bills in the file were never sent. Send them with “Send bills from a file” in Settings`);
})().catch(e => { console.error(e.message); process.exit(1); });
