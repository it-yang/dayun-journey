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
 const period=l.history.at(-1).periodId;for(const r of l.history.at(-1).rows){const report=require('../src/group-equity-v5').entity(r,tx.ledger.journals.filter(j=>j.periodId===period));a.equal(report.ok,true);a.equal(report.closingEquity,r.statements.balanceSheet.totalEquity);}
});
test('AUD-11 final settled cash and tax disclosure uses posted journals, average balances and private workspace',()=>{
 const {state:s,credentials:c}=G.create();const r=Q.settle(s.transactions,s.league,L.plans(s.league,1,'equal'),{}),row=r.league.history[0].rows[0],x=F.project(row,r.transactions.ledger.journals);
 a.equal(x.status,'verified');a.equal(x.tax.status,'verified');a.equal(x.tax.paidWan,row.statements.incomeStatement.incomeTax);a.equal(x.closingCashWan,row.statements.balanceSheet.cash);
 a.equal(Math.round((x.netProfitWan+x.depreciationAndImpairmentWan+x.workingCapitalCashEffectWan+x.otherReconciliationWan)*100),Math.round(x.operatingCashFlowWan*100));a.equal(x.averageBalanceDays.dso,Math.round(((s.league.teams[0].balance.accountsReceivable+row.statements.balanceSheet.accountsReceivable)/2)/row.statements.incomeStatement.revenue*9000)/100);
 const n={...s,league:r.league,transactions:r.transactions};a.deepEqual(W.view(n,c.teams[0].members[0].token).own.settledFinance,x);a.equal(W.view(n,c.host).own,undefined);
 const bad=structuredClone(row);bad.statements.cashFlow.closingCash++;a.equal(F.project(bad,r.transactions.ledger.journals).status,'review_required');
 const missing=F.project(row,[]);if(x.tax.paidWan>0)a.equal(missing.tax.paidWan,null);
});

test('AUD-12 natural zero-demand credit exhaustion rejects a quarter atomically without fabricating loans',()=>{
 const cfg=structuredClone(require('../config/league.json'));
 Object.assign(cfg,{years:5,initialCashWan:4000,initialDebtWan:3000,creditLimitWan:3100,initialVehicles:{diesel:2,gasoline:0,electric:0},headquartersAnnualWan:1000,marketingAnnualWan:100});cfg.gates.fastbus=1;
 let l=L.initial(cfg),tx=Q.create(l),rejected=false;
 for(let i=0;i<20;i++){
  const p=L.plans(l,l.period+1,'equal'),event={demand:0},before=L.hash({l,tx,p,event}),period=l.period,journalCount=tx.ledger.journals.length;
  let out;
  try{out=Q.settle(tx,l,p,event);}catch(e){
   a.match(String(e.message),/现金缺口超过授信/);a.ok(period>0,'must exhaust credit through actual prior operations');
   a.equal(L.hash({l,tx,p,event}),before);a.equal(l.period,period);a.equal(tx.ledger.journals.length,journalCount);
   a.throws(()=>Q.settle(tx,l,p,event),/现金缺口超过授信/);a.equal(L.hash({l,tx,p,event}),before);
   rejected=true;break;
  }
  a.equal(L.hash({l,tx,p,event}),before);l=out.league;tx=out.transactions;a.equal(l.period,period+1);
  for(const team of l.teams)a.ok(team.balance.debt<=cfg.creditLimitWan);
  for(const row of l.history.at(-1).rows){a.equal(row.financialCloseAudit.status,'reconciled');a.equal(row.byBusiness.filter(b=>b.id==='fastbus').length,1);}
 }
 a.ok(rejected,'natural zero-demand operations must reach the frozen credit limit');
});

test('AUD12 cross-enterprise crisis debt rejected before staging, without touching pending state',()=>{
 const l=L.initial(),tx=Q.create(l),before=L.hash({l,tx});for(const type of ['repay','convert','haircut'])a.throws(()=>Q.stageCrisisAction(tx,'T1',type,{id:'OTHER-DEBT',debtId:'BANK-DEBT-T2',amount:10},'Y1Q4'),{code:'CRISIS_DEBT_SCOPE'});a.equal(L.hash({l,tx}),before);
});


test('AUD12 existing fastbus customer obligation settles during natural protection while new operating commitments are blocked',()=>{
 const cfg=structuredClone(require('../config/league.json'));Object.assign(cfg,{years:5,initialCashWan:4000,initialDebtWan:3000,creditLimitWan:10000,initialVehicles:{diesel:2,gasoline:0,electric:0},headquartersAnnualWan:1000,marketingAnnualWan:100});cfg.gates.fastbus=1;
 let l=L.initial(cfg),tx=Q.create(l);
 const input=id=>({id,type:'customer_service',proposerId:'T1',counterpartyId:'EXT-CRISIS-CLIENT',startPeriod:'Y1Q1',endPeriod:'Y3Q4',terms:{providerTeamId:'T1',customerId:'EXT-CRISIS-CLIENT',customerName:'教学存续客户',businessId:'fastbus',marketPoolId:'short_trip_shared',committedUnits:100,unitPrice:100,penaltyRate:.1,defaultThreshold:.5}});
 const id='PROTECTED-EXISTING';Q.addContract(tx,input(id));
 for(const [action,actor] of [['offer','T1'],['accept','EXT-CRISIS-CLIENT'],['approve','host'],['activate','host']])Q.updateContract(tx,id,action,actor);
 Q.addContract(tx,input('PREPROTECTION-DRAFT'));
 const step=()=>{const plan=L.plans(l,l.period+1,'equal'),before=L.hash({l,tx,plan}),out=Q.settle(tx,l,plan,{demand:0});a.equal(L.hash({l,tx,plan}),before);({league:l,transactions:tx}=out);a.ok(l.history.at(-1).rows.every(r=>r.financialCloseAudit.status==='reconciled'));};
 for(let p=1;p<=4;p++)step();
 a.equal(l.teams[0].crisisPhase,'protection');a.equal(tx.crisisTeams.T1.phase,'protection');a.equal(tx.contracts[id].status,'active');
 const reject=f=>{const before=L.hash(tx);a.throws(f,{code:'CRISIS_NEW_BUSINESS_BLOCKED'});a.equal(L.hash(tx),before);};
 reject(()=>Q.addContract(tx,input('NEW-BLOCKED')));reject(()=>Q.updateContract(tx,'PREPROTECTION-DRAFT','offer','T1'));
 Q.stageContractSettlement(tx,id,{deliveredUnits:0},'Y2Q1');step();
 const h=l.history.at(-1),r=tx.contracts[id].settlementHistory.at(-1);a.equal(r.periodId,'Y2Q1');a.equal(r.deliveredUnits,0);a.equal(r.revenue,0);a.equal(r.penalty,1000);a.equal(tx.contracts[id].status,'defaulted');
 const js=tx.ledger.journals.filter(j=>j.id===id+':Y2Q1:penalty');a.equal(js.length,1);a.deepEqual(js[0].entries.map(e=>[e.teamId,e.account,e.side,e.amount]),[['T1','ContractPenaltyExpense','debit',.1],['T1','CustomerCompensationPayable','credit',.1]]);
 a.equal(tx.ledger.journals.filter(j=>j.id===id+':Y2Q1:revenue').length,0);
 const row=h.rows.find(r=>r.teamId==='T1');a.equal(row.byBusiness.filter(b=>b.id==='fastbus').length,1);a.equal(row.byBusiness.find(b=>b.id==='fastbus').revenueWan,0);
 require('../src/cumulative-ledger').verify(tx.cumulativeBook.ledger,'T1',l.teams[0].balance);
});
