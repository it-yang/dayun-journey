'use strict';
const test=require('node:test'),a=require('node:assert/strict'),L=require('../src/league'),Q=require('../src/quarterly-transactions'),C=require('../src/capital'),G=require('../src/governance'),W=require('../src/workspace'),F=require('../src/settled-finance-v5');
test('AUD-12 natural operating losses trigger protection and approved rescue restores normal next-year operation without balance injection',()=>{
 const c=structuredClone(require('../config/league.json'));Object.assign(c,{years:5,initialCashWan:4000,initialDebtWan:3000,creditLimitWan:10000,initialVehicles:{diesel:2,gasoline:0,electric:0},headquartersAnnualWan:1000,marketingAnnualWan:100});c.gates.fastbus=1;
 let l=L.initial(c),tx=Q.create(l);
 const step=(event={},alter)=>{const p=L.plans(l,l.period+1,'equal');if(alter)alter(p);({league:l,transactions:tx}=Q.settle(tx,l,p,event));for(const r of l.history.at(-1).rows){a.equal(r.financialCloseAudit.status,'reconciled');a.equal(r.byBusiness.filter(b=>b.id==='fastbus').length,1);}};
 a.equal(l.teams[0].crisisPhase,'normal');a.ok(l.teams[0].balance.totalEquity>0);
 for(let p=1;p<=4;p++)step({demand:0});a.equal(l.teams[0].crisisPhase,'protection');a.ok(l.teams[0].balance.totalEquity<0);a.equal(tx.crisisTeams.T1.protectedYears,1);
 const h=L.hash({l,tx});a.throws(()=>step({demand:0},p=>{p[0].buy.diesel=1;}),/危机保护/);a.equal(L.hash({l,tx}),h);
 for(let p=5;p<=7;p++)step({demand:0});
 let cap=C.proposeResolution(tx.capitalState,{id:'NATURAL-R',companyId:'T1',type:'capital_increase',proposedBy:'T1'});cap=C.castVote(cap,{resolutionId:'NATURAL-R',holderId:'T1',vote:'yes'});tx.capitalState=C.closeResolution(cap,'NATURAL-R');
 Q.stageCrisisAction(tx,'T1','rescue',{id:'NATURAL-RESCUE',amount:2000,preMoneyValuation:100,resolutionId:'NATURAL-R'},'Y2Q4');step({demand:0});
 a.equal(l.teams[0].crisisPhase,'normal');a.ok(l.teams[0].balance.totalEquity>0);a.equal(l.teams[1].crisisPhase,'review');a.equal(tx.crisisTeams.T1.rescueCount,1);a.equal(tx.crisisTeams.T1.scorePenalty,10);a.ok(tx.ledger.journals.some(j=>j.id.startsWith('CAP:NATURAL-RESCUE')));
 step({demand:1});a.ok(l.history.at(-1).rows[0].byBusiness.find(b=>b.id==='fastbus').active);a.equal(l.period,9);
});
test('AUD-11 final settled cash and tax disclosure uses posted journals, average balances and private workspace',()=>{
 const {state:s,credentials:c}=G.create();const r=Q.settle(s.transactions,s.league,L.plans(s.league,1,'equal'),{}),row=r.league.history[0].rows[0],x=F.project(row,r.transactions.ledger.journals);
 a.equal(x.status,'verified');a.equal(x.tax.status,'verified');a.equal(x.tax.paidWan,row.statements.incomeStatement.incomeTax);a.equal(x.closingCashWan,row.statements.balanceSheet.cash);
 a.equal(Math.round((x.netProfitWan+x.depreciationAndImpairmentWan+x.workingCapitalCashEffectWan+x.otherReconciliationWan)*100),Math.round(x.operatingCashFlowWan*100));a.equal(x.averageBalanceDays.dso,Math.round(((s.league.teams[0].balance.accountsReceivable+row.statements.balanceSheet.accountsReceivable)/2)/row.statements.incomeStatement.revenue*9000)/100);
 const n={...s,league:r.league,transactions:r.transactions};a.deepEqual(W.view(n,c.teams[0].members[0].token).own.settledFinance,x);a.equal(W.view(n,c.host).own,undefined);
 const bad=structuredClone(row);bad.statements.cashFlow.closingCash++;a.equal(F.project(bad,r.transactions.ledger.journals).status,'review_required');
 const missing=F.project(row,[]);if(x.tax.paidWan>0)a.equal(missing.tax.paidWan,null);
});
