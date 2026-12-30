/* SR Shoes security: what the owner should look at, and the daily comparison with SiBi. Sums only, no screen or database, so they can be tested alone.
   An event is a reason to check, never proof that someone did something wrong. */
(function(root){
const C = typeof module !== 'undefined' ? require('./core.js') : root.Core, { r2, num, money } = C;
const NEAR = 12, LIMIT = 15, BIG_GAP = 500;
const KINDS = { bill: 'Bills cancelled or cleared', discount: 'Discounts', pay: 'Payments', ret: 'Returns and exchanges', stock: 'Stock', cash: 'Cash', buy: 'Purchases', access: 'Logins and computers', number: 'Bill numbers and sending' };
const clock = iso => new Date(Date.parse(iso) + 19800000).toISOString().slice(11, 16), names = L => L.map(l => `${l.name} ${l.size}${l.qty > 1 ? ' × ' + l.qty : ''}`).join(', ');
/* Items taken off before saving. A pair that is on the final bill after all was only scanned again. */
function goneOf(gone, lines){
  const same = (a, b) => a.code === b.code && a.size === b.size && a.name === b.name;
  return [...(gone || []).filter(g => !lines.some(l => same(l, g))), ...lines.filter(l => (l.top || 0) > l.qty).map(l => ({ name: l.name, code: l.code, size: l.size, qty: l.top - l.qty, net: r2(l.rate * (l.top - l.qty)) }))].map(({ name, code, size, qty, net }) => ({ name, code, size, qty, net })).slice(0, 30);
}
function gaps(seqs, last){ const S = [...new Set(seqs)].sort((a, b) => a - b), out = []; if (!S.length) return out; for (let n = S[0]; n <= Math.max(S[S.length - 1], last || 0) && out.length < 50; n++) if (!S.includes(n)) out.push(n); return out; }
/* bills, logs, days, cash: everything of the chosen days. series: { TR: last number used }, only when the last day is today. hours: [open, close]. */
function events({ bills, logs, days, cash, series = {}, hours = ['09:00', '22:30'], today }){
  const E = [], add = (sev, kind, key, x) => E.push({ sev, kind, key, amount: 0, who: '', no: '', ...x }), seen = new Set();
  logs = logs.filter(l => { if (!l.nid) return true; if (seen.has(l.nid)) return false; seen.add(l.nid); return true; }); // sent twice after a lost answer
  const refs = {}, sibi = {};
  bills.forEach(b => {
    const x = { day: b.day, t: Date.parse(b.madeAt), who: b.byName, no: b.no, amount: b.total }, off = b.gross ? b.off / b.gross * 100 : 0, k = b.back;
    if (b.dup) return add('red', 'number', 'dup_' + b.no, { ...x, amount: r2(b.dup.bill.total - (b.dup.bill.back ? b.dup.bill.back.total : 0)), text: b.dup.reason === 'back' ? `${b.no} is not counted: it is an exchange on ${b.dup.of}, which is not counted either` : `${b.no} is not counted: SiBi bill ${b.dup.sibi} was already on ${b.dup.of}. If this was another sale, make the bill again with the right number` });
    if (b.cancelled) return add('orange', 'bill', 'cancel_' + b.no, { ...x, text: `${b.no} was cancelled by ${b.cancelled.byName}: ${b.cancelled.reason}` });
    if (Math.max(off, b.maxOff || 0) > LIMIT) add('orange', 'discount', 'disc_' + b.no, { ...x, amount: b.off, text: `Discount of ${Math.round(Math.max(off, b.maxOff || 0))}% with the owner’s yes` });
    else if (b.off) add('green', 'discount', 'disc_' + b.no, { ...x, amount: b.off, text: `Discount of ${r2(off)}%` });
    if (b.payFix){ const less = r2(b.payFix.was.cash - b.pay.cash); add(less > 0 ? 'red' : 'orange', 'pay', `pay_${b.no}_${b.payFix.n}`, { ...x, who: b.payFix.byName, amount: Math.abs(less), text: less > 0 ? `Cash of ${money(less)} was changed to UPI or card after the bill. Check that the money arrived` : 'Payment mode was changed after the bill' }); }
    if (b.pay.uref){ const u = b.pay.uref; if (refs[u]) add('red', 'pay', 'ref_' + b.no, { ...x, amount: b.pay.upi, text: `UPI reference ${u} is also on ${refs[u]}` }); else refs[u] = b.no; }
    if (b.sibi){ const s = C.key(b.sibi); if (sibi[s]) add('orange', 'number', 'sibi_' + b.no, { ...x, text: `SiBi bill ${b.sibi} is also on ${sibi[s]}` }); else sibi[s] = b.no; }
    if ((b.gone || []).length){ const v = r2(b.gone.reduce((s, g) => s + g.net, 0)); add('orange', 'bill', 'gone_' + b.no, { ...x, amount: v, text: `Taken off before saving: ${names(b.gone)}` }); }
    if (k){ const src = k.no ? '' : k.old ? 'sibi' : 'none', give = r2(b.give.cash + b.give.upi), odd = k.lines.filter(l => l.nosticker);
      add(src === 'none' ? 'red' : give || src || odd.length ? 'orange' : 'green', 'ret', 'ret_' + b.no, { ...x, amount: k.total, text: `${k.lines.map(l => l.name + ' ' + l.size).join(', ')} came back ${src === 'none' ? 'without a bill' : src ? 'on SiBi bill ' + k.old : 'from ' + k.no}${give ? `, ${money(give)} paid back in ${b.give.cash ? 'cash' : 'UPI'}` : ''}${odd.length ? ', sticker missing' : ''}` }); }
    b.lines.filter(l => l.unknown).forEach(l => add('orange', 'stock', `unk_${b.no}_${l.id}`, { ...x, amount: l.net, text: `Shoe not in the system: ${l.name}, size ${l.size}${l.photo ? '' : ', no photo'}` }));
    const z = b.lines.filter(l => l.zero && !l.unknown); if (z.length) add('orange', 'stock', 'zero_' + b.no, { ...x, text: `Sold without stock: ${names(z)}` });
    const c = clock(b.madeAt); if (c < hours[0] || c > hours[1]) add('orange', 'bill', 'time_' + b.no, { ...x, text: `Made at ${c}, outside shop hours` });
    if (b.at){ const late = Math.round((b.at - Date.parse(b.madeAt)) / 6e4); if (late < -5) add('orange', 'number', 'clock_' + b.no, { ...x, text: 'The PC’s clock was ahead of the real time' }); else if (late > 60) add(late > 720 ? 'red' : 'orange', 'number', 'late_' + b.no, { ...x, text: `Reached the database ${late > 1439 ? Math.round(late / 1440) + ' days' : Math.round(late / 60) + ' hours'} after it was made. The internet was off, or the PC’s clock is wrong` }); }
  });
  const by = {}; bills.forEach(b => (by[b.series] = by[b.series] || []).push(b.seq)); Object.entries(by).forEach(([s, L]) => { const g = gaps(L, series[s]); if (g.length) add('red', 'number', `gap_${s}_${g[0]}_${g.length}`, { day: today, t: Date.parse(today), text: `Bill ${g.length === 1 ? 'number is' : 'numbers are'} missing: ${g.slice(0, 10).map(n => s + '-' + n).join(', ')}${g.length > 10 ? ' and more' : ''}` }); });
  const again = {}, mine = {};
  logs.forEach(l => { const x = { day: l.day, t: l.madeAt ? Date.parse(l.madeAt) : l.at, who: l.whoName ?? l.byName, no: l.no || '', amount: l.amount || 0, text: l.text }, key = 'log_' + (l.nid || l.id);
    if (l.type === 'practice') add('orange', 'bill', key, x);
    else if (l.type === 'cleared') add('orange', 'bill', key, x);
    else if (l.type === 'reprint'){ again[l.no] = (again[l.no] || 0) + 1; add(again[l.no] > 1 ? 'orange' : 'green', 'bill', key, x); }
    else if (l.type === 'badlogin') add(l.locked ? 'red' : 'orange', 'access', key, x);
    else if (l.type === 'login' && l.owner){ const g = mine[l.day + '_' + l.pc] = mine[l.day + '_' + l.pc] || { L: [], x, l, fresh: false }; g.L.push(x.t); g.fresh = g.fresh || l.fresh; }
    else if (l.type === 'login') add('green', 'access', key, x);
    else if (l.type === 'device' || l.type === 'staff') add('orange', 'access', key, x);
    else if (['fix', 'approval', 'draft'].includes(l.type)) add('orange', 'buy', key, x);
    else if (l.type === 'purchase' || l.type === 'price') add('green', 'buy', key, x);
    else if (l.type === 'damaged') add('orange', 'stock', key, x);
    else if (l.type === 'udhaar') add('orange', 'pay', key, x); });
  // The owner's own login: one line for each day and computer, new again when it is used once more
  Object.entries(mine).forEach(([k, g]) => { const T = g.L.sort((a, b) => a - b), n = T.length, at = t => new Date(t + 198e5).toISOString().slice(11, 16); add(g.fresh ? 'red' : g.l.shop ? 'orange' : 'green', 'access', `own_${k}_${n}`, { ...g.x, t: T[n - 1], own: g.fresh || !!g.l.shop, text: `Owner login used on ${g.l.where}${g.fresh ? ', for the first time there' : ''}: ${T.slice(-6).map(at).join(', ')}${n > 6 ? ` and ${n - 6} more` : ''}` }); });
  days.forEach(d => { const o = d.open || {}, c = d.close, gap = (what, n, who, key, why) => { if (n) add(Math.abs(n) >= BIG_GAP ? 'red' : 'orange', 'cash', `${key}_${d.day}`, { day: d.day, t: Date.parse(d.day), who, amount: Math.abs(n), text: `${what}: ${money(Math.abs(n))} ${n < 0 ? 'short' : 'extra'}${why ? '. Reason: ' + why : ''}` }); };
    gap('Cash at opening', o.diff || 0, o.byName, 'open', o.reason);
    if (c){ gap('Cash at closing', c.diff, c.byName, 'close', c.reason); gap('UPI at closing', c.upiDiff, c.byName, 'upi', c.reason); gap('Card at closing', c.cardDiff, c.byName, 'card', c.reason);
      if (c.tries && c.tries.length > 1 && c.tries[0] !== c.count) add('orange', 'cash', 'tries_' + d.day, { day: d.day, t: Date.parse(d.day), who: c.byName, amount: Math.abs(r2(c.tries[0] - c.count)), text: `The cash count was changed from ${money(c.tries[0])} to ${money(c.count)} after the result was shown` }); }
    else if (d.day < today) add('orange', 'cash', 'unclosed_' + d.day, { day: d.day, t: Date.parse(d.day), who: o.byName, text: 'The day was not closed' }); });
  cash.forEach(e => { const x = { day: e.day, t: e.at, who: e.byName, amount: e.amount }, note = e.note ? ': ' + e.note : '';
    if (e.status === 'cancelled') add('orange', 'cash', 'cash_' + e.id, { ...x, text: `Cash entry cancelled${e.why ? ': ' + e.why : ''}` });
    else if (e.status !== 'paid') return;
    else if (e.type === 'owner') add('orange', 'cash', 'cash_' + e.id, { ...x, text: `Written as taken by the owner${note}. Check that you got it` });
    else if (e.type === 'bank') add('orange', 'cash', 'cash_' + e.id, { ...x, text: `Written as put in the bank${note}. Check the bank` });
    else if (e.type === 'fix') add('orange', 'cash', 'cash_' + e.id, { ...x, text: `Correction by the owner${note}` });
    else add('green', 'cash', 'cash_' + e.id, { ...x, text: `${e.type === 'expense' ? 'Expense, ' + e.cat : { supplier: 'Paid to ' + (e.supplierName || 'a supplier'), advance: 'Advance to ' + e.person, salary: 'Salary to ' + e.person, udhaar: 'Udhaar received', added: 'Cash added', home: 'Cash from home', other: 'Other income' }[e.type] || e.type}${note}` }); });
  // the same person again and again
  const S = people({ bills, logs }), all = S.reduce((t, p) => ({ gross: t.gross + p.gross, off: t.off + p.off }), { gross: 0, off: 0 }), avg = all.gross ? all.off / all.gross * 100 : 0, end = [...bills.map(b => b.day), ...logs.map(l => l.day)].sort().pop() || today, habit = (sev, kind, p, id, text) => add(sev, kind, `${id}_${p.id}_${end}`, { day: end, t: Date.parse(end) + 864e5, who: p.name, text });
  S.forEach(p => { if (p.near >= 3) habit('orange', 'discount', p, 'near', `${p.near} bills with a discount just under the ${LIMIT}% limit`);
    if (p.bills >= 10 && p.offPct > 5 && p.offPct > avg * 1.5) habit('orange', 'discount', p, 'high', `Gives ${r2(p.offPct)}% discount on average, the shop ${r2(avg)}%`);
    if (p.cancelled >= 3) habit('red', 'bill', p, 'cancels', `${p.cancelled} bills made by this person were cancelled`);
    if (p.cleared >= 3) habit('red', 'bill', p, 'clears', `${p.cleared} bills were cleared without saving`);
    if (p.returns >= 5 && p.returns > p.bills * .15) habit('orange', 'ret', p, 'rets', `${p.returns} returns or exchanges in ${p.bills} bills`); });
  const rank = { red: 0, orange: 1, green: 2 }; return E.sort((a, b) => rank[a.sev] - rank[b.sev] || b.t - a.t);
}
/* One line for each person who made bills. */
function people({ bills, logs }){
  const M = {}, p = (id, name) => M[id] = M[id] || { id, name, bills: 0, gross: 0, off: 0, offPct: 0, near: 0, cancelled: 0, cleared: 0, removed: 0, returns: 0, payFix: 0, reprints: 0 }, seen = new Set();
  bills.forEach(b => { if (b.dup) return; const x = p(b.by, b.byName); if (b.cancelled) return x.cancelled++; x.bills++; x.gross = r2(x.gross + b.gross); x.off = r2(x.off + b.off); const o = Math.max(b.gross ? b.off / b.gross * 100 : 0, b.maxOff || 0); if (o >= NEAR && o <= LIMIT) x.near++; if (b.back) x.returns++; if ((b.gone || []).length) x.removed++; if (b.payFix) p(b.payFix.by, b.payFix.byName).payFix++; });
  logs.forEach(l => { if (!['cleared', 'reprint'].includes(l.type) || (l.nid && seen.has(l.nid))) return; seen.add(l.nid); p(l.who || l.by, l.whoName || l.byName)[l.type === 'cleared' ? 'cleared' : 'reprints']++; });
  return Object.values(M).map(x => ({ ...x, offPct: x.gross ? r2(x.off / x.gross * 100) : 0 })).sort((a, b) => b.bills - a.bills);
}

/* ---------- comparing a day with SiBi ---------- */
const METRICS = [['bills', 'Bills'], ['pairs', 'Pairs sold'], ['gross', 'Sale before discount', 1], ['off', 'Discount', 1], ['net', 'Net sale', 1], ['cash', 'Cash', 1], ['upi', 'UPI', 1], ['card', 'Card', 1], ['due', 'Udhaar', 1], ['back', 'Came back', 1]];
function dayOf(bills){ const L = bills.filter(b => !b.cancelled && !b.dup && !b.noSibi), s = f => r2(L.reduce((t, b) => t + f(b), 0));
  return { bills: L.length, pairs: s(b => b.pairs), gross: s(b => b.gross), off: s(b => b.off), net: s(b => b.total - (b.back ? b.back.total : 0)), cash: s(b => b.pay.cash - b.give.cash), upi: s(b => b.pay.upi - b.give.upi), card: s(b => b.pay.card), due: s(b => b.pay.due - b.give.due), back: s(b => b.back ? b.back.total : 0) }; }
const tail = no => { const m = String(no).match(/(\d+)\D*$/); return m ? +m[1] : null; };
/* Two columns copied from Excel: bill number and amount. An item-wise list repeats the number, so its amounts are added up. */
function readList(text){
  // The whole SiBi sales report, found by its headings, or just the two columns: number first, amount last
  const M = new Map(), T = String(text || '').split(/\r?\n/).map(row => row.split(row.includes('\t') ? '\t' : /\s+/).map(x => x.trim())), find = (r, L) => r.findIndex(c => L.includes(C.key(c)));
  const NO = ['invoiceno', 'invoicenumber', 'billno', 'billnumber'], AMT = ['amount', 'netamount', 'billamount', 'netamt'], h = T.findIndex(r => r.length > 4 && find(r, NO) >= 0 && find(r, AMT) >= 0), at = h < 0 ? null : [find(T[h], NO), find(T[h], AMT)];
  T.slice(h + 1).forEach(r => { if (r.some(x => /^(grand )?total:?$/i.test(x))) return; const c = r.filter(Boolean); if (!at && (c.length < 2 || c.length > 4)) return;
    const no = at ? r[at[0]] || '' : c[0], a = String((at ? r[at[1]] : c[c.length - 1]) || '').replace(/[₹,\s]/g, ''); if (!/\d/.test(no) || !/^-?\d+(\.\d+)?$/.test(a)) return;
    const k = C.key(no), x = M.get(k) || { no, amount: 0 }; x.amount = r2(x.amount + +a); M.set(k, x); });
  return [...M.values()];
}
/* Statuses, strictest last. Nothing is rounded: one paisa is a difference.
   pending: nothing typed yet. different: something does not fit. partial: what was checked fits, but figures are missing.
   totals: every total fits, bills not checked one by one. full: every total and every single bill fits, and the day is closed. */
const MUST = ['bills', 'net', 'off', 'cash', 'upi', 'card'];
function compare(bills, sibi, { others = [], closed = true } = {}){
  const app = dayOf(bills), figs = (sibi && sibi.figs) || {}, list = (sibi && sibi.list) || [], L = bills.filter(b => !b.cancelled && !b.dup && !b.noSibi), rows = METRICS.map(([k, name, rs]) => { const s = figs[k]; return { k, name, rs: !!rs, app: app[k], sibi: s === undefined || s === '' ? null : num(s), diff: s === undefined || s === '' ? null : r2(app[k] - num(s)) }; }), out = [];
  const worth = b => r2(b.total - (b.back ? b.back.total : 0)), left = L.filter(b => b.sibi), rest = [], bare = no => /^\d+$/.test(C.key(no)); let loose = 0;
  // the same SiBi number on two bills, also on another day
  const by = {}; [...others.filter(b => !b.cancelled && !b.dup && !b.noSibi && b.sibi && !bills.some(x => x.no === b.no)), ...left].forEach(b => (by[C.key(b.sibi)] = by[C.key(b.sibi)] || []).push(b));
  L.filter(b => b.sibi).forEach(b => { const o = by[C.key(b.sibi)].find(x => x.no !== b.no); if (o) out.push({ no: b.sibi, app: b.no, a: worth(b), s: null, text: `The same SiBi number is also on ${o.no}` }); });
  bills.filter(b => b.dup && !b.cancelled).forEach(b => out.push({ no: b.dup.sibi, app: b.no, a: worth(b.dup.bill), s: null, text: `Not counted: ${b.dup.reason === 'back' ? 'exchange on ' + b.dup.of + ', which is not counted' : 'the number was already on ' + b.dup.of}` }));
  if (list.length){ list.forEach(s => { const i = left.findIndex(b => C.key(b.sibi) === C.key(s.no)); if (i < 0) rest.push(s); else pair(s, left.splice(i, 1)[0]); });
    // Typed without SiBi's letters: 101 may stand for SB-101, but SB-101 never for CA-101, and only when no other bill could be meant.
    const T = (x, y) => (bare(x) || bare(y)) && tail(x) !== null && tail(x) === tail(y), fits = rest.map(s => left.filter(b => T(s.no, b.sibi)));
    rest.forEach((s, i) => { const m = fits[i]; if (m.length === 1 && fits.filter(f => f.includes(m[0])).length === 1){ loose++; pair(s, left.splice(left.indexOf(m[0]), 1)[0]); } else out.push({ no: s.no, app: '', a: null, s: s.amount, text: m.length ? 'More than one bill could be meant. Type the full SiBi number' : 'In SiBi, not in the app' }); });
    left.forEach(b => out.push({ no: b.sibi, app: b.no, a: worth(b), s: null, text: 'In the app, not in SiBi’s list' })); }
  else { const G = {}; left.forEach(b => { const t = tail(b.sibi), g = C.key(b.sibi).replace(/\d+$/, ''); if (t !== null) (G[g] = G[g] || []).push(t); }); Object.values(G).forEach(T => { if (T.length > 1 && Math.max(...T) - Math.min(...T) < 300) gaps(T).forEach(n => out.push({ no: String(n), app: '', a: null, s: null, text: 'SiBi number skipped: not entered in the app, or cancelled in SiBi' })); }); }
  L.filter(b => !b.sibi).forEach(b => out.push({ no: '', app: b.no, a: worth(b), s: null, text: 'No SiBi number was typed' }));
  function pair(s, b){ if (r2(worth(b) - s.amount) !== 0) out.push({ no: s.no, app: b.no, a: worth(b), s: s.amount, text: `The amounts are different by ${money(Math.abs(r2(worth(b) - s.amount)))}` }); }
  const extra = bills.filter(b => !b.cancelled && !b.dup && b.noSibi).length, typed = rows.filter(r => r.sibi !== null), done = [...typed.filter(r => !r.diff).map(r => r.name), ...(list.length ? ['Bill by bill'] : [])], noFig = rows.filter(r => r.sibi === null && (MUST.includes(r.k) || (['due', 'back'].includes(r.k) && r.app))).map(r => r.name);
  const missing = [...noFig, ...(list.length ? [] : ['Bill by bill']), ...(closed ? [] : ['Day closing']), ...(extra ? ['Old practice bills to cancel'] : [])];
  return { rows, out, extra, loose, done, missing, status: !typed.length && !list.length ? 'pending' : rows.some(r => r.diff) || out.length ? 'different' : !missing.length ? 'full' : !noFig.length && !extra ? 'totals' : 'partial' };
}
const api = { KINDS, METRICS, MUST, NEAR, BIG_GAP, goneOf, gaps, events, people, dayOf, readList, compare, tail };
if (typeof module !== 'undefined') module.exports = api; else root.Watch = api;
})(this);
