// Old stock from SiBi. Run: node oldcore.js
const O=require('../oldcore.js'),a=require('assert');
const T='Inventory List\t29/12/2026\n\nCode\tGroup\tName\tDesc\tStock\tRate\tBarcode\tMRP\tPurchase Rate\n';
const row=(c,n,d,q,r,b,m='1299',k='600')=>[c,'Shoes',n,d,q,r,b,m,k].join('\t'),go=(rows,o)=>{const p=O.parse(T+rows.join('\n'));return O.plan(p.rows,p.guess,o)};
let p=O.parse(T+row('N100X8','ZED 8','BLACK 8','5','999','89012345'));a.deepEqual(p.guess,{bar:6,code:0,name:2,size:3,qty:4,rate:5,mrp:7,cost:8,cat:1});a.equal(p.rows.length,1);
a.deepEqual(O.parse('"a\nb"\t"1"" x"\n3\t4').rows,[['a\nb','1" x'],['3','4']]);
let r=go([row('N100X8','ZED','BLACK 8','5','999','ab-1'),row('N100X9','ZED','BLACK 9','3','999','AB-2'),row('N200XM','BELT','M','2','199','AB-3'),'Total\t\t\t\t10']);
a.deepEqual(Object.keys(r.items),['N100','N200']);a.deepEqual(r.items.N100.batches['AB-1'],{s:'8',m:1299,r:999,q:5,mo:'',p:'OLD',old:true});a.equal(r.items.N200.batches['AB-3'].s,'M');a.equal(r.stats.pairs,10);a.equal(r.items.N100.cost['AB-1'],600);
// each unsafe row is left out with its reason
for(const[x,re]of[[row('','Z','8','1','9','B-1'),/No item code/],[row('N1X8','Z','8','1','9',''),/No barcode/],[row('N1X8','Z','8','1','9','8.90123E+12'),/shortened/],[row('N1X8','Z','8','1','9','12 34'),/space/],[row('N1/2','Z','8','1','9','B-1'),/sign/],[row('S1001','Z','8','1','9','B-1'),/own codes/],[row('N1X8','Z','8','1.5','9','B-1'),/whole/],[row('N1X8','Z','8','','9','B-1'),/No quantity/],[row('N1X8','Z','8','1','9','10000500'),/new sticker/]]){r=go([x]);a.equal(r.stats.items,0);a.match(r.bad[0].text,re)}
r=go([row('N1X8','Z','8','2','9','B-1'),row('N1X8','Z','8','3','9','B-1')]);a.equal(r.items.N1.batches['B-1'].q,5);a.match(r.notes[0].text,/added together/);
r=go([row('N1X8','Z','8','2','9','B-1'),row('N1X9','Z','9','3','9','B-1')]);a.equal(r.stats.items,0);a.equal(r.bad.length,2);a.equal(go([row('N1X8','Z','8','-2','9','B-1')]).items.N1.batches['B-1'].q,0);
// never on top of a purchase made in this app; an item or barcode of the app is never touched
const app={N100:{code:'N100',batches:{10000001:{s:'8',q:4,p:'P-1'}}},S1001:{code:'S1001',batches:{10000002:{s:'8',q:4,p:'P-1'}}}};r=go([row('N100X8','ZED','8','5','999','AB-1'),row('N300X8','Q','8','1','9','10000002')],{items:app,next:10000003});a.equal(r.stats.items,0);a.match(r.bad[0].text,/Also bought/);a.match(r.bad[1].text,/already on S1001/);
// again with a newer file: set, not added; sales after the file are taken off; what is gone goes to 0
const F=[row('N100X8','ZED','8','5','999','AB-1'),row('N100X9','ZED','9','3','999','AB-2')];r=go(F);const have={N100:{code:'N100',article:'ZED',batches:r.items.N100.batches}};
r=go(F,{items:have});a.equal(r.stats.pairs,8);r=go(F,{items:have,sold:{'AB-1':2,'AB-2':-1}});a.equal(r.items.N100.batches['AB-1'].q,3);a.equal(r.items.N100.batches['AB-2'].q,4);r=go(F.slice(1),{items:have});a.equal(r.items.N100.batches['AB-1'].q,0);a.match(r.notes[0].text,/Not in this file/);
// SiBi's own layout: no barcode column, and the MRP heading stands over an empty column
p=O.parse('\tCode\tGroup\tSub-Group\tName\tDesc\tStock\tRate\tSP Amt\tSP_1\tSP_2\tMRP\t\t\tTax Rate\tHSN\n\tN100X8\tZED\tG_C\tZED 8\t8\t2\t399\t798\t399\t399\t\t\t499\t5\t64\n\t\tZED Total\t\t\t\t2\t\t798');a.equal(p.guess.mrp,13);a.equal(p.guess.bar,undefined);r=O.plan(p.rows,{...p.guess,bar:p.guess.code});a.deepEqual(r.items.N100.batches.N100X8,{s:'8',m:499,r:399,q:2,mo:'',p:'OLD',old:true});a.equal(r.stats.pairs,2);a.equal(r.bad.length,0);
// the ending of some old codes is not the size
a.deepEqual(['N9096X2','n7549x5','N7549X3','N7481X11','N1207X40'].map(O.stickerSize),['2','3','5','11K','']);
console.log('old stock ok');
