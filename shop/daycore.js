/* SR Shoes day closing: sums only, no screen or database, so they can be tested alone. */
(function(root){
const C = typeof module !== 'undefined' ? require('./core.js') : root.Core, { r2, num } = C;
const NOTES = [500, 200, 100, 50, 20, 10], REASON_ABOVE = 50, EXPENSE_LIMIT = 500;
const CATS = ['Tea and water', 'Rent', 'Electricity', 'Packaging', 'Transport', 'Repairs', 'Cleaning', 'Miscellaneous', 'Other'];
/* Every kind of money in or out of the drawer. "ask": the owner must say yes first. */
const KINDS = {
  expense: { name: 'Shop expense', dir: 'out' }, supplier: { name: 'Paid to a supplier', dir: 'out' }, advance: { name: 'Staff advance', dir: 'out', ask: true }, salary: { name: 'Salary in cash', dir: 'out', ask: true },
  owner: { name: 'Taken by the owner, SIP, pavti', dir: 'out' }, bank: { name: 'Put in the bank', dir: 'out' }, udhaar: { name: 'Udhaar received', dir: 'in' }, added: { name: 'Change or cash added', dir: 'in' }, home: { name: 'Cash from home', dir: 'in' }, other: { name: 'Other income', dir: 'in' }, fix: { name: 'Owner’s correction', dir: 'in' }
};
const needsOwner = e => !!KINDS[e.type].ask || (e.type === 'expense' && num(e.amount) > EXPENSE_LIMIT);
const countNotes = n => r2(NOTES.reduce((s, x) => s + x * (parseInt(n[x], 10) || 0), 0) + num(n.coins));
const sum = (L, f) => r2(L.reduce((s, x) => s + f(x), 0));
/* bills: whose cash went into this day. undone: bills cancelled during this day, also ones made earlier. entries: cash book lines of this day. */
function daySums({ bills, undone, entries, open }){
  const paid = entries.filter(e => e.status === 'paid'), live = bills.filter(b => !b.cancelled && !b.dup), back = live.filter(b => b.back), cashOnly = paid.filter(e => e.mode === 'Cash'), by = (L, t) => sum(L.filter(e => e.type === t), e => e.amount);
  const got = k => r2(sum(bills, b => b.pay[k] - (b.give[k] || 0)) - sum(undone, b => b.pay[k] - (b.give[k] || 0)));
  const kinds = {}; Object.keys(KINDS).forEach(t => kinds[t] = by(cashOnly, t)); const fixIn = sum(cashOnly.filter(e => e.type === 'fix'), e => e.dir === 'in' ? e.amount : -e.amount); kinds.fix = fixIn;
  const cash = got('cash'), cashIn = r2(kinds.udhaar + kinds.added + kinds.home + kinds.other), cashOut = r2(kinds.expense + kinds.supplier + kinds.advance + kinds.salary + kinds.owner + kinds.bank), other = m => sum(paid.filter(e => e.type === 'udhaar' && e.mode === m), e => e.amount);
  const cats = {}; paid.filter(e => e.type === 'expense').forEach(e => cats[e.cat] = r2((cats[e.cat] || 0) + e.amount));
  return { bills: live.length, pairs: live.reduce((s, b) => s + b.pairs, 0), sales: sum(live, b => b.total), off: sum(live, b => b.off), returns: sum(back, b => b.back.total), backPairs: back.reduce((s, b) => s + Object.values(b.back.q).reduce((x, y) => x + y, 0), 0),
    cash, upi: r2(got('upi') + other('UPI')), card: r2(got('card') + other('Card')), udhaar: sum(live, b => b.pay.due - b.give.due), notesUsed: sum(live, b => b.pay.note), notesMade: sum(live, b => b.give.note), cancelled: undone.length,
    kinds, cats, cashIn, cashOut, open, expected: r2(open + cash + cashIn - cashOut + fixIn) };
}
/* Supplier account: bills entered add to what we owe; payments reduce it. A payment made with the bill is already in the bill. */
function supplierAccount(opening, purchases, payments){
  const L = [...purchases.flatMap(p => [...(p.cancelled ? [] : [{ day: p.billDate, text: `${p.no}, bill ${p.billNo}`, add: p.paperTotal, less: 0 }]), ...(p.pay.amount ? [{ day: p.billDate, text: `Paid with ${p.no}${p.cancelled ? ' (cancelled, money still with the supplier)' : ''} by ${p.pay.mode}${p.pay.ref ? ', ref ' + p.pay.ref : ''}`, add: 0, less: p.pay.amount }] : [])]),
    ...payments.filter(e => e.status === 'paid' && !e.purchase).map(e => ({ day: e.day, text: `Paid by ${e.mode}${e.ref ? ', ref ' + e.ref : ''}${e.note ? '. ' + e.note : ''}`, add: 0, less: e.amount }))].sort((a, b) => a.day < b.day ? -1 : a.day > b.day ? 1 : 0);
  let bal = num(opening); L.forEach(x => { bal = r2(bal + x.add - x.less); x.bal = bal; }); return { lines: L, bal };
}
const api = { NOTES, REASON_ABOVE, EXPENSE_LIMIT, CATS, KINDS, needsOwner, countNotes, daySums, supplierAccount };
if (typeof module !== 'undefined') module.exports = api; else root.Day = api;
})(this);
