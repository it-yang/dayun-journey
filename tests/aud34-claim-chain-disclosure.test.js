'use strict';
const test=require('node:test'),a=require('node:assert/strict'),I=require('../src/vehicle-insurance-v5');
function fixture(){
 const policy={payoutLagQuarters:1},one={recoveryWan:2,claims:[{vehicleId:'V1',recoveryWan:2}]},zero={recoveryWan:0,claims:[]};
 const t1=I.timing(one,policy,null,0,1),t2=I.timing(zero,policy,t1,2,2),t3=I.timing(zero,policy,t2,0,3);
 return {config:{years:5,lifecyclePolicy:{insurance:policy}},teams:[{id:'T1'}],history:[one,zero,zero].map((ins,i)=>({periodId:'Y1Q'+(i+1),rows:[{teamId:'T1',financialCloseAudit:{status:'reconciled'},statements:{balanceSheet:{accountsReceivable:i===0?2:0}},lifecycleSummary:{insurance:{...structuredClone(ins),timing:[t1,t2,t3][i]}}}]}))};
}
const row=(l,i)=>l.history[i].rows[0].lifecycleSummary.insurance;
test('AUD-34 continuous claim and payment identity is verified across periods without mutation',()=>{const l=fixture(),before=JSON.stringify(l),r=I.disclosure(l,'T1');a.deepEqual(r.periods.map(x=>x.status),['awaiting_next_quarter','no_pending_claim','no_pending_claim']);a.equal(r.periods[1].collectedWan,2);a.equal(JSON.stringify(l),before);});
test('AUD-34 balanced aggregate cannot hide different claimant, unverified source or missing quarter',()=>{for(const corrupt of [l=>row(l,1).timing.collectedClaims[0].vehicleId='OTHER',l=>{row(l,1).timing.openingClaimReceivableWan=3;row(l,1).timing.cashCollectedWan=3;},l=>row(l,0).claims[0].recoveryWan=1,l=>delete row(l,0).timing]){const l=fixture();corrupt(l);const r=I.disclosure(l,'T1');a.equal(r.periods[1].status,'review_required');a.equal(r.periods[2].status,'review_required');a.equal(r.periods[1].collectedWan,undefined);}});
