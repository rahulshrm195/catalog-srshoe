const {chromium}=require('playwright'),fs=require('fs'),a=require('assert');
const H={Authorization:'Bearer owner','Content-Type':'application/json'},FS='http://127.0.0.1:8080/v1/projects/sr-shoes/databases/(default)/documents/',AU='http://127.0.0.1:9099/';
const val=v=>v===null?{nullValue:null}:Array.isArray(v)?{arrayValue:{values:v.map(val)}}:typeof v==='object'?{mapValue:{fields:Object.fromEntries(Object.entries(v).map(([k,x])=>[k,val(x)]))}}:typeof v==='string'?{stringValue:v}:typeof v==='boolean'?{booleanValue:v}:Number.isInteger(v)?{integerValue:v}:{doubleValue:v};
const put=(p,o)=>fetch(FS+p,{method:'PATCH',headers:H,body:JSON.stringify(val(o).mapValue)}).then(async r=>{if(!r.ok)throw Error(await r.text())});
const list=async c=>((await(await fetch(FS+c+'?pageSize=300',{headers:H})).json()).documents||[]);
const un=v=>'mapValue'in v?Object.fromEntries(Object.entries(v.mapValue.fields||{}).map(([k,x])=>[k,un(x)])):'arrayValue'in v?(v.arrayValue.values||[]).map(un):'integerValue'in v?+v.integerValue:Object.values(v)[0];
const docs=async c=>(await list(c)).map(d=>({id:d.name.split('/').pop(),...un({mapValue:d})}));
const shots=process.env.SHOTS||__dirname+'/shots';fs.mkdirSync(shots,{recursive:true});
(async()=>{
 await fetch('http://127.0.0.1:8080/emulator/v1/projects/sr-shoes/databases/(default)/documents',{method:'DELETE'});await fetch(AU+'emulator/v1/projects/sr-shoes/accounts',{method:'DELETE',headers:H});
 const su=await(await fetch(AU+'identitytoolkit.googleapis.com/v1/accounts:signUp?key=x',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'owner@test.local',password:'ownerpass1',returnSecureToken:true})})).json();
 const snap=[{id:'N100',displayName:'SM_414_RUNNING',brand:'SPARX',category:'Sports Shoes',gender:'Men',color:'BLACK RED',images:[],sizes:[{label:'8',stock:2,price:999}]}];
 await put('catalog_products/__snapshot_0',{of:1,part:0,data:JSON.stringify(snap)});
 const b=await chromium.launch(),errs=[];global.B=b;global.ERR=errs;
 const mk=async(o={})=>{const c=await b.newContext({viewport:{width:1366,height:850},deviceScaleFactor:2,...o});await c.route(/gstatic\.com\/firebasejs\/10\.12\.2\/(.*)/,r=>r.fulfill({path:'node_modules/firebase/'+r.request().url().split('/').pop(),contentType:'text/javascript'}));const p=await c.newPage();p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>m.type()==='error'&&errs.push(m.text()));p.setDefaultTimeout(8000);await p.goto('http://localhost:5000/shop/');return p};
 const login=async(p,u,pin)=>{await p.locator('#lu,#other').first().waitFor();if(await p.locator('#lu').count()===0){const n=p.locator('#other');await n.waitFor();await n.click()}await p.fill('#lu',u);await p.fill('#lp',pin);await p.click('#lf button.main')};
 const home=p=>p.locator('h1',{hasText:'Hello'}).waitFor();
 const shop=await mk();await login(shop,'owner@test.local','ownerpass1');
 await shop.locator('text=Not set up yet').waitFor();a.equal(await shop.textContent('#uid'),su.localId);console.log('1 owner without role is refused');
 await put('erp_users/'+su.localId,{name:'Rahul Sharma',role:'owner',active:true,staffId:'owner'});
 await shop.click('#re');await home(shop);
 // staff + pc
 await shop.click('[data-go=staff]');await shop.click('#pc');await shop.click('dialog button.main');await shop.locator('text=This computer is approved').waitFor();
 const add=async(n,u,role,pin)=>{await shop.click('#add');await shop.fill('[data-k=name]',n);await shop.fill('[data-k=username]',u);await shop.selectOption('[data-k=role]',role);await shop.fill('[data-k=pin]',pin);await shop.fill('[data-k=pin2]',pin);await shop.click('dialog button.main');await shop.locator('td',{hasText:n}).waitFor()};
 await add('Kashish Sharma','kashish','purchase','482913');await add('Mukesh Varma','mukesh','counter','730264');await shop.locator('#toast:not(.on)').waitFor();await shop.screenshot({path:shots+'/staff.png'});
 await shop.click('#hm');await shop.click('[data-go=suppliers]');await shop.click('#add');await shop.fill('[data-k=name]','Test Footwear Agency');await shop.click('dialog button.main');await shop.locator('td',{hasText:'Test Footwear'}).waitFor();
 console.log('2 owner added PC, staff, supplier');
 // staff at home refused
 const away=await mk();await login(away,'kashish','482913');await away.locator('text=only on the shop PC').waitFor();console.log('3 staff refused on other computer');
 await shop.click('#lk');await login(shop,'kashish','111111');await shop.locator('#toast.b').waitFor();a.match(await shop.textContent('#toast'),/Wrong PIN/);await shop.fill('#lp','482913');await shop.click('#lf button.main');await home(shop);
 a.equal(await shop.locator('[data-go=staff]').count(),0);
 // entry
 await shop.click('[data-go=purchases]');await shop.click('#new');await shop.locator('[data-d=billNo]').waitFor();
 const d=new Date(Date.now()+19800000).toISOString().slice(0,10);
 await shop.selectOption('[data-d=supplierId]',{label:'Test Footwear Agency'});await shop.fill('[data-d=billNo]','TF/001');await shop.fill('[data-d=billDate]',d);await shop.fill('[data-d=paperPairs]','14');
 await shop.fill('[data-a=article]','Zed 10');await shop.fill('[data-a=brand]','sparks');await shop.press('[data-a=brand]','Tab');await shop.locator('dialog >> text=Did you mean').waitFor();await shop.click('dialog button.main');await shop.waitForFunction(()=>document.querySelector('[data-a=brand]').value==='Sparx');
 await shop.selectOption('[data-a=category]','Sports Shoes');await shop.selectOption('[data-a=gender]','Men');
 const colour=async(i,...cs)=>{await shop.locator('.cbtn').nth(i).click();for(const c of cs){await shop.fill('#cq',c);await shop.press('#cq','Enter')}await shop.click('#cok')};
 await colour(0,'blk','red');const R=i=>shop.locator('[data-rid]').nth(i);
 await R(0).locator('[data-r=mrp]').fill('1299');await R(0).locator('[data-r=rate]').fill('700');await R(0).locator('[data-r=sell]').fill('999');await R(0).locator('[data-set]').selectOption('6-10: 1-2-2-2-1');
 await R(0).locator('[data-do=copy]').click();await colour(1,'navy');for(const[s,q]of[[7,1],[9,1]])await R(1).locator(`[data-q="${s}"]`).fill(''+q);
 await shop.fill('[data-d=freight]','176');await shop.evaluate(()=>{window.SAVE_MS=300});await shop.fill('[data-d=paperTotal]','9976');await shop.selectOption('[data-p=status]','Unpaid');
 await shop.locator('#send').waitFor();a.match(await R(0).textContent(),/8/);await shop.screenshot({path:shots+'/entry.png',fullPage:true});
 // reload keeps entry
 await shop.locator('#sv',{hasText:/^Saved$/}).waitFor();a.ok(!(await shop.evaluate(()=>JSON.stringify(localStorage))).includes('700'),'rates left on the PC');await shop.reload();await home(shop);await shop.click('[data-go=purchases]');await shop.click('[data-op]');await shop.locator('#send').click();await shop.locator('text=Waiting for another').waitFor();
 console.log('4 entry typed, kept over reload, sent for count');
 await shop.click('#lk');await login(shop,'mukesh','730264');await home(shop);a.equal(await shop.locator('[data-go=purchases]').count(),0);
 await shop.click('[data-go=counting]');await shop.click('[data-go=count]');await shop.locator('[data-c]').nth(0).fill('8');await shop.locator('[data-c]').nth(1).fill('5');await shop.screenshot({path:shots+'/count.png'});await shop.click('#cf button.main');await home(shop);
 await shop.click('#lk');await shop.locator('.people button',{hasText:'Kashish'}).click();await shop.fill('#lp','482913');await shop.click('#lf button.main');await home(shop);
 await shop.click('[data-go=purchases]');await shop.click('[data-op]');await shop.locator('text=counted 13; this entry has 14').waitFor();a.equal(await shop.locator('#post').count(),0);await shop.click('#recall');await R(1).locator('[data-q="9"]').fill('1');await shop.click('#send');
 await shop.click('#lk');await login(shop,'mukesh','730264');await home(shop);await shop.click('[data-go=counting]');await shop.click('[data-go=count]');await shop.locator('[data-c]').nth(0).fill('8');await shop.locator('[data-c]').nth(1).fill('6');await shop.click('#cf button.main');await home(shop);
 await shop.click('#lk');await login(shop,'kashish','482913');await home(shop);await shop.click('[data-go=purchases]');await shop.click('[data-op]');await shop.click('#post');await shop.click('dialog button.main');
 await shop.locator('h1',{hasText:'Stickers for P-1001'}).waitFor();a.match(await shop.textContent('#pr'),/14/);await shop.screenshot({path:shots+'/stickers.png'});
 await shop.evaluate(()=>window.print=()=>{});await shop.click('#pr');a.equal(await shop.locator('#print .st').count(),14);await shop.pdf({path:shots+'/st.pdf',preferCSSPageSize:true});
 let it=await docs('erp_items'),co=await docs('erp_costs');a.equal(it.length,2);a.deepEqual(it.map(i=>i.id).sort(),['S1001','S1002']);a.equal(it.flatMap(i=>Object.values(i.batches)).reduce((s,x)=>s+x.q,0),14);
 a.ok(Math.abs(co.flatMap(c=>Object.values(c).filter(x=>x.v)).reduce((s,x)=>s+x.v,0)-9976)<.2);a.equal((await docs('erp_drafts')).length,0);
 console.log('5 wrong count blocked, right count saved: 14 pairs, value 9976, codes S1001 S1002');
 // second purchase: same bill no blocked; mismatch needs owner; old article keeps its code; big entry
 await shop.click('[data-go=purchases]');await shop.click('#new');await shop.selectOption('[data-d=supplierId]',{label:'Test Footwear Agency'});await shop.fill('[data-d=billNo]','tf-001');await shop.fill('[data-d=billDate]',d);await shop.fill('[data-d=paperPairs]','5');
 await shop.fill('[data-a=article]','sm 414');await shop.click('[data-hit]');await R(0).locator('[data-r=rate]').waitFor();a.equal(await shop.inputValue('[data-a=brand]'),'Sparx');
 await colour(0,'black');a.match(await R(0).textContent(),/N100/);await R(0).locator('[data-r=mrp]').fill('1099');await R(0).locator('[data-r=rate]').fill('500');await R(0).locator('[data-r=sell]').fill('899');await R(0).locator('[data-q="8"]').fill('4');await shop.fill('[data-d=paperTotal]','2500');await shop.selectOption('[data-p=status]','Paid');await shop.selectOption('[data-p=mode]','UPI');await shop.fill('[data-p=ref]','U123');
 a.ok(await shop.locator('[data-a=article]').isDisabled());await shop.click('#send');await shop.locator('#toast.b').waitFor();a.match(await shop.textContent('#toast'),/already entered/);await shop.fill('[data-d=billNo]','TF/002');const count4=async()=>{await shop.locator('text=Waiting for another').waitFor();await shop.click('#lk');await login(shop,'mukesh','730264');await home(shop);await shop.click('[data-go=counting]');await shop.click('[data-go=count]');await shop.fill('[data-c]','4');await shop.click('#cf button.main');await home(shop)};await shop.click('#send');await count4();
 await shop.click('#lk');await login(shop,'kashish','482913');await home(shop);await shop.click('[data-go=purchases]');await shop.click('[data-op]');await shop.locator('#askow').waitFor();await R(0).locator('[data-q="8"]').fill('3');await R(0).locator('[data-q="9"]').fill('1');await shop.locator('text=must be counted again').waitFor();a.equal(await shop.locator('#askow').count(),0);await shop.click('#resend');await count4();
 await shop.click('#lk');await login(shop,'kashish','482913');await home(shop);await shop.click('[data-go=purchases]');await shop.click('[data-op]');await shop.click('#askow');await shop.fill('#rs','1 pair short');await shop.click('dialog button.main');await shop.locator('text=Waiting for the owner').waitFor();
 const ph=await mk({viewport:{width:390,height:844}});await login(ph,'owner@test.local','ownerpass1');await home(ph);await ph.locator('.badge').waitFor();await ph.screenshot({path:shots+'/owner-phone.png'});await ph.click('[data-go=approvals]');await ph.locator('td',{hasText:'8: 3, 9: 1'}).waitFor();await ph.screenshot({path:shots+'/approve.png',fullPage:true});await ph.click('[data-y]');await ph.locator('text=Nothing is waiting').waitFor();await shop.locator('#post').waitFor();
 await R(0).locator('[data-r=sell]').fill('850');await shop.locator('text=ask again').waitFor();a.equal(await shop.locator('#post').count(),0);await R(0).locator('[data-r=sell]').fill('899');await shop.click('#post');await shop.click('dialog button.main');await shop.locator('h1',{hasText:'P-1002'}).waitFor();
 it=await docs('erp_items');a.ok(it.find(i=>i.id==='N100'));a.equal((await docs('erp_itemkeys')).length,3);console.log('6 duplicate bill blocked, changes after count and approval blocked, owner approved difference on phone, old code N100 kept');
 await ph.click('#hm');await ph.click('[data-go=today]');await ph.locator('text=Paid Test Footwear').waitFor();await ph.screenshot({path:shots+'/today.png',fullPage:true});
 // purchase staff can't read costs from the console
 const rd=await shop.evaluate(async()=>{const o={};for(const c of['costs','purchase_costs','log','devices'])o[c]=await firebase.firestore().collection('erp_'+c).get().then(()=>'READ',e=>e.code);return o});a.ok(Object.values(rd).every(x=>x==='permission-denied'),JSON.stringify(rd));
 // big bill: 25 articles x 2 colours by owner
 await shop.click('#lk');await login(shop,'owner@test.local','ownerpass1');await home(shop);
 await shop.evaluate(async d=>{D=blank();const s=suppliers[0];Object.assign(D,{supplierId:s.id,supplierName:s.name,billNo:'BIG1',billDate:d,paperPairs:'200',paperTotal:'100000'});D.pay.status='Unpaid';D.articles=Array.from({length:25},(_,i)=>({...blankArt(),article:'Big '+i,brand:'Sparx',category:'Sports Shoes',gender:'Men',rows:['Black','White'].map(c=>({...blankRow(),colours:[c],mrp:'900',rate:'500',sell:'800',q:{7:'1',8:'2',9:'1'}}))}));await go('entry')},d);
 const t=Date.now();await shop.click('#post');await shop.click('dialog button.main');await shop.locator('h1',{hasText:'P-1003'}).waitFor({timeout:20000});console.log('7 50-colour bill saved by owner in',Date.now()-t,'ms');
 // same item typed fresh on two cards, dearer than before: one old code, cost warning; bad numbers refused
 const small=(no,arts,o={},pg=shop)=>pg.evaluate(async([d,no,arts,o])=>{D=blank();const s=suppliers[0];Object.assign(D,{supplierId:s.id,supplierName:s.name,billNo:no,billDate:d,paperPairs:'2',paperTotal:'1600'},o);D.pay.status='Unpaid';D.articles=arts.map(n=>({...blankArt(),article:n,brand:'Sparx',category:'Sports Shoes',gender:'Men',rows:[{...blankRow(),colours:['Navy'],mrp:'1299',rate:'800',sell:'999',q:{7:'1'}}]}));await go('entry')},[d,no,arts,o]);
 await small('S1',['Zed 10','ZED-10']);await shop.click('#post');await shop.click('dialog button.main');await shop.locator('h1',{hasText:'P-1004'}).waitFor();it=await docs('erp_items');a.equal(it.length,53);a.equal(it.find(i=>i.id==='S1002').article,'Zed 10');a.equal(Object.values(it.find(i=>i.id==='S1002').batches).reduce((s,x)=>s+x.q,0),8);
 await Promise.all([small('T1',['Twin'],{paperPairs:'1',paperTotal:'800'}),small('T2',['twin'],{paperPairs:'1',paperTotal:'800'},ph)]);await Promise.all([shop,ph].map(async p=>{await p.click('#post');await p.locator('dialog button.main').waitFor()}));await Promise.all([shop,ph].map(p=>p.click('dialog button.main')));await Promise.all([shop,ph].map(p=>p.locator('h1',{hasText:'Stickers for P-100'}).waitFor()));
 it=(await docs('erp_items')).filter(i=>/twin/i.test(i.article));a.equal(it.length,1);a.equal(Object.values(it[0].batches).reduce((s,x)=>s+x.q,0),2);a.deepEqual((await docs('erp_purchases')).map(p=>p.no).sort(),['P-1001','P-1002','P-1003','P-1004','P-1005','P-1006']);console.log('7c two people saving the same new item together: one code, both pairs, own purchase numbers');
 for(const o of[{disc:'125',discType:'%',freight:'10',paperTotal:'10'},{freight:'-5'},{paperTotal:'1600xyz'},{paperPairs:'2.5'}]){await small('S2',['Zed 10'],o);await shop.locator('text=Still to fill').waitFor();a.equal(await shop.locator('#post').count(),0)}
 await shop.evaluate(()=>{D=null});await shop.click('#hm');await shop.click('[data-go=today]');await shop.locator('text=went up by more than 10%').waitFor();a.match(await shop.locator('.box.b').first().textContent(),/S1002.*712.57.*800/);a.match(await shop.textContent('#app'),/without a box count/);await shop.screenshot({path:shots+'/up.png'});
 console.log('7b one code per item, bad numbers refused, cost rise shown to owner');
 // nothing may stay behind on the owner's or counter's list, and a wrong PC date must not hide a line
 const ids=async(c,st)=>(await docs(c)).filter(x=>x.status===st).map(x=>x.billNo);
 const pend=async no=>{await small(no,['Zed 10'],{paperTotal:'800',paperPairs:'1'});await shop.evaluate(async()=>{await saveDraft();await col('counts').doc(D.id).set({status:'waiting',rev:C.goodsRev(D),sentBy:me.staffId,sentByName:'x',sentAt:FV.serverTimestamp(),supplier:'s',billNo:D.billNo,rows:[]});await col('approvals').doc(D.id).set({status:'asked',rev:'old',billNo:D.billNo,supplier:'s',reason:'r',byName:'x',pairs:1,paperPairs:1,paperTotal:1,calcTotal:1});await go('entry')})};
 await pend('L1');await shop.locator('#dd').click();await shop.click('dialog button.main');await shop.locator('h1',{hasText:'Purchases'}).waitFor();
 await pend('L2');await shop.click('#post');await shop.click('dialog button.main');await shop.locator('h1',{hasText:'Stickers'}).waitFor();
 const left=[...await ids('erp_counts','waiting'),...await ids('erp_approvals','asked')];
 await shop.evaluate(()=>col('log').doc().set({...log('x','Wrong date line'),day:'2020-01-01'}));await shop.click('#hm');await shop.click('[data-go=today]');await shop.locator('h1',{hasText:'Day'}).waitFor();const seen=await shop.locator('text=Wrong date line').count();
 a.deepEqual([left,seen],[[],1]);console.log('7d nothing left behind on lists, wrong PC date hides nothing');
 a.equal(await shop.evaluate(()=>viewSubs.length),0);await shop.click('#hm');await shop.click('[data-go=purchases]');await shop.fill('#fb','tf 002');await shop.click('#pf button');await shop.waitForFunction(()=>document.querySelectorAll('#pl [data-go]').length===1);await shop.locator('[data-go=purchase]').first().click();await shop.locator('text=Real cost').waitFor();
 await shop.evaluate(()=>{window.LOCK_MS=500});await shop.locator('text=Locked after 2 minutes').waitFor();console.log('8 auto-lock works');await shop.screenshot({path:shots+'/login.png'});
 console.log('page errors:',errs.filter(e=>!/400|permission|Wrong|403/.test(e)));await b.close();
})().catch(async e=>{for(const [i,c] of B.contexts().entries())await c.pages()[0].screenshot({path:shots+'/fail'+i+'.png',fullPage:true});console.log(ERR.slice(-4));console.error('FAIL',e.message.slice(0,1200),e.stack.split('\n').filter(x=>/ui.js/.test(x)).join('\n'));process.exit(1)});
