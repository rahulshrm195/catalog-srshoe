/* SR Shoes shop performance: sums only, no screen or database, so they can be tested alone. */
(function(root){
const C = typeof module !== 'undefined' ? require('./core.js') : root.Core, { r2, num } = C;
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const datesOf = m => { const [y, k] = m.split('-').map(Number), n = new Date(Date.UTC(y, k, 0)).getUTCDate(); return Array.from({ length: n }, (_, i) => `${m}-${String(i + 1).padStart(2, '0')}`); };
const weekday = d => new Date(d + 'T00:00:00Z').getUTCDay(), monthBefore = m => { const [y, k] = m.split('-').map(Number); return k === 1 ? `${y - 1}-12` : `${y}-${String(k - 1).padStart(2, '0')}`; };
/* One monthly target shared over the days. Saturday and Sunday get "more" % extra; a day the owner fixed (0 = closed) keeps its figure. Always adds up to the target. */
function split(t, month){
  const D = datesOf(month), fix = t.fix || {}, w = d => d in fix ? 0 : [0, 6].includes(weekday(d)) ? 1 + num(t.more) / 100 : 1, all = D.reduce((s, d) => s + w(d), 0), rest = Math.max(0, num(t.amount) - D.reduce((s, d) => s + (d in fix ? fix[d] : 0), 0));
  let run = 0, given = 0; const out = {}; D.forEach(d => { if (d in fix) return out[d] = fix[d]; run += w(d); const upto = all ? Math.round(rest * run / all) : 0; out[d] = upto - given; given = upto; }); return out;
}
const zero = () => ({ sale: 0, sold: 0, back: 0, bills: 0, pairs: 0, off: 0, gain: 0, known: 0, unknown: 0, unknownPairs: 0 });
const add = (a, b) => { Object.keys(b).forEach(k => a[k] = r2(a[k] + b[k])); return a; };
/* Sales are what was sold minus what came back. An exchange is not counted as a new bill, so the averages stay true.
   Profit uses the real cost of each sticker number. A pair whose cost is not known is kept apart, never guessed. */
function facts(b, costs){
  const f = zero(), back = b.back ? b.back.total : 0; f.sold = b.total; f.back = back; f.sale = r2(b.total - back); f.off = b.off || 0; f.bills = !b.back && b.pairs > 0 ? 1 : 0;
  const one = (code, bar, q, money, sign) => { const k = bar && costs && costs[code] && costs[code][bar]; if (k && k.q > 0){ f.known += sign * money; f.gain += sign * (money - k.v / k.q * q); } else { f.unknown += sign * money; f.unknownPairs += sign * q; } };
  b.lines.forEach(l => { f.pairs += l.qty; one(l.code, l.bar, l.qty, l.net, 1); });
  if (b.back){ const full = b.back.lines.reduce((s, l) => s + l.p * l.q, 0) || 1; b.back.lines.forEach(l => { f.pairs -= l.q; one(l.code, l.bar, l.q, l.p * l.q * back / full, -1); }); }
  Object.keys(f).forEach(k => f[k] = r2(f[k])); return f;
}
const rates = f => ({ perBill: f.bills ? r2(f.pairs / f.bills) : 0, bill: f.bills ? r2(f.sale / f.bills) : 0, pair: f.pairs > 0 ? r2(f.sale / f.pairs) : 0 });
/* from: who sold the old bill a pair came back from, { bill no: { sm, smName } }. The return comes off that salesman, not off the one who served it. */
function month(m, bills, { costs, from = {}, series } = {}){
  const live = bills.filter(b => !b.cancelled && !b.dup && !b.noSibi && (!series || b.series === series) && b.day.slice(0, 7) === m), days = {}, men = {}, hours = {}, total = zero(); datesOf(m).forEach(d => days[d] = zero());
  const man = (id, name) => men[id] = men[id] || { id, name, ...zero() }, own = {}; live.forEach(b => own[b.no] = b);
  live.forEach(b => { const f = facts(b, costs); add(days[b.day], f); add(total, f);
    const h = new Date(Date.parse(b.madeAt) + 19800000).getUTCHours(); if (f.bills){ const x = hours[h] = hours[h] || { bills: 0, sale: 0 }; x.bills++; x.sale = r2(x.sale + b.total); }
    if (b.pairs > 0){ const x = man(b.sm, b.smName); x.sale = r2(x.sale + b.total); x.sold = r2(x.sold + b.total); x.bills += f.bills; x.pairs += b.pairs; x.off = r2(x.off + (b.off || 0)); }
    if (b.back){ const o = own[b.back.no] || from[b.back.no] || { sm: '', smName: 'Old SiBi bills' }, x = man(o.sm, o.smName), q = b.back.lines.reduce((s, l) => s + l.q, 0); x.sale = r2(x.sale - b.back.total); x.back = r2(x.back + b.back.total); x.pairs -= q; } });
  const used = datesOf(m).filter(d => days[d].sold || days[d].back || days[d].bills), week = DAYS.map((name, i) => { const L = used.filter(d => weekday(d) === i), s = r2(L.reduce((t, d) => t + days[d].sale, 0)); return { name, days: L.length, sale: s, avg: L.length ? r2(s / L.length) : 0, bills: L.length ? r2(L.reduce((t, d) => t + days[d].bills, 0) / L.length) : 0 }; });
  return { days, total, used, week, men: Object.values(men).sort((a, b) => b.sale - a.sale), hours };
}
/* Where the month stands on a day: what is left, what is needed that day, and where the month ends if it goes on like this. */
function plan(t, m, res, today){
  const T = split(t, m), D = datesOf(m), last = D[D.length - 1], amount = num(t.amount), sale = res.total.sale; if (today > last) return { T, over: true, left: r2(amount - sale), pct: amount ? sale / amount * 100 : 0 };
  const sum = L => L.reduce((s, d) => s + T[d], 0), before = D.filter(d => d < today), ahead = D.filter(d => d >= today), done = r2(before.reduce((s, d) => s + res.days[d].sale, 0)), left = r2(amount - done), rest = sum(ahead), open = ahead.filter(d => T[d] > 0).length;
  const need = left <= 0 ? 0 : rest ? Math.ceil(left * (T[today] || 0) / rest) : 0, seen = before.filter(d => d >= (res.used[0] || today)), base = sum(seen);
  return { T, over: false, pct: amount ? sale / amount * 100 : 0, left: r2(amount - sale), need, open, avg: left > 0 && open ? Math.ceil(left / open) : 0, sofar: sum(before) + (T[today] || 0), pace: seen.length >= 5 && base ? Math.round(done + done / base * rest) : null };
}
const api = { DAYS, datesOf, weekday, monthBefore, split, facts, rates, month, plan };
if (typeof module !== 'undefined') module.exports = api; else root.Perf = api;
})(this);
