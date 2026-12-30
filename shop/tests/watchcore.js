// Security list and SiBi comparison. Run: node watchcore.js
const W=require('../watchcore.js'),a=require('assert');let n=1000;
const bill=(o={})=>{const no=++n;return{no:'TR-'+no,series:'TR',seq:no,day:'2027-01-05',madeAt:'2027-01-05T08:00:00Z',at:Date.parse('2027-01-05T08:00:05Z'),by:'an',byName:'Anjali',gross:1000,off:0,maxOff:0,total:1000,pairs:1,lines:[{id:'x',name:'Zed',code:'S1',size:'8',qty:1,rate:1000,net:1000}],pay:{cash:1000,upi:0,card:0,due:0,note:0},give:{cash:0,upi:0,note:0,due:0},...o}};
const run=(o={})=>W.events({bills:[],logs:[],days:[],cash:[],today:'2027-01-05',...o}),one=(L,k)=>L.find(e=>e.key.startsWith(k));
a.deepEqual(run({bills:[bill()]}),[],'a normal bill says nothing');
a.deepEqual(W.gaps([1001,1003,1005],1006),[1002,1004,1006]);a.deepEqual(W.gaps([]),[]);
const g=run({bills:[bill({seq:5}),bill({seq:7})],series:{TR:8}});a.equal(one(g,'gap').sev,'red');a.match(one(g,'gap').text,/TR-6, TR-8/);
a.equal(one(run({bills:[bill({off:200,total:800,maxOff:20})]}),'disc').sev,'orange');a.equal(one(run({bills:[bill({off:50,total:950,maxOff:5})]}),'disc').sev,'green');
const fix=(was,now)=>one(run({bills:[bill({pay:{cash:now,upi:1000-now,card:0,due:0},payFix:{n:1,by:'mu',byName:'Mukesh',was:{cash:was,upi:0,card:0}}})]}),'pay');a.equal(fix(1000,0).sev,'red');a.equal(fix(1000,0).who,'Mukesh');a.equal(fix(0,1000).sev,'orange');
const u=o=>bill({pay:{cash:0,upi:1000,card:0,due:0,uref:'123456'},...o});a.equal(one(run({bills:[u(),u()]}),'ref').sev,'red');a.equal(one(run({bills:[u(),u({cancelled:{byName:'R',reason:'x'}})]}),'ref'),undefined);
const back=(k,give={})=>one(run({bills:[bill({back:{no:'',old:'',total:500,lines:[{name:'Zed',size:'8',q:1}],...k},give:{cash:0,upi:0,...give}})]}),'ret').sev;a.equal(back({}),'red');a.equal(back({old:'77'}),'orange');a.equal(back({no:'TR-1'}),'green');a.equal(back({no:'TR-1'},{cash:500}),'orange');
a.ok(one(run({bills:[bill({madeAt:'2027-01-05T18:00:00Z',at:Date.parse('2027-01-05T18:00:01Z')})]}),'time'),'23:30 is outside hours');a.ok(!one(run({bills:[bill()]}),'time'));
a.equal(one(run({bills:[bill({at:Date.parse('2027-01-05T11:00:00Z')})]}),'late').sev,'orange');a.equal(one(run({bills:[bill({at:Date.parse('2027-01-07T11:00:00Z')})]}),'late').sev,'red');a.ok(one(run({bills:[bill({at:Date.parse('2027-01-05T07:00:00Z')})]}),'clock'));
// taken off before saving
const l=(o={})=>({name:'Zed',code:'S1',size:'8',qty:1,rate:1000,...o});a.deepEqual(W.goneOf([{...l(),net:1000}],[l()]),[],'scanned again is not a removal');a.equal(W.goneOf([{...l(),net:1000}],[l({size:'9'})]).length,1);a.deepEqual(W.goneOf([],[l({top:3})]),[{name:'Zed',code:'S1',size:'8',qty:2,net:2000}]);a.deepEqual(W.goneOf(undefined,[l({top:1})]),[]);
// habits, and a note sent twice counts once
const cl=(nid,o={})=>({id:nid+Math.random(),nid,type:'cleared',text:'c',who:'mu',whoName:'Mukesh',day:'2027-01-05',madeAt:'2027-01-05T09:00:00Z',...o});a.ok(!one(run({logs:[cl('1'),cl('2'),cl('2')]}),'clears'));a.equal(one(run({logs:[cl('1'),cl('2'),cl('3')]}),'clears').sev,'red');a.equal(run({logs:[cl('2'),cl('2')]}).length,1);
const near=()=>bill({off:140,total:860,maxOff:14});a.ok(one(run({bills:[near(),near(),near()]}),'near'));a.ok(!one(run({bills:[near(),near()]}),'near'));
const rp=no=>({id:Math.random()+'',type:'reprint',no,text:'r',by:'mu',byName:'Mukesh',day:'2027-01-05',at:1});a.deepEqual(run({logs:[rp('TR-1'),rp('TR-1'),rp('TR-2')]}).map(e=>e.sev).sort(),['green','green','orange']);
// days and cash
const d=(o,c)=>({day:'2027-01-04',open:{diff:0,byName:'A',...o},close:c&&{diff:0,upiDiff:0,cardDiff:0,byName:'A',count:100,tries:[100],reason:'',...c}});a.ok(one(run({days:[d({})]}),'unclosed'));a.deepEqual(run({days:[d({},{})]}),[]);a.equal(one(run({days:[d({},{diff:-600})]}),'close').sev,'red');a.equal(one(run({days:[d({diff:-20},{})]}),'open').sev,'orange');a.ok(one(run({days:[d({},{tries:[50,100]})]}),'tries'));
a.equal(run({cash:[{id:'1',type:'owner',status:'paid',amount:5000,day:'2027-01-05',at:1,byName:'A'}]})[0].sev,'orange');a.equal(run({cash:[{id:'1',type:'expense',cat:'Tea',status:'paid',amount:50,day:'2027-01-05',at:1,byName:'A'}]})[0].sev,'green');a.equal(run({cash:[{id:'1',type:'advance',status:'asked',amount:5,at:1}]}).length,0);
a.equal(new Set(run({bills:Array.from({length:20},()=>u({off:140}))}).map(e=>e.key)).size,run({bills:Array.from({length:20},(_,i)=>u({off:140}))}).length,'every event has its own key');
// SiBi
a.deepEqual(W.readList('Bill No\tAmount\nSB-101\t1,250.00\nSB-102\tX\t₹900\nSB-101\t250\n\nTotal\t2400'),[{no:'SB-101',amount:1500},{no:'SB-102',amount:900}]);a.deepEqual(W.readList('12 500\n13 600'),[{no:'12',amount:500},{no:'13',amount:600}]);
const B2={sibi:'SB-102',total:900,gross:900,pay:{cash:900,upi:0,card:0,due:0}},D=[bill({sibi:'SB-101'}),bill(B2),bill({noSibi:true}),bill({sibi:'SB-103',cancelled:{}})],full={bills:'2',net:'1900',off:'0',cash:'1900',upi:'0',card:'0'},BL=[{no:'SB-101',amount:1000},{no:'SB-102',amount:900}],E=D.slice(0,2);
let r=W.compare(D,null);a.equal(r.status,'pending');a.equal(r.extra,1);a.equal(r.rows[0].app,2);
// each status needs exactly what it says
a.equal(W.compare(E,{figs:{net:'1900'}}).status,'partial','net alone is not enough');a.equal(W.compare(E,{figs:{net:'1900'}}).missing.length,6);
a.equal(W.compare(E,{figs:full}).status,'totals');a.equal(W.compare(E,{figs:full,list:BL},{closed:false}).status,'totals');r=W.compare(E,{figs:full,list:BL});a.equal(r.status,'full');a.deepEqual([r.missing,r.out,r.loose],[[],[],0]);
for(const k of W.MUST){const f={...full};delete f[k];a.equal(W.compare(E,{figs:f,list:BL}).status,'partial',k+' missing');a.equal(W.compare(E,{figs:{...full,[k]:String(+full[k]+.01)},list:BL}).status,'different',k+' one paisa')}
a.equal(W.compare(E,{list:BL}).status,'partial');a.equal(W.compare(D,{figs:full,list:BL}).status,'partial','old practice bills are still in the cash');
const due=[bill({sibi:'SB-1',pay:{cash:400,upi:0,card:0,due:600}})],df={bills:'1',net:'1000',off:'0',cash:'400',upi:'0',card:'0'};a.equal(W.compare(due,{figs:df,list:[{no:'SB-1',amount:1000}]}).status,'partial','udhaar not checked');a.equal(W.compare(due,{figs:{...df,due:'600'},list:[{no:'SB-1',amount:1000}]}).status,'full');
// 49 paise
r=W.compare([bill({sibi:'SB-101',total:999.51})],{figs:{},list:[{no:'SB-101',amount:1000}]});a.equal(r.status,'different');a.match(r.out[0].text,/0\.49/);
// letters
const lt=(app,sibi)=>W.compare([bill({sibi:app})],{list:[{no:sibi,amount:1000}]});a.equal(lt('CA-101','SB-101').status,'different');a.equal(lt('CA-101','SB-101').out.length,2);a.equal(lt('101','SB-101').loose,1);a.equal(lt('101','SB-101').out.length,0);a.equal(lt('sb 101','SB-101').loose,0);
r=W.compare([bill({sibi:'101'})],{list:[{no:'SB-101',amount:1000},{no:'CA-101',amount:1000}]});a.equal(r.status,'different');a.match(r.out[0].text,/More than one/);
// the same number twice, on one day and on two days
r=W.compare([bill({sibi:'SB-101'}),bill({sibi:'sb101'})],{figs:{net:'2000'}});a.equal(r.status,'different');a.equal(r.out.filter(o=>/same SiBi number/.test(o.text)).length,2);
r=W.compare(E,{figs:full,list:BL},{others:[...E,bill({sibi:'SB-102',day:'2027-01-04'})]});a.equal(r.status,'different');
// not counted: listed, never in a figure
const B=require('../billcore.js'),du=B.uncounted({...bill({sibi:'SB-101',sibiKey:'sb101'}),pairs:1},'TR-1','sibi');a.equal(du.total,0);a.equal(du.dup.bill.total,1000);a.ok(!B.counts(du));r=W.compare([...E,du],{figs:full,list:BL});a.equal(r.rows.find(x=>x.k==='net').app,1900);a.equal(r.status,'different');a.match(r.out[0].text,/Not counted/);
let ev=run({bills:[du]});a.equal(ev.length,1);a.equal(ev[0].sev,'red');a.match(ev[0].text,/already on TR-1/);a.equal(require('../daycore.js').daySums({bills:[du],undone:[],entries:[],open:0}).cash,0);
a.equal(run({logs:[{id:'q',nid:'q',type:'practice',text:'t',by:'an',byName:'A',day:'2027-01-05',madeAt:'2027-01-05T09:00:00Z',amount:5}]})[0].sev,'orange');
r=W.compare(D,{figs:{net:'1950'},list:[{no:'SB-101',amount:1050},{no:'SB-104',amount:70}]});a.equal(r.status,'different');a.deepEqual(r.out.map(o=>o.text.slice(0,25)),['The amounts are different','In SiBi, not in the app','In the app, not in SiBi’s'].map(t=>t.slice(0,25)));a.equal(r.rows.find(x=>x.k==='net').diff,-50);
r=W.compare([bill({sibi:'10'}),bill({sibi:'12'})],{figs:{net:'2000'}});a.equal(r.status,'different');a.equal(r.out[0].no,'11');a.equal(W.compare([bill({sibi:'SB-10'}),bill({sibi:'CA-12'})],{figs:{net:'2000'}}).out.length,0,'two different series have no gap');a.equal(W.compare([bill()],{figs:{net:'1000'}}).out[0].text,'No SiBi number was typed');
// who may bill
for(const[p,w]of[[{role:'owner',bills:false},1],[{role:'manager'},1],[{role:'counter'},1],[{role:'counter',bills:false},0],[{role:'purchase'},0],[{role:'purchase',bills:true},1],[{role:'accountant',bills:true},0],[{role:'stock',bills:true},0],[null,0]])a.equal(B.mayBill(p),!!w,JSON.stringify(p));
// SiBi's own sales report, pasted whole: the last column is TDS, not the amount, and the last line is the day's total
const sr=(n,amt)=>`${n}\t29/12/2026\tCash\t${amt}\tA Person\t\tsrs\t\t29/12/2026\t0\t0\t42\t0\t10:21:03\t9000000000\t1\t0`,rep='S R Shoes\t\t\t\tReport Date : 30-Dec-2026\nFrom 29-Dec-2026 To 29-Dec-2026\nInvoice No\tDate\tParty Name\tAmount\tPrint Name\tSalesMan\tUser\tRef. No.\tDue Date\tD.Days\tBal Amt\tDisc_AMT\tTAX_AMT\tTime\tMobile No\tCustID\tTDS AMT\n'+sr(6329,'380')+'\n'+sr(6330,'1,220.50')+'\n\n2\tTotal \t\t1600.5\t\t\t\t\t\t\t0\t42\t0';
a.deepEqual(W.readList(rep),[{no:'6329',amount:380},{no:'6330',amount:1220.5}]);a.deepEqual(W.readList(sr(6329,'380')),[],'many columns without the headings are refused, not read as 0');a.deepEqual(W.readList('6329\t29/12/2026\tCash\t380\n1\tTotal\t\t380'),[{no:'6329',amount:380}]);
console.log('security list and SiBi comparison ok');
