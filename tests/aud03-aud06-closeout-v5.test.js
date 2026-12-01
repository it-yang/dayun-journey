'use strict';
const test=require('node:test'),a=require('node:assert/strict'),H=require('../src/market-hierarchy-audit-v5'),C=require('../src/calibration-440'),L=require('../src/league'),Q=require('../src/quarterly-transactions');
const fixture=()=>({poolId:'short_trip_shared',gross:100,external:20,served:60,unmet:20,lines:[{id:'LOCAL',gross:100,external:20,available:80,served:60,unmet:20,offers:[{teamId:'T1',businessId:'fastbus',servedUnits:60,capacityUnits:80}],customerResults:[{region:'A',parentCustomer:'short',customer:'commute',available:80,served:60,unmet:20,byBusiness:[{teamId:'T1',businessId:'fastbus',servedUnits:60}]}],externalByMode:{rail:20},cohortAvailable:[{id:'commute',gross:100,external:20,available:80}]}]});
test('AUD-03 malformed market evidence fails closed and never crashes the audit',()=>{
 a.deepEqual(H.auditPool(fixture()),[]);
 const cases=[
  [p=>p.lines=[null],'LINE_SHAPE'],
  [p=>p.lines[0].offers=[null],'LINE_OFFER_TOTAL'],
  [p=>p.lines[0].customerResults=[null],'COHORT_SHAPE'],
  [p=>p.lines[0].customerResults[0].byBusiness=[null],'COHORT_BUSINESS_TOTAL'],
  [p=>p.lines[0].cohortAvailable=[null],'EXTERNAL_COHORT_TOTAL'],
  [p=>p.lines[0].externalByMode=null,'EXTERNAL_MODE_SHAPE'],
  [p=>p.unmet++,'POOL_PARTITION']
 ];
 for(const [mutate,code] of cases){const p=fixture();mutate(p);const before=JSON.stringify(p);a.ok(H.auditPool(p).some(x=>x.code===code),code);a.equal(JSON.stringify(p),before);}
 a.ok(H.auditPool(fixture(),[null]).some(x=>x.code==='POSTED_RESULTS_SHAPE'));
 a.ok(H.auditPool(null).some(x=>x.code==='POOL_SHAPE'));
});
test('AUD-06 net commission cross-field check rejects NaN and nonnumeric values',()=>{
 const b=C.build(),id='custom_mobility_brokerage';
 for(const v of [NaN,Infinity,'0.2',-0.2,1.2]){
  const s=structuredClone(b.snapshot);s.businesses[id].pricing.commissionRate=v;
  const review=C.reviewCrossFields(b.config,s);
  a.equal(review.checks.find(x=>x.id==='commission:'+id).status,'fail');
  a.equal(review.productionReady,false);
 }
});
test('AUD-06 isolated fastbus shared-pool season, growth and external share change only their expected market quantities',()=>{
 const id='short_trip_shared',path='snapshot.marketPools.'+id+'.';
 const run=(field,value)=>{
  const changes=field?[{path:path+field,value,sourceType:'teaching_assumption',sourceRef:'controlled fixture',reason:'single variable evidence'}]:[];
  const b=C.build({schema:1,profileId:'controlled-fastbus-market',changes}),cfg=b.config;
  cfg.gates.fastbus=1;
  let l=L.initial(cfg,b.snapshot),tx=Q.create(l);
  for(let p=1;p<=5;p++){const plans=L.plans(l,p,'equal');for(const x of plans)x.weights=Object.fromEntries(Object.keys(x.weights).map(k=>[k,k==='fastbus'?1:0]));({league:l,transactions:tx}=Q.settle(tx,l,plans,{}));const h=l.history.at(-1);
   for(const pool of h.pools)a.equal(pool.gross,pool.external+pool.served+pool.unmet);
   for(const x of h.results.filter(x=>x.businessId==='fastbus')){a.equal(x.revenuePolicy,'ticket_gross');a.equal(x.supplierSettlement,0);a.equal(x.recognizedRevenue,x.gmv);}
   for(const row of h.rows){a.equal(row.financialCloseAudit.status,'reconciled');a.equal(row.byBusiness.filter(x=>x.id==='fastbus').length,1);}
  }
  return l.history.map(h=>h.pools);
 };
 const before=run(),h1=run('h1DemandMultiplier',1.2),h2=run('h2DemandMultiplier',1.4),growth=run('annualGrowthRate',.2),ext=run('externalChoiceShare',.3);
 const pool=(history,p)=>history[p-1].find(x=>x.poolId===id);
 for(let p=1;p<=5;p++){
  const old=pool(before,p);
  for(const [series,active] of [[h1,p<=2||p===5],[h2,p===3||p===4],[growth,p===5]]){
   if(active)a.ok(pool(series,p).gross>old.gross);else a.equal(pool(series,p).gross,old.gross);
  }
  a.equal(pool(ext,p).gross,old.gross);a.ok(pool(ext,p).external>old.external);
  for(const series of [h1,h2,growth,ext])for(const other of before[p-1].filter(x=>x.poolId!==id))a.equal(series[p-1].find(x=>x.poolId===other.poolId).gross,other.gross);
 }
});


for(const field of ['headquartersAnnualWan','marketingAnnualWan'])test('AUD-06 annual overhead posts exactly one quarter without altering market or fastbus: '+field,()=>{
 const path='league.'+field,base=C.build(),original=base.config[field],delta=40;
 const candidate=C.build({schema:1,profileId:'controlled-overhead',changes:[{path,value:original+delta,sourceType:'teaching_assumption',sourceRef:'controlled fixture',reason:'one-variable annual overhead'}]});
 const run=b=>{const cfg=structuredClone(b.config);cfg.gates.fastbus=1;const l=L.initial(cfg,b.snapshot),before=L.hash(l),r=Q.settle(Q.create(l),l,L.plans(l,1,'equal'),{});a.equal(L.hash(l),before);return r.league.history.at(-1);};
 const x=run(base),y=run(candidate);
 a.deepEqual(y.pools,x.pools);a.deepEqual(y.assignments,x.assignments);a.deepEqual(y.results,x.results);
 a.ok(y.results.some(r=>r.businessId==='fastbus'&&r.servedUnits>0));
 for(const h of [x,y])for(const r of h.results.filter(r=>r.businessId==='fastbus')){a.equal(r.revenuePolicy,'ticket_gross');a.equal(r.supplierSettlement,0);a.equal(r.recognizedRevenue,r.gmv);}
 for(const [i,row] of y.rows.entries()){
  const a0=x.rows[i].statements.incomeStatement,a1=row.statements.incomeStatement;
  a.equal(row.financialCloseAudit.status,'reconciled');a.equal(x.rows[i].financialCloseAudit.status,'reconciled');
  a.equal(a1.revenue,a0.revenue);a.equal(a1.directCost,a0.directCost);a.equal(Math.round((a1.operatingExpenses-a0.operatingExpenses)*100),1000);
  a.equal(Math.round((a0.operatingProfit-a1.operatingProfit)*100),1000);
 }
 a.equal(base.config[field],original);a.equal(candidate.report.productionReady,false);
});
