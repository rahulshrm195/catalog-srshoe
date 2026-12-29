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
/* How the bill was paid. Cash received may be left empty: that means the exact amount. With udhaar the rest is owed. */
function calcPay(p, total){
  const m = p.mode, parts = m === 'Split' || m === 'Udhaar', cash = m === 'Cash' ? total : parts ? num(p.cash) : 0, upi = m === 'UPI' ? total : parts ? num(p.upi) : 0, card = m === 'Card' ? total : parts ? num(p.card) : 0;
  const received = cash ? (String(p.received || '').trim() ? num(p.received) : cash) : 0;
  return { mode: m, cash, upi, card, received, change: r2(Math.max(0, received - cash)), ref: card ? String(p.ref || '').trim() : '', due: m === 'Udhaar' ? r2(total - cash - upi - card) : 0 };
}
/* Pairs coming back count at the price really paid, and never more than what is left of the old bill. */
const MOST_BACK = 6; // the database checks every pair of an exchange, and has room for about 8
const RETURN_DAYS = 7, NOTE_DAYS = 90;
const taken = b => b.back ? b.back.lines.filter(l => l.take > 0) : [];
const backTotal = b => { const t = Math.round(taken(b).reduce((s, l) => s + l.p * l.take, 0)); return b.back && b.back.src === 'bill' ? Math.min(t, r2(b.back.max)) : t; };
/* New shoes, minus shoes coming back, minus a credit note. More than zero: the customer pays. Less: we owe the customer. */
function settle(b){
  const c = calcBill(b), back = backTotal(b), note = b.note ? b.note.amount : 0, net = r2(c.total - back - note), amt = Math.max(0, net), y = calcPay(b.pay, amt), left = Math.max(0, -net), how = b.note ? 'note' : b.give || 'note';
  return { c, back, note, net, amt, y, left, how, give: { cash: 0, upi: 0, note: 0, due: 0, [how]: left } };
}
/* What the customer may still give back from a saved bill. A sticker number, or the line's own ID when the pair had no sticker. */
const canReturn = lines => Object.fromEntries(lines.map(l => [l.bar || l.id, { q: l.qty, p: r2(l.net / l.qty) }]));
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const addDays = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
/* Everything in this bill that only the owner can allow. */
function ownerNeeds(b, day, cust){
  const s = settle(b), out = [], k = b.back, some = taken(b).length > 0;
  if (s.c.maxOff > LIMIT || s.c.off > s.c.gross * LIMIT / 100 + .01) out.push(`Discount of ${Math.round(s.c.off / s.c.gross * 100)}%, more than ${LIMIT}%`);
  if (some && k.day && daysBetween(k.day, day) > RETURN_DAYS) out.push(`Return after ${daysBetween(k.day, day)} days, more than ${RETURN_DAYS}`);
  if (some && k.src === 'none') out.push('Return without a bill');
  if (some && k.src === 'sibi' && k.again) out.push('Second return on SiBi bill ' + k.old);
  if (some && k.src === 'sibi' && (s.give.note || s.give.due)) out.push('Credit for a SiBi bill, whose price the app can’t check');
  if (s.give.cash || s.give.upi) out.push(`Money back: ${money(s.left)} by ${s.give.cash ? 'cash' : 'UPI'}`);
  if (s.y.due > 0 && ((cust && cust.bal) || 0) + s.y.due > ((cust && cust.limit) || 0)) out.push(`Udhaar of ${money(s.y.due)}${cust && cust.bal ? ', already owes ' + money(cust.bal) : ''}. Limit ${money((cust && cust.limit) || 0)}`);
  return out;
}
/* What must be put right before saving. First entry is shown; "at" says which box to go to. */
function billProblems(b){
  const out = [], z = settle(b), c = z.c, back = taken(b), say = (at, t) => out.push({ at, t });
  if (!b.lines.length && !back.length) say('scan', b.back ? 'Scan the pair that is coming back' : 'Scan or type a shoe first');
  back.forEach(l => { if (!l.cond) say('back', l.name + ': pick why it is coming back'); if (!Number.isInteger(l.take) || l.take > l.left) say('back', l.name + ': only ' + l.left + ' can come back'); });
  if (back.length > MOST_BACK) say('back', `At most ${MOST_BACK} different pairs can come back in one bill`);
  b.lines.forEach(l => {
    if (!okNum(l.disc) || (l.discType !== '₹' ? num(l.disc) >= 100 : num(l.disc) >= l.rate * l.qty && num(l.disc) > 0)) say('scan', l.name + ': check the discount');
    if (!Number.isInteger(l.qty) || l.qty < 1 || l.qty > 99) say('scan', l.name + ': check the quantity');
  });
  if (!okNum(b.disc) || (num(b.disc) > 0 && c.exact <= 0)) say('disc', 'Check the discount on the bill');
  if (!b.sm && b.lines.length) say('sm', 'Pick the salesman');
  if (b.mobile && !/^[6-9]\d{9}$/.test(b.mobile)) say('mobile', 'Mobile number must have 10 digits');
  const p = b.pay, y = z.y;
  for (const k of ['cash', 'upi', 'card', 'received']) if (!okNum(p[k])) say(k, 'Check the amount: type only a number');
  if (p.mode === 'Split' && z.amt && r2(y.cash + y.upi + y.card) !== z.amt) say('cash', `Split amounts add up to ${money(r2(y.cash + y.upi + y.card))}, to pay is ${money(z.amt)}`);
  if (p.mode === 'Udhaar' && z.amt && y.due <= 0) say('cash', 'Nothing is left for udhaar. Pick another way to pay');
  if ((y.due > 0 || z.give.due) && (!b.mobile || !b.name)) say('mobile', 'Udhaar needs the customer’s mobile number and name');
  if ((z.give.cash || z.give.upi) && back.some(l => l.disc)) say('give', 'A discounted pair can be exchanged or get a credit note, but no money back');
  if (b.note && z.amt === 0 && z.left >= b.note.amount) say('note', 'The credit note is not needed for this bill. Take it off');
  if (y.cash && y.received < y.cash) say('received', 'Cash received is less than ' + money(y.cash));
  if (y.upi && z.amt && !p.ok) say('upiok', 'Check that the UPI money has arrived, then tick the box');
  const by = {}; b.lines.forEach(l => { if (l.bar) (by[l.code] = by[l.code] || new Set()).add(l.bar); });
  back.forEach(l => { if (l.bar) (by[l.code] = by[l.code] || new Set()).add(l.bar); });
  const most = back.length ? MOST_BACK : 10; if (Object.values(by).some(s => s.size > most)) say('scan', `More than ${most} sizes of one shoe: make a second bill for the rest`);
  return out;
}
/* One bag is filled in by itself: small for one pair of chappals or kids' shoes, medium for one pair of shoes, large for two pairs or more. */
const SMALL = ['Chappals', 'Slippers', 'Sliders'];
function autoBags(lines){
  const f = lines.filter(l => l.type !== 'Accessories'), n = f.reduce((s, l) => s + l.qty, 0);
  return n > 1 ? { Large: 1 } : !n ? {} : SMALL.includes(f[0].category) || f[0].gender === 'Kids' ? { Small: 1 } : { Medium: 1 };
}
/* Fingerprint of what the owner says yes to: shoes, quantities and discounts. */
const billMark = b => C.hash(JSON.stringify([b.lines.map(l => [l.code, l.bar, l.name, l.size, l.rate, l.qty, num(l.disc), l.discType]), num(b.disc), b.discType, taken(b).map(l => [l.k, l.take, l.p, l.cond]), b.back ? [b.back.no, b.back.old] : [], settle(b).give, settle(b).y.due, b.mobile]));
/* A bill that counts in sales, stock and cash. "dup": its SiBi number was already on another bill, so it is kept for the owner and counted nowhere. */
const counts = b => !b.cancelled && !b.dup;
/* Who may make bills. Owner always; purchase staff only when the owner ticks it; accountant and stock counting staff never. The database rules say the same. */
const mayBill = p => !!p && (p.role === 'owner' || (['manager', 'counter', 'purchase'].includes(p.role) && (p.bills === undefined || p.bills === null ? p.role !== 'purchase' : p.bills === true)));
const NIL = { cash: 0, upi: 0, note: 0, due: 0 };
/* What is stored for such a bill: every figure that anything adds up is zero, and the whole bill is kept inside "dup". */
function uncounted(b, of, reason){
  return { uid: b.uid, rev: b.rev, no: b.no, series: b.series, seq: b.seq, device: b.device, by: b.by, byName: b.byName, sm: '', smName: '', mobile: '', name: '', from: b.from, lines: [{ id: 'x', code: '', bar: '', name: 'Not counted', size: '', qty: 1, rate: 0, mrp: 0, off: 0, share: 0, net: 0 }], pairs: 1, gross: 0, off: 0, billOff: 0, roundOff: 0, total: 0, maxOff: 0,
    pay: { ...NIL, mode: '', card: 0, received: 0, change: 0, ref: '', uref: '', noteNo: '', noteUntil: '' }, give: { ...NIL }, can: {}, bags: {}, sold: {}, gone: [], madeAt: b.madeAt, day: b.day, offline: !!b.offline, sibi: '', sibiKey: '', dup: { of, reason, sibi: b.sibi || '', key: b.sibiKey || '', bill: b } };
}
const upiLink = (id, amount, note) => `upi://pay?pa=${encodeURIComponent(id).replace('%40', '@')}&pn=${encodeURIComponent('SR Shoes')}&am=${amount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(note)}`;
const api = { RETURN_DAYS, NOTE_DAYS, taken, backTotal, settle, canReturn, daysBetween, addDays, ownerNeeds, LIMIT, calcBill, calcPay, billProblems, autoBags, billMark, upiLink, counts, mayBill, uncounted };
if (typeof module !== 'undefined') module.exports = api; else root.Bill = api;
})(this);
