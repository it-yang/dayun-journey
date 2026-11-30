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
