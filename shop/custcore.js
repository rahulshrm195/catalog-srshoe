/* Customers from SiBi: reads the customer list (points) or the sales report (past bills) copied from Excel, and adds up a customer's history. Nothing is written here. */
(function (root) {
  const node = typeof module !== 'undefined', C = node ? require('./core.js') : root.Core, Old = node ? require('./oldcore.js') : root.Old;
  const FIELDS = {
    list: [['mobile', 'Mobile number', true], ['name', 'Name'], ['pts', 'Points']],
    sales: [['no', 'Bill number', true], ['day', 'Date', true], ['mobile', 'Mobile number', true], ['amt', 'Bill amount', true], ['off', 'Discount'], ['name', 'Name']]
  };
  const ALIAS = {
    mobile: ['mobileno', 'mobile', 'mobilenumber', 'phoneno', 'phone', 'phonenumber', 'contactno', 'contact', 'cell'], name: ['printname', 'customername', 'custname', 'name', 'ledgername', 'partyname', 'customer', 'party'],
    pts: ['balancepoints', 'balpoints', 'pointsbalance', 'pointbalance', 'closingpoints', 'points', 'point', 'rewardpoints', 'loyaltypoints', 'totalpoints', 'pts'],
    no: ['invoiceno', 'invoicenumber', 'billno', 'billnumber'], day: ['date', 'invoicedate', 'billdate'], amt: ['amount', 'netamount', 'billamount', 'netamt'], off: ['discamt', 'discount', 'discountamount', 'discountamt']
  };
  const at = (r, i) => i === undefined || i === '' ? '' : String(r[i] ?? '').trim(), n = s => C.num(String(s).replace(/[₹,\s]/g, ''));
  /* Ten digits, also when typed with +91 or 0 in front. '' when it is not an Indian mobile number. */
  function mobile(t){ let d = String(t ?? '').trim().replace(/\.0$/, '').replace(/\D/g, ''); if (d.length === 12 && d.startsWith('91')) d = d.slice(2); if (d.length === 11 && d[0] === '0') d = d.slice(1); return /^[6-9]\d{9}$/.test(d) && !/^(\d)\1+$/.test(d) ? d : ''; }
  /* Excel shows dates in many ways. All dates of one column are read together, so 12/29/2026 tells that the month is first. */
  function days(L){
    const M = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' '), num = L.map(t => t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b/)), us = num.some(m => m && +m[2] > 12);
    const make = (y, m, d) => { y = +y < 100 ? 2000 + +y : +y; const x = new Date(Date.UTC(y, m - 1, d)); return y > 1999 && y < 2100 && x.getUTCMonth() === m - 1 && x.getUTCDate() === +d ? x.toISOString().slice(0, 10) : ''; };
    return L.map((t, i) => { let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); if (m) return make(m[1], +m[2], m[3]); m = t.match(/^(\d{1,2})[ /.-]([a-z]{3})[a-z]*[ /.,-]+(\d{2,4})\b/i); if (m) return make(m[3], M.indexOf(m[2].toLowerCase()) + 1, m[1]); m = num[i]; return m ? us ? make(m[3], +m[1], m[2]) : make(m[3], +m[2], m[1]) : ''; });
  }
  function read(text){
    const L = Old.cells(text).filter(r => r.some(Boolean)), hit = r => Object.values(ALIAS).filter(a => r.some(c => a.includes(C.key(c)))).length; let h = -1, best = 1;
    L.slice(0, 20).forEach((r, i) => { const x = hit(r); if (x > best){ best = x; h = i; } });
    const head = h < 0 ? Array.from({ length: Math.max(0, ...L.slice(0, 50).map(r => r.length)) }, (_, i) => 'Column ' + (i + 1)) : L[h], guess = {};
    if (h >= 0) Object.entries(ALIAS).forEach(([k, a]) => { const i = a.map(x => head.findIndex(c => C.key(c) === x)).find(i => i >= 0); if (i !== undefined) guess[k] = i; });
    return { head, rows: L.slice(h + 1), guess, kind: ['no', 'day', 'amt'].every(k => guess[k] !== undefined) ? 'sales' : 'list' };
  }
  /* What would be saved: { mobile: { name, pts, bills } } and why rows were left out. */
  function plan({ rows, guess: g, kind }, today){
    const out = {}, bad = { mobile: 0, date: 0, points: 0, amount: 0 }, seen = new Set(), S = { customers: 0, bills: 0, value: 0, points: 0, twice: 0 }, D = kind === 'sales' ? days(rows.map(r => at(r, g.day))) : [], when = {};
    rows.forEach((r, i) => {
      const raw = at(r, g.mobile), m = mobile(raw), name = C.tidy(at(r, g.name)); if (r.some(x => /^(grand )?total:?$/i.test(String(x).trim()))) return;
      if (kind === 'sales'){
        const no = C.key(at(r, g.no)); if (!/\d/.test(no)) return; if (!m) return void bad.mobile++; if (!D[i] || D[i] > today) return void bad.date++;
        const t = at(r, g.amt).replace(/[₹,\s]/g, ''); if (!/^-?\d+(\.\d+)?$/.test(t)) return void bad.amount++;
        const k = no + '_' + D[i].slice(0, 4), c = out[m] = out[m] || { bills: {} }; if (seen.has(k)) S.twice++; else { seen.add(k); S.bills++; S.value = C.r2(S.value + +t); }
        c.bills[k] = [D[i], C.r2(+t), Math.max(0, n(at(r, g.off)))]; if (name && !/^cash$/i.test(name) && D[i] >= (when[m] || '')){ c.name = name; when[m] = D[i]; } return;
      }
      if (!m){ if (raw || name) bad.mobile++; return; }
      const c = out[m] = out[m] || {}; if (seen.has(m)) S.twice++; seen.add(m); if (name) c.name = name;
      if (g.pts !== undefined){ const t = at(r, g.pts).replace(/[,\s]/g, ''); if (t && !/^-?\d+(\.\d+)?$/.test(t)) bad.points++; else { c.pts = C.r2((c.pts || 0) + (+t || 0)); S.points = C.r2(S.points + (+t || 0)); } }
    });
    S.customers = Object.keys(out).length; return { out, bad, stats: S };
  }
  /* One customer's bills, newest first: SiBi's and this app's. A trial bill that carries a SiBi number already in the list is the same sale. */
  function history(cust, bills = []){
    const old = (cust && cust.sibiBills) || {}, L = Object.entries(old).map(([k, [d, v, off]]) => ({ d, v, off, no: k.split('_')[0].toUpperCase(), old: true }));
    bills.filter(b => !b.cancelled && !b.dup && !b.practice && !(b.sibi && old[C.key(b.sibi) + '_' + b.day.slice(0, 4)])).forEach(b => L.push({ d: b.day, v: C.r2(b.total - (b.back ? b.back.total : 0)), off: b.off || 0, no: b.no, pairs: b.pairs }));
    L.sort((a, b) => a.d < b.d ? 1 : a.d > b.d ? -1 : 0); const v = C.r2(L.reduce((t, x) => t + x.v, 0)), off = L.reduce((t, x) => t + x.off, 0), full = L.reduce((t, x) => t + Math.max(0, x.v) + x.off, 0);
    return { L, n: L.length, v, off: C.r2(off), pct: full ? Math.round(off / full * 1000) / 10 : 0, last: L[0] ? L[0].d : '' };
  }
  const hide = m => m.slice(0, 2) + '••••••' + m.slice(-2);
  const api = { FIELDS, mobile, days, read, plan, history, hide };
  if (node) module.exports = api; else root.Cust = api;
})(this);
