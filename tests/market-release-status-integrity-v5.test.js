'use strict';
const test=require('node:test'),a=require('node:assert/strict'),M=require('../src/market-release-review-v5'),L=require('../src/league'),catalog=require('../config/business-catalog.json');
function fixture(){
 const config={years:8,gates:Object.fromEntries(catalog.businesses.map(b=>[b.id,1]))},snapshot={},teams=Array.from({length:8},(_,i)=>({id:'T'+(i+1)}));
 const rows=teams.map(t=>({teamId:t.id,financialCloseAudit:{status:'reconciled'},byBusiness:catalog.businesses.map(b=>({id:b.id,active:true,servedUnits:0,revenueWan:0,costWan:0}))}));
 const pools=catalog.marketPools.map(p=>({poolId:p.id,gross:10,external:0,served:0,unmet:10}));
 pools.find(p=>p.poolId==='short_trip_shared').lines=[{id:'line',gross:10,external:0,available:10,served:0,unmet:10,customerResults:[{available:10,served:0,unmet:10}]}];
 const b=catalog.businesses.find(b=>b.id==='fastbus'),results=[{teamId:'T1',businessId:b.id,marketPoolId:b.marketPoolId,revenuePolicy:b.revenuePolicy,servedUnits:0,poolUnits:0,capacityUnits:0,gmv:0,supplierSettlement:0,recognizedRevenue:0,directCost:0}];
 return {config,snapshot,teams,parameterHash:L.hash({config,snapshot}),history:[{periodId:'Y1Q1',year:1,rows,pools,results}]};
}
test('AUD-03/13/14 valid synthetic zero-sales pool status and six core coverage remain unchanged',()=>{
 const l=fixture(),before=JSON.stringify(l),v=M.review(l);
 a.equal(v.status,'verified');a.equal(v.businesses.length,11);a.equal(v.pools.length,8);a.equal(v.businesses.filter(b=>b.core).length,6);
 a.ok(v.pools.every(p=>p.status==='verified'));a.ok(v.businesses.every(b=>b.status==='open_no_sales'));a.equal(JSON.stringify(l),before);
});
test('AUD-13/14 pool projection reflects its own line and cohort failures without contaminating unrelated pools',()=>{
 for(const [change,code] of [[l=>l.gross++,'LINE_CONSERVATION'],[l=>l.customerResults[0].unmet++,'COHORT_CONSERVATION']]){
  const league=fixture(),line=league.history[0].pools.find(p=>p.poolId==='short_trip_shared').lines[0];change(line);const v=M.review(league);
  a.equal(v.status,'review_required');a.ok(v.issues.some(i=>i.code===code));a.equal(v.pools.find(p=>p.poolId==='short_trip_shared').status,'review_required');a.ok(v.pools.filter(p=>p.poolId!=='short_trip_shared').every(p=>p.status==='verified'));
 }
});
test('AUD-03/22 business projection reflects preexisting result-level policy errors even at zero sales',()=>{
 const league=fixture();league.history[0].results[0].capacityUnits=-1;
 const v=M.review(league);a.equal(v.status,'review_required');a.ok(v.issues.some(i=>i.code==='RESULT_POLICY_OR_AMOUNT'&&i.businessId==='fastbus'));a.equal(v.businesses.find(b=>b.id==='fastbus').status,'review_required');a.ok(v.businesses.filter(b=>b.id!=='fastbus').every(b=>b.status==='open_no_sales'));
});
