/* SR Shoes shop app: calculations and lists with no screen or database code, so they can be tested alone. */
(function(root){
const r2 = n => Math.round((n + Number.EPSILON) * 100) / 100;
const num = v => { const n = parseFloat(String(v ?? '').replace(/[,₹\s]/g, '')); return isFinite(n) ? n : 0; };
/* A clean amount: digits with up to 2 decimals, commas only where Indian numbers have them (1,00,000). Blank is fine here. */
const okNum = v => /^(((\d{1,2},)(\d{2},)*\d{3}|\d+)(\.\d{0,2})?|\.\d{1,2})?$/.test(String(v ?? '').trim().replace(/^₹\s*/, ''));
const whole = v => /^\d*$/.test(String(v ?? '').trim());
const money = n => (n < 0 ? '− ₹' : '₹') + Math.abs(Math.round(n * 100) / 100).toLocaleString('en-IN', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
const range = (a, b, s = '') => Array.from({ length: b - a + 1 }, (_, i) => (a + i) + s);

const SIZE_LISTS = {
  'Men UK (5-13)': range(5, 13), 'Men EU (40-45)': range(40, 45),
  'Women UK (3-9)': range(3, 9), 'Women EU (36-41)': range(36, 41),
  'Boys/Girls UK (8K-5)': [...range(8, 13, 'K'), ...range(1, 5)], 'Small kids UK (5K-13K)': range(5, 13, 'K'),
  'One size': ['Free size'], 'Clothing (S-XXL)': ['S', 'M', 'L', 'XL', 'XXL'], 'Carry bag': ['Small', 'Medium', 'Large']
};
const SIZE_FOR = { Men: 'Men UK (5-13)', Women: 'Women UK (3-9)', Boys: 'Boys/Girls UK (8K-5)', Girls: 'Boys/Girls UK (8K-5)', Kids: 'Small kids UK (5K-13K)', Unisex: 'Men UK (5-13)' };
const SIZE_SETS = { 'Men UK (5-13)': { '7-10: 1-2-2-1': { 7: 1, 8: 2, 9: 2, 10: 1 }, '6-10: 1-2-2-2-1': { 6: 1, 7: 2, 8: 2, 9: 2, 10: 1 } } };
const GENDERS = ['Men', 'Women', 'Boys', 'Girls', 'Kids', 'Unisex'];
const TYPES = ['Footwear', 'Accessories', 'Carry bags'];
const LISTS = {
  colours: ['Black','White','Grey','Dark Grey','Light Grey','Silver','Navy','Blue','Royal Blue','Sky Blue','Teal','Sea Green','Green','Olive','Mehandi','Pista','Lime','Yellow','Mustard','Gold','Orange','Rust','Red','Maroon','Wine','Pink','Peach','Mauve','Purple','Brown','Dark Brown','Tan','Camel','Beige','Cream','Copper','Multi'],
  styles: ['Sneaker','Running','Walking','Trekking','Loafer','Moccasin','Formal','Boot','School','Sandal','Slipper','Flip-flop','Slider','Clog','Belly','Heel','Wedge'],
  brands: ['Abros','Action','Aerowalk','Air Gold','Airfax','Aqualite','Asian','Aygo','Bata','Big Daddy','Campus','Columbus','CTR','Days','Dorson','Edinburgh','Fiesta','Flite','Flyo','Glide Gear','Gola','Honey','Jockey','JQR','Kerry','Kiwi','Koves','Lakhani','Lancer','Lexa','Liberty','Mark','Mosach','Most','Neoz','Nexo','Nike','Paragon','Peakanz','Pure','QT Foam','Relaxo','Run Show','Sparx','Spyn','Stimulus','Today','Town Business','Troos','TRZ','Urbanz Style','Walkaroo','Walkmate','Welcome','Xpert','Yono','Zoom'],
  racks: []
};
const CATEGORIES = ['Chappals','Sandals','Sliders','Slippers','Sports Shoes','Sneakers','Formal','Loafers','Crocs','Clogs','Belly','Moccasins','School Shoes','PVC Shoes','Full Cover Sandals','Trekking Shoes','Fancy','Socks','Belts','Wallets','Kiwi','Lace','Other'];

const SHORT = { blk:'Black', bk:'Black', wht:'White', wh:'White', gry:'Grey', gy:'Grey', gray:'Grey', brn:'Brown', br:'Brown', nvy:'Navy', blu:'Blue', grn:'Green', gn:'Green', rd:'Red', mlt:'Multi', golden:'Gold', multicolour:'Multi', multicolor:'Multi' };
const key = s => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const ident = s => key(s) || encodeURIComponent(String(s ?? '').trim().toLowerCase());
/* What makes two entries the same item: brand, article, who it is for, colours. */
const itemKey = (a, colours) => 'k_' + [a.type === 'Footwear' ? '' : ident(a.type), ident(a.brand), ident(a.article), ident(a.gender), (colours || []).map(ident).join('-')].join('_');
/* Suppliers restart bill numbers every April, so a number is unique per supplier per financial year. The rules rebuild this same key. */
const billYear = d => +d.slice(0, 4) - (+d.slice(5, 7) < 4 ? 1 : 0);
const billKey = (supplier, no, date, shift = 0) => supplier + '_' + (billYear(date) + shift) + '_' + key(no);
function hash(s){ // cyrb53
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++){ const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
/* Fingerprints. A box count belongs to exactly these goods, an owner's approval to exactly this whole entry. The salt keeps a counter from working quantities out. */
const goodsOf = d => (d.articles || []).map(a => [a.type, a.article, a.brand, a.gender, (a.rows || []).map(w => [w.rid, w.code || '', w.colours || [], num(w.mrp), Object.entries(w.q || {}).filter(x => num(x[1])).map(([s, q]) => s + ':' + num(q)).sort()])]);
const goodsRev = d => hash(JSON.stringify([d.salt, goodsOf(d)]));
const billRev = d => hash(JSON.stringify([d.salt, goodsOf(d), d.supplierId, d.billNo, d.billDate, d.recDate, num(d.paperPairs), num(d.paperTotal), num(d.freight), num(d.disc), d.discType, d.photo || '', d.pay ? [d.pay.status, num(d.pay.amount), d.pay.mode, d.pay.ref] : [],
  (d.articles || []).map(a => [a.category, a.style, a.sizes, a.rack, num(a.gst), !!a.incl, num(a.disc), (a.rows || []).map(w => [num(w.rate), num(w.sell)])])]));
function distance(a, b){
  let p = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++){ const c = [i]; for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j-1] + 1, p[j-1] + (a[i-1] !== b[j-1])); p = c; }
  return p[b.length];
}
/* { exact } when the word is already in the list, { near } when it looks like a misspelling of one. */
function match(word, list){
  const k = key(word); if (!k) return {};
  const exact = list.find(x => key(x) === k); if (exact) return { exact };
  if (SHORT[k] && list.includes(SHORT[k])) return { near: SHORT[k] };
  let best, d = 9; list.forEach(x => { const n = distance(k, key(x)); if (n < d){ d = n; best = x; } });
  return d <= (k.length <= 4 ? 1 : 2) ? { near: best } : {};
}
const tidy = s => String(s).trim().replace(/\s+/g, ' ').replace(/(^|[\s/-])([a-z])/g, (m, a, b) => a + b.toUpperCase());

const qtyOf = row => Object.values(row.q || {}).reduce((a, b) => a + (parseInt(b, 10) || 0), 0);
/* Cost of one pair before GST, from the rate printed on the supplier's bill. */
function unitCost(rate, art){
  const g = num(art.gst) / 100, base = art.incl ? num(rate) / (1 + g) : num(rate);
  return base * (1 - num(art.disc) / 100);
}
function calc(d){
  const rows = [];
  (d.articles || []).forEach(a => (a.rows || []).forEach(w => {
    const qty = qtyOf(w), cost = unitCost(w.rate, a);
    rows.push({ rid: w.rid, qty, cost, amt: r2(cost * qty), gstp: num(a.gst) });
  }));
  const pairs = rows.reduce((s, r) => s + r.qty, 0), goods = r2(rows.reduce((s, r) => s + r.amt, 0));
  const off = r2(Math.min(goods, d.discType === '%' ? goods * num(d.disc) / 100 : num(d.disc)));
  const f = goods ? (goods - off) / goods : 1;
  rows.forEach(r => { r.net = r.amt * f; r.gst = r.net * r.gstp / 100; });
  const gst = r2(rows.reduce((s, r) => s + r.gst, 0)), freight = num(d.freight);
  const total = r2(goods - off + gst + freight), paper = num(d.paperTotal), diff = r2(paper - total);
  const roundOff = Math.abs(diff) <= 1 ? diff : 0;
  rows.forEach(r => { const share = goods ? r.amt / goods : (pairs ? r.qty / pairs : 0); r.real = r.qty ? r2((r.net + r.gst + share * (freight + roundOff)) / r.qty) : 0; });
  return { rows, pairs, goods, off, gst, freight, total, paper, diff, roundOff,
    pairsOk: pairs > 0 && pairs === num(d.paperPairs), totalOk: paper > 0 && Math.abs(diff) <= 1 };
}
const colourKey = a => (a || []).map(key).join('/');
/* Everything that must be fixed before the entry can go for counting. */
function problems(d, today){
  const out = [], c = calc(d), colourOf = {};
  if (!d.supplierId) out.push('Pick the supplier');
  if (!key(d.billNo)) out.push('Type the supplier bill number');
  if (!d.billDate) out.push('Pick the bill date'); else if (d.billDate > today) out.push('Bill date can’t be in the future');
  if (!d.recDate) out.push('Pick the received date'); else if (d.recDate > today) out.push('Received date can’t be in the future');
  const amount = (v, name) => { if (!okNum(v)) out.push(name + ': type only a number, for example 1299.50 or 1,00,000'); };
  amount(d.paperTotal, 'Total on the paper bill'); amount(d.freight, 'Freight'); amount(d.disc, 'Bill discount'); if (d.pay && d.pay.status === 'Part paid') amount(d.pay.amount, 'Amount paid');
  if (!whole(d.paperPairs)) out.push('Pairs on the bill must be a whole number');
  else if (!num(d.paperPairs)) out.push('Type the pairs on the bill');
  if (!num(d.paperTotal)) out.push('Type the total on the paper bill');
  if (!(d.articles || []).length) out.push('Add at least one article');
  (d.articles || []).forEach((a, i) => {
    const n = a.article ? '“' + a.article + '”' : 'Article ' + (i + 1), bag = a.type === 'Carry bags', seen = new Set();
    if (!a.article) out.push(n + ': type the article name');
    if (!bag){
      if (!a.brand) out.push(n + ': pick the brand');
      if (!a.category) out.push(n + ': pick the category');
      if (a.type === 'Footwear' && !a.gender) out.push(n + ': pick who it is for');
    }
    amount(a.disc, n + ', discount'); amount(a.gst, n + ', GST');
    if (num(a.disc) < 0 || num(a.disc) >= 100) out.push(n + ': discount must be below 100%');
    if (num(a.gst) > 40) out.push(n + ': check the GST %');
    if (!(a.rows || []).length) out.push(n + ': add a colour row');
    (a.rows || []).forEach((w, j) => {
      const r = n + ', row ' + (j + 1), cost = c.rows.find(x => x.rid === w.rid);
      if (Object.values(w.q || {}).some(q => String(q).trim() && !/^\d+$/.test(String(q).trim()))) out.push(r + ': quantities must be whole numbers');
      if (!qtyOf(w)) out.push(r + ': type the quantity');
      amount(w.rate, r + ', bill rate'); if (!bag){ amount(w.mrp, r + ', MRP'); amount(w.sell, r + ', selling price'); }
      if (!num(w.rate)) out.push(r + ': type the bill rate');
      if (bag) return;
      if (a.type === 'Footwear' && !(w.colours || []).length) out.push(r + ': pick the colour');
      if (w.code){ const k = colourKey(w.colours); if (w.code in colourOf && colourOf[w.code] !== k) out.push(r + ': code ' + w.code + ' is already used for another colour in this entry. Remove this row and use “Add colour”'); colourOf[w.code] = k; }
      if (!num(w.mrp)) out.push(r + ': type the MRP');
      if (!num(w.sell)) out.push(r + ': type the selling price');
      if (num(w.sell) > num(w.mrp)) out.push(r + ': selling price is above MRP');
      const k = (w.code || colourKey(w.colours)) + '|' + num(w.mrp);
      if (seen.has(k)) out.push(r + ': same colour and MRP is already in the row above'); seen.add(k);
    });
  });
  if (d.discType === '%' ? num(d.disc) >= 100 : num(d.disc) > 0 && num(d.disc) >= c.goods) out.push('Bill discount can’t be as much as the goods or more');
  if (!d.pay || !d.pay.status) out.push('Pick the payment: unpaid, part paid or paid');
  else if (d.pay.status !== 'Unpaid'){
    if (!d.pay.mode) out.push('Pick how it was paid');
    if (d.pay.mode && !/^Cash/.test(d.pay.mode) && !String(d.pay.ref || '').trim()) out.push('Type the payment reference number');
    if (d.pay.status === 'Part paid' && (num(d.pay.amount) <= 0 || num(d.pay.amount) >= num(d.paperTotal))) out.push('Part paid amount must be less than the bill total');
  }
  return out;
}
/* Not blocked, but shown before saving. */
function warnings(d){
  const out = [], c = calc(d);
  (d.articles || []).forEach(a => a.type !== 'Carry bags' && (a.rows || []).forEach(w => {
    const r = c.rows.find(x => x.rid === w.rid);
    if (num(w.sell) && r.real && num(w.sell) < r.real) out.push((a.article || 'Article') + ' ' + (w.colours || []).join('/') + ': selling price is below cost');
  }));
  return out;
}
const shortName = it => [it.brand, it.article, (it.colours || []).join('/')].filter(Boolean).join(' ').toUpperCase();

/* Code 128 (set C for even-length digits, else set B). Returns bar and gap widths. */
const C128 = '212222222122222221121223121322131222122213122312132212221213221312231212112232122132122231113222123122123221223211221132221231213212223112312131311222321122321221312212322112322211212123212321232121111323131123131321112313132113132311211313231113231311112133112331132131113123113321133121313121211331231131213113213311213131311123311321331121312113312311332111314111221411431111111224111422121124121421141122141221112214112412122114122411142112142211241211221114413111241112134111111242121142121241114212124112124211411212421112421211212141214121412121111143111341131141114113114311411113411311113141114131311141411131211412211214211232'.match(/.{6}/g).concat('2331112');
function code128(text){
  const t = String(text), c = /^(\d\d)+$/.test(t), v = [c ? 105 : 104];
  if (c) t.match(/../g).forEach(x => v.push(+x)); else for (const ch of t) v.push(ch.charCodeAt(0) - 32);
  v.push(v.reduce((s, x, i) => s + x * (i || 1), 0) % 103, 106);
  return v.map(x => C128[x]).join('').split('').map(Number);
}
function barcodeSvg(text){
  let x = 10, b = ''; code128(text).forEach((w, i) => { if (!(i % 2)) b += `<rect x="${x}" y="0" width="${w}" height="40"/>`; x += w; });
  return `<svg viewBox="0 0 ${x + 10} 40" preserveAspectRatio="none" shape-rendering="crispEdges">${b}</svg>`;
}
/* Puts the bought quantities into the item: same size and MRP joins its batch, a new MRP starts a new one. */
function addToBatches(batches, row, nextBarcode, info){
  const out = JSON.parse(JSON.stringify(batches || {})), moves = [];
  Object.entries(row.q || {}).forEach(([size, q]) => {
    q = parseInt(q, 10) || 0; if (!q) return;
    const mrp = num(row.mrp), sell = num(row.sell);
    let id = Object.keys(out).find(k => out[k].s === size && out[k].m === mrp && !out[k].dmg);
    const old = id ? out[id].r : null;
    if (id){ out[id].q += q; out[id].r = sell; } else { id = nextBarcode(); out[id] = { s: size, m: mrp, r: sell, q, ...info }; }
    moves.push({ id, size, qty: q, mrp, sell, old });
  });
  return { batches: out, moves };
}
/* What a correction changes, in plain words. Rows keep their id, so each one is compared with itself. */
function changes(o, n){
  const out = [], say = (label, a, b, f = x => x || 'empty') => { if (String(a ?? '') !== String(b ?? '')) out.push(`${label}: ${f(a)} → ${f(b)}`); }, rs = (l, a, b) => say(l, num(a), num(b), money);
  say('Supplier', o.supplierName, n.supplierName); say('Bill no.', o.billNo.trim(), n.billNo.trim()); say('Bill date', o.billDate, n.billDate); say('Received', o.recDate, n.recDate);
  say('Pairs on bill', num(o.paperPairs), num(n.paperPairs)); rs('Total on bill', o.paperTotal, n.paperTotal); rs('Freight', o.freight, n.freight);
  const dis = d => num(d.disc) ? num(d.disc) + (d.discType === '%' ? '%' : ' ₹') : 'none'; say('Bill discount', dis(o), dis(n)); if ((o.photo || '') !== (n.photo || '')) out.push('Bill photo replaced');
  const pay = d => d.pay.status === 'Unpaid' ? 'Unpaid' : [d.pay.status, d.pay.status === 'Part paid' ? money(num(d.pay.amount)) : '', d.pay.mode, d.pay.ref].filter(Boolean).join(' '); say('Payment', pay(o), pay(n));
  const rows = d => new Map(d.articles.flatMap(a => a.rows.map(r => [r.rid, { a, r }]))), A = rows(o), B = rows(n), name = ({ a, r }) => [a.brand, a.article, r.colours.join('/')].filter(Boolean).join(' '), sizes = r => Object.entries(r.q).filter(x => num(x[1])).map(([s, q]) => s + ': ' + num(q)).join(', ');
  A.forEach((z, id) => { if (!B.has(id)) out.push(`Removed ${name(z)} (${sizes(z.r)})`); });
  B.forEach((z, id) => { const y = A.get(id); if (!y) return out.push(`Added ${name(z)} (${sizes(z.r)})`); const t = name(z);
    say('Item', name(y), t); say(t + ', item code', y.r.code, z.r.code, x => x || 'new'); say(t + ', for', y.a.gender, z.a.gender); say(t + ', category', y.a.category, z.a.category); say(t + ', style', y.a.style, z.a.style); say(t + ', rack', y.a.rack, z.a.rack);
    [...new Set([...Object.keys(y.r.q), ...Object.keys(z.r.q)])].forEach(s => say(`${t}, size ${s}`, num(y.r.q[s]), num(z.r.q[s]), x => String(x)));
    rs(t + ', MRP', y.r.mrp, z.r.mrp); rs(t + ', selling price', y.r.sell, z.r.sell); rs(t + ', bill rate', y.r.rate, z.r.rate); say(t + ', discount %', num(y.a.disc), num(z.a.disc), String); say(t + ', GST %', num(y.a.gst), num(z.a.gst), String); if (!!y.a.incl !== !!z.a.incl) out.push(`${t}: rates now ${z.a.incl ? 'include' : 'are before'} GST`); });
  return out;
}
/* Text search over many items: the words are prepared once, not on every key press. */
const searchIndex = (list, text) => list.map(x => ({ x, k: key(text(x)) }));
function search(index, words, limit){ const out = []; for (const e of index) if (words.every(w => e.k.includes(w))){ out.push(e.x); if (out.length >= limit) break; } return out; }
/* Goods received checks, taken over from the shop's old GRN app: two counts on opening, the bill, six quality checks. */
const QC = [['defects', 'No defects or stains', 'Cracks, loose sole, bad stitching, stains'], ['label', 'Shoe matches the box label', 'Article and colour on the shoe and on the box'], ['solesize', 'Size on the sole = size on the box', ''], ['actsize', 'Real size is right', 'The shoe really is the size it says'], ['threads', 'No loose threads', 'Cut or burn them'], ['insole', 'Inner sole in both shoes', '']];
const boxed = d => (d.articles || []).filter(a => a.type !== 'Carry bags');
const boxedPairs = d => boxed(d).reduce((t, a) => t + (a.rows || []).reduce((x, w) => x + qtyOf(w), 0), 0);
function grnProblems(d){
  if (!boxed(d).length) return [];
  const g = d.grn || {}, out = [], n1 = num(g.c1), n2 = num(g.c2), has = boxedPairs(d), t = v => String(v || '').trim();
  if (!whole(g.c1) || !whole(g.c2) || !n1 || !n2) out.push('Count the pairs twice when opening the boxes, and type both counts');
  else if (n1 !== n2) out.push(`The two counts are different (${n1} and ${n2}). Count again`);
  else if (has && has !== n1) out.push(`You counted ${n1} pairs when opening, but ${has} are typed under Articles`);
  if (!g.bill) out.push('Bill check: pick “Bill is right” or “Something is wrong”'); else if (g.bill === 'issue' && !t(g.issues)) out.push('Bill check: write what is wrong on the bill');
  if (boxed(d).some(a => a.type === 'Footwear')){
    const q = g.qc || {}, left = QC.filter(([k]) => !(q[k] && q[k].r)).length; if (left) out.push(`Quality checks: ${left} of ${QC.length} not marked yet`);
    QC.forEach(([k, name]) => { if (q[k] && q[k].r === 'fail' && !t(q[k].note)) out.push(`“${name}”: write what is wrong and on which shoes`); });
  }
  return out;
}
/* What was found wrong, one line each. */
const grnIssues = g => !g ? [] : [...(g.carton ? ['Cartons: ' + g.carton] : []), ...(g.bill === 'issue' ? String(g.issues || '').split('\n').map(x => x.trim()).filter(Boolean).map(x => 'Bill: ' + x) : []), ...QC.filter(([k]) => g.qc && g.qc[k] && g.qc[k].r === 'fail').map(([k, name]) => name + ': problem, ' + String(g.qc[k].note || '').trim())];
const grnKeep = d => { const g = d.grn || {}, q = {}; if (!boxed(d).length) return null; QC.forEach(([k]) => { const x = (g.qc || {})[k]; if (x && x.r) q[k] = { r: x.r, note: x.r === 'fail' ? String(x.note || '').trim() : '' }; }); return { counted: num(g.c1), carton: String(g.carton || '').trim(), bill: g.bill || '', issues: g.bill === 'issue' ? String(g.issues || '').trim() : '', qc: q, remarks: String(g.remarks || '').trim() }; };
/* The message for WhatsApp. Never holds a purchase price. */
function grnText(p, nice){
  const g = p.grn, L = grnIssues(g), n = Object.keys((g && g.qc) || {}).length, ok = QC.filter(([k]) => g && g.qc && g.qc[k] && g.qc[k].r === 'pass').length;
  return [`*${['SR Shoes, goods received', p.no].filter(Boolean).join(' ')}*`, `${p.supplierName}, bill ${p.billNo} of ${nice(p.billDate)}`, `Received ${nice(p.recDate)}`, '', `On the bill ${p.paperPairs}, came ${p.pairs}${p.pairs === p.paperPairs ? '' : ' (DIFFERENT)'}`, n ? `Quality checks: ${ok} of ${n} fine` : '', '', ...(L.length ? ['*Problems*', ...L.map((x, i) => `${i + 1}. ${x}`)] : ['No problems found']), g && g.remarks ? 'Note: ' + g.remarks : '', p.byName ? (p.no ? 'Entered by ' : 'Stock recorded by ') + p.byName + (p.countedByName ? ', counted by ' + p.countedByName : '') : ''].filter((x, i, a) => x || (i && a[i - 1])).join('\n').trim();
}
const api = { QC, boxed, boxedPairs, grnProblems, grnIssues, grnKeep, grnText, whole, hash, changes, searchIndex, search, r2, num, okNum, ident, itemKey, billKey, goodsRev, billRev, money, SIZE_LISTS, SIZE_FOR, SIZE_SETS, GENDERS, TYPES, LISTS, CATEGORIES, key, match, tidy, qtyOf, unitCost, calc, colourKey, problems, warnings, shortName, code128, barcodeSvg, addToBatches };
if (typeof module !== 'undefined') module.exports = api; else root.Core = api;
})(this);
