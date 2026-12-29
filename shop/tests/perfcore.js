// Shop performance sums. Run: node perfcore.js
const P=require('../perfcore.js'),a=require('assert');
a.equal(P.datesOf('2026-11').length,30);a.equal(P.datesOf('2028-02').length,29);a.equal(P.weekday('2026-11-01'),0);a.equal(P.monthBefore('2027-01'),'2026-12');a.equal(P.monthBefore('2026-12'),'2026-11');
const sum=o=>Object.values(o).reduce((x,y)=>x+y,0);
let T=P.split({amount:300000,more:30},'2026-11');a.equal(sum(T),300000);a.ok(Math.abs(T['2026-11-07']/T['2026-11-04']-1.3)<.01);T=P.split({amount:300001,more:0,fix:{'2026-11-08':0,'2026-11-06':25000}},'2026-11');a.equal(sum(T),300001);a.equal(T['2026-11-08'],0);a.equal(T['2026-11-06'],25000);
for(let i=0;i<300;i++){const x={amount:Math.round(Math.random()*1e6)+1,more:i%200,fix:i%3?{}:{'2026-11-03':0}};a.equal(sum(P.split(x,'2026-11')),x.amount);a.ok(Object.values(P.split(x,'2026-11')).every(v=>v>=0))}
let n=1000;const B=(day,sm,lines,o={})=>({no:'TR-'+ ++n,series:'TR',day,madeAt:day+'T'+(o.t||'06:30')+':00Z',sm,smName:sm.toUpperCase(),lines:lines.map(([bar,qty,net])=>({code:'S1',bar,qty,net})),pairs:lines.reduce((s,l)=>s+l[1],0),total:lines.reduce((s,l)=>s+l[2],0),off:0,...o});
const costs={S1:{b1:{v:3000,q:10},b2:{v:500,q:1}}};
const b1=B('2026-11-02','an',[['b1',2,1000],['b2',1,900]]),b2=B('2026-11-02','mu',[['',1,700]],{t:'13:45'}),b3=B('2026-11-05','mu',[['b1',1,600]],{back:{no:b1.no,total:500,q:{b1:1},lines:[{code:'S1',bar:'b1',q:1,p:500}]}}),gone=B('2026-11-05','mu',[['b1',1,9999]],{cancelled:{}}),real=B('2026-11-05','mu',[['b1',1,9999]],{series:'SR'});
const all=[b1,b2,b3,gone,real],R=P.month('2026-11',all,{costs,series:'TR'});
a.equal(R.total.sale,2700);a.equal(R.total.sold,3200);a.equal(R.total.back,500);a.equal(R.total.bills,2,'an exchange is not a new bill');a.equal(R.total.pairs,4);
// profit: 1000-600, 900-500, then 600-300 minus (500-300); the unknown shoe is kept apart
a.equal(R.total.gain,900);a.equal(R.total.known,2000);a.equal(R.total.unknown,700);a.equal(R.total.unknownPairs,1);
a.deepEqual(R.men.map(m=>[m.id,m.sale,m.bills,m.pairs]),[['an',1400,1,2],['mu',1300,1,2]]);a.equal(R.men.reduce((s,m)=>s+m.sale,0),R.total.sale,'salesmen add up to the shop');
a.deepEqual(R.hours,{12:{bills:1,sale:1900},19:{bills:1,sale:700}});a.equal(R.week[1].avg,2600);a.deepEqual(R.used,['2026-11-02','2026-11-05']);a.equal(R.week.reduce((s,w)=>s+w.sale,0),2700);
a.deepEqual(P.rates(R.total),{perBill:2,bill:1350,pair:675});a.deepEqual(P.rates({sale:0,bills:0,pairs:0}),{perBill:0,bill:0,pair:0});
const early=P.month('2026-11',[B('2026-11-03','mu',[],{pairs:0,total:0,sm:'',back:{no:'TR-5',total:400,q:{x:1},lines:[{code:'',bar:'',q:1,p:400}]}})],{from:{'TR-5':{sm:'ka',smName:'KA'}}});a.deepEqual(early.men.map(m=>[m.id,m.sale]),[['ka',-400]]);a.equal(P.month('2026-11',[B('2026-11-03','',[],{back:{no:'',old:'SB1',total:400,q:{},lines:[{q:1,p:400}]}})]).men[0].name,'Old SiBi bills');
// plan: 10 days of 1000 done, target 30000 without weekend extra
const L=P.datesOf('2026-11').slice(0,10).map(d=>B(d,'an',[['b1',1,500]])),M=P.month('2026-11',L),q=P.plan({amount:30000,more:0},'2026-11',M,'2026-11-11');a.deepEqual([q.need,q.avg,q.open,q.left,q.pace,q.sofar],[1250,1250,20,25000,15000,11000]);
a.equal(P.plan({amount:4000,more:0},'2026-11',M,'2026-11-11').need,0);const z=P.plan({amount:30000,more:0},'2026-11',M,'2026-12-01');a.ok(z.over);a.equal(z.left,25000);a.equal(P.plan({amount:30000,more:0,fix:{'2026-11-11':0}},'2026-11',M,'2026-11-11').need,0);
// started in the middle of the month: the pace is not spoiled by the empty days before
const mid=P.month('2026-11',P.datesOf('2026-11').slice(9,19).map(d=>B(d,'an',[['b1',1,1000]])));a.equal(P.plan({amount:30000,more:0},'2026-11',mid,'2026-11-20').pace,21000);
console.log('performance calculations ok');
