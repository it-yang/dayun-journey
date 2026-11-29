'use strict';
const test=require('node:test'),a=require('node:assert/strict'),L=require('../src/league'),QT=require('../src/quarterly-transactions'),P=require('../src/vehicle-ledger-adapter');
const round=x=>Math.round((x+Number.EPSILON)*100)/100, sum=(xs,f)=>xs.reduce((s,x)=>s+f(x),0);
const setup=()=>{const c=structuredClone(require('../config/league.json'));c.initialVehicles.electric=4;c.gates.fastbus=1;return L.initial(c);};
const keys=['toll','labor','maintenance','insurance','station','lease','batteryLease','batteryReplacement'];
test('all propulsion and fastbus modeled vehicle costs reconcile to the actual quarter, without new postings',()=>{
 const l=setup(),out=QT.settle(QT.create(l),l,L.plans(l,1),{diesel:1.2,gasoline:1.1,electric:1.3,operatingCost:1.1});const h=out.league.history.at(-1);
 for(const r of h.rows){const e=r.energyLedger,f=e.fleetCostAudit,rs=h.results.filter(x=>x.teamId===r.teamId);a.equal(f.fleetCount,r.fleet);a.equal(f.depreciationWan,r.statements.incomeStatement.depreciation);a.equal(f.postingPolicy,'analysis-only-no-additional-journal');a.equal(e.actualCalibrationVerified,false);a.equal(round(sum(e.rows,x=>x.depreciationWan)+sum(f.idleRows,x=>x.depreciationWan)),r.depreciation);a.equal(round((e.energyCostYuan+f.vehicleNonEnergyCostYuan+f.nonVehicleDirectCostYuan)/10000+e.idleCostWan),e.directCostWan);a.equal(e.directCostWan,r.statements.incomeStatement.directCost);
 for(const x of rs){const vs=e.rows.filter(v=>v.businessId===x.businessId&&v.propulsion===x.propulsion);for(const k of keys) a.equal(round(sum(vs,v=>v[k+'Yuan'])),x.costBreakdown[k]);}
 a.ok(e.rows.some(x=>x.businessId==='fastbus'));a.deepEqual(new Set(e.rows.map(x=>x.propulsion)),new Set(['diesel','gasoline','electric'])); }
});
test('unallocated vehicles retain idle maintenance, insurance and depreciation; no fake operating mileage',()=>{
 const l=setup(),ps=L.plans(l,1);ps[0].weights=Object.fromEntries(Object.keys(ps[0].weights).map(k=>[k,0]));const h=L.runQuarter(l,ps).history.at(-1),r=h.rows[0],e=r.energyLedger,f=e.fleetCostAudit;a.equal(e.rows.length,0);a.equal(f.idleRows.length,r.fleet);a.equal(round(sum(f.idleRows,v=>v.directCostYuan)/10000),e.idleCostWan);a.equal(round(sum(f.idleRows,v=>v.depreciationWan)),r.depreciation);a.equal(e.energyCostYuan,0);a.equal(e.directCostWan,r.statements.incomeStatement.directCost);
});
test('PT20 quarterly allocation rejects duplicate vehicle IDs and nonledger depreciation',()=>{const r={vehicles:{total:2},costBreakdown:{maintenance:1.01,insurance:0.03}};const p=P.allocateModeledVehicleCosts(r,['a','b']);a.equal(round(sum(p.rows,x=>x.maintenanceYuan)),1.01);a.equal(p.vehicleCostYuan,1.04);a.throws(()=>P.allocateModeledVehicleCosts(r,['a','a']),/assignment/);a.throws(()=>P.allocateModeledVehicleCosts({...r,costBreakdown:{depreciation:1}},['a','b']),/depreciation/);});
