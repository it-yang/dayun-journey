'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const C=require('../src/calibration-440'),L=require('../src/league'),Q=require('../src/quarterly-transactions'),M=require('../src/market-release-review-v5');
const snapshot=require('../config/full-business-teaching-scenario.json');
const corePools={
 custom_mobility_brokerage:'airport_custom_shared',
 enterprise_commute:'enterprise_commute',
 tourism_charter:'charter_service',
 study_tourism:'study_product',
 airport_shuttle:'airport_custom_shared',
 fastbus:'short_trip_shared'
};
const pools=[...new Set(Object.values(corePools))];
function run(changes=[]){
 const b=C.build({schema:1,profileId:'aud06-core-pool-controlled',changes});
 a.equal(b.report.productionReady,false);
 // Explicit test-only unlock; do not modify defaults or use this as release evidence.
 const cfg=structuredClone(b.config);
 for(const id of Object.keys(cfg.gates))cfg.gates[id]=1;
 const l=L.initial(cfg,b.snapshot),before=L.hash(l);
 const out=Q.settle(Q.create(l),l,L.plans(l,1,'equal'),{});
 a.equal(L.hash(l),before);
 const h=out.league.history.at(-1),review=M.review(out.league);
 a.equal(review.status,'verified',JSON.stringify(review.issues));
 a.equal(review.businesses.length,11);a.equal(review.pools.length,8);
 for(const [id,poolId] of Object.entries(corePools)){
  const row=review.businesses.find(x=>x.id===id);
  a.ok(row&&row.core);a.equal(row.poolId,poolId);a.notEqual(row.status,'locked');
 }
 for(const p of h.pools){
  a.equal(p.gross,p.external+p.served+p.unmet);
  a.equal(p.served,h.results.filter(x=>x.marketPoolId===p.poolId).reduce((s,x)=>s+x.poolUnits,0));
 }
 for(const r of h.results.filter(x=>x.businessId==='fastbus')){
  a.equal(r.revenuePolicy,'ticket_gross');a.equal(r.supplierSettlement,0);a.equal(r.recognizedRevenue,r.gmv);
 }
 for(const row of h.rows)a.equal(row.financialCloseAudit.status,'reconciled');
 return {h,hash:l.parameterHash,league:out.league};
}
test('AUD-06 six core businesses map to five unique pools; one-pool demand sensitivities retain official market and financial reconciliation',()=>{
 const before=run();
 a.equal(pools.length,5);
 for(const id of pools){
  const path='snapshot.marketPools.'+id+'.annualDemand',base=snapshot.marketPools[id].annualDemand;
  a.ok(Number.isFinite(base)&&base>0);
  const after=run([{path,value:Math.ceil(base*1.2),sourceType:'teaching_assumption',sourceRef:'AUD06 core pool controlled fixture',reason:'one pool at a time; no industry claim'}]);
  a.notEqual(before.hash,after.hash);
  for(const old of before.h.pools){
   const next=after.h.pools.find(p=>p.poolId===old.poolId);
   a.ok(next);
   if(old.poolId===id)a.ok(next.gross>old.gross,id+' gross demand must respond');
   else a.equal(next.gross,old.gross,'unrelated pool gross must stay unchanged: '+old.poolId);
  }
  a.equal(snapshot.marketPools[id].annualDemand,base);
 }
});
test('AUD-03/13 market release review rejects corrupted shared demand or fastbus revenue without altering settled history',()=>{
 const base=run(),original=L.hash(base.league);
 const demand=structuredClone(base.league);
 demand.history.at(-1).pools.find(p=>p.poolId==='short_trip_shared').gross++;
 const dr=M.review(demand);
 a.equal(dr.status,'review_required');
 a.ok(dr.issues.some(x=>x.code==='POOL_CONSERVATION'&&x.poolId==='short_trip_shared'));
 const money=structuredClone(base.league);
 const ticket=money.history.at(-1).results.find(r=>r.businessId==='fastbus'&&r.gmv>0);
 a.ok(ticket,'fixture must settle actual fastbus ticket revenue');
 ticket.supplierSettlement=1;
 const mr=M.review(money);
 a.equal(mr.status,'review_required');
 a.ok(mr.issues.some(x=>x.code==='FASTBUS_TICKET_POLICY'));
 a.equal(L.hash(base.league),original);
});

test('AUD-03 invalid posted policy propagates to the affected business review row',()=>{
 const {league}=run(),bad=structuredClone(league);
 const posted=bad.history.at(-1).results.find(r=>r.businessId!=='fastbus'&&r.servedUnits>0);
 a.ok(posted);
 posted.revenuePolicy='unexpected_policy';
 const report=M.review(bad);
 a.equal(report.status,'review_required');
 a.ok(report.issues.some(issue=>issue.code==='RESULT_POLICY_OR_AMOUNT'&&issue.businessId===posted.businessId));
 a.equal(report.businesses.find(b=>b.id===posted.businessId).status,'review_required');
 a.equal(report.businesses.find(b=>b.id==='fastbus').status,'settled_sales');
});
