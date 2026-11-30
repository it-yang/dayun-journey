'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const C=require('../src/calibration-440'),L=require('../src/league'),QT=require('../src/quarterly-transactions');
const defaults=require('../config/league.json'),snapshot=require('../config/full-business-teaching-scenario.json');
const change=(path,value)=>({path,value,sourceType:'teaching_assumption',sourceRef:'AUD-06 controlled regression',reason:'one-variable sensitivity fixture'});
function initial(changes=[]){
 const b=C.build({schema:1,profileId:'AUD06-runtime-test',changes});
 const league=L.initial(b.config,b.snapshot);
 a.equal(league.parameterHash,b.report.parameterHash);a.equal(b.report.productionReady,false);
 return league;
}
const round=x=>Math.round((x+Number.EPSILON)*100)/100;
const energy=(r,type)=>round(r.energyLedger.groups.filter(g=>g.propulsion===type).reduce((s,g)=>s+g.energyCostYuan,0));
const types=['diesel','gasoline','electric'];
const ev=change('league.initialVehicles.electric',6);
function settleFirst(league){
 const before=L.hash(league);
 const out=QT.settle(QT.create(league),league,L.plans(league,1,'equal'),{});
 a.equal(L.hash(league),before);
 for(const r of out.league.history[0].rows){a.ok(r.statements.reconciliation.ok);a.equal(r.financialCloseAudit.status,'reconciled');}
 return out.league.history[0];
}
for(const type of types)test('AUD-06 one-variable runtime energy price isolation: '+type,()=>{
 const key=type==='electric'?'pricePerKwh':'pricePerLitre',path='league.models.'+type+'.'+key,value=defaults.models[type][key];
 const base=initial([ev]),changed=initial([ev,change(path,value*1.25)]);
 a.notEqual(base.parameterHash,changed.parameterHash);
 const before=settleFirst(base),after=settleFirst(changed);
 a.deepEqual(after.assignments,before.assignments);
 a.deepEqual(after.pools,before.pools);
 let tested=0;
 for(const b of before.rows){
  const c=after.rows.find(r=>r.teamId===b.teamId);
  a.equal(c.statements.incomeStatement.revenue,b.statements.incomeStatement.revenue);
  for(const t of types){const x=energy(b,t),y=energy(c,t);if(t!==type)a.equal(y,x);else if(x>0){tested++;a.ok(y>x);a.ok(Math.abs(y-1.25*x)<.1,'price-only change must scale modeled energy cost');}}
  if(energy(b,type)>0){a.ok(c.statements.incomeStatement.directCost>b.statements.incomeStatement.directCost);a.ok(c.statements.incomeStatement.netProfit<b.statements.incomeStatement.netProfit);}
 }
 a.ok(tested>0,'fixture must actually use selected propulsion');
 a.equal(defaults.models[type][key],value);
});
function through(changes,period=9){
 let s=initial(changes);
 for(let i=1;i<=period;i++)s=L.runQuarter(s,L.plans(s,i,'equal'),{});
 for(const r of s.history.at(-1).rows)a.ok(r.statements.reconciliation.ok);
 return s.history.at(-1);
}
function pool(h,id){return h.pools.find(p=>p.poolId===id);}
function fastbus(h){return h.results.filter(r=>r.businessId==='fastbus');}
function assertPool(h){
 const p=pool(h,'short_trip_shared');
 a.equal(p.gross,p.external+p.served+p.unmet);
 a.equal(h.results.filter(r=>r.marketPoolId===p.poolId).reduce((n,r)=>n+r.poolUnits,0),p.served);
 for(const r of fastbus(h)){a.equal(r.revenuePolicy,'ticket_gross');a.equal(r.supplierSettlement,0);a.equal(r.recognizedRevenue,r.gmv);a.equal(r.gmv,round(r.servedUnits*r.price));}
 for(const row of h.rows){const rs=h.results.filter(r=>r.teamId===row.teamId);a.equal(row.statements.incomeStatement.revenue,round(rs.reduce((n,r)=>n+r.recognizedRevenue,0)/10000));}
}
test('AUD-06 fastbus base ticket price is effective only after gate opens, with independent gross recognition',()=>{
 const path='snapshot.businesses.fastbus.price.basePrice',base=through([]),changed=through([change(path,19)]);
 a.equal(base.periodId,'Y3Q1');a.equal(changed.periodId,'Y3Q1');
 for(const [h,price] of [[base,18],[changed,19]]){assertPool(h);const rows=fastbus(h);a.ok(rows.some(r=>r.servedUnits>0));a.ok(rows.every(r=>r.price===price));}
 a.equal(pool(base,'short_trip_shared').gross,pool(changed,'short_trip_shared').gross);
 a.equal(snapshot.businesses.fastbus.price.basePrice,18);
});
test('AUD-06 shared demand parameter changes only the single short-trip pool, not separate business demand copies',()=>{
 const path='snapshot.marketPools.short_trip_shared.annualDemand',d=snapshot.marketPools.short_trip_shared.annualDemand;
 const base=through([]),changed=through([change(path,d+100000)]);
 for(const h of [base,changed]){assertPool(h);a.ok(fastbus(h).some(r=>r.servedUnits>0));}
 const p=pool(base,'short_trip_shared'),q=pool(changed,'short_trip_shared');
 a.ok(q.gross>p.gross);
 for(const other of base.pools.filter(p=>p.poolId!=='short_trip_shared'))a.equal(pool(changed,other.poolId).gross,other.gross);
 a.equal(snapshot.marketPools.short_trip_shared.annualDemand,d);
});

const fastbusCostCases=[
 ['laborPerVehicleYear','labor',2],
 ['tollPerVehicleKm','toll',2],
 ['stationFeePerVehicleYear','station',2],
 ['fixedAnnualCost','fixed',20000],
 ['variableCostPerUnit','variable',1]
];
function firstQuarterFastbusCost(changes){
 const b=C.build({schema:1,profileId:'AUD06-fastbus-cost',changes});
 const config=structuredClone(b.config);
 config.gates.fastbus=1; // Test-only access in the first official quarter.
 return settleFirst(L.initial(config,b.snapshot));
}
for(const [field,component,valueOrMultiplier] of fastbusCostCases){
 test('AUD-06 official quarter posts fastbus '+component+' once without affecting ticket revenue',()=>{
  const path='snapshot.businesses.fastbus.cost.'+field,original=snapshot.businesses.fastbus.cost[field];
  const before=firstQuarterFastbusCost([]);
  const after=firstQuarterFastbusCost([change(path,original?original*valueOrMultiplier:valueOrMultiplier)]);
  a.deepEqual(before.pools,after.pools);a.deepEqual(before.assignments,after.assignments);
  a.deepEqual(before.results.filter(r=>r.businessId!=='fastbus'),after.results.filter(r=>r.businessId!=='fastbus'));
  assertPool(before);assertPool(after);
  const originalBus=fastbus(before),changedBus=fastbus(after),costDelta=new Map();
  a.equal(originalBus.length,changedBus.length);
  for(const [i,row] of originalBus.entries()){
   const updated=changedBus[i];
   a.deepEqual([updated.teamId,updated.propulsion,updated.servedUnits,updated.recognizedRevenue],[row.teamId,row.propulsion,row.servedUnits,row.recognizedRevenue]);
   const delta=round(updated.costBreakdown[component]-row.costBreakdown[component]);
   a.ok(delta>=0);
   for(const [key,value] of Object.entries(row.costBreakdown))if(key!==component)a.equal(updated.costBreakdown[key],value);
   a.equal(round(updated.directCost-row.directCost),delta);
   costDelta.set(row.teamId,(costDelta.get(row.teamId)||0)+delta);
  }
  a.ok([...costDelta.values()].some(n=>n>0));
  for(const row of before.rows){
   const updated=after.rows.find(r=>r.teamId===row.teamId);
   const delta=(costDelta.get(row.teamId)||0)/10000;
   a.equal(updated.statements.incomeStatement.revenue,row.statements.incomeStatement.revenue);
   a.ok(Math.abs(updated.statements.incomeStatement.directCost-row.statements.incomeStatement.directCost-delta)<=.010001);
  }
  a.equal(snapshot.businesses.fastbus.cost[field],original);
 });
}

const fastbusSupplyCases=[
 ['fleet','averageDistanceKm',v=>v*1.1,{distance:1,capacity:0,sales:0}],
 ['fleet','operatingDays',v=>Math.floor(v*.75),{distance:-1,capacity:-1,sales:0}],
 ['fleet','tripsPerVehiclePerDay',v=>v-1,{distance:-1,capacity:-1,sales:0}],
 ['capacity','annualMaxUnits',v=>Math.floor(v*.1),{distance:0,capacity:-1,sales:-1}]
];
for(const [group,field,variant,effect] of fastbusSupplyCases){
 test('AUD-06 official quarterly fastbus supply responds to '+field,()=>{
  const path='snapshot.businesses.fastbus.'+group+'.'+field,value=snapshot.businesses.fastbus[group][field];
  const before=firstQuarterFastbusCost([]),after=firstQuarterFastbusCost([change(path,variant(value))]);
  assertPool(before);assertPool(after);
  a.deepEqual(after.assignments,before.assignments);
  a.deepEqual(after.pools.filter(p=>p.poolId!=='short_trip_shared'),before.pools.filter(p=>p.poolId!=='short_trip_shared'));
  const totals=(h,key)=>round(fastbus(h).reduce((sum,r)=>sum+r[key],0));
  for(const [key,sign] of [['vehicleKm',effect.distance],['capacityUnits',effect.capacity],['servedUnits',effect.sales],['recognizedRevenue',effect.sales]]){
   a.equal(Math.sign(totals(after,key)-totals(before,key)),sign,key);
  }
  a.ok(fastbus(after).some(r=>r.servedUnits>0));
  a.equal(snapshot.businesses.fastbus[group][field],value);
 });
}

function earlyMixedFastbus(changes){
 const b=C.build({schema:1,profileId:'AUD06-mixed-fastbus-seats',changes:[change('league.initialVehicles.electric',12),...changes]});
 const config=structuredClone(b.config);
 config.gates.fastbus=1;
 return settleFirst(L.initial(config,b.snapshot));
}
for(const type of types){
 test('AUD-06 official fastbus capacity reads seats from the '+type+' model',()=>{
  const base=earlyMixedFastbus([]),reduced=earlyMixedFastbus([change('league.models.'+type+'.seats',8)]);
  a.deepEqual(base.assignments,reduced.assignments);
  assertPool(base);assertPool(reduced);
  const capacity=(h,propulsion)=>fastbus(h).filter(r=>r.propulsion===propulsion).reduce((n,r)=>n+r.capacityUnits,0);
  for(const propulsion of types){
   const before=capacity(base,propulsion),after=capacity(reduced,propulsion);
   a.ok(before>0 && after>0,'fixture must actually operate each propulsion');
   if(propulsion===type)a.ok(after<before);
   else a.equal(after,before);
  }
  a.equal(snapshot.businesses.fastbus.fleet.seats,39);
 });
}

test('AUD-06 study capability investment posts once outside direct costs and ticket revenue',()=>{
 const config=structuredClone(defaults);
 config.gates.study_tourism=1;
 config.gates.fastbus=1;
 const run=amount=>{
  const s=structuredClone(snapshot);
  s.businesses.study_tourism.investment.annualCapabilityInvestment=amount;
  return settleFirst(L.initial(config,s));
 };
 const value=snapshot.businesses.study_tourism.investment.annualCapabilityInvestment;
 const before=run(value),after=run(value+40000);
 a.deepEqual(before.pools,after.pools);a.deepEqual(fastbus(before),fastbus(after));
 assertPool(before);assertPool(after);
 const study=after.results.filter(r=>r.businessId==='study_tourism');
 a.equal(study.length,8);a.ok(study.every(r=>r.capabilityInvestment===(value+40000)/4));
 for(const [i,row] of after.rows.entries()){
  const from=before.rows[i].statements.incomeStatement,to=row.statements.incomeStatement;
  a.equal(to.revenue,from.revenue);a.equal(to.directCost,from.directCost);
  a.equal(round(to.operatingExpenses-from.operatingExpenses),1);
 }
 a.equal(snapshot.businesses.study_tourism.investment.annualCapabilityInvestment,value);
});
