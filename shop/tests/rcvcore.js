// Receive goods, the calculations. Run: node rcvcore.js
const V=require('../rcvcore.js'),C=require('../core.js'),a=require('assert'),T='2026-12-30';
const row=(rid,colours,q,o={})=>({rid,colours,q,mrp:'999',rate:'',sell:'',...o}),art=(article,rows,o={})=>({aid:article,type:'Footwear',article,brand:'Sparx',gender:'Men',mrp:'999',rows,...o});
const qc=Object.fromEntries(C.QC.map(([k])=>[k,{r:'pass',note:''}])),st={by:'x',name:'X',at:'2026-12-30T10:00:00Z'};
const mk=()=>({id:'r1',status:'open',g:{supplierName:'S',billNo:'7',billDate:T,recDate:T,paperPairs:'5',cartons:'ok',cartonNote:'',c1:'5',c2:'5',w1:'A',w2:'B',qc,remarks:''},b:{supplierId:'s',supplierName:'S',bill:'ok'},stock:{salt:'z',by:'x',byName:'X',articles:[art('Zed',[row('r1',['Black'],{8:'2',9:'1'}),row('r2',['Navy'],{8:'2'})])]},steps:{s1:st,s2:st,s3:st,s4:st}});
let r=mk();for(let n=1;n<6;n++)a.deepEqual(V.left(r,n,T),[],'step '+n);a.equal(V.next(r,T,false),5);
const bad=(n,f,re)=>{const x=mk();f(x);a.match(V.left(x,n,T).join('|'),re);a.equal(V.ok(x,n,T),false);a.match(V.left(x,5,T).join('|'),new RegExp('Step '+n))};
bad(1,x=>x.g.c2='4',/different/);bad(1,x=>x.g.c1=x.g.c2='0',/both counts/);bad(1,x=>x.g.billDate='2026-12-31',/future/);bad(1,x=>x.g.cartons='bad',/wrong with the cartons/);bad(1,x=>x.g.w2='',/who counted/);bad(1,x=>x.g.paperPairs='2.5',/pairs on the bill/);
bad(2,x=>x.b={},/supplier/);bad(2,x=>x.b.bill='issue',/wrong on the bill/);
bad(3,x=>x.stock.articles[0].rows[0].q[8]='3',/6 pairs are typed, but 5/);bad(3,x=>x.stock.articles[0].mrp='12x',/MRP/);bad(3,x=>x.stock.articles[0].rows[1].colours=['Black'],/twice/);bad(3,x=>x.stock.articles[0].rows[1].q={},/type the pairs/);bad(3,x=>x.stock.articles=[],/first article/);bad(3,x=>x.stock.articles[0].rows[0].q[8]='1.5',/whole/);
bad(4,x=>x.g.qc={},/pick Fine/);bad(4,x=>x.g.qc={...qc,label:{r:'fail',note:''}},/on which shoes/);
r=mk();r.steps={s1:st};a.equal(V.next(r,T,false),3);a.equal(V.next(r,T,true),2);r.steps={};a.equal(V.next(r,T,true),1);
r=mk();r.g.paperPairs='6';r.g.cartons='bad';r.g.cartonNote='wet';a.deepEqual(V.issues(r),['Pairs: 6 on the bill, 5 came','Cartons: wet']);
// against an order: the shade in the supplier's words is still found, what was not ordered is told
const o={id:'o1',no:'PO-1',articles:[{article:'ZED',brand:'Sparx',gender:'Men',rows:[{rid:'o1',shade:'Black',q:{8:'2',9:'2'}},{rid:'o2',shade:'Tan',q:{8:'1'}}]}]};
r=mk();a.deepEqual(V.orderLines(o,r.stock.articles,C.LISTS.colours),{r1:'o1'});a.deepEqual(V.against(o,{o1:{8:'2',9:'2'},o2:{8:'1'}},r.stock.articles,C.LISTS.colours).map(x=>[x.due,x.came]),[[4,3],[1,0],[0,2]]);
// the entry it becomes: the same goods to the last pair, so the recorded stock counts as the box count
const e=V.toEntry(r,{articles:[],pay:{}},o,C.LISTS.colours);a.equal(C.goodsRev(e),C.goodsRev({salt:'z',articles:r.stock.articles}));a.equal(e.articles[0].rows[0].ol,'o1');a.deepEqual(C.grnProblems(e),[]);a.equal(e.id,'r1');a.equal(e.order,'o1');
const p=V.asPurchase(r);a.equal(p.pairs,5);const m=C.grnText(p,x=>x);a.match(m,/On the bill 5, came 5/);a.ok(!/undefined|NaN|rate/i.test(m));console.log('receive goods ok');
