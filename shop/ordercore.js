/* SR Shoes shop app: purchase order calculations, with no screen or database code, so they can be tested alone. */
(function(root){
const C = root.Core || require('./core.js');
const LISTS = Object.fromEntries(Object.entries(C.SIZE_LISTS).filter(([k]) => k !== 'Carry bag'));
/* "3-8", "6 to 10", "8K-5" or one size, as staff write it in the book -> the sizes, from the list that fits who the shoe is for. */
function span(text, gender){
  const m = String(text ?? '').toUpperCase().replace(/\s/g, '').match(/^([0-9A-Z]+?)(?:(?:-|–|TO)([0-9A-Z]+))?$/); if (!m) return null;
  const a = m[1], b = m[2] || a, first = C.SIZE_FOR[gender], names = [...(first ? [first] : []), ...Object.keys(LISTS).filter(n => n !== first)];
  for (const n of names){ const L = LISTS[n], i = L.indexOf(a), j = L.indexOf(b); if (i >= 0 && j >= i) return { list: n, sizes: L.slice(i, j + 1) }; }
  return null;
}
/* "1" = one pair of every size; "1-2-2-2-1" = a set, one figure per size. */
function fill(text, sizes){
  const p = String(text ?? '').trim().split(/[-,\s]+/).filter(Boolean); if (!p.length || p.some(x => !/^\d{1,3}$/.test(x))) return null;
  if (p.length !== 1 && p.length !== sizes.length) return null;
  return Object.fromEntries(sizes.map((s, i) => [s, +(p.length === 1 ? p[0] : p[i])]).filter(x => x[1]).map(([s, n]) => [s, String(n)]));
}
const shades = text => String(text ?? '').split(/[,;+]/).map(C.tidy).filter(Boolean);
const pairsOf = o => (o.articles || []).reduce((t, a) => t + a.rows.reduce((s, r) => s + C.qtyOf(r), 0), 0);
const valueOf = o => C.r2((o.articles || []).reduce((t, a) => t + a.rows.reduce((s, r) => s + C.qtyOf(r), 0) * C.num(a.rate), 0));
function problems(o){
  const out = []; if (!o.supplierId && !C.key(o.supplierName)) out.push('Pick the supplier');
  if (!(o.articles || []).length) out.push('Add at least one article');
  (o.articles || []).forEach((a, i) => {
    const n = a.article ? '“' + a.article + '”' : 'Article ' + (i + 1), sp = span(a.sizes, a.gender), seen = new Set();
    if (!C.key(a.article)) out.push(n + ': type the article number');
    if (!a.gender) out.push(n + ': pick who it is for');
    if (!sp) out.push(n + ': type the sizes, for example 6-10');
    if (!C.okNum(a.rate)) out.push(n + ': rate must be a number');
    if (!a.rows.length) out.push(n + ': type the colour');
    a.rows.forEach(r => { const k = C.key(r.shade);
      if (seen.has(k)) out.push(`${n}: ${r.shade} is there twice`); seen.add(k);
      if (Object.values(r.q).some(q => !/^\d{1,3}$/.test(String(q).trim()))) out.push(`${n}, ${r.shade}: pairs must be whole numbers`);
      else if (!C.qtyOf(r)) out.push(`${n}, ${r.shade}: type how many pairs`); });
  });
  return out;
}
/* A short way to write quantities: "6-10, 1 each" or "7: 2, 8: 3". */
function qtyText(q, gender){
  const order = Object.values(LISTS).find(L => Object.keys(q).every(s => L.includes(s)) && Object.keys(q).length) || Object.keys(q), L = order.filter(s => C.num(q[s])); if (!L.length) return '';
  const n = L.map(s => C.num(q[s])), run = order.indexOf(L[L.length - 1]) - order.indexOf(L[0]) === L.length - 1;
  if (L.length > 1 && run && new Set(n).size === 1) return `${L[0]}-${L[L.length - 1]}, ${n[0]} each`;
  return L.map((s, i) => s + ': ' + n[i]).join(', ');
}
const lineName = (a, r) => [a.brand, a.article, r.shade].filter(Boolean).join(' ');
/* What goes to the supplier. Rates are never in it. */
const message = (o, day) => [`*SR Shoes, Nashik*`, `Order ${o.no}${o.rev0 ? ' (changed)' : ''}, ${day(o.day)}`, '',
  ...o.articles.map((a, i) => `${i + 1}. *${[a.brand, a.article].filter(Boolean).join(' ')}* (${a.gender})${a.note ? ', ' + a.note : ''}\n${a.rows.map(r => `   ${r.shade}: ${qtyText(r.q, a.gender)} = ${C.qtyOf(r)}`).join('\n')}`),
  '', `Total ${pairsOf(o)} pairs`, ...(o.due ? ['Please deliver by ' + day(o.due)] : []), ...(o.note ? [o.note] : [])].join('\n');
/* Ordered against what the saved purchases of this order brought. A purchase line knows its order line (ol). */
function came(o, purchases){
  const got = {}, extra = []; let ex = 0;
  const ids = new Set(o.articles.flatMap(a => a.rows.map(r => r.rid)));
  (purchases || []).filter(p => !p.cancelled).forEach(p => p.lines.forEach(l => l.moves.forEach(m => {
    if (l.ol && ids.has(l.ol)){ const g = got[l.ol] = got[l.ol] || {}; g[m.size] = (g[m.size] || 0) + m.qty; }
    else { ex += m.qty; extra.push({ no: p.no, name: l.name, size: m.size, qty: m.qty }); } })));
  let left = 0, in_ = 0; const rest = {};
  o.articles.forEach(a => a.rows.forEach(r => { const g = got[r.rid] || {}, k = rest[r.rid] = {};
    Object.entries(r.q).forEach(([s, q]) => { const d = C.num(q) - (g[s] || 0); if (d > 0){ k[s] = String(d); left += d; } });
    Object.entries(g).forEach(([s, q]) => { const more = q - C.num(r.q[s]); in_ += q; if (more > 0){ ex += more; extra.push({ no: '', name: lineName(a, r), size: s, qty: more }); } }); }));
  return { got, rest, left, in: in_, extra, over: ex, done: left === 0 };
}
const late = (o, today) => o.status === 'Sent' && !!o.due && o.due < today;
/* What a change to a sent order did, in words. */
function changes(a, b){
  const L = o => Object.fromEntries(o.articles.flatMap(x => x.rows.map(r => [r.rid, { n: lineName(x, r), q: qtyText(r.q, x.gender), note: x.note || '' }]))), A = L(a), B = L(b), out = [];
  if (a.supplierName !== b.supplierName) out.push(`Supplier: ${a.supplierName} → ${b.supplierName}`);
  if ((a.due || '') !== (b.due || '')) out.push(`Expected: ${a.due || 'no date'} → ${b.due || 'no date'}`);
  if ((a.note || '') !== (b.note || '')) out.push(`Note: ${b.note || 'removed'}`);
  Object.keys(A).forEach(k => { if (!B[k]) out.push(`Removed ${A[k].n} (${A[k].q})`); else if (A[k].n !== B[k].n || A[k].q !== B[k].q) out.push(`${A[k].n} (${A[k].q}) → ${B[k].n === A[k].n ? '' : B[k].n + ' '}(${B[k].q})`); else if (A[k].note !== B[k].note) out.push(`${B[k].n}: note ${B[k].note || 'removed'}`); });
  Object.keys(B).forEach(k => { if (!A[k]) out.push(`Added ${B[k].n} (${B[k].q})`); });
  a.articles.forEach(x => { const y = b.articles.find(z => z.aid === x.aid); if (y && C.num(x.rate) !== C.num(y.rate)) out.push(`${x.article}: rate ${C.num(x.rate) || 'none'} → ${C.num(y.rate) || 'none'}`); });
  return out;
}
/* The supplier's shade name in our own colour words, only when every word is one of them: "Black Olive" -> Black, Olive. */
function colours(shade, list){
  const exact = C.match(shade, list).exact; if (exact) return [exact];
  const w = String(shade).split(/[\s/-]+/).filter(Boolean).map(x => C.match(x, list).exact); return w.length && w.length <= 4 && w.every(Boolean) ? [...new Set(w)] : [];
}
/* A purchase entry with what is still to come already filled in. */
function toEntry(o, rest, list, mk){
  const out = []; o.articles.forEach(a => { const rows = a.rows.filter(r => C.qtyOf({ q: rest[r.rid] || {} })); if (!rows.length) return; const sp = span(a.sizes, a.gender), n = mk.art();
    Object.assign(n, { article: a.article, brand: a.brand, gender: a.gender, category: a.category || '', sizes: sp ? sp.list : '', img: a.img || '', style: a.style || '', rack: a.rack || '', lock: a.code ? { article: true, brand: !!a.brand, gender: true } : {} });
    n.rows = rows.map(r => ({ ...mk.row(), ol: r.rid, shade: r.shade, code: r.code || '', fix: !!r.code, colours: r.colours && r.colours.length ? r.colours : colours(r.shade, list), mrp: r.mrp || '', sell: r.sell || '', q: { ...rest[r.rid] } })); out.push(n); });
  return out;
}
const api = { span, fill, shades, pairsOf, valueOf, problems, qtyText, lineName, message, came, late, changes, colours, toEntry };
if (typeof module === 'object' && module.exports) module.exports = api; else root.Order = api;
})(typeof window === 'object' ? window : globalThis);
