'use strict';
const test=require('node:test'),a=require('node:assert/strict'),L=require('../src/league'),Q=require('../src/quarterly-transactions'),G=require('../src/governance'),W=require('../src/workspace'),C=require('../src/calibration-440'),R=require('../tools/calibration-rc8'),M=require('../src/market-release-review-v5');
const round=n=>Math.round((n+Number.EPSILON)*100)/100;
const run=(l,event={})=>Q.settle(Q.create(l),l,L.plans(l,1,'equal'),event);
test('AUD-03/13 host release review checks eleven businesses, eight pools and six core policies without exposing private review',()=>{
 const cfg=structuredClone(require('../config/league.json'));for(const k of Object.keys(cfg.gates))cfg.gates[k]=1;
 const {state:s,credentials:c}=G.create({config:cfg});a.equal(M.review(s.league).status,'not_settled');
 const x=run(s.league),n={...s,league:x.league,transactions:x.transactions},v=W.view(n,c.host).marketReleaseReview;
 a.equal(v.status,'verified',JSON.stringify(v.issues));a.equal(v.businesses.length,11);a.equal(v.pools.length,8);a.equal(v.businesses.filter(b=>b.core).length,6);a.equal(v.businesses.find(b=>b.id==='fastbus').revenuePolicy,'ticket_gross');a.equal(W.view(n,c.teams[0].members[0].token).marketReleaseReview,undefined);
 const bad=structuredClone(x.league);bad.history[0].rows[0].byBusiness.find(b=>b.id==='fastbus').revenueWan++;a.equal(M.review(bad).status,'review_required');
 const noSales=M.review(run(s.league,{demand:0}).league);a.equal(noSales.status,'verified',JSON.stringify(noSales.issues));a.ok(noSales.businesses.every(b=>b.status==='open_no_sales'));
});
const change=(path,value)=>({path,value,sourceType:'teaching_assumption',sourceRef:'P0 controlled fixture',reason:'independent parameter path'});
const init=changes=>{const x=C.build({schema:1,profileId:'p0-controlled',changes});a.equal(x.report.productionReady,false);const l=L.initial(x.config,x.snapshot);a.equal(l.parameterHash,x.report.parameterHash);return l;};
for(const [field,value] of [['receivableRatio',.25],['payableRatio',.2],['annualInterestRate',.08],['taxRate',.15]])test('AUD-06 controlled official quarter sensitivity '+field,()=>{
 const l=init([]),m=init([change('league.'+field,value)]),b=run(l).league.history[0],t=run(m).league.history[0];a.notEqual(l.parameterHash,m.parameterHash);a.deepEqual(b.assignments,t.assignments);a.deepEqual(b.pools,t.pools);
 let affected=0;
 for(const [i,r] of t.rows.entries()){const old=b.rows[i],s=r.statements,o=old.statements,bs=s.balanceSheet,inc=s.incomeStatement; a.equal(r.financialCloseAudit.status,'reconciled');a.equal(inc.revenue,o.incomeStatement.revenue);a.equal(inc.directCost,o.incomeStatement.directCost);
 if(field==='receivableRatio'){a.equal(bs.accountsReceivable,round(inc.revenue*value));a.equal(round(s.cashFlow.operatingCashFlow-o.cashFlow.operatingCashFlow),round(o.balanceSheet.accountsReceivable-bs.accountsReceivable));if(bs.accountsReceivable!==o.balanceSheet.accountsReceivable)affected++;}
 if(field==='payableRatio'){a.equal(bs.accountsPayable,round(inc.directCost*value));a.equal(round(s.cashFlow.operatingCashFlow-o.cashFlow.operatingCashFlow),round(bs.accountsPayable-o.balanceSheet.accountsPayable));if(bs.accountsPayable!==o.balanceSheet.accountsPayable)affected++;}
 if(field==='annualInterestRate'){a.equal(inc.interestExpense,round(l.teams[i].balance.debt*value/4));if(inc.interestExpense!==o.incomeStatement.interestExpense)affected++;}
 if(field==='taxRate'){a.equal(inc.incomeTax,round(Math.max(0,inc.profitBeforeTax)*value));if(inc.incomeTax!==o.incomeStatement.incomeTax)affected++;}
 }a.ok(affected>0,'fixture must demonstrate actual change');
});
test('AUD-13/14/22 shared external capacity intervention conserves real line-cohort market and fastbus settlement',()=>{
 const cfg=R.localConfig();for(const line of cfg.lineMarketPolicy.pools.short_trip_shared)line.externalCompetition.cohortChoice=true;
 const altered=structuredClone(cfg);for(const line of altered.lineMarketPolicy.pools.short_trip_shared)for(const mode of Object.values(line.externalCompetition.modes))mode.quarterCapacity=0;
 const base=L.initial(cfg),t=L.initial(altered),x=run(base).league,y=run(t).league,h=x.history[0],k=y.history[0],p=h.pools.find(p=>p.poolId==='short_trip_shared'),q=k.pools.find(p=>p.poolId===p.poolId&&p.poolId==='short_trip_shared');
 a.equal(p.gross,q.gross);a.ok(p.external>0);a.equal(q.external,0);a.equal(q.gross,q.served+q.unmet);
 for(const n of [x,y]){const v=M.review(n);a.equal(v.status,'verified',JSON.stringify(v.issues));const p=n.history[0].pools.find(p=>p.poolId==='short_trip_shared');for(const l of p.lines){a.equal(l.gross,l.external+l.served+l.unmet);a.equal(l.cohortAvailable.reduce((n,c)=>n+c.external,0),l.external);a.equal(l.customerResults.reduce((n,c)=>n+c.served,0),l.served);}}
 a.deepEqual(h.pools.map(p=>p.gross),k.pools.map(p=>p.gross));a.notEqual(base.parameterHash,t.parameterHash);console.log('P0 controlled external capacity',JSON.stringify({gross:p.gross,baseExternal:p.external,treatmentExternal:q.external,baseServed:p.served,treatmentServed:q.served}));
});
