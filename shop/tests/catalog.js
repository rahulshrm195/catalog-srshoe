/* Two catalog loading checks with made-up data and no network. Usage: node catalog.js [site folder] */
const {chromium}=require('playwright'),path=require('path'),a=require('assert'),root=path.resolve(process.argv[2]||path.join(__dirname,'../..'));
// n counts reads of part 1, so a test can change the catalog part-way through.
const stub=parts=>`{window.reads=0;const P=${parts};const D=id=>({get:async()=>{const v=P(id);return{id,exists:!!v,data:()=>v}},onSnapshot(){return()=>{}},set:async()=>{}});
const Q={get:async()=>({docs:[],forEach(){},size:0,empty:true}),where:()=>Q,orderBy:()=>Q,limit:()=>Q,onSnapshot:()=>()=>{},doc:D};const fs=()=>({collection:()=>Q,settings(){},enablePersistence:async()=>{},useEmulator(){},batch:()=>({})});fs.FieldValue={serverTimestamp:()=>0};fs.FieldPath={};
const auth=()=>({onAuthStateChanged(){},useEmulator(){}});auth.Auth={Persistence:{}};window.firebase={initializeApp(){return{}},app:()=>({}),apps:[],firestore:fs,auth,storage:()=>({ref:()=>({})})}}`;
(async()=>{const b=await chromium.launch();let bad=0;
 const open=async(u,s,init)=>{const p=await(await b.newContext()).newPage();p.on('pageerror',e=>console.log('page error:',e.message));if(init)await p.addInitScript(init);await p.route('**/*',r=>{const x=new URL(r.request().url());if(x.host==='site.test'&&!x.pathname.includes('/vendor/')){let f=x.pathname;if(f.endsWith('/'))f+='index.html';return r.fulfill({path:root+f})}
  return/firebase-app-compat/.test(x.href)?r.fulfill({contentType:'text/javascript',body:s}):r.fulfill({contentType:'text/javascript',body:''})});await p.goto('http://site.test'+u);return p};
 const T=async(n,f)=>{try{await f();console.log('ok:',n)}catch(e){bad=1;console.log('FAILED:',n,e.message.split('\n')[0])}};
 const item=(id,n)=>`{id:'${id}',displayName:'${n}',brand:'Sparx',category:'Sports Shoes',images:[],sizes:[{label:'8',stock:1}]}`;
 await T('full browser storage still shows the real catalog',async()=>{const p=await open('/',stub(`id=>id==='__snapshot_0'?{of:1,t:5,data:JSON.stringify([${item('N1','Real Shoe')}])}:id==='__snapshot_meta'?{t:5,of:1}:null`),()=>{Storage.prototype.setItem=()=>{throw new DOMException('full','QuotaExceededError')}});
  await p.waitForFunction(()=>cachedProducts);a.deepEqual(await p.evaluate(()=>[cachedProducts.map(x=>x.id),previewMode]),[['N1'],false])});
 await T('shop never mixes two catalog publishes',async()=>{const p=await open('/shop/',stub(`id=>{const m=id.match(/__snapshot_(\\d)/);if(!m)return null;if(m[1]==='1')window.reads++;const full=v=>JSON.stringify([{id:'A'+v},{id:'B'+v}]),t=m[1]==='0'?(window.reads?2:1):2,x=full(t);return{of:2,t,data:m[1]==='0'?x.slice(0,11):x.slice(11)}}`));
  a.deepEqual(await p.evaluate(async()=>(await loadCatalog()).map(x=>x.id)),['A2','B2'])});
 await T('no internet shows a retry message, not sample shoes',async()=>{const p=await open('/',stub(`id=>{throw Error('offline')}`).replace("docs:[]","docs:[],get x(){return 1}").replace("const Q={get:async()=>(","const Q={get:async()=>{if(window.down!==false)throw Error('offline');return(").replace("empty:true})","empty:true})}"));
  await p.locator('text=Could not load the catalog').first().waitFor({timeout:5000});a.deepEqual(await p.evaluate(()=>[cachedProducts,previewMode]),[null,false])});
 // Import checks: 100 products in stock, a stock file with some of them.
 const imp=async(have,publish)=>{const p=await open('/',stub(`id=>null`),()=>{localStorage.setItem('sr_staff_name','Test')});
  await p.evaluate(async([have,publish])=>{window.XLSX={read:()=>({SheetNames:['a'],Sheets:{a:{}}}),utils:{sheet_to_json:()=>[['Code','Group','Sub-Group','Name','Desc','Stock','Rate'],...have.map(([n,q])=>['N'+(1000+n),'SPARX','MENS','Shoe '+n,'8',q,500])]}};
   db.batch=()=>({set(){},commit:async()=>{}});checkOutdated=async()=>false;syncAdminData=async()=>{};regenerateSnapshot=async()=>publish;window.logs=[];writeImportLog=async e=>{logs.push(e)};
   adminProducts=Array.from({length:100},(_,n)=>({id:'N'+(1000+n),inStock:true,totalStock:1,sizes:[{label:'8',num:8,stock:1}]}));await handleFile({name:'x.xls',arrayBuffer:async()=>new ArrayBuffer(1)})},[have,publish]);return p};
 const all=q=>Array.from({length:100},(_,n)=>[n,q(n)]);
 await T('complete file imports without a warning',async()=>{const p=await imp(all(n=>n<10?0:1),true);a.equal(await p.locator('#riskBox').count(),0);await p.evaluate(()=>applyImport());a.equal(await p.evaluate(()=>logs[0].published),true)});
 await T('incomplete file is stopped until confirmed',async()=>{const p=await imp(all(()=>1).slice(0,60),true);a.match(await p.textContent('#riskBox'),/40 of 100/);a.ok(await p.evaluate(()=>document.querySelector('#applyImport').disabled));await p.evaluate(()=>{const c=document.querySelector('#riskOk');c.checked=true;c.onchange({target:c})});a.ok(!await p.evaluate(()=>document.querySelector('#applyImport').disabled))});
 await T('file with no stock is refused',async()=>{const p=await imp(all(()=>0),true);a.match(await p.textContent('#importPreview'),/no items with stock/)});
 await T('failed publish is never reported as published',async()=>{const p=await imp(all(()=>2),false);await p.evaluate(()=>applyImport());a.match(await p.textContent('#ptext'),/customers still see the old catalog/);a.equal(await p.evaluate(()=>logs[0].published),false);await p.evaluate(async()=>{regenerateSnapshot=async()=>true;await document.querySelector('#pubRetry').onclick({target:document.querySelector('#pubRetry')})});a.match(await p.textContent('#ptext'),/published/)});
 await b.close();process.exit(bad)})();
