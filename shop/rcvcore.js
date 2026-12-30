/* Receive goods: the five steps of the shop's GRN, what each one still needs, and turning a finished delivery into a purchase entry. No screen or database code. */
(function (root) {
  const node = typeof module === 'object' && module.exports, C = node ? require('./core.js') : root.Core, Order = node ? require('./ordercore.js') : root.Order;
  const STEPS = [
    { name: 'Open and count', who: 'Any staff', how: ['Keep the box cutter ready and open the carton cleanly. Do not tear it.', 'Look for crushed or wet boxes.', 'Arrange the stock set-wise on the floor: the same article together, sizes going up, the smallest on top.', 'Count all pairs. Then a second person counts all pairs again, without being told the first figure.', 'Do not count carry bags.'] },
    { name: 'Check the bill', who: 'Purchase staff', how: ['The salesman calls out the article name or number. He or she reads it from the shoes on the floor, not from the bill. You listen.', 'The salesman reads the MRP printed on the shoe or the box label.', 'You find that article on the paper bill and see if the MRP is the same.', 'The salesman tells colour, then size, then pairs.', 'You write the colour, size and pairs next to that line on the bill and put a ✓.', 'MRP on the shoe is not the MRP on the bill? Circle it, write the real MRP next to it, and add it below.', 'Pairs on the floor are not the pairs on the bill? Write the difference on the bill and add it below.', 'Do this for every line. A line without a ✓ is a missing item.', 'Add up the pairs on the bill. They must be the same as the count in step 1. If not, add it below.', 'Give the bill with your notes to the person who records the stock.'] },
    { name: 'Record the stock', who: 'Any staff', how: ['Take one article at a time.', 'Type the article name or number. If it shows in the list, pick it: it is already in the shop.', 'Type the MRP from the box label, not from the bill.', 'Pick a colour, then type the pairs under each size. Then the next colour.', 'The pairs typed must add up to the count in step 1.'] },
    { name: 'Check the quality', who: 'Any staff', how: ['Take pairs from every article, not only from one.', 'One bad pair is enough for “Problem”. Write what is wrong and on which shoes.', 'Keep the bad pairs apart, with a note on the box.'] },
    { name: 'Sign off', who: 'Any staff', how: ['Read the summary once.', 'If there is a problem, send it to the owner on WhatsApp.', 'Print the sheet for the file.'] }
  ];
  const t = v => String(v ?? '').trim(), arts = r => (r.stock && r.stock.articles) || [], goods = r => ({ articles: arts(r) });
  const pairs = r => C.boxedPairs(goods(r)), shoes = r => arts(r).some(a => a.type === 'Footwear');
  /* What a step still needs, in plain words. Empty: the step is complete. */
  function left(r, n, today){
    const g = r.g || {}, b = r.b || {}, out = [], c1 = C.num(g.c1), c2 = C.num(g.c2);
    if (n === 1){
      if (!t(g.supplierName)) out.push('Type the supplier'); if (!C.key(g.billNo)) out.push('Type the bill number');
      if (!g.billDate) out.push('Pick the bill date'); else if (g.billDate > today) out.push('Bill date can’t be in the future');
      if (!g.recDate) out.push('Pick the received date'); else if (g.recDate > today) out.push('Received date can’t be in the future');
      if (!C.whole(g.paperPairs) || !C.num(g.paperPairs)) out.push('Type the pairs on the bill');
      if (!g.cartons) out.push('Cartons: pick “Fine” or “Wet or crushed”'); else if (g.cartons === 'bad' && !t(g.cartonNote)) out.push('Write what is wrong with the cartons');
      if (!C.whole(g.c1) || !c1 || !C.whole(g.c2) || !c2) out.push('Type both counts'); else if (c1 !== c2) out.push(`The two counts are different (${c1} and ${c2}). Count again`);
      if (!g.w1 || !g.w2) out.push('Pick who counted, both times');
    }
    if (n === 2){ if (!b.supplierId) out.push('Pick the supplier from the list'); if (!b.bill) out.push('Pick “Bill is right” or “Something is wrong”'); else if (b.bill === 'issue' && !t(b.issues)) out.push('Write what is wrong on the bill'); }
    if (n === 3){
      if (!arts(r).length) out.push('Add the first article');
      arts(r).forEach((a, i) => { const bag = a.type === 'Carry bags', name = a.article ? '“' + a.article + '”' : 'Article ' + (i + 1);
        if (!t(a.article)) out.push(name + ': type the article'); if (!bag && !a.brand) out.push(name + ': type the brand'); if (a.type === 'Footwear' && !a.gender) out.push(name + ': pick who it is for'); if (!bag && (!C.okNum(a.mrp) || !C.num(a.mrp))) out.push(name + ': type the MRP');
        const seen = new Set(); a.rows.forEach(w => { const c = w.colours.join(' / '), k = C.colourKey(w.colours); if (a.type === 'Footwear' && !w.colours.length) out.push(name + ': pick the colour'); else if (!bag && seen.has(k)) out.push(`${name}: ${c || 'this colour'} is there twice`); seen.add(k);
          if (Object.values(w.q).some(q => t(q) && !/^\d+$/.test(t(q)))) out.push(name + ': pairs must be whole numbers'); else if (!C.qtyOf(w)) out.push(`${name}${c ? ', ' + c : ''}: type the pairs`); }); });
      if (arts(r).length && c1 && pairs(r) !== c1) out.push(`${pairs(r)} pairs are typed, but ${c1} were counted in step 1`);
    }
    if (n === 4 && shoes(r)) C.QC.forEach(([k, name]) => { const x = (g.qc || {})[k]; if (!x || !x.r) out.push(`“${name}”: pick Fine or Problem`); else if (x.r === 'fail' && !t(x.note)) out.push(`“${name}”: write what is wrong and on which shoes`); });
    if (n === 5) for (let i = 1; i < 5; i++) if (!ok(r, i, today)) out.push(`Step ${i}, ${STEPS[i - 1].name}, is not finished`);
    return out;
  }
  const ok = (r, n, today) => !!(r.steps && r.steps['s' + n]) && !left(r, n, today).length;
  /* The step to work on next. Checking the bill needs purchase staff; others go on with the stock meanwhile. */
  function next(r, today, buyer){ if (!ok(r, 1, today)) return 1; const L = [2, 3, 4].filter(n => !ok(r, n, today)); return L.find(n => n !== 2 || buyer) || 5; }
  /* In the form the purchase keeps. */
  const grn = r => ({ c1: t(r.g.c1), c2: t(r.g.c2), bill: (r.b || {}).bill || '', issues: (r.b || {}).issues || '', carton: r.g.cartons === 'bad' ? t(r.g.cartonNote) : '', qc: r.g.qc || {}, remarks: t(r.g.remarks) });
  function issues(r){ const p = C.num(r.g.paperPairs), n = C.num(r.g.c1); return [...(p && n && r.g.c1 === r.g.c2 && p !== n && !arts(r).some(a => a.type === 'Carry bags') ? [`Pairs: ${p} on the bill, ${n} came`] : []), ...C.grnIssues(grn(r))]; }
  /* The delivery in the shape of a saved purchase, for the sheet and the message. */
  const asPurchase = r => ({ no: '', supplierName: r.g.supplierName, billNo: r.g.billNo, billDate: r.g.billDate, recDate: r.g.recDate, paperPairs: C.num(r.g.paperPairs), pairs: arts(r).reduce((s, a) => s + a.rows.reduce((x, w) => x + C.qtyOf(w), 0), 0), grn: C.grnKeep({ articles: arts(r), grn: grn(r) }), byName: (r.stock && r.stock.byName) || '', countedByName: '',
    lines: arts(r).flatMap(a => a.rows.map(w => ({ code: w.code || '', name: a.type === 'Carry bags' ? 'Carry bags' : [a.brand, a.article, w.colours.join('/')].filter(Boolean).join(' '), mrp: C.num(w.mrp), sell: 0, moves: Object.entries(w.q).filter(x => C.num(x[1])).map(([size, q]) => ({ size, qty: C.num(q) })) }))) });
  /* Which order line each recorded colour belongs to: the same item code, or the same article for the same person in the same colour. */
  function orderLines(o, articles, list){
    const out = {}; if (!o) return out; const L = o.articles.flatMap(a => a.rows.map(r => ({ a, r, cs: C.colourKey(r.colours && r.colours.length ? r.colours : Order.colours(r.shade, list)) })));
    articles.forEach(a => a.rows.forEach(w => { const x = L.find(z => w.code && z.r.code === w.code) || L.find(z => C.key(z.a.article) === C.key(a.article) && (!z.a.brand || C.key(z.a.brand) === C.key(a.brand)) && z.a.gender === a.gender && z.cs && z.cs === C.colourKey(w.colours)); if (x) out[w.rid] = x.r.rid; })); return out;
  }
  /* Ordered and still to come, against what came now. */
  function against(o, rest, articles, list){
    const map = orderLines(o, articles, list), rows = [], got = {}; articles.forEach(a => a.rows.forEach(w => { const k = map[w.rid]; if (k) got[k] = (got[k] || 0) + C.qtyOf(w); else if (a.type !== 'Carry bags') rows.push({ name: [a.brand, a.article, w.colours.join('/')].filter(Boolean).join(' '), due: 0, came: C.qtyOf(w) }); }));
    return [...o.articles.flatMap(a => a.rows.map(r => ({ name: Order.lineName(a, r), due: C.qtyOf({ q: rest[r.rid] || {} }), came: got[r.rid] || 0 }))).filter(x => x.due || x.came), ...rows];
  }
  /* A purchase entry with everything filled in except rates, selling prices, total and payment. */
  function toEntry(r, blank, o, list){
    const map = orderLines(o, arts(r), list), b = r.b || {};
    return { ...blank, id: r.id, salt: r.stock.salt, rcv: true, supplierId: b.supplierId, supplierName: b.supplierName, billNo: r.g.billNo, billDate: r.g.billDate, recDate: r.g.recDate, paperPairs: t(r.g.paperPairs), photo: b.photo || '', grn: grn(r), ...(o ? { order: o.id, orderNo: o.no } : {}),
      articles: arts(r).map(a => { const { mrp, ...x } = JSON.parse(JSON.stringify(a)); x.rows.forEach(w => { if (map[w.rid]) w.ol = map[w.rid]; }); return x; }) };
  }
  const api = { STEPS, left, ok, next, pairs, shoes, grn, issues, asPurchase, orderLines, against, toEntry };
  if (node) module.exports = api; else root.Rcv = api;
})(typeof window === 'object' ? window : globalThis);
