'use strict';
const test=require('node:test'),a=require('node:assert/strict'),G=require('../src/governance'),L=require('../src/league'),Q=require('../src/quarterly-transactions'),C=require('../src/capital'),W=require('../src/workspace'),K=require('../src/settled-capital-v5'),F=require('../src/finance');
test('AUD-36 final workspace entity KPI follows actual posted capital increase and acquisition; stale or tampered close is not certified',()=>{
 const {state:s,credentials:c}=G.create();let l=s.league,tx=s.transactions;
 let cap=C.proposeResolution(tx.capitalState,{id:'KPI-R',companyId:'T1',type:'capital_increase',proposedBy:'T1'});cap=C.castVote(cap,{resolutionId:'KPI-R',holderId:'T1',vote:'yes'});tx.capitalState=C.closeResolution(cap,'KPI-R');
 Q.stageCapitalAction(tx,'capitalIncrease',{id:'KPI-CAP',companyId:'T1',investorId:'T2',amount:2000,preMoneyValuation:1000,resolutionId:'KPI-R'},'Y1Q1');
 ({league:l,transactions:tx}=Q.settle(tx,l,L.plans(l,1,'equal'),{}));
 const n={...s,league:l,transactions:tx},row=l.history[0].rows[1],v=W.view(n,c.teams[1].members[0].token).own.settledCapitalEfficiency,expected=F.capitalEfficiencyMetrics({openingBalanceSheet:s.league.teams[1].balance,closingBalanceSheet:l.teams[1].balance,incomeStatement:row.statements.incomeStatement,cashFlow:row.statements.cashFlow,taxRate:l.config.taxRate});
 a.equal(v.status,'verified');a.deepEqual(v.metrics,expected.metrics);a.equal(v.closing.investedCapital,expected.closing.investedCapital);a.notEqual(v.closing.investedCapital,row.managementMetrics.capitalEfficiency.closing.investedCapital);a.equal(v.segments.length,0);a.equal(W.view(n,c.host).own,undefined);
 const bad=structuredClone(row);bad.statements.incomeStatement.operatingProfit++;a.equal(K.project(bad,tx.ledger.journals,l.config.taxRate).status,'review_required');a.equal(K.project(row,[],l.config.taxRate).metrics,null);
});
