'use strict';
const test=require('node:test'),a=require('node:assert/strict'),L=require('../src/league'),Q=require('../src/quarterly-transactions'),C=require('../src/capital'),Book=require('../src/cumulative-ledger');
const cents=n=>Math.round(n*100);
test('AUD-10 bank debt conversion preserves lender investment and borrower equity across quarters',()=>{
 const cfg=structuredClone(require('../config/league.json'));cfg.gates.fastbus=1;
 let l=L.initial(cfg),tx=Q.create(l);
 const approve=(id,type)=>{let x=C.proposeResolution(tx.capitalState,{id,companyId:'T1',type,proposedBy:'T1'});x=C.castVote(x,{resolutionId:id,holderId:'T1',vote:'yes'});tx.capitalState=C.closeResolution(x,id);};
 const step=()=>{({league:l,transactions:tx}=Q.settle(tx,l,L.plans(l,l.period+1,'equal'),{}));for(const t of l.teams){Book.verify(tx.cumulativeBook.ledger,t.id,t.balance);a.equal(l.history.at(-1).rows.find(r=>r.teamId===t.id).financialCloseAudit.status,'reconciled');}a.ok(C.auditState(tx.capitalState).ok);};
 approve('CONVERT-R','debt_restructure');
 Q.stageCapitalAction(tx,'debtRestructure',{id:'BANK-CONVERT',debtId:'BANK-DEBT-T1',debtToEquity:100,preMoneyValuation:1000,resolutionId:'CONVERT-R',creditorConsent:true,hostApproved:true},'Y1Q1');
 step();
 const holders=JSON.stringify(tx.capTables.T1.holders),share=l.teams[0].balance.shareCapital;
 const verify=()=>{const bank=tx.capitalState.companies.BANK,t=tx.capitalState.capTables.T1;a.equal(bank.investmentsIn.T1,100);a.equal(bank.investments,100);a.equal(cents(bank.totalAssets),cents(bank.cash+bank.loansReceivable+bank.investments+bank.receivables));a.equal(JSON.stringify(tx.capTables.T1.holders),holders);a.deepEqual(t.holders.map(h=>({teamId:h.holderId,sharesPct:h.sharesPct})),tx.capTables.T1.holders);a.equal(t.revision,tx.capTables.T1.revision);a.equal(l.teams[0].balance.shareCapital,share);a.equal(l.history.at(-1).rows[0].byBusiness.filter(b=>b.id==='fastbus').length,1);};
 a.ok(tx.capTables.T1.holders.some(h=>h.teamId==='BANK'&&h.sharesPct>0));verify();step();verify();step();verify();
 a.equal(tx.ledger.journals.filter(j=>j.id==='CAP:BANK-CONVERT:debtor').length,1);
 a.equal(l.period,3);
});

test('AUD-10 repeated bank conversion uses current shareholder revision and preserves both posted books',()=>{
 const cfg=structuredClone(require('../config/league.json'));cfg.gates.fastbus=1;
 let l=L.initial(cfg),tx=Q.create(l);
 const approve=id=>{let x=C.proposeResolution(tx.capitalState,{id,companyId:'T1',type:'debt_restructure',proposedBy:'T1'});for(const h of x.capTables.T1.holders)x=C.castVote(x,{resolutionId:id,holderId:h.holderId,vote:'yes'});tx.capitalState=C.closeResolution(x,id);};
 const payload=(id,resolutionId,amount)=>({id,debtId:'BANK-DEBT-T1',debtToEquity:amount,preMoneyValuation:1000,resolutionId,creditorConsent:true,hostApproved:true});
 const step=()=>{({league:l,transactions:tx}=Q.settle(tx,l,L.plans(l,l.period+1,'equal'),{}));for(const team of l.teams){Book.verify(tx.cumulativeBook.ledger,team.id,team.balance);const r=l.history.at(-1).rows.find(x=>x.teamId===team.id);a.equal(r.financialCloseAudit.status,'reconciled');a.equal(r.byBusiness.filter(b=>b.id==='fastbus').length,1);}a.ok(C.auditState(tx.capitalState).ok);};
 approve('R1');Q.stageCapitalAction(tx,'debtRestructure',payload('CONVERT-1','R1',100),'Y1Q1');step();
 const share=l.teams[0].balance.shareCapital,rev=tx.capTables.T1.revision;
 const rejected=structuredClone(tx);Q.stageCapitalAction(rejected,'debtRestructure',payload('STALE-2','R1',50),'Y1Q2');
 const before=L.hash({l,rejected});a.throws(()=>Q.settle(rejected,l,L.plans(l,2,'equal'),{}),/股权结构已变化/);a.equal(L.hash({l,rejected}),before);
 approve('R2');Q.stageCapitalAction(tx,'debtRestructure',payload('CONVERT-2','R2',50),'Y1Q2');step();
 const after=JSON.stringify(tx.capTables.T1.holders);
 const verify=()=>{const b=tx.capitalState.companies.BANK,t=tx.capitalState.capTables.T1;a.equal(b.investmentsIn.T1,150);a.equal(b.investments,150);a.equal(cents(b.totalAssets),cents(b.cash+b.loansReceivable+b.investments+b.receivables));a.equal(l.teams[0].balance.shareCapital,cents(share+50)/100);a.equal(t.revision,rev+1);a.equal(tx.capTables.T1.revision,t.revision);a.deepEqual(t.holders.map(h=>({teamId:h.holderId,sharesPct:h.sharesPct})),tx.capTables.T1.holders);a.equal(JSON.stringify(tx.capTables.T1.holders),after);};
 verify();step();verify();
 for(const id of ['CONVERT-1','CONVERT-2'])a.equal(tx.ledger.journals.filter(j=>j.id==='CAP:'+id+':debtor').length,1);
 a.ok(!tx.ledger.journals.some(j=>j.id.includes('STALE-2')));
});

test('AUD10 frozen bank terms cannot be changed through staging or persisted pending bypass',()=>{
 const l=L.initial(),tx=Q.create(l),before=L.hash({l,tx});const input={id:'RATE',debtId:'BANK-DEBT-T1',cashRepayment:10,newRate:0};
 a.throws(()=>Q.stageCapitalAction(tx,'debtRestructure',input,'Y1Q1'),{code:'BANK_TERMS_RESTRUCTURE_UNSUPPORTED'});a.equal(L.hash({l,tx}),before);
 const n=structuredClone(tx);Q.stageCapitalAction(n,'debtRestructure',{id:'RATE',debtId:'BANK-DEBT-T1',cashRepayment:10},'Y1Q1');n.pending.capitalActions[0].input.newRate=0;const h=L.hash({l,n});
 a.throws(()=>Q.settle(n,l,L.plans(l,1,'equal'),{}),{code:'BANK_TERMS_RESTRUCTURE_UNSUPPORTED'});a.equal(L.hash({l,n}),h);
});
test('AUD10 newly drawn bank principal uses the frozen interest rate in capital metadata',()=>{const cfg=structuredClone(require('../config/league.json'));cfg.initialDebtWan=0;const l=L.initial(cfg),tx=Q.create(l),n=structuredClone(l);n.teams[0].balance.debt=100;const updated=Q.syncCapitalState(tx.capitalState,n);a.equal(updated.debts['BANK-DEBT-T1'].rate,cfg.annualInterestRate*100);a.equal(updated.debts['BANK-DEBT-T1'].principal,100);a.equal(tx.capitalState.debts['BANK-DEBT-T1'],undefined);});
