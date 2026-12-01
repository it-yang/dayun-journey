'use strict';
const test=require('node:test'),a=require('node:assert/strict'),L=require('../src/league'),Q=require('../src/quarterly-transactions'),C=require('../src/cumulative-ledger'),B=require('../src/battery-asset-v5');
const round=x=>Math.round(x*100)/100;
function cfg(){const c=structuredClone(require('../config/league.json'));c.initialVehicles.electric=6;c.dispatchPolicy={...require('../config/dispatch-policy.example.json'),driversPerTeam:66,chargeConnectors:12};c.lifecyclePolicy={...require('../config/lifecycle-policy.example.json'),batteryExchangeServiceWan:0,insurance:require('../config/insurance-policy.example.json')};c.batteryAssetPolicy=require('../config/battery-asset-policy.example.json');c.vehicleFinancePolicy=require('../config/vehicle-lease-policy.example.json');return c;}
function verify(r){for(const t of r.league.teams){const h=r.league.history.at(-1).rows.find(x=>x.teamId===t.id);a.equal(h.financialCloseAudit.status,'reconciled');C.verify(r.transactions.cumulativeBook.ledger,t.id,t.balance);a.equal(round(t.vehicles.reduce((s,v)=>s+v.gross,0)),t.balance.fixedAssetsGross);a.equal(round(t.vehicles.reduce((s,v)=>s+v.dep,0)),t.balance.accumulatedDepreciation);for(const v of t.vehicles)if(v.batteryAsset){a.ok(v.batteryAsset.dep<=v.dep&&v.batteryAsset.gross<=v.gross);}}}
test('battery asset component replaces at health threshold, disposal and salvage post once',()=>{const c=cfg();let l=L.initial(c);const v=l.teams[0].vehicles.find(v=>v.type==='electric');a.equal(v.batteryAsset.gross,25.5);v.lifecycle={odometerKm:0,lastServiceKm:0,batteryHealth:60,serviceCount:0,batteryExchangeCount:0};const r=Q.settle(Q.create(l),l,L.plans(l,1,'equal'),{});verify(r);const h=r.league.history[0].rows[0],b=h.batteryAsset; a.equal(b.replacements,1);a.equal(b.capex,20);a.equal(b.grossDisposed,25.5);a.equal(b.proceeds,2.55);a.equal(b.loss,22.95);a.equal(h.statements.cashFlow.investingCashFlow,-17.45);a.equal(h.lifecycleSummary.jobs.find(j=>j.kind==='battery-exchange-service').expenseWan,0);a.equal(r.league.teams[0].vehicles.find(x=>x.id===v.id).batteryAsset.generation,2);});
test('battery policy rejects service double charging and component transfers rebase',()=>{const c=cfg();a.throws(()=>L.initial({...c,lifecyclePolicy:{...c.lifecyclePolicy,batteryExchangeServiceWan:5}}),/zero exchange/);const old={gross:85,dep:25,batteryAsset:{gross:25,dep:10}},v=B.rebase({...structuredClone(old),gross:40,dep:0},old);a.equal(v.batteryAsset.gross,10);a.equal(v.batteryAsset.dep,0);});
test('32 quarters with owned battery components and title-transfer leasing, all core businesses reconcile',()=>{let l=L.initial(cfg()),tx=Q.create(l),seen=new Set(),n=0,proceeds=0,capex=0,fb=0;for(let i=1;i<=32;i++){const p=L.plans(l,i,'equal');if([1,9,25].includes(i))for(const x of p){x.buy={diesel:1,gasoline:1,electric:1};x.financeBuy={diesel:1,gasoline:0,electric:1};}const r=Q.settle(tx,l,p,{});verify(r);l=r.league;tx=r.transactions;for(const h of l.history.at(-1).rows){n+=h.batteryAsset.replacements;proceeds=round(proceeds+h.batteryAsset.proceeds);capex=round(capex+h.batteryAsset.capex);}for(const x of l.history.at(-1).results){if(x.servedUnits>0)seen.add(x.businessId);if(x.businessId==='fastbus'){a.equal(x.recognizedRevenue,x.gmv);a.equal(x.supplierSettlement,0);fb+=x.servedUnits;}}}a.ok(n>0);a.ok(['custom_mobility_brokerage','enterprise_commute','tourism_charter','study_tourism','airport_shuttle','fastbus'].every(id=>seen.has(id)));console.log('battery 32Q evidence',JSON.stringify({quarters:l.period,replacements:n,capex,proceeds,fastbus:fb,businesses:[...seen]}));});
test('fully depreciated battery salvage gain is investing cash and audited',()=>{const c=cfg(),l=L.initial(c),v=l.teams[0].vehicles.find(v=>v.type==='electric');v.batteryAsset.dep=v.batteryAsset.gross;v.dep=v.batteryAsset.dep;const t=l.teams[0];t.balance=require('../src/finance').normalizeBS({...t.balance,accumulatedDepreciation:v.dep,retainedEarnings:-v.dep});v.lifecycle={odometerKm:0,lastServiceKm:0,batteryHealth:60,serviceCount:0,batteryExchangeCount:0};const r=Q.settle(Q.create(l),l,L.plans(l,1,'equal'),{});verify(r);const h=r.league.history[0].rows[0];a.equal(h.batteryAsset.gain,2.55);a.equal(h.statements.cashFlow.investingCashFlow,-17.45);});


test('AUD34 duplicate or invalid battery replacement source is rejected before any component mutation',()=>{
 const p=cfg().batteryAssetPolicy,make=id=>B.initial({id,type:'electric',gross:85,dep:0},p),jobs=[{kind:'battery-exchange-service',vehicleId:'A'},{kind:'battery-exchange-service',vehicleId:'B'}];
 for(const change of [vs=>{vs[1].batteryAsset.dep=1;},vs=>{vs[1].batteryAsset.gross=100;},vs=>{vs[1].batteryAsset.generation=0;}]){
  const vs=[make('A'),make('B')];change(vs);const before=JSON.stringify(vs);a.throws(()=>B.prepare(vs,p,jobs),/invalid battery replacement source/);a.equal(JSON.stringify(vs),before);
 }
 const vs=[make('A'),make('B')],before=JSON.stringify(vs);a.throws(()=>B.prepare(vs,p,[jobs[0],jobs[0]]),/invalid battery replacement source/);a.equal(JSON.stringify(vs),before);
 const result=B.prepare(vs,p,jobs);a.equal(result.replacements,2);a.equal(result.capex,40);a.equal(result.proceeds,5.1);a.equal(vs[0].batteryAsset.generation,2);a.equal(vs[1].batteryAsset.generation,2);
});


test('AUD34 independent quarterly battery rental clears owned component once, renews without new capex or salvage',()=>{
 const p={initialShare:.3,replacementWan:20,lifeQuarters:16,residualRate:.1,recoveryRate:.1,replacementRentalQuarterWan:2};
 B.validate(p,{batteryExchangeServiceWan:0});a.throws(()=>B.validate({...p,replacementRentalQuarterWan:0},{batteryExchangeServiceWan:0}),/invalid battery rental rate/);
 const v=B.initial({id:'EV',type:'electric',gross:85,dep:0},p),job={kind:'battery-exchange-service',vehicleId:'EV'};
 const first=B.prepare([v],p,[job],1);
 a.equal(first.capex,0);a.equal(first.proceeds,2.55);a.equal(first.loss,22.95);a.equal(first.grossDisposed,25.5);a.equal(v.gross,59.5);a.equal(v.batteryAsset.gross,0);a.equal(v.batteryAsset.dep,0);a.equal(v.batteryAsset.generation,2);a.equal(first.rentalExpenseWan,2);a.equal(first.rentalRows[0].ownership,'external-supplier');
 const dep=B.depreciation(v,{residualRate:.1,lifeYears:10});a.equal(dep,1.34);v.dep=dep;
 const second=B.prepare([v],p,[],2);a.equal(second.rentalExpenseWan,2);a.equal(second.capex,0);a.equal(second.proceeds,0);a.equal(second.replacements,0);
 const third=B.prepare([v],p,[job],3);a.equal(third.grossDisposed,0);a.equal(third.loss,0);a.equal(third.proceeds,0);a.equal(third.capex,0);a.equal(third.rentalExpenseWan,2);a.equal(v.batteryAsset.generation,3);
 const moved=B.rebase({...JSON.parse(JSON.stringify(v)),gross:30,dep:0},v);a.equal(moved.batteryAsset.gross,0);a.equal(B.prepare([moved],p,[],4).rentalExpenseWan,2);a.equal(B.disclosure([moved]).netWan,0);
});
test('AUD34 real quarterly battery rental posts operating expense once, salvage separately and no owned replacement asset',()=>{
 const c=cfg();delete c.vehicleFinancePolicy;c.initialVehicles.electric=1;c.lifecyclePolicy.batteryDegradationPer10000Km=0;c.batteryAssetPolicy={...c.batteryAssetPolicy,replacementRentalQuarterWan:2};
 let l=L.initial(c);const v=l.teams[0].vehicles.find(v=>v.type==='electric');v.lifecycle={odometerKm:0,lastServiceKm:0,batteryHealth:60,serviceCount:0,batteryExchangeCount:0};
 const ownedConfig={...c,batteryAssetPolicy:{...c.batteryAssetPolicy}};delete ownedConfig.batteryAssetPolicy.replacementRentalQuarterWan;
 const owned=L.initial(ownedConfig);owned.teams[0].vehicles.find(x=>x.id===v.id).lifecycle=structuredClone(v.lifecycle);
 const control=Q.settle(Q.create(owned),owned,L.plans(owned,1,'equal'),{}),r=Q.settle(Q.create(l),l,L.plans(l,1,'equal'),{});verify(control);verify(r);
 const h=r.league.history[0].rows[0],ch=control.league.history[0].rows[0],b=h.batteryAsset;
 a.equal(b.capex,0);a.equal(b.proceeds,2.55);a.equal(b.rentalExpenseWan,2);a.equal(b.rentalRows.length,1);a.equal(h.statements.cashFlow.investingCashFlow,2.55);
 a.equal(round(h.statements.incomeStatement.operatingExpenses-ch.statements.incomeStatement.operatingExpenses),2);a.equal(round(ch.statements.balanceSheet.fixedAssetsGross-h.statements.balanceSheet.fixedAssetsGross),20);
 const next=Q.settle(r.transactions,r.league,L.plans(r.league,2,'equal'),{});verify(next);const h2=next.league.history[1].rows[0],b2=h2.batteryAsset;
 a.equal(b2.rentalExpenseWan,2);a.equal(b2.capex,0);a.equal(b2.proceeds,0);a.equal(b2.rentalRows[0].vehicleId,v.id);
 for(const [settled,row,periodId] of [[r,h,'Y1Q1'],[next,h2,'Y1Q2']]){
  const j=settled.transactions.ledger.journals.filter(j=>j.id===`OP:${periodId}:${row.teamId}:battery-rental`);
  a.equal(j.length,1);a.deepEqual(j[0].entries,[{teamId:row.teamId,account:'OperatingExpense',side:'debit',amount:2},{teamId:row.teamId,account:'Cash',side:'credit',amount:2}]);
  const expense=settled.transactions.ledger.journals.filter(j=>j.periodId===periodId&&j.id.startsWith(`OP:${periodId}:${row.teamId}:`)).flatMap(j=>j.entries).filter(e=>e.account==='OperatingExpense'&&e.side==='debit').reduce((n,e)=>n+e.amount,0);
  a.equal(round(expense),row.statements.incomeStatement.operatingExpenses);a.equal(row.operatingJournalSummary.batteryRentalExpenseWan,2);
 }
 a.equal(control.transactions.ledger.journals.some(j=>j.id.endsWith(':battery-rental')),false);
 const op=require('../src/operating-journals');
 for(const change of [x=>x.batteryAsset.rentalRows.push(structuredClone(x.batteryAsset.rentalRows[0])),x=>x.batteryAsset.rentalRows[0].period=2,x=>x.batteryAsset.rentalExpenseWan=3]){
  const bad=structuredClone(h);change(bad);a.throws(()=>op.buildOperatingJournals(l.teams[0].balance,bad,'Y1Q1'),/battery rental/);
 }
 for(const x of [r,next]){const p=x.league.history.at(-1);a.ok(p.pools.every(m=>m.gross===m.served+m.external+m.unmet));for(const z of p.results.filter(z=>z.businessId==='fastbus')){a.equal(z.recognizedRevenue,z.gmv);a.equal(z.supplierSettlement,0);}}
});
