'use strict';
const test=require('node:test'),a=require('node:assert/strict'),L=require('../src/league'),Q=require('../src/quarterly-transactions'),C=require('../src/capital'),Book=require('../src/cumulative-ledger');
const round=x=>Math.round((x+Number.EPSILON)*100)/100;
function approve(tx,id,companyId,type='debt_restructure',holderId=companyId){let s=C.proposeResolution(tx.capitalState,{id,companyId,type,proposedBy:holderId});s=C.castVote(s,{resolutionId:id,holderId,vote:'yes'});tx.capitalState=C.closeResolution(s,id);}
function step(l,tx){return Q.settle(tx,l,L.plans(l,l.period+1,'equal'),{});}
function control(){let l=L.initial(),tx=Q.create(l);approve(tx,'C','T1','capital_increase');Q.stageCapitalAction(tx,'capitalIncrease',{id:'CONTROL',companyId:'T1',investorId:'T2',amount:2000,preMoneyValuation:1000,resolutionId:'C'},'Y1Q1');return step(l,tx);}
function loan(r,patch={}){approve(r.transactions,'D','T1','debt_restructure','T2');approve(r.transactions,'L','T2');Q.stageCapitalAction(r.transactions,'intercompanyLoan',{id:'LOAN',debtorId:'T1',creditorId:'T2',principal:100,annualRate:8,resolutionId:'D',creditorResolutionId:'L',creditorConsent:true,hostApproved:true,...patch},'Y1Q2');return step(r.league,r.transactions);}
function repay(r,amount,id,period,patch={}){approve(r.transactions,id+'R','T1','debt_restructure','T2');Q.stageCapitalAction(r.transactions,'debtRestructure',{id,debtId:'LOAN',cashRepayment:amount,resolutionId:id+'R',creditorConsent:true,hostApproved:true,...patch},period);return step(r.league,r.transactions);}
function check(r,principal,interest){const tx=r.transactions,g=tx.groupFinanceV5.latest[0],t=r.league.teams[0],row=r.league.history.at(-1).rows[0];a.equal(g.status,'teaching_three_statements',JSON.stringify(g));a.equal(g.internalEliminations.loans.principal,principal);a.equal(g.internalEliminations.loans.interest,interest);a.equal(t.internalLoanPrincipalWan,principal);a.equal(tx.capitalState.debts['BANK-DEBT-T1'].principal,round(t.balance.debt-principal));a.equal(tx.capitalState.companies.T2.loansReceivable,principal);a.equal(g.equityMovement.status,'reconciled',JSON.stringify(g.equityMovement));const rows=r.league.history.at(-1).rows.filter(x=>['T1','T2'].includes(x.teamId));const sum=(type,k)=>round(rows.reduce((n,x)=>n+x.statements[type][k],0));a.equal(g.incomeStatement.interestExpense,round(sum('incomeStatement','interestExpense')-interest));a.equal(g.incomeStatement.nonOperatingIncome,round(sum('incomeStatement','nonOperatingIncome')-interest));a.equal(g.incomeStatement.netProfit,sum('incomeStatement','netProfit'));a.equal(g.balanceSheet.debt,round(sum('balanceSheet','debt')-principal));a.equal(g.balanceSheet.otherAssets,round(sum('balanceSheet','otherAssets')-principal));a.equal(g.cashFlow.financingCashFlow,sum('cashFlow','financingCashFlow'));for(const t of r.league.teams){a.equal(r.league.history.at(-1).rows.find(x=>x.teamId===t.id).financialCloseAudit.status,'reconciled');Book.verify(tx.cumulativeBook.ledger,t.id,t.balance);}a.ok(C.auditState(tx.capitalState).ok);return {p:r.league.period,principal,interest,groupDebt:g.balanceSheet.debt,borrowerInterest:row.statements.incomeStatement.interestExpense};}
test('intercompany loan issue interest partial and full repayment, eight-year closed books',()=>{let r=loan(control()),samples=[check(r,100,0)];r=repay(r,40,'PART','Y1Q3');samples.push(check(r,60,2));r=repay(r,60,'FULL','Y1Q4');samples.push(check(r,0,1.2));const active=new Set();let fastbus=0;for(let q=5;q<=32;q++){r=step(r.league,r.transactions);check(r,0,0);for(const row of r.league.history.at(-1).rows)for(const b of row.byBusiness||[]){if(b.revenueWan>0)active.add(b.id);if(b.id==='fastbus')fastbus=round(fastbus+b.revenueWan);}}a.equal(active.size,11);a.ok(fastbus>0);console.log('loan-season',JSON.stringify({samples,periods:r.league.period,businesses:[...active],fastbusRevenueWan:fastbus}));});
test('reject missing lender approval and self lending',()=>{for(const patch of [{creditorResolutionId:'D'},{creditorConsent:false},{creditorId:'T1'},{principal:1e8}])a.throws(()=>loan(control(),patch));});
test('reject loan haircut and missing historical interest basis',()=>{let r=loan(control());a.throws(()=>repay(structuredClone(r),0,'CUT','Y1Q3',{haircut:10}),/仅支持现金偿还/);r=step(r.league,r.transactions);check(r,100,2);r.transactions.capitalState.debts.LOAN.interestHistory=[];r=step(r.league,r.transactions);a.equal(r.transactions.groupFinanceV5.latest[0].status,'review_required');a.ok(r.transactions.groupFinanceV5.latest[0].reasons.includes('INTERNAL_LOAN_BASIS_UNVERIFIED'));});
test('host-only staging and group finance confidentiality; exit with outstanding intercompany loan blocked',()=>{const G=require('../src/governance'),W=require('../src/workspace');const {state,credentials}=G.create();const action={action:'capitalStage',type:'intercompanyLoan',input:{id:'HOST-STAGE',debtorId:'T1',creditorId:'T2',principal:100,annualRate:8}};a.throws(()=>G.transition(state,credentials.teams[0].members[0].token,action),/主持人/);const staged=G.transition(state,credentials.host,action);a.equal(staged.transactions.pending.capitalActions[0].type,'intercompanyLoan');let r=loan(control());const view={...state,league:r.league,transactions:r.transactions};a.equal(W.view(view,credentials.host).groupFinance[0].internalEliminations.loans.principal,100);for(const t of credentials.teams)a.equal(W.view(view,t.members[0].token).groupFinance,undefined);approve(r.transactions,'EXIT','T1','liquidation','T2');Q.stageCapitalAction(r.transactions,'liquidateCompany',{id:'EXIT-T1',companyId:'T1',resolutionId:'EXIT',hostApproved:true},'Y1Q3');const hash=L.hash(r.league);a.throws(()=>step(r.league,r.transactions),/清算前必须清偿/);a.equal(L.hash(r.league),hash);});
// Full main-engine cash stress, not an artificial balance mutation.
test('cash shortfall accrues interest without stopping close; subsequent cash pays arrears first',()=>{
 let r=loan(control(),{annualRate:100}),p=L.plans(r.league,3,'equal');p[0].buy={diesel:20,gasoline:20,electric:20};
 r=Q.settle(r.transactions,r.league,p,{demand:0,operatingCost:3});let d=r.transactions.capitalState.debts.LOAN,g=r.transactions.groupFinanceV5.latest[0];
 a.equal(r.league.period,3);a.equal(r.league.teams[0].balance.cash,0);a.equal(d.interestArrearsWan,25);a.equal(d.interestHistory.at(-1).paid,0);a.equal(g.internalEliminations.loans.arrears,25);a.equal(g.equityMovement.status,'reconciled');
 const rows=r.league.history.at(-1).rows.filter(x=>['T1','T2'].includes(x.teamId));a.equal(g.balanceSheet.otherLiabilities,round(rows.reduce((n,x)=>n+x.statements.balanceSheet.otherLiabilities,0)-25));
 for(const [companyId,holderId] of [['T1','T2'],['T2','T2']]){
  const candidate=structuredClone(r);
  const resolutionId='ARREARS-EXIT-'+companyId;
  approve(candidate.transactions,resolutionId,companyId,'liquidation',holderId);
  Q.stageCapitalAction(candidate.transactions,'liquidateCompany',{
   id:'EXIT-'+companyId,companyId,resolutionId,hostApproved:true
  },'Y1Q4');
  const before=L.hash({league:candidate.league,transactions:candidate.transactions});
  a.throws(()=>step(candidate.league,candidate.transactions),{code:'INTERNAL_LOAN_LIQUIDATION_UNSUPPORTED'});
  a.equal(L.hash({league:candidate.league,transactions:candidate.transactions}),before);
 }
 console.log('arrears-stress',JSON.stringify(d.interestHistory.at(-1)));
 r=Q.settle(r.transactions,r.league,L.plans(r.league,4,"equal"),{demand:5,operatingCost:0.1});d=r.transactions.capitalState.debts.LOAN;g=r.transactions.groupFinanceV5.latest[0];console.log('arrears-recovery',JSON.stringify({cash:r.league.teams[0].balance.cash,...d.interestHistory.at(-1)}));
 a.equal(d.interestArrearsWan,0);a.equal(d.interestHistory.at(-1).paid,50);a.equal(g.internalEliminations.loans.arrears,0);a.equal(g.equityMovement.status,'reconciled');for(const t of r.league.teams)Book.verify(r.transactions.cumulativeBook.ledger,t.id,t.balance);
});
test('legacy fully cash-paid interest history remains readable; corrupted arrears history stops certification',()=>{let r=loan(control());r=step(r.league,r.transactions);const d=r.transactions.capitalState.debts.LOAN;delete d.interestArrearsWan;for(const h of d.interestHistory){delete h.openingArrears;delete h.paid;delete h.closingArrears;}r=step(r.league,r.transactions);check(r,100,2);r.transactions.capitalState.debts.LOAN.interestHistory[0].paid=0;r=step(r.league,r.transactions);a.equal(r.transactions.groupFinanceV5.latest[0].status,'review_required');});

test('approved intercompany principal haircut preserves group equity and future interest basis',()=>{
 let r=loan(control());approve(r.transactions,'CUT-LENDER','T2');r=repay(r,10,'CUT-APPROVED','Y1Q3',{haircut:30,creditorResolutionId:'CUT-LENDER'});
 check(r,60,2);let g=r.transactions.groupFinanceV5.latest[0];a.equal(g.internalEliminations.loans.haircut,30);a.equal(g.equityMovement.total.directEquityMovements,0);a.equal(g.equityMovement.status,'reconciled');
 r=step(r.league,r.transactions);check(r,60,1.2);a.equal(r.transactions.groupFinanceV5.latest[0].internalEliminations.loans.haircut,0);
 for(let q=5;q<=32;q++)r=step(r.league,r.transactions);check(r,60,1.2);a.equal(r.league.period,32);
});
test('intercompany haircut rejects mismatched lender resolution and corrupted historical haircut',()=>{
 let r=loan(control());a.throws(()=>repay(structuredClone(r),0,'BAD','Y1Q3',{haircut:10,creditorResolutionId:'D'}),/股东决议/);
 approve(r.transactions,'CUT-LENDER','T2');r=repay(r,0,'CUT-APPROVED','Y1Q3',{haircut:10,creditorResolutionId:'CUT-LENDER'});check(r,90,2);
 r.transactions.capitalState.debts.LOAN.history[0].haircut=11;r=step(r.league,r.transactions);a.equal(r.transactions.groupFinanceV5.latest[0].status,'review_required');
});

test('AUD10/12 reject unsupported internal restructuring before queue mutation and recheck persisted requests',()=>{
 const r=loan(control()),tx=r.transactions,before=L.hash({l:r.league,tx});
 for(const patch of [{debtToEquity:10},{newRate:0},{newMaturityPeriod:'Y2Q1'}]){
  a.throws(()=>Q.stageCapitalAction(tx,'debtRestructure',{id:'INVALID',debtId:'LOAN',cashRepayment:10,...patch},'Y1Q3'),{code:'INTERNAL_LOAN_RESTRUCTURE_UNSUPPORTED'});
  a.equal(L.hash({l:r.league,tx}),before);
 }
 const old=structuredClone(tx);Q.stageCapitalAction(old,'debtRestructure',{id:'OLD',debtId:'LOAN',cashRepayment:10},'Y1Q3');old.pending.capitalActions[0].input.debtToEquity=10;
 const h=L.hash({l:r.league,old});a.throws(()=>step(r.league,old),{code:'INTERNAL_LOAN_RESTRUCTURE_UNSUPPORTED'});a.equal(L.hash({l:r.league,old}),h);
 const paid=repay(r,10,'VALID','Y1Q3');check(paid,90,2);
});
