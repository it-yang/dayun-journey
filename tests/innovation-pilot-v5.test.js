'use strict';
const test=require('node:test'),a=require('node:assert/strict'),P=require('../src/innovation-pilot-v5'),L=require('../src/league'),policy=require('../config/innovation-pilot-policy.example.json');
const offers=()=>Array.from({length:8},(_,i)=>({teamId:'T'+(i+1),cashBudgetYuan:20000,proposal:{hypothesis:'车站独立行李寄存服务',priceYuan:10,capacity:1500}}));
test('AUD-03 pilot: eight teams share one bounded distinct market, deterministic, immutable',()=>{
 const x=offers(),before=L.hash({policy,x}),r=P.evaluate(policy,x);a.equal(r.demand,8000);a.equal(r.served+r.unmet,r.demand);a.equal(r.rows.length,8);a.ok(r.rows.every(b=>b.servedUnits<=b.capacity&&b.marketId==='innovation_luggage_storage'&&b.contributionYuan===b.revenueYuan-b.costYuan));a.deepEqual(P.evaluate(policy,[...x].reverse()),r);a.equal(L.hash({policy,x}),before);a.equal(r.readOnly,true);
});
test('AUD-03 pilot: no demand, participating fixed cost and non-participant zero',()=>{
 const x=offers();x[0].proposal=null;const r=P.evaluate(policy,x,{demandMultiplier:0});a.equal(r.served,0);a.equal(r.rows[0].costYuan,0);a.equal(r.rows[1].contributionYuan,-policy.fixedCostYuan);a.ok(r.rows.every(b=>b.revenueYuan===0));
});
test('AUD-03 pilot: demand stress and low price competition, no forced capacity growth',()=>{
 const x=offers();x[0].proposal.priceYuan=5;const r=P.evaluate(policy,x,{demandMultiplier:.5});a.equal(r.demand,4000);a.ok(r.rows[0].servedUnits>r.rows[1].servedUnits);a.ok(r.rows.every(b=>b.servedUnits<=b.capacity));a.equal(r.served+r.unmet,r.demand);
});
test('AUD-03 pilot: reject existing market, invalid proposal, spoofed team, excess budget',()=>{
 for(const marketId of ['fastbus','short_trip_shared','enterprise_commute'])a.throws(()=>P.evaluate({...policy,marketId},offers()));
 const x=offers();x[0].cashBudgetYuan=1;a.throws(()=>P.evaluate(policy,x),/预算/);const y=offers();y[0].proposal.priceYuan=1;a.throws(()=>P.evaluate(policy,y));const z=offers();z[0].teamId='T2';a.throws(()=>P.evaluate(policy,z));const w=offers();w[0].proposal.revenueYuan=999999;a.throws(()=>P.evaluate(policy,w));a.throws(()=>P.evaluate(policy,offers(),{demandMultiplier:-1}));
});
test('AUD-03 pilot: preview cannot modify actual league or fastbus accounting',()=>{
 const s=L.initial(),before=L.hash(s);P.evaluate(policy,offers());a.equal(L.hash(s),before);const r=L.runQuarter(s,L.plans(s,1));for(const row of r.history[0].rows){a.ok(row.byBusiness.some(b=>b.id==='fastbus'));a.ok(!row.byBusiness.some(b=>b.id==='innovation_luggage_storage'));a.ok(Math.abs(row.gmv-row.supplier-row.statements.incomeStatement.revenue)<=.011);}
});
