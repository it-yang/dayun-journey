'use strict';
const test=require('node:test'),a=require('node:assert/strict'),C=require('../src/contracts'),L=require('../src/ledger'),R=require('../src/business-roic-v5');
const periodId='Y1Q2',teamId='T1';
function fixture(delivered=90,committed=100){
 let c=C.createContract({id:'FB',type:'customer_service',proposerId:teamId,counterpartyId:'EXT',startPeriod:'Y1Q1',endPeriod:'Y1Q4',terms:{providerTeamId:teamId,customerId:'EXT',customerName:'教学客户',businessId:'fastbus',marketPoolId:'short_trip_shared',committedUnits:committed,unitPrice:1000,penaltyRate:.1,defaultThreshold:.5}});
 c=C.activateContract(C.approveContract(C.acceptContract(C.offerContract(c,teamId),'EXT'),'host'),'host');
 const s=C.settlementFor(c,{periodId,deliveredUnits:delivered});
 const normalized=s.journals.map(j=>({...j,entries:j.entries.map(e=>({...e,amount:Math.round(e.amount/100)/100}))}));
 const journals=normalized.length?L.postBatch(L.createLedger(),normalized).journals:[];
 const v=s.settlement,rev=v.revenue/10000,pen=v.penalty/10000;
 return {row:{teamId,financialCloseAudit:{status:'reconciled'},managementMetrics:{businessCapitalReturn:{rows:[{id:'fastbus'},{id:'enterprise_commute'}]},businessCapitalBridge:{unattributedDelta:{revenue:rev,ebit:rev-pen,receivables:rev}}}},periodId,contracts:{FB:structuredClone(s.contract)},results:[{kind:'contract',contractId:'FB',settlement:structuredClone(v)}],refs:[{contractId:'FB',journalIds:journals.map(j=>j.id)}],journals};
}
const check=f=>R.contractAttribution(f);
function rejected(f){const before=JSON.stringify(f),x=check(f);a.equal(x.status,'review_required');a.equal(x.rows.length,0);a.equal(JSON.stringify(f),before);}
test('AUD-36 actual approved service contract and normalized ledger attribute separate fastbus service once',()=>{
 const f=fixture(),before=JSON.stringify(f),x=check(f);a.equal(x.status,'source_verified');a.equal(x.rows[0].revenueWan,9);a.equal(x.rows[0].penaltyWan,.1);a.equal(x.rows[0].revenueClass,'separate_contract_service_not_ticket');a.deepEqual(x.remainingUnattributed,{revenueWan:0,ebitWan:0,receivableWan:0});a.equal(JSON.stringify(f),before);
});
test('AUD-36 coordinated wrong revenue and ledger cannot override original signed unit price',()=>{
 const f=fixture();f.results[0].settlement.revenue=100000;f.contracts.FB.settlementHistory[0].revenue=100000;for(const e of f.journals.find(j=>j.id.endsWith(':revenue')).entries)e.amount=10;
 rejected(f);
});
test('AUD-36 history identity, contract period and quantity cannot be silently changed',()=>{
 for(const edit of [f=>f.contracts.FB.settlementHistory=[],f=>f.contracts.FB.settledPeriods.push(periodId),f=>f.contracts.FB.startPeriod='Y1Q3',f=>{f.results[0].settlement.deliveredUnits=101;f.contracts.FB.settlementHistory[0].deliveredUnits=101;},f=>f.results[0].settlement.contractId='OTHER']){const f=fixture();edit(f);rejected(f);}
});
test('AUD-36 coordinated penalty or default flag cannot override signed shortfall rule',()=>{
 const f=fixture();f.results[0].settlement.penalty=2000;f.contracts.FB.settlementHistory[0].penalty=2000;for(const e of f.journals.find(j=>j.id.endsWith(':penalty')).entries)e.amount=.2;rejected(f);
 const g=fixture();g.results[0].settlement.defaulted=true;g.contracts.FB.settlementHistory[0].defaulted=true;rejected(g);
});
test('AUD-36 zero commitment and zero ledger movements remain valid',()=>{const f=fixture(0,0),x=check(f);a.equal(x.status,'source_verified');a.equal(x.rows[0].revenueWan,0);a.equal(x.rows[0].penaltyWan,0);a.deepEqual(f.journals,[]);});
test('AUD-36 missing segment allocation is review required, not a crash',()=>{const f=fixture();delete f.row.managementMetrics.businessCapitalReturn;rejected(f);});
