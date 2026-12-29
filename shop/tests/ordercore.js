// Purchase order calculations, tested on a real page of the staff's order book. Run: node ordercore.js
const O=require('../ordercore.js'),C=require('../core.js'),a=require('assert');
a.deepEqual(O.span('3-8','Women'),{list:'Women UK (3-9)',sizes:['3','4','5','6','7','8']});a.deepEqual(O.span(' 6 to 10 ','Men').sizes,['6','7','8','9','10']);
a.deepEqual(O.span('2-5','Boys'),{list:'Boys/Girls UK (8K-5)',sizes:['2','3','4','5']});a.deepEqual(O.span('11k-2','Girls').sizes,['11K','12K','13K','1','2']);a.equal(O.span('36-41','Women').list,'Women EU (36-41)');a.equal(O.span('8','Men').sizes.length,1);
for(const x of['10-6','','abc','3-','3-99',null])a.equal(O.span(x,'Men'),null,x);
const z=O.span('6-10','Men').sizes;a.deepEqual(O.fill('1',z),{6:'1',7:'1',8:'1',9:'1',10:'1'});a.deepEqual(O.fill('1-2-2-2-1',z),{6:'1',7:'2',8:'2',9:'2',10:'1'});a.equal(O.fill('1-2',z),null);a.equal(O.fill('x',z),null);a.deepEqual(O.fill('0-1-1-1-0',z),{7:'1',8:'1',9:'1'});
a.deepEqual(O.shades('PISTA, tulip purple'),['PISTA','Tulip Purple']);
a.equal(O.qtyText({6:'1',7:'1',8:'1'}),'6-8, 1 each');a.equal(O.qtyText({7:'2',6:'1'}),'6: 1, 7: 2');a.equal(O.qtyText({6:'1',8:'1'}),'6: 1, 8: 1');a.equal(O.qtyText({'13K':'2',1:'2'}),'13K-1, 2 each');a.equal(O.qtyText({}),'');
let n=0;const art=(article,gender,sizes,sh,each='1',o={})=>{const s=O.span(sizes,gender);return{aid:'a'+ ++n,article,brand:'Flite',gender,sizes,each,rate:'',note:'',rows:O.shades(sh).map(shade=>({rid:'r'+ ++n,shade,q:O.fill(each,s.sizes)})),...o}};
const o={no:'PO-1001',day:'2026-12-29',status:'Sent',due:'2027-01-05',supplierId:'s',supplierName:'S',note:'',articles:[art('FL-532','Women','3-8','Pista, Tulip Purple'),art('FL-526','Men','6-10','Black Olive','1-2-2-2-1',{rate:'100'})]};
a.deepEqual(O.problems(o),[]);a.equal(O.pairsOf(o),20);a.equal(O.valueOf(o),800);a.ok(O.late(o,'2027-01-06'));a.ok(!O.late(o,'2027-01-05'));a.ok(!O.late({...o,due:''},'2030-01-01'));
a.deepEqual(O.problems({articles:[]}).length,2);a.match(O.problems({...o,articles:[{...o.articles[0],sizes:''}]})[0],/type the sizes/);a.match(O.problems({...o,articles:[{...o.articles[0],rows:[]}]})[0],/type the colour/);
const m=O.message(o,d=>d);a.match(m,/Order PO-1001/);a.match(m,/Pista: 3-8, 1 each = 6/);a.match(m,/Total 20 pairs/);a.ok(!/100/.test(m.replace('PO-1001','')),'no rates to the supplier');
// what came
const[r1,r2]=o.articles[0].rows,r3=o.articles[1].rows[0],P=(no,L,x={})=>({no,lines:L.map(([ol,q])=>({ol,name:'N',moves:Object.entries(q).map(([size,qty])=>({size,qty}))})),...x});
let c=O.came(o,[P('P-1',[[r1.rid,{3:1,4:1,5:1,6:1,7:1,8:1}],[r2.rid,{3:1,4:2}],['',{9:1}]]),P('P-2',[[r3.rid,{6:1}]],{cancelled:true})]);
a.equal(c.in,9);a.equal(c.left,12);a.equal(c.over,2);a.deepEqual(c.rest[r2.rid],{5:'1',6:'1',7:'1',8:'1'});a.ok(!c.done);a.ok(O.came(o,[P('P-1',[[r1.rid,O.fill('1',O.span('3-8','Women').sizes)],[r2.rid,{3:1,4:1,5:1,6:1,7:1,8:1}],[r3.rid,{6:1,7:2,8:2,9:2,10:1}]].map(([i,q])=>[i,Object.fromEntries(Object.entries(q).map(([k,v])=>[k,+v]))]))]).done);
// colours: only when every word is one of ours
a.deepEqual(O.colours('Black Olive',C.LISTS.colours),['Black','Olive']);a.deepEqual(O.colours('Dark Brown',C.LISTS.colours),['Dark Brown']);a.deepEqual(O.colours('Nutshell Sand',C.LISTS.colours),[]);a.deepEqual(O.colours('Tulip Purple',C.LISTS.colours),[]);
const mk={art:()=>({aid:'n',type:'Footwear',rows:[]}),row:()=>({rid:'x',colours:[],mrp:'',rate:'',sell:'',q:{}})},e=O.toEntry(o,c.rest,C.LISTS.colours,mk);a.equal(e.length,2);a.deepEqual([e[0].rows.length,e[0].rows[0].ol,e[0].rows[0].shade,e[0].rows[0].rate],[1,r2.rid,'Tulip Purple','']);a.deepEqual(e[1].rows[0].colours,['Black','Olive']);a.equal(e[1].sizes,'Men UK (5-13)');
const o2=JSON.parse(JSON.stringify(o));o2.articles[0].rows.pop();o2.articles[1].rows[0].q[7]='5';o2.due='';a.deepEqual(O.changes(o,o2).length,3);a.deepEqual(O.changes(o,o),[]);
console.log('order calculations ok');
