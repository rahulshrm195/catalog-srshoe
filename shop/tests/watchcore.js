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
const D=[bill({sibi:'SB-101'}),bill({sibi:'102',total:900,gross:900,pay:{cash:900,upi:0,card:0,due:0}}),bill({noSibi:true}),bill({sibi:'SB-103',cancelled:{}})];let r=W.compare(D,null);a.equal(r.status,'pending');a.equal(r.extra,1);a.equal(r.rows[0].app,2);
r=W.compare(D,{figs:{bills:'2',net:'1900',cash:'1,900'.replace(',','')},list:[{no:'SB-101',amount:1000},{no:'SB-102',amount:900}]});a.equal(r.status,'matched');a.equal(r.out.length,0);
r=W.compare(D,{figs:{net:'1950'},list:[{no:'SB-101',amount:1050},{no:'SB-104',amount:70}]});a.equal(r.status,'different');a.deepEqual(r.out.map(o=>o.text),['The amounts are different','In SiBi, not in the app','In the app, not in SiBi’s list']);a.equal(r.rows.find(x=>x.k==='net').diff,-50);
r=W.compare([bill({sibi:'10'}),bill({sibi:'12'})],{figs:{net:'2000'}});a.equal(r.status,'different');a.equal(r.out[0].no,'11');a.equal(W.compare([bill()],{figs:{net:'1000'}}).out[0].text,'No SiBi number was typed');
console.log('security list and SiBi comparison ok');
