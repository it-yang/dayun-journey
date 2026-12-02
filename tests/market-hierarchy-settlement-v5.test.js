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
 return {pool:p,league:result.league};
}
test('AUD-03/13/14 official settlement market hierarchy: shared demand, external capacity and fastbus revenue',()=>{
 const {pool:p}=run(1,false),{pool:q}=run(1,true);a.equal(p.gross,q.gross);a.ok(p.external>0);a.equal(q.external,0);
 const bad=structuredClone(p);bad.lines[0].gross++;bad.lines[0].unmet++;bad.lines[0].available++;
 a.ok(H.auditPool(bad).some(x=>x.code==='LINE_POOL_TOTAL'));
});
test('AUD-03/13/14 zero-demand quarter retains hierarchy and no manufactured sales',()=>{
 const {pool:p}=run(0,false);a.equal(p.gross,0);a.equal(p.served,0);
});

test('AUD-03 settled review rejects a balanced line and cohort misattributed to another party',()=>{
 const {league,pool}=run(1,false);
 const line=pool.lines.find(l=>l.offers.some(o=>o.businessId==='fastbus'&&o.servedUnits>0));
 a.ok(line);
 const offer=line.offers.find(o=>o.businessId==='fastbus'&&o.servedUnits>0);
 const originalTeam=offer.teamId,otherTeam='T99';
 // Alter both allocation layers so their own per-line and pool totals still agree.
 for(const r of [...line.offers,...line.customerResults.flatMap(c=>c.byBusiness)]){
  if(r.teamId===originalTeam&&r.businessId==='fastbus')r.teamId=otherTeam;
 }
 a.deepEqual(H.auditPool(pool),[]);
 const before=L.hash(league),report=M.review(league);
 a.ok(report.issues.some(x=>x.code==='LINE_POSTED_PARTY_TOTAL'&&x.poolId==='short_trip_shared'&&x.businessId==='fastbus'));
 a.equal(report.status,'review_required');
 a.equal(report.pools.find(p=>p.poolId==='short_trip_shared').status,'review_required');
 a.equal(report.businesses.find(b=>b.id==='fastbus').status,'review_required');
 a.equal(report.businesses.find(b=>b.id==='county_route').status,'settled_sales');
 a.equal(L.hash(league),before);
});

test('AUD-03 pool-level customer allocation is tied to settled parties without line evidence',()=>{
 const {league}=run(1,false),h=league.history.at(-1);
 const pool=h.pools.find(p=>p.poolId==='provincial_network');
 a.equal(pool.lines,undefined);
 const row=pool.customerResults.flatMap(c=>c.byBusiness).find(r=>r.servedUnits>0);
 a.ok(row);
 row.teamId='T99';
 a.deepEqual(H.auditPool(pool),[]);
 const report=M.review(league);
 a.deepEqual(report.issues,[{code:'COHORT_POSTED_PARTY_TOTAL',poolId:'provincial_network',businessId:row.businessId}]);
 a.equal(report.businesses.find(b=>b.id===row.businessId).status,'review_required');
 a.equal(report.businesses.find(b=>b.id==='fastbus').status,'settled_sales');
});

test('AUD-03 reported line swap cannot pass with unchanged pool-level totals',()=>{
 const {league,pool}=run(1,false);
 const posted=league.history.at(-1).results.filter(r=>r.marketPoolId===pool.poolId&&r.poolUnits>0);
 const [first,second]=pool.lines.filter(l=>posted.some(r=>r.lineId===l.id&&r.businessId==='fastbus'));
 a.ok(first&&second);
 const ids=[first.id,second.id];
 [first.id,second.id]=[second.id,first.id];
 a.deepEqual(H.auditPool(pool),[]);
 const report=M.review(league);
 a.equal(report.status,'review_required');
 a.equal(report.issues.some(x=>x.code==='LINE_POSTED_PARTY_TOTAL'),false);
 for(const lineId of ids)a.ok(report.issues.some(x=>x.code==='LINE_POSTED_LINE_PARTY_TOTAL'&&x.lineId===lineId&&x.businessId==='fastbus'));
 a.equal(report.businesses.find(b=>b.id==='fastbus').status,'review_required');
});


test('AUD-03 damaged settled source arrays fail closed without mutating league or publishing partial market totals',()=>{
 const {league}=run(1,false);
 for(const [mutate,code] of [
  [h=>{h.rows[0].byBusiness=null;},'SETTLED_TEAM_ROWS_SHAPE'],
  [h=>{h.results.push(null);},'SETTLED_RESULT_ROWS_SHAPE'],
  [h=>{h.pools.push(null);},'SETTLED_POOL_ROWS_SHAPE']
 ]){
  const bad=structuredClone(league);mutate(bad.history.at(-1));const before=L.hash(bad),out=M.review(bad);
  a.equal(out.status,'review_required');a.ok(out.issues.some(x=>x.code===code));a.deepEqual(out.businesses,[]);a.deepEqual(out.pools,[]);a.equal(L.hash(bad),before);
 }
});
