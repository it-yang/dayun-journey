'use strict';
const test=require('node:test'),a=require('node:assert/strict'),C=require('../src/capital'),Ledger=require('../src/ledger');
function approve(s,id,companyId,type,holders){
 s=C.proposeResolution(s,{id,companyId,type,proposedBy:holders[0]});
 for(const holderId of holders)s=C.castVote(s,{resolutionId:id,holderId,vote:'yes'});
 return C.closeResolution(s,id);
}
function changed(){
 let s=C.createCapitalState({companies:[{id:'A',cash:100,totalAssets:100},{id:'B',cash:100,totalAssets:100}],capTables:[{companyId:'A',holders:[{holderId:'A',sharesPct:100}]}]});
 s=C.proposeResolution(s,{id:'OLD',companyId:'A',type:'liquidation',proposedBy:'A'});
 s=C.castVote(s,{resolutionId:'OLD',holderId:'A',vote:'yes'});
 s=approve(s,'NEW','A','capital_increase',['A']);
 return C.capitalIncrease(s,{id:'CAP',companyId:'A',investorId:'B',amount:100,preMoneyValuation:100,resolutionId:'NEW'}).state;
}
function liquidate(holders,cash,claims=[]){
 const total=claims.reduce((n,c)=>n+c.amount,0);
 let s=C.createCapitalState({companies:[{id:'A',cash,totalAssets:cash,totalLiabilities:total}],capTables:[{companyId:'A',holders}]});
 s=approve(s,'LQ-R','A','liquidation',holders.map(h=>h.holderId));
 const before=JSON.stringify(s),x=C.liquidateCompany(s,{id:'LQ',companyId:'A',claims,claimsReconciled:true,contractClaimsConfirmed:true,resolutionId:'LQ-R',hostApproved:true});
 a.equal(JSON.stringify(s),before);for(const j of x.state.ledger.journals)Ledger.validateJournal(j);
 return x.record;
}
const cents=x=>Math.round(x*100),sum=ds=>ds.reduce((n,d)=>n+cents(d.amount),0);
test('AUD-10 stale open resolution rejects new shareholder voting atomically',()=>{const s=changed(),before=JSON.stringify(s);a.throws(()=>C.castVote(s,{resolutionId:'OLD',holderId:'B',vote:'yes'}),{code:'RESOLUTION_STALE'});a.equal(JSON.stringify(s),before);});
test('AUD-10 stale resolution cannot close; new revision can be approved',()=>{const s=changed(),before=JSON.stringify(s);a.throws(()=>C.closeResolution(s,'OLD'),{code:'RESOLUTION_STALE'});a.equal(JSON.stringify(s),before);const n=approve(s,'FRESH','A','liquidation',['A','B']);a.equal(n.resolutions.FRESH.status,'approved');a.equal(n.resolutions.FRESH.result.representedPct,100);});
test('AUD-12 four cents distributed to eight equal shareholders without negative payment',()=>{const h=Array.from({length:8},(_,i)=>({holderId:'H'+i,sharesPct:12.5})),r=liquidate(h,.04);a.equal(sum(r.distributions),4);a.ok(r.distributions.every(x=>x.amount>=0));a.deepEqual(r.distributions.map(x=>x.amount),[.01,.01,.01,.01,0,0,0,0]);});
test('AUD-12 deterministic exact fractional allocation and unchanged holder order',()=>{const h=[{holderId:'Z',sharesPct:33.33},{holderId:'A',sharesPct:33.33},{holderId:'B',sharesPct:33.34}],r=liquidate(h,.02);a.deepEqual(r.distributions.map(x=>x.holderId),['Z','A','B']);a.deepEqual(r.distributions.map(x=>x.amount),[0,.01,.01]);a.equal(sum(r.distributions),2);});
test('AUD-12 creditor priority remains unchanged before shareholder distribution',()=>{const h=[{holderId:'H',sharesPct:100}],claims=[{id:'P1',creditorId:'external1',claimClass:'secured',amount:3},{id:'P2',creditorId:'external2',claimClass:'ordinary',amount:5}];const short=liquidate(h,4,claims);a.equal(short.allocations.find(c=>c.id==='P1').paid,3);a.equal(short.allocations.find(c=>c.id==='P2').paid,1);a.equal(short.remainingForShareholders,0);const surplus=liquidate(h,9,claims);a.equal(surplus.claimsPaid,8);a.equal(surplus.remainingForShareholders,1);a.equal(sum(surplus.distributions),100);});
test('AUD-12 large and fractional share distributions preserve cents and remain nonnegative',()=>{const h=[{holderId:'H1',sharesPct:0.005},{holderId:'H2',sharesPct:49.995},{holderId:'H3',sharesPct:50}];for(const value of [0,.01,1.37,100000000000.01]){const r=liquidate(h,value);a.equal(sum(r.distributions),cents(value));a.ok(r.distributions.every(x=>x.amount>=0));}});


function liquidationFixture({cash=1,totalAssets=cash,totalLiabilities=0,companies=[],holders=[{holderId:'H',sharesPct:100}],claims=[],book=0}={}){
 let s=C.createCapitalState({companies:[{id:'A',cash,totalAssets,totalLiabilities},...companies],capTables:[{companyId:'A',holders}]});
 s=approve(s,'LQ-R','A','liquidation',holders.map(h=>h.holderId));
 return {state:s,input:{id:'LQ',companyId:'A',assetBookValue:book,claims,claimsReconciled:true,contractClaimsConfirmed:true,resolutionId:'LQ-R',hostApproved:true}};
}
function rejectLiquidation(f,code){const before=JSON.stringify(f.state);a.throws(()=>C.liquidateCompany(f.state,f.input),{code});a.equal(JSON.stringify(f.state),before);}
const creditorClaim=(amount,creditorId='B')=>({id:'C1',creditorId,claimClass:'ordinary',amount});
test('AUD-12 liquidation requires exact cents of liabilities and noncash assets',()=>{
 for(const f of [liquidationFixture({totalLiabilities:.01}),liquidationFixture({claims:[creditorClaim(.01,'EXT')]})])rejectLiquidation(f,'CLAIMS_RECONCILIATION_FAILED');
 for(const f of [liquidationFixture({cash:0,totalAssets:.01}),liquidationFixture({book:.01})])rejectLiquidation(f,'LIQUIDATION_ASSET_BOOK_RECONCILIATION_FAILED');
});
test('AUD-12 internal creditor cannot clear more than its actual receivable balance',()=>{
 const f=liquidationFixture({totalLiabilities:.02,claims:[creditorClaim(.02)],companies:[{id:'B',cash:0,totalAssets:.01,loansReceivable:.01}]});
 rejectLiquidation(f,'CREDITOR_RECEIVABLE_RECONCILIATION_FAILED');
});
test('AUD-12 sufficient trade receivable is used when loan receivable is insufficient',()=>{
 const f=liquidationFixture({totalLiabilities:.02,claims:[creditorClaim(.02)],companies:[{id:'B',cash:0,totalAssets:.03,loansReceivable:.01,receivables:.02}]});
 const before=JSON.stringify(f.state),x=C.liquidateCompany(f.state,f.input);
 a.equal(x.state.companies.B.loansReceivable,.01);a.equal(x.state.companies.B.receivables,0);a.equal(x.state.companies.B.cash,.02);a.equal(x.record.remainingForShareholders,.98);a.equal(JSON.stringify(f.state),before);
 a.equal(x.state.ledger.journals.find(j=>j.id==='LQ:claim:C1:creditor').entries.find(e=>e.side==='credit').account,'AccountsReceivable');
});
test('AUD-10 liquidation refuses shareholder investment write-off above ledger by one cent',()=>{
 const f=liquidationFixture({holders:[{holderId:'B',sharesPct:100}],companies:[{id:'B',cash:0,totalAssets:.01,investments:.01,investmentsIn:{A:.02}}]});
 rejectLiquidation(f,'LIQUIDATION_SHAREHOLDER_BOOK_MISMATCH');
});
