'use strict';
const test=require('node:test'),a=require('node:assert/strict'),G=require('../src/debt-action-guard-v5');
const debts={'BANK-DEBT-T1':{debtorId:'T1',creditorId:'BANK'},'BANK-DEBT-T2':{debtorId:'T2',creditorId:'BANK'}};
test('AUD12 crisis debt must belong to its own enterprise, including persisted pending actions',()=>{a.equal(G.crisisDebt('T1','repay',{},debts),'BANK-DEBT-T1');for(const type of ['repay','convert','haircut']){a.throws(()=>G.crisisDebt('T1',type,{debtId:'BANK-DEBT-T2'},debts),{code:'CRISIS_DEBT_SCOPE'});a.throws(()=>G.crisisDebt('T1',type,{debtId:'LEASE-1'},debts),{code:'CRISIS_DEBT_SCOPE'});}a.throws(()=>G.crisisDebt('T1','repay',{}, {'BANK-DEBT-T1':debts['BANK-DEBT-T2']}),{code:'CRISIS_DEBT_SCOPE'});a.equal(G.crisisDebt('T1','rescue',{},debts),undefined);});
test('AUD10 unsupported bank rate and maturity edits fail before creating misleading ledger evidence',()=>{for(const fields of [{newRate:0},{newMaturityPeriod:'Y2Q4'},{newRate:5,newMaturityPeriod:'Y4Q4'}]){a.throws(()=>G.bankTerms(debts['BANK-DEBT-T1'],{debtId:'BANK-DEBT-T1',...fields}),{code:'BANK_TERMS_RESTRUCTURE_UNSUPPORTED'});a.throws(()=>G.crisisDebt('T1','haircut',fields,debts),{code:'BANK_TERMS_RESTRUCTURE_UNSUPPORTED'});}a.doesNotThrow(()=>G.bankTerms(debts['BANK-DEBT-T1'],{debtId:'BANK-DEBT-T1',debtToEquity:100}));a.doesNotThrow(()=>G.bankTerms({creditorId:'T2'},{debtId:'INTERNAL',newRate:5}));});

test('AUD10 duplicate or missing capital operation ID never binds an empty pending queue',()=>{
 const L=require('../src/league'),Q=require('../src/quarterly-transactions'),l=L.initial(),tx=Q.create(l);
 const before=L.hash(tx);a.throws(()=>Q.stageCapitalAction(tx,'capitalIncrease',{},'Y1Q1'),{code:'TRANSACTION_ID_REQUIRED'});a.equal(L.hash(tx),before);
 tx.capitalState.operationIds.push('USED');const prior=L.hash(tx);
 a.throws(()=>Q.stageCapitalAction(tx,'capitalIncrease',{id:'USED'},'Y1Q1'),{code:'TRANSACTION_OPERATION_DUPLICATE'});a.equal(L.hash(tx),prior);
});
