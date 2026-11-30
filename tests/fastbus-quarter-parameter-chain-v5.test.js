'use strict';
const test=require('node:test'),a=require('node:assert/strict'),L=require('../src/league'),Q=require('../src/quarterly-transactions');
test('FB-07/08/09/10/16/17 quarterly fastbus seats, operating days, trips, distance, season and energy source path',()=>{
 const cfg=structuredClone(require('../config/league.json'));cfg.gates.fastbus=1;cfg.initialVehicles={diesel:0,gasoline:0,electric:12};cfg.quarterlyChargeKwhPerTeam=1e9;
 const snapshot=structuredClone(require('../config/full-business-teaching-scenario.json'));
 const pool=snapshot.marketPools.short_trip_shared,b=snapshot.businesses.fastbus;
 let l=L.initial(cfg,snapshot),tx=Q.create(l);
 for(let p=1;p<=3;p++){const plans=L.plans(l,p,'equal');for(const plan of plans)plan.weights=Object.fromEntries(Object.keys(plan.weights).map(id=>[id,id==='fastbus'?1:0]));
  ({league:l,transactions:tx}=Q.settle(tx,l,plans,{}));const h=l.history.at(-1),m=h.pools.find(x=>x.poolId==='short_trip_shared'),season=p<=2?pool.h1DemandMultiplier:pool.h2DemandMultiplier;
  a.equal(m.gross,Math.floor(pool.annualDemand*cfg.marketScale*season/4));a.equal(m.gross,m.external+m.served+m.unmet);
  const rs=h.results.filter(x=>x.businessId==='fastbus'&&x.propulsion==='electric');a.equal(rs.length,8);
  for(const x of rs){const days=b.fleet.operatingDays/4,trips=b.fleet.tripsPerVehiclePerDay,n=x.vehicles.total;a.ok(n>0);a.ok(x.capacityUnits<=Math.floor(n*cfg.models.electric.seats*trips*days));a.ok(Math.abs(x.vehicleKm-n*days*trips*b.fleet.averageDistanceKm)<=.01);a.equal(x.revenuePolicy,'ticket_gross');a.equal(x.supplierSettlement,0);const row=h.rows.find(r=>r.teamId===x.teamId),fb=row.byBusiness.find(y=>y.id==='fastbus');a.ok(Math.abs(fb.electricKwh-x.vehicleKm*cfg.models.electric.energyKwhPerKm)<=.01);a.equal(row.byBusiness.filter(y=>y.id==='fastbus').length,1);a.equal(row.financialCloseAudit.status,'reconciled');}
 }
});

test('FB-23 fastbus capability investment is expensed once outside direct vehicle costs in the actual quarter',()=>{
 const cfg=structuredClone(require('../config/league.json'));cfg.gates.fastbus=1;
 const original=require('../config/full-business-teaching-scenario.json');
 const run=annual=>{const s=structuredClone(original);s.businesses.fastbus.investment.annualCapabilityInvestment=annual;
 s.sourceRegistry['businesses.fastbus.investment.annualCapabilityInvestment']={sourceType:'teaching_assumption',sourceRef:'FB23 controlled fixture',approvedBy:'teaching-test',reason:'quarter expense classification',effectiveVersion:s.configId};
 const l=L.initial(cfg,s),plans=L.plans(l,1,'equal');for(const x of plans)x.weights=Object.fromEntries(Object.keys(x.weights).map(id=>[id,id==='fastbus'?1:0]));
 const r=Q.settle(Q.create(l),l,plans,{});return r.league.history.at(-1);};
 const base=run(0),changed=run(40000);
 for(const r of changed.rows){const prior=base.rows.find(x=>x.teamId===r.teamId),before=prior.statements.incomeStatement,after=r.statements.incomeStatement,rs=changed.results.filter(x=>x.teamId===r.teamId&&x.businessId==='fastbus');
 const spend=rs.reduce((n,x)=>n+x.capabilityInvestment,0)/10000;a.ok(spend>0);a.equal(Math.round((after.operatingExpenses-before.operatingExpenses)*100),Math.round(spend*100));a.equal(after.directCost,before.directCost);a.equal(after.revenue,before.revenue);a.equal(after.depreciation,before.depreciation);a.equal(r.capex,prior.capex);a.equal(r.financialCloseAudit.status,'reconciled');a.equal(r.byBusiness.filter(b=>b.id==='fastbus').length,1);for(const x of rs){a.equal(x.recognizedRevenue,x.gmv);a.equal(x.supplierSettlement,0);}}
});

test('AUD06/FB07-10 isolate fastbus vehicle seats, annual days, daily trips and distance in actual quarter',()=>{
 const C=require('../src/calibration-440');
 const run=(path,value)=>{const changes=path?[{path,value,sourceType:'teaching_assumption',sourceRef:'controlled fixture',reason:'single parameter sensitivity'}]:[],b=C.build({schema:1,profileId:'fastbus-fleet-sensitivity',changes}),cfg=b.config;cfg.gates.fastbus=1;cfg.initialVehicles={diesel:2,gasoline:0,electric:0};const l=L.initial(cfg,b.snapshot),plans=L.plans(l,1,'equal');for(const p of plans)p.weights=Object.fromEntries(Object.keys(p.weights).map(id=>[id,id==='fastbus'?1:0]));const h=Q.settle(Q.create(l),l,plans,{}).league.history[0];for(const r of h.rows){a.equal(r.financialCloseAudit.status,'reconciled');a.equal(r.byBusiness.filter(b=>b.id==='fastbus').length,1);}return {h,r:h.results.find(x=>x.teamId==='T1'&&x.businessId==='fastbus'&&x.propulsion==='diesel')};};
 const base=run();a.ok(base.r&&base.r.vehicles.total===2&&base.r.vehicleKm>0);
 for(const [path,value,capacity,km] of [['league.models.diesel.seats',30,'lower','same'],['snapshot.businesses.fastbus.fleet.operatingDays',240,'lower','lower'],['snapshot.businesses.fastbus.fleet.tripsPerVehiclePerDay',4,'lower','lower'],['snapshot.businesses.fastbus.fleet.averageDistanceKm',40,'same','higher']]){const x=run(path,value);a.deepEqual(x.h.pools.map(p=>p.gross),base.h.pools.map(p=>p.gross));a.equal(x.r.vehicles.total,base.r.vehicles.total);if(capacity==='lower')a.ok(x.r.capacityUnits<base.r.capacityUnits,path);else a.equal(x.r.capacityUnits,base.r.capacityUnits,path);if(km==='lower')a.ok(x.r.vehicleKm<base.r.vehicleKm,path);else if(km==='higher')a.ok(x.r.vehicleKm>base.r.vehicleKm,path);else a.equal(x.r.vehicleKm,base.r.vehicleKm,path);a.equal(x.r.revenuePolicy,'ticket_gross');a.equal(x.r.supplierSettlement,0);a.equal(x.r.recognizedRevenue,x.r.gmv);}
});
