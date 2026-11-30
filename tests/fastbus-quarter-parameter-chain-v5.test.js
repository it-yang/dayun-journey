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
