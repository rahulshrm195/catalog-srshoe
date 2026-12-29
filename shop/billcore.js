/* SR Shoes billing: calculations only, no screen or database, so they can be tested alone. */
(function(root){
const C = typeof module !== 'undefined' ? require('./core.js') : root.Core, { r2, num, okNum, money } = C;
const LIMIT = 15; // % a staff member may give without the owner
/* Works out every line. A discount on the whole bill is shared across the lines, so a later return refunds the price really paid. */
function calcBill(b){
  const L = b.lines.map(l => { const gross = r2(l.rate * l.qty), d = num(l.disc); return { gross, off: r2(Math.min(gross, l.discType === '₹' ? d : gross * d / 100)) }; });
  const gross = r2(L.reduce((s, x) => s + x.gross, 0)), left = r2(L.reduce((s, x) => s + x.gross - x.off, 0));
  const billOff = r2(Math.min(left, b.discType === '%' ? left * num(b.disc) / 100 : num(b.disc)));
  let run = 0, given = 0; L.forEach(x => { const n = x.gross - x.off; run += n; const upto = left ? r2(billOff * run / left) : 0; x.share = r2(upto - given); given = upto; x.net = r2(n - x.share); x.pct = x.gross ? r2((x.gross - x.net) / x.gross * 100) : 0; });
  const exact = r2(left - billOff), total = Math.round(exact), pairs = b.lines.reduce((s, l) => s + l.qty, 0);
  return { L, gross, billOff, off: r2(gross - exact), exact, total, roundOff: r2(total - exact), pairs, maxOff: L.reduce((m, x) => Math.max(m, x.pct), 0) };
}
/* How the bill was paid. Cash received may be left empty: that means the exact amount. */
function calcPay(p, total){
  const m = p.mode, cash = m === 'Cash' ? total : m === 'Split' ? num(p.cash) : 0, upi = m === 'UPI' ? total : m === 'Split' ? num(p.upi) : 0, card = m === 'Card' ? total : m === 'Split' ? num(p.card) : 0;
  const received = cash ? (String(p.received || '').trim() ? num(p.received) : cash) : 0;
  return { mode: m, cash, upi, card, received, change: r2(Math.max(0, received - cash)), ref: card ? String(p.ref || '').trim() : '' };
}
/* What must be put right before saving. First entry is shown; "at" says which box to go to. */
function billProblems(b){
  const out = [], c = calcBill(b), say = (at, t) => out.push({ at, t });
  if (!b.lines.length) say('scan', 'Scan or type a shoe first');
  b.lines.forEach(l => {
    if (!okNum(l.disc) || (l.discType !== '₹' ? num(l.disc) >= 100 : num(l.disc) >= l.rate * l.qty && num(l.disc) > 0)) say('scan', l.name + ': check the discount');
    if (!Number.isInteger(l.qty) || l.qty < 1 || l.qty > 99) say('scan', l.name + ': check the quantity');
  });
  if (!okNum(b.disc) || (num(b.disc) > 0 && c.exact <= 0)) say('disc', 'Check the discount on the bill');
  if (!b.sm) say('sm', 'Pick the salesman');
  if (b.mobile && !/^[6-9]\d{9}$/.test(b.mobile)) say('mobile', 'Mobile number must have 10 digits');
  const p = b.pay, y = calcPay(p, c.total);
  for (const k of ['cash', 'upi', 'card', 'received']) if (!okNum(p[k])) say(k, 'Check the amount: type only a number');
  if (p.mode === 'Split' && r2(y.cash + y.upi + y.card) !== c.total) say('cash', `Split amounts add up to ${money(r2(y.cash + y.upi + y.card))}, the bill is ${money(c.total)}`);
  if (y.cash && y.received < y.cash) say('received', 'Cash received is less than ' + money(y.cash));
  if (y.upi && !p.ok) say('upiok', 'Check that the UPI money has arrived, then tick the box');
  const by = {}; b.lines.forEach(l => { if (l.bar) (by[l.code] = by[l.code] || new Set()).add(l.bar); });
  if (Object.values(by).some(s => s.size > 10)) say('scan', 'More than 10 sizes of one shoe: make a second bill for the rest');
  return out;
}
/* One bag is filled in by itself: small for one pair of chappals or kids' shoes, medium for one pair of shoes, large for two pairs or more. */
const SMALL = ['Chappals', 'Slippers', 'Sliders'];
function autoBags(lines){
  const f = lines.filter(l => l.type !== 'Accessories'), n = f.reduce((s, l) => s + l.qty, 0);
  return n > 1 ? { Large: 1 } : !n ? {} : SMALL.includes(f[0].category) || f[0].gender === 'Kids' ? { Small: 1 } : { Medium: 1 };
}
/* Fingerprint of what the owner says yes to: shoes, quantities and discounts. */
const billMark = b => C.hash(JSON.stringify([b.lines.map(l => [l.code, l.bar, l.name, l.size, l.rate, l.qty, num(l.disc), l.discType]), num(b.disc), b.discType]));
const upiLink = (id, amount, note) => `upi://pay?pa=${encodeURIComponent(id).replace('%40', '@')}&pn=${encodeURIComponent('SR Shoes')}&am=${amount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(note)}`;
const api = { LIMIT, calcBill, calcPay, billProblems, autoBags, billMark, upiLink };
if (typeof module !== 'undefined') module.exports = api; else root.Bill = api;
})(this);
