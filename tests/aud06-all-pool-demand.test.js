'use strict';
const test=require('node:test'),a=require('node:assert/strict'),C=require('../src/calibration-440'),L=require('../src/league'),Q=require('../src/quarterly-transactions'),M=require('../src/market-release-review-v5');
const snapshot=require('../config/full-business-teaching-scenario.json');
const remaining=['provincial_network','tourism_route','digital_platform'];
function run(changes=[]){
 const b=C.build({schema:1,profileId:'all-market-pools-controlled',changes}),cfg=structuredClone(b.config);
 for(const id of Object.keys(cfg.gates))cfg.gates[id]=1;
 const l=L.initial(cfg,b.snapshot),before=L.hash(l),r=Q.settle(Q.create(l),l,L.plans(l,1,'equal'),{}),h=r.league.history.at(-1);
 a.equal(L.hash(l),before);a.equal(b.report.productionReady,false);
 const review=M.review(r.league);a.equal(review.status,'verified',JSON.stringify(review.issues));a.equal(review.pools.length,8);a.equal(review.businesses.length,11);
 for(const p of h.pools){a.equal(p.gross,p.external+p.served+p.unmet);a.equal(p.served,h.results.filter(x=>x.marketPoolId===p.poolId).reduce((n,x)=>n+x.poolUnits,0));}
 for(const f of h.results.filter(x=>x.businessId==='fastbus')){a.equal(f.revenuePolicy,'ticket_gross');a.equal(f.supplierSettlement,0);a.equal(f.recognizedRevenue,f.gmv);}
 for(const row of h.rows)a.equal(row.financialCloseAudit.status,'reconciled');
 return {h,hash:l.parameterHash};
}
test('AUD-06 remaining three market pools respond independently; all eight pools and fastbus reconcile',()=>{
 const before=run();a.equal(Object.keys(snapshot.marketPools).length,8);
 for(const id of remaining){
  const demand=snapshot.marketPools[id].annualDemand;
  a.ok(Number.isFinite(demand)&&demand>0);
  const after=run([{path:'snapshot.marketPools.'+id+'.annualDemand',value:Math.ceil(demand*1.2),sourceType:'teaching_assumption',sourceRef:'controlled fixture only',reason:'one remaining pool at a time'}]);
  a.notEqual(after.hash,before.hash);
  for(const old of before.h.pools){const next=after.h.pools.find(p=>p.poolId===old.poolId);a.ok(next);if(old.poolId===id)a.ok(next.gross>old.gross,id);else a.equal(next.gross,old.gross,old.poolId);}
  a.equal(snapshot.marketPools[id].annualDemand,demand);
 }
});
