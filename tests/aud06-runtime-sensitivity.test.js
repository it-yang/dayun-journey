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
