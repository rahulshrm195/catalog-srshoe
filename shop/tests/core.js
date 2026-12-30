// Numbers and search speed. Run: node shop/tests/core.js
const C=require('../core.js'),a=require('assert');for(const v of['1,000','10,000','1,00,000','1,23,456.78','123456.78','₹ 500',' 12 ','','.5','12,34,567'])a(C.okNum(v),v);for(const v of['12,34,5','1 2','199xyz','-20','100,000','1,2','1,,000',',100','1000,00','1.234'])a(!C.okNum(v),v);
const L=Array.from({length:50000},(_,i)=>({n:'Sparx SM '+i+' Running Black/Red N'+i})),t0=performance.now(),ix=C.searchIndex(L,x=>x.n),t1=performance.now(),T=[];for(let i=0;i<200;i++){const t=performance.now();C.search(ix,i%2?['sparx','nothere']:['sm'+(49000+i)],12);T.push(performance.now()-t)}T.sort((x,y)=>x-y);console.log('50,000 items: prepare',Math.round(t1-t0),'ms, search median',T[100].toFixed(1),'ms, 95%',T[190].toFixed(1))
a(T[190]<50,'search too slow');

// Goods received checks
{const art=(q,type='Footwear')=>({type,rows:[{q}]}),ok={c1:'5',c2:'5',bill:'ok',qc:Object.fromEntries(C.QC.map(([k])=>[k,{r:'pass'}]))},P=(g,...A)=>C.grnProblems({grn:g,articles:A.length?A:[art({7:'2',8:'3'})]});
a.deepEqual(P(ok),[]);a.match(P({...ok,c2:'4'})[0],/different/);a.match(P({...ok,c1:'6',c2:'6'})[0],/6 pairs when opening, but 5/);a.equal(P(undefined).length,3);a.match(P({...ok,bill:'issue',issues:' '})[0],/what is wrong/);a.match(P({...ok,qc:{...ok.qc,insole:{r:'fail'}}})[0],/Inner sole/);
a.deepEqual(P(undefined,art({Small:'500'},'Carry bags')),[]);a.deepEqual(P(ok,art({7:'5'}),art({Small:'500'},'Carry bags')),[]);a.deepEqual(P({c1:'5',c2:'5',bill:'ok'},art({'One size':'5'},'Accessories')),[]);a.equal(C.grnKeep({articles:[art({Small:'5'},'Carry bags')]}),null);
a.deepEqual(C.grnIssues({bill:'issue',issues:'one\n\ntwo',qc:{insole:{r:'fail',note:'x'}}}).length,3);a.deepEqual(C.grnIssues(null),[]);console.log('goods received checks ok')}
