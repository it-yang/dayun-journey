'use strict';
const test=require('node:test'),a=require('node:assert/strict'),I=require('../src/vehicle-insurance-v5');
const makeJournal=(periodId,kind,debit,credit)=>({
 id:`OP:${periodId}:T1:insurance-${kind}`,periodId,source:'modeled-operating-quarter',moneyUnit:'万元',entries:[
  {teamId:'T1',account:debit,side:'debit',amount:2},{teamId:'T1',account:credit,side:'credit',amount:2}
 ]
});
const ledger=()=>[makeJournal('Y1Q1','recovery','AccountsReceivable','InsuranceRecovery'),makeJournal('Y1Q2','collection','Cash','AccountsReceivable')];
const policy={payoutLagQuarters:1},empty={lossWan:0,recoveryWan:0,netLossWan:0,claims:[]};
function fixture(){
 const source={lossWan:3,recoveryWan:2,netLossWan:1,claims:[{vehicleId:'V1',period:1,covered:true,lossWan:3,recoveryWan:2,netLossWan:1}]};
 const t1=I.timing(source,policy,null,0,1),t2=I.timing(empty,policy,t1,2,2),t3=I.timing(empty,policy,t2,0,3);
 return {config:{years:8,lifecyclePolicy:{insurance:policy}},teams:[{id:'T1'}],history:[{source,t:t1,ar:2},{source:empty,t:t2,ar:0},{source:empty,t:t3,ar:0}].map(({source,t,ar},i)=>({periodId:'Y1Q'+(i+1),rows:[{teamId:'T1',financialCloseAudit:{status:'reconciled'},lifecycleSummary:{insurance:{...source,timing:t}},statements:{balanceSheet:{accountsReceivable:ar}}}]}))};
}
const statuses=l=>I.disclosure(l,'T1',ledger()).periods.map(p=>p.status);
test('AUD34 valid insurer collection survives normal exit without inventing further cash',()=>{const l=fixture();a.deepEqual(statuses(l),['awaiting_next_quarter','no_pending_claim','no_pending_claim']);l.history[1].rows[0].exited=true;l.history[2].rows=[{teamId:'T1',exited:true}];a.deepEqual(statuses(l),['awaiting_next_quarter','no_pending_claim']);a.equal(I.disclosure(l,'T1',ledger()).periods[1].collectedWan,2);});
test('AUD34 invalid or missing receivable balance cannot become verified next-quarter collection',()=>{for(const value of [1,undefined,NaN,-1,2.001]){const l=fixture();l.history[0].rows[0].statements.balanceSheet.accountsReceivable=value;a.deepEqual(statuses(l),['review_required','review_required','review_required']);a.equal(I.disclosure(l,'T1',ledger()).periods[0].closingWan,null);a.equal(I.disclosure(l,'T1',ledger()).periods[1].collectedWan,undefined);}});
test('AUD34 aggregate exit disposal is not collection and cannot certify later records',()=>{const l=fixture();l.history[0].rows[0].exited=true;l.history[0].rows[0].statements.balanceSheet.accountsReceivable=0;a.deepEqual(statuses(l),['aggregate_disposal_unverified','review_required','review_required']);a.equal(I.disclosure(l,'T1',ledger()).periods[0].closingWan,null);});
