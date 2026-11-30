'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const L=require('../src/league'),Q=require('../src/quarterly-transactions'),R=require('../tools/calibration-rc8'),M=require('../src/market-release-review-v5'),H=require('../src/market-hierarchy-audit-v5');
function run(demand,zeroExternal){
 const cfg=R.localConfig();
 for(const line of cfg.lineMarketPolicy.pools.short_trip_shared){
  line.externalCompetition.cohortChoice=true;
  if(zeroExternal)for(const mode of Object.values(line.externalCompetition.modes))mode.quarterCapacity=0;
 }
 const l=L.initial(cfg),before=L.hash(l),result=Q.settle(Q.create(l),l,L.plans(l,1,'equal'),{demand});
 a.equal(L.hash(l),before);a.equal(M.review(result.league).status,'verified');
 const h=result.league.history.at(-1);
 a.equal(h.pools.length,8);
 for(const p of h.pools)a.deepEqual(H.auditPool(p),[],p.poolId);
 a.ok(h.rows.every(r=>r.financialCloseAudit.status==='reconciled'));
 const p=h.pools.find(p=>p.poolId==='short_trip_shared');
 a.ok(p.lines.length>0&&p.lines.every(line=>Array.isArray(line.customerResults)&&Array.isArray(line.cohortAvailable)));
 for(const r of h.results.filter(x=>x.businessId==='fastbus')){a.equal(r.revenuePolicy,'ticket_gross');a.equal(r.supplierSettlement,0);a.equal(r.gmv,r.recognizedRevenue);}
 return p;
}
test('AUD-03/13/14 official settlement market hierarchy: shared demand, external capacity and fastbus revenue',()=>{
 const p=run(1,false),q=run(1,true);a.equal(p.gross,q.gross);a.ok(p.external>0);a.equal(q.external,0);
 const bad=structuredClone(p);bad.lines[0].gross++;bad.lines[0].unmet++;bad.lines[0].available++;
 a.ok(H.auditPool(bad).some(x=>x.code==='LINE_POOL_TOTAL'));
});
test('AUD-03/13/14 zero-demand quarter retains hierarchy and no manufactured sales',()=>{
 const p=run(0,false);a.equal(p.gross,0);a.equal(p.served,0);
});
