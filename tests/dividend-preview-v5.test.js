'use strict';
const test=require('node:test'),a=require('node:assert/strict'),L=require('../src/league'),Q=require('../src/quarterly-transactions'),C=require('../src/capital'),D=require('../src/dividend-preview-v5');
function step(l,tx){return Q.settle(tx,l,L.plans(l,l.period+1,'equal'),{});}
function fixture(){const l=L.initial(),tx=Q.create(l);let r=step(l,tx);for(let i=1;i<4;i++)r=step(r.league,r.transactions);return r;}
const args=(r,amountWan=1)=>({league:r.league,capitalState:r.transactions.capitalState,companyId:'T1',amountWan,capTableRevision:r.transactions.capitalState.capTables.T1.revision});
test('AUD10 dividend preview uses actual quarter close and does not post or change state',()=>{
 const r=fixture(),x=args(r),before=L.hash(r),p=D.preview(x);
 a.equal(p.status,'preview_only');a.equal(p.postingAllowed,false);a.equal(p.amountWan,1);a.deepEqual(p.allocations,[{holderId:'T1',sharesPct:100,amountWan:1,recipientStatus:'founder_identity_unresolved'}]);a.equal(p.projectedCashWan,Math.round((r.league.teams[0].balance.cash-1)*100)/100);a.equal(L.hash(r),before);
});
test('AUD10 actual capital increase supports exact proportional allocation and stale ownership rejection',()=>{
 let r=fixture(),tx=r.transactions;let c=C.proposeResolution(tx.capitalState,{id:'DIV-CAP-RES',companyId:'T1',type:'capital_increase',proposedBy:'T1'});c=C.castVote(c,{resolutionId:'DIV-CAP-RES',holderId:'T1',vote:'yes'});tx.capitalState=C.closeResolution(c,'DIV-CAP-RES');
 Q.stageCapitalAction(tx,'capitalIncrease',{id:'DIV-CAP',companyId:'T1',investorId:'T2',amount:2000,preMoneyValuation:1000,resolutionId:'DIV-CAP-RES'},'Y2Q1');r=step(r.league,tx);
 const x=args(r,1.01),before=L.hash(r),p=D.preview(x);a.equal(p.allocations.find(h=>h.holderId==='T2').amountWan,.67);a.equal(p.allocations.find(h=>h.holderId==='T1').amountWan,.34);a.equal(p.postingAllowed,false);a.throws(()=>D.preview({...x,capTableRevision:x.capTableRevision-1}),{code:'DIVIDEND_STALE'});a.equal(L.hash(r),before);
});
test('AUD10 malformed close, invalid cash or retained-earnings limits and duplicate holders fail closed',()=>{
 const r=fixture(),x=args(r),before=L.hash(r);for(const value of [0,-1,Infinity,NaN,1000000000,.001])a.throws(()=>D.preview({...x,amountWan:value}));
 const invalid=structuredClone(r);invalid.league.history.at(-1).rows[0].statements.balanceSheet.cash+=1;a.throws(()=>D.preview(args(invalid)),{code:'DIVIDEND_CLOSE_UNVERIFIED'});
 const dup=structuredClone(r);dup.transactions.capitalState.capTables.T1.holders.push({holderId:'T1',sharesPct:1});a.throws(()=>D.preview(args(dup)),{code:'DIVIDEND_CAP_TABLE_INVALID'});a.equal(L.hash(r),before);
});
