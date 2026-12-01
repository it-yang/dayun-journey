'use strict';
const test=require('node:test'),a=require('node:assert/strict'),C=require('../src/calibration-440'),L=require('../src/league'),Q=require('../src/quarterly-transactions');
const defaults=require('../config/league.json'),types=['diesel','gasoline','electric'];
const change=(path,value)=>({path,value,sourceType:'teaching_assumption',sourceRef:'AUD06 controlled energy consumption fixture',reason:'one-variable energy intensity comparison'});
function run(changes){
 const built=C.build({schema:1,profileId:'energy-intensity-controlled',changes:[change('league.initialVehicles.electric',12),change('league.quarterlyChargeKwhPerTeam',6500000),...changes]});
 const cfg=structuredClone(built.config);cfg.gates.fastbus=1;
 const l=L.initial(cfg,built.snapshot),before=L.hash(l),out=Q.settle(Q.create(l),l,L.plans(l,1,'equal'),{}),h=out.league.history[0];
 a.equal(L.hash(l),before);a.equal(out.transactions.cumulativeBook.through,1);
 for(const p of h.pools)a.equal(p.gross,p.external+p.served+p.unmet);
 for(const row of h.rows){a.equal(row.financialCloseAudit.status,'reconciled');a.ok(row.statements.reconciliation.ok);}
 for(const r of h.results.filter(r=>r.businessId==='fastbus')){a.equal(r.revenuePolicy,'ticket_gross');a.equal(r.gmv,r.recognizedRevenue);a.equal(r.supplierSettlement,0);}
 return h;
}
for(const type of types)test('AUD06 official quarterly energy intensity is effective for '+type+' without duplicating fastbus tickets',()=>{
 const key=type==='electric'?'energyKwhPerKm':'litresPer100Km',value=defaults.models[type][key],path='league.models.'+type+'.'+key;
 const base=run([]),alt=run([change(path,value*0.8)]);
 a.deepEqual(alt.assignments,base.assignments);
 a.deepEqual(alt.pools,base.pools);
 const energy=(row,p)=>row.energyLedger.groups.filter(g=>g.propulsion===p).reduce((n,g)=>n+g.energyCostYuan,0);
 let observed=0;
 for(const row of base.rows){const next=alt.rows.find(r=>r.teamId===row.teamId);a.equal(next.statements.incomeStatement.revenue,row.statements.incomeStatement.revenue);
  for(const p of types){const x=energy(row,p),y=energy(next,p);if(p!==type)a.equal(y,x);else if(x>0){observed++;a.ok(y<x);a.ok(Math.abs(y-.8*x)<=.5,'consumption-only reduction must change selected modeled energy cost');}}
  if(energy(row,type)>0)a.ok(next.statements.incomeStatement.directCost<row.statements.incomeStatement.directCost);
 }
 a.ok(observed>0);a.equal(defaults.models[type][key],value);
});
