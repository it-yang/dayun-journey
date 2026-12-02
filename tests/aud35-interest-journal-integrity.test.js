'use strict';
const test=require('node:test'),a=require('node:assert/strict'),L=require('../src/league'),Q=require('../src/quarterly-transactions'),C=require('../src/capital'),GL=require('../src/group-loan-v5');
function approve(tx,id,companyId,type,holderId=companyId){let s=C.proposeResolution(tx.capitalState,{id,companyId,type,proposedBy:holderId});s=C.castVote(s,{resolutionId:id,holderId,vote:'yes'});tx.capitalState=C.closeResolution(s,id);}
test('AUD-35 actual three-quarter group loan source journal corruption cannot certify consolidation',()=>{
 let l=L.initial(),tx=Q.create(l);
 const step=()=>{({league:l,transactions:tx}=Q.settle(tx,l,L.plans(l,l.period+1,'equal'),{}));};
 approve(tx,'CTRL-R','T1','capital_increase');Q.stageCapitalAction(tx,'capitalIncrease',{id:'CTRL',companyId:'T1',investorId:'T2',amount:2000,preMoneyValuation:1000,resolutionId:'CTRL-R'},'Y1Q1');step();
 approve(tx,'BORROW','T1','debt_restructure','T2');approve(tx,'LEND','T2','debt_restructure');Q.stageCapitalAction(tx,'intercompanyLoan',{id:'SRC-LOAN',debtorId:'T1',creditorId:'T2',principal:100,annualRate:8,resolutionId:'BORROW',creditorResolutionId:'LEND',creditorConsent:true,hostApproved:true},'Y1Q2');step();step();
 const members=new Set(['T1','T2']),basis=[tx.groupFinanceV5.basis.T1],rows=l.history.at(-1).rows.filter(r=>members.has(r.teamId)),run=t=>GL.derive(t,members,basis,'Y1Q3',rows),before=L.hash({l,tx});
 a.equal(tx.groupFinanceV5.latest[0].status,'teaching_three_statements');a.deepEqual(run(tx).reasons,[]);a.equal(run(tx).interest,2);
 const bad=structuredClone(tx),j=bad.ledger.journals.find(j=>j.id==='IL:SRC-LOAN:Y1Q3:accrue:creditor');a.ok(j);j.entries[0].teamId='T3';
 const r=run(bad);a.ok(r.reasons.includes('INTERNAL_LOAN_BASIS_UNVERIFIED'));a.equal(r.interest,0);a.equal(r.principal,0);a.equal(L.hash({l,tx}),before);
});

test('AUD-35 actual three-quarter group loan principal or interest source journal corruption cannot certify consolidation',()=>{
 let l=L.initial(),tx=Q.create(l);
 const step=()=>{({league:l,transactions:tx}=Q.settle(tx,l,L.plans(l,l.period+1,'equal'),{}));};
 approve(tx,'CTRL-R','T1','capital_increase');Q.stageCapitalAction(tx,'capitalIncrease',{id:'CTRL',companyId:'T1',investorId:'T2',amount:2000,preMoneyValuation:1000,resolutionId:'CTRL-R'},'Y1Q1');step();
 approve(tx,'BORROW','T1','debt_restructure','T2');approve(tx,'LEND','T2','debt_restructure');Q.stageCapitalAction(tx,'intercompanyLoan',{id:'SRC-LOAN',debtorId:'T1',creditorId:'T2',principal:100,annualRate:8,resolutionId:'BORROW',creditorResolutionId:'LEND',creditorConsent:true,hostApproved:true},'Y1Q2');step();
 approve(tx,'REPAY','T1','debt_restructure','T2');
 approve(tx,'REDUCE','T2','debt_restructure');
 Q.stageCapitalAction(tx,'debtRestructure',{id:'SRC-REDUCTION',debtId:'SRC-LOAN',cashRepayment:20,haircut:10,resolutionId:'REPAY',creditorResolutionId:'REDUCE',creditorConsent:true,hostApproved:true},'Y1Q3');step();
 const members=new Set(['T1','T2']),basis=[tx.groupFinanceV5.basis.T1],rows=l.history.at(-1).rows.filter(r=>members.has(r.teamId)),run=t=>GL.derive(t,members,basis,'Y1Q3',rows),before=L.hash({l,tx});
 a.equal(tx.groupFinanceV5.latest[0].status,'teaching_three_statements');a.deepEqual(run(tx).reasons,[]);a.equal(run(tx).interest,2);
 a.equal(run(tx).principal,70);a.equal(run(tx).haircut,10);
 for(const id of ['IL:SRC-LOAN:Y1Q3:accrue:creditor','CAP:SRC-LOAN:debtor','CAP:SRC-REDUCTION:creditor']){
  const bad=structuredClone(tx),j=bad.ledger.journals.find(j=>j.id===id);a.ok(j);j.entries[0].teamId='T3';
  const r=run(bad);a.ok(r.reasons.includes('INTERNAL_LOAN_BASIS_UNVERIFIED'));a.equal(r.interest,0);a.equal(r.principal,0);a.equal(r.haircut,0);
 }
 a.equal(L.hash({l,tx}),before);
});
