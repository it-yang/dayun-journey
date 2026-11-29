'use strict';
const test=require('node:test'),a=require('node:assert/strict'),L=require('../src/league'),G=require('../src/governance'),A=require('../src/advisors'),I=require('../src/fastbus-line-insight-v5'),R=require('../tools/calibration-rc8');
test('fastbus line insight: settled own route evidence, isolation and immutability',()=>{
 const config=R.localConfig(),l=L.initial(config),plans=L.plans(l,1,'equal');
 a.equal(I.build(l,'T1').status,'no-history');plans[0].weights.fastbus=2;plans[0].prices.fastbus=22;plans[0].lineWeights=Object.fromEntries(config.lineMarketPolicy.pools.short_trip_shared.map(x=>['fastbus:'+x.id,x.id==='TEACH-LOCAL-35'?100:0]));
 const settled=L.runQuarter(l,plans,{}),before=L.hash(settled),v=I.build(settled,'T1');a.equal(v.status,'available');a.equal(v.lines.length,1);const x=v.lines[0];a.equal(x.lineId,'TEACH-LOCAL-35');a.equal(x.distanceKm,35);a.equal(x.contributionYuan,Math.round((x.revenueYuan-x.costYuan-x.depreciationYuan)*100)/100);a.ok(x.served<=x.capacity);a.equal(x.publicMarket.served+x.publicMarket.unmet,x.publicMarket.available);a.equal(L.hash(settled),before);a.ok(!JSON.stringify(v).includes('T2'));a.throws(()=>I.build(settled,'missing'));
});
test('fastbus line insight: missing and mixed-price break-even evidence is not fabricated',()=>{
 const l=L.initial();a.equal(I.build(l,'T1').status,'no-history');const o={teamId:'T1',businessId:'fastbus',price:20,capacityUnits:10,servedUnits:2,revenueYuan:40,allocatedDirectCostYuan:100,lineOperating:{vehicleCount:1,depreciationYuan:10,breakEvenPassengers:20}};
 l.period=1;l.history=[{pools:[{poolId:'short_trip_shared',lines:[{id:'x',origin:'A',destination:'B',distanceKm:35,gross:10,external:0,available:10,served:10,unmet:0,offers:[o,{...o,price:22}]}]}]}];const x=I.build(l,'T1').lines[0];a.equal(x.breakEvenPassengers,null);a.ok(x.alerts.includes('NEGATIVE_CONTRIBUTION'));a.ok(x.alerts.includes('LOW_UNMET_WITH_IDLE_CAPACITY'));a.ok(!x.alerts.includes('BREAK_EVEN_ABOVE_CAPACITY'));
});
test('fastbus line insight: AI roles use own evidence without changing plan or exposing rival data',()=>{
 const {state:s,credentials:c}=G.create({config:R.localConfig()});const before=L.hash(s),k=c.teams[0].members[0].token;const r=A.analyze(s,k,'market');a.equal(r.fastbusLineInsight.status,'no-history');a.equal(r.readOnly,true);a.equal(A.analyze(s,c.host,'host').fastbusLineInsight,undefined);a.equal(L.hash(s),before);
});
