'use strict';
const test=require('node:test'),a=require('node:assert/strict'),I=require('../src/vehicle-insurance-v5');
const makeJournal=(periodId,kind,debit,credit)=>({
 id:`OP:${periodId}:T1:insurance-${kind}`,periodId,source:'modeled-operating-quarter',moneyUnit:'万元',entries:[
  {teamId:'T1',account:debit,side:'debit',amount:2},{teamId:'T1',account:credit,side:'credit',amount:2}
 ]
});
const ledger=()=>[makeJournal('Y1Q1','recovery','AccountsReceivable','InsuranceRecovery'),makeJournal('Y1Q2','collection','Cash','AccountsReceivable')];
function fixture(){
 const policy={payoutLagQuarters:1},one={lossWan:3,recoveryWan:2,netLossWan:1,claims:[{vehicleId:'V1',period:1,covered:true,lossWan:3,recoveryWan:2,netLossWan:1}]},zero={lossWan:0,recoveryWan:0,netLossWan:0,claims:[]};
 const t1=I.timing(one,policy,null,0,1),t2=I.timing(zero,policy,t1,2,2),t3=I.timing(zero,policy,t2,0,3);
 return {config:{years:5,lifecyclePolicy:{insurance:policy}},teams:[{id:'T1'}],history:[one,zero,zero].map((ins,i)=>({periodId:'Y1Q'+(i+1),rows:[{teamId:'T1',financialCloseAudit:{status:'reconciled'},statements:{balanceSheet:{accountsReceivable:i===0?2:0}},lifecycleSummary:{insurance:{...structuredClone(ins),timing:[t1,t2,t3][i]}}}]}))};
}
const row=(l,i)=>l.history[i].rows[0].lifecycleSummary.insurance;
test('AUD-34 continuous claim and payment identity is verified across periods without mutation',()=>{const l=fixture(),before=JSON.stringify(l),r=I.disclosure(l,'T1',ledger());a.deepEqual(r.periods.map(x=>x.status),['awaiting_next_quarter','no_pending_claim','no_pending_claim']);a.equal(r.periods[1].collectedWan,2);a.equal(JSON.stringify(l),before);});
test('AUD-34 balanced aggregate cannot hide different claimant, unverified source or missing quarter',()=>{for(const corrupt of [l=>row(l,1).timing.collectedClaims[0].vehicleId='OTHER',l=>{row(l,1).timing.openingClaimReceivableWan=3;row(l,1).timing.cashCollectedWan=3;},l=>row(l,0).claims[0].recoveryWan=1,l=>delete row(l,0).timing]){const l=fixture();corrupt(l);const r=I.disclosure(l,'T1',ledger());a.equal(r.periods[1].status,'review_required');a.equal(r.periods[2].status,'review_required');a.equal(r.periods[1].collectedWan,undefined);}});

test('AUD-34 disclosure requires unique same-company operating journals and hides unsupported cash',()=>{
 const season=fixture();
 const corruptions=[
  rows=>rows.pop(),
  rows=>rows.push(structuredClone(rows[1])),
  rows=>{rows[1].periodId='Y1Q1';},
  rows=>{rows[1].entries[0].teamId='T2';},
  rows=>{rows[1].entries[0].side='credit';},
  rows=>{rows[1].entries[0].amount=3;},
  rows=>{rows[1].source='unknown';},
  rows=>rows.push(makeJournal('Y1Q2','recovery','AccountsReceivable','InsuranceRecovery'))
 ];
 for(const corrupt of corruptions){
  const journals=ledger();
  corrupt(journals);
  const before=JSON.stringify({season,journals});
  const result=I.disclosure(season,'T1',journals);
  a.deepEqual(result.periods.map(x=>x.status),['awaiting_next_quarter','review_required','review_required']);
  a.equal(result.periods[1].collectedWan,undefined);
  a.equal(JSON.stringify({season,journals}),before);
 }
 a.equal(I.disclosure(season,'T1').periods[0].status,'review_required');
});

test('AUD-34 duplicate company rows and wrong quarter labels invalidate the claim chain',()=>{
 const duplicate=fixture();
 duplicate.history[1].rows.push(structuredClone(duplicate.history[1].rows[0]));
 const d=I.disclosure(duplicate,'T1',ledger());
 a.deepEqual(d.periods.map(x=>x.status),['awaiting_next_quarter','review_required','review_required']);
 a.equal(d.periods[1].collectedWan,undefined);
 const wrongQuarter=fixture();
 wrongQuarter.history[2].periodId='Y1Q4';
 const q=I.disclosure(wrongQuarter,'T1',ledger());
 a.deepEqual(q.periods.map(x=>x.periodId),['Y1Q1','Y1Q2','Y1Q3']);
 a.equal(q.periods[2].status,'review_required');
 a.equal(q.periods[2].collectedWan,undefined);
});

test('AUD-34 missing or invalid closing receivable suppresses collection disclosure and subsequent chain',()=>{for(const invalid of [undefined,NaN,-1,null]){const l=fixture();l.history[0].rows[0].statements.balanceSheet.accountsReceivable=invalid;const r=I.disclosure(l,'T1',ledger());a.equal(r.periods[0].status,'review_required');a.equal(r.periods[1].status,'review_required');a.equal(r.periods[1].collectedWan,undefined);}const l=fixture();delete l.history[0].rows[0].statements;a.equal(I.disclosure(l,'T1',ledger()).periods[0].status,'review_required');});
test('AUD-34 duplicate company rows and repeated quarter labels invalidate later claim evidence',()=>{for(const corrupt of [l=>l.history[0].rows.push(structuredClone(l.history[0].rows[0])),l=>l.history[1].periodId='Y1Q1']){const l=fixture();corrupt(l);const r=I.disclosure(l,'T1',ledger());a.equal(r.periods[1].status,'review_required');a.equal(r.periods[2].status,'review_required');a.equal(r.periods[1].collectedWan,undefined);}});
