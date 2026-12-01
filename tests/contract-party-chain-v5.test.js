'use strict';
const test=require('node:test'),a=require('node:assert/strict'),C=require('../src/contracts'),L=require('../src/ledger'),E=require('../src/group-elimination-v5');
const examples=[
 ['customer_service',{providerTeamId:'T1',customerId:'X',customerName:'教学客户',businessId:'fastbus',marketPoolId:'short_trip_shared',committedUnits:10,unitPrice:18,penaltyRate:.1},{providerTeamId:'T3'}],
 ['vehicle_lease',{lessorTeamId:'T1',lesseeTeamId:'T2',vehicleId:'V',rentPerPeriod:8,deposit:5},{lesseeTeamId:'T3'}],
 ['vehicle_sale',{sellerTeamId:'T1',buyerTeamId:'T2',vehicleId:'V',price:20,bookValue:10},{buyerTeamId:'T3'}],
 ['route_right_transfer',{sellerTeamId:'T1',buyerTeamId:'T2',routeId:'R',price:20,bookValue:10},{sellerTeamId:'T3'}],
 ['joint_operation',{businessId:'fastbus',marketPoolId:'short_trip_shared',partners:[{teamId:'T1',revenueShare:.6,costShare:.6},{teamId:'T2',revenueShare:.4,costShare:.4}]},{partners:[{teamId:'T1',revenueShare:.6,costShare:.6},{teamId:'T3',revenueShare:.4,costShare:.4}]}],
 ['equity_transfer',{sellerTeamId:'T1',buyerTeamId:'T2',targetCompanyId:'T3',sharesPct:10,price:20,carryingValue:10},{buyerTeamId:'T3'}]
];
function offered(type,terms,id='C'){return C.offerContract(C.createContract({id,type,terms,proposerId:'T1',counterpartyId:'T2',startPeriod:'Y1Q2',endPeriod:'Y1Q3'}),'T1');}
function activate(c){return C.activateContract(C.approveContract(C.acceptContract(c,'T2'),'host'),'host');}
for(const [type,terms,patch] of examples)test('AUD-25 counter cannot replace a signed operating party: '+type,()=>{
 const c=offered(type,terms),before=JSON.stringify(c);a.throws(()=>C.counterContract(c,'T2',patch),{code:'CONTRACT_TEAM_NOT_PARTY'});a.equal(JSON.stringify(c),before);
});
test('AUD-25 valid commercial counter preserves parties and revised terms through approval',()=>{
 const c=offered('vehicle_lease',examples[1][1]),d=C.counterContract(c,'T2',{rentPerPeriod:9});const n=C.activateContract(C.approveContract(C.acceptContract(d,'T1'),'host'),'host');
 a.equal(n.terms.rentPerPeriod,9);a.equal(n.terms.lesseeTeamId,'T2');a.equal(C.settlementFor(n,{periodId:'Y1Q2'}).settlement.rent,9);
});
test('AUD-25 existing wrong-party snapshots fail closed at acceptance, approval, activation and settlement',()=>{
 const c=offered('vehicle_lease',examples[1][1]),d=C.acceptContract(c,'T2'),e=C.approveContract(d,'host'),f=C.activateContract(e,'host');
 for(const [x,fn] of [[c,y=>C.acceptContract(y,'T2')],[d,y=>C.approveContract(y,'host')],[e,y=>C.activateContract(y,'host')],[f,y=>C.settlementFor(y,{periodId:'Y1Q2'})]]){const bad=structuredClone(x);bad.terms.lesseeTeamId='T3';const before=JSON.stringify(bad);a.throws(()=>fn(bad),{code:'CONTRACT_TEAM_NOT_PARTY'});a.equal(JSON.stringify(bad),before);}
});
const rows=['T1','T2'].map(teamId=>({teamId,statements:{balanceSheet:{accountsReceivable:100,accountsPayable:100,otherAssets:100,otherLiabilities:100}}})),members=new Set(['T1','T2']),basis=[{periodId:'Y1Q1'}];
function close(c,ledger,periodId,input={}){const s=C.settlementFor(c,{periodId,...input}),l=L.postBatch(ledger,s.journals),x=E.derive({contracts:{[c.id]:s.contract},ledger:l},members,basis,periodId,rows,{});a.deepEqual(x.reasons,[]);return {contract:s.contract,ledger:l,settlement:s.settlement,group:x};}
test('AUD-35 real approved lease and ledger chain across two quarters retains one deposit',()=>{
 const q2=close(activate(offered('vehicle_lease',examples[1][1])),L.createLedger(),'Y1Q2'),q3=close(q2.contract,q2.ledger,'Y1Q3');
 a.equal(q2.group.rent,8);a.equal(q2.group.deposit,5);a.equal(q3.group.rent,8);a.equal(q3.group.deposit,5);a.equal(q3.settlement.deposit,0);a.equal(q3.ledger.journals.length,6);a.equal(q3.contract.status,'fulfilled');
});
test('AUD-35 actual fastbus joint allocation and posting across quarters honors fractions and zero cost',()=>{
 const terms={...examples[4][1],partners:[{teamId:'T1',revenueShare:1/3,costShare:.6},{teamId:'T2',revenueShare:2/3,costShare:.4}]};
 const input={grossRevenue:10.01,directCost:5.01,sourceSettlementId:'Y1Q2:T1:fastbus',revenueAlreadyRecognized:true,recognizedByTeamId:'T1',costRecognizedByTeamId:'T2'};
 const q2=close(activate(offered('joint_operation',terms)),L.createLedger(),'Y1Q2',input),q3=close(q2.contract,q2.ledger,'Y1Q3',{...input,grossRevenue:10.02,directCost:0,sourceSettlementId:'Y1Q3:T1:fastbus'});
 a.equal(q2.group.joint,9.68);a.equal(q3.group.joint,16.36);a.equal(q3.settlement.costReallocation,0);a.equal(q3.ledger.journals.length,6);a.equal(q3.contract.status,'fulfilled');
});
