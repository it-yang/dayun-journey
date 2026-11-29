'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const L=require('../src/league'),QT=require('../src/quarterly-transactions'),Ledger=require('../src/ledger');
const defaults=require('../config/league.json');
function initial(){const league=L.initial(structuredClone(defaults));return {league,transactions:QT.create(league)};}
function run(s){return QT.settle(s.transactions,s.league,L.plans(s.league,s.league.period+1,'equal'),{});}
function reject(s,code){
 const before=L.hash(s);
 const plans=L.plans(s.league,s.league.period+1,'equal'),planHash=L.hash(plans);
 a.throws(()=>QT.settle(s.transactions,s.league,plans,{}),e=>{a.equal(e.code,code,e.message);return true;});
 a.equal(L.hash(s),before,'settlement failure mutated authoritative league or transaction inputs');
 a.equal(L.hash(plans),planHash,'settlement failure mutated decisions');
}
const parties={sellerTeamId:'T1',buyerTeamId:'T2'};
const customer=(businessId='enterprise_commute',marketPoolId='enterprise_mobility')=>({providerTeamId:'T1',customerId:'EXT-ROLLBACK',customerName:'教学测试客户',businessId,marketPoolId,committedUnits:100,unitPrice:1000,penaltyRate:.1,defaultThreshold:.5});
function stageContract(s,type,terms,input,id='BAD-C'){
 const c=QT.addContract(s.transactions,{id,type,proposerId:'T1',counterpartyId:type==='customer_service'?'EXT-ROLLBACK':'T2',startPeriod:'Y1Q1',endPeriod:'Y1Q4',terms});
 // Isolated active-contract fixture; the previously verified lifecycle is not repeated here.
 c.status='active';
 QT.stageContractSettlement(s.transactions,id,input,s.league.period+1);
}
const contractCases=[
 ['customer_service',customer('fastbus','short_trip_shared'),{deliveredUnits:101},'DELIVERED_UNITS_INVALID'],
 ['vehicle_lease',{lessorTeamId:'T1',lesseeTeamId:'T2',vehicleId:'MISSING',rentPerPeriod:2,deposit:0}, {},'LEASE_VEHICLE_NOT_OWNED'],
 ['vehicle_sale',{...parties,vehicleId:'MISSING',price:40,bookValue:30},{},'VEHICLE_NOT_OWNED'],
 ['route_right_transfer',{...parties,routeId:'UNREGISTERED',price:10,bookValue:5},{},'ROUTE_RIGHT_NOT_REGISTERED'],
 ['joint_operation',{businessId:'provincial_route',marketPoolId:'provincial_network',partners:[{teamId:'T1',revenueShare:.6,costShare:.6},{teamId:'T2',revenueShare:.4,costShare:.4}]},{recognizedByTeamId:'T1',costRecognizedByTeamId:'T1',sourceSettlementId:'WRONG'},'JOINT_SOURCE_SETTLEMENT_INVALID'],
 ['equity_transfer',{...parties,targetCompanyId:'MISSING',sharesPct:10,price:20,carryingValue:10},{},'CAP_TABLE_NOT_FOUND']
];
for(const [type,terms,input,code] of contractCases)test('AUD-07 official engine contract rollback: '+type,()=>{
 const s=initial();stageContract(s,type,terms,input);reject(s,code);
});
const approvals={sellerConsent:true,buyerConsent:true,hostApproved:true};
const capitalCases=[
 ['capitalIncrease',{companyId:'T1',investorId:'T2',amount:10,preMoneyValuation:1000}],
 ['transferShares',{targetCompanyId:'T3',sellerId:'T1',buyerId:'T2',sharesPct:10,price:20,carryingValue:10,...approvals}],
 ['acquireShares',{targetCompanyId:'T3',sellerId:'T1',buyerId:'T2',sharesPct:10,price:20,carryingValue:10,...approvals}],
 ['acquireAsset',{assetId:'VEHICLE:T1:T1-gasoline-1',sellerId:'T1',buyerId:'T2',price:40,assumedLiabilities:0,...approvals}],
 ['debtRestructure',{debtId:'BANK-DEBT-T1',cashRepayment:10,haircut:0,debtToEquity:0,creditorConsent:true,hostApproved:true}],
 ['liquidateCompany',{companyId:'T1',assetProceeds:100,hostApproved:true}]
];
for(const [type,input] of capitalCases)test('AUD-07 official engine capital rollback: '+type,()=>{
 const s=initial();QT.stageCapitalAction(s.transactions,type,{...input,id:'BAD-CAP',resolutionId:'MISSING'},1);
 reject(s,'RESOLUTION_NOT_APPROVED');
});
for(const type of ['repay','rescue','convert','haircut'])test('AUD-07 official engine year-end crisis rollback: '+type,()=>{
 let s=initial();
 // Run three real quarters, without manufacturing a crisis status or claiming a natural crisis.
 for(let i=0;i<3;i++)s=run(s);
 QT.stageCrisisAction(s.transactions,'T1',type,{id:'BAD-CR',amount:10,preMoneyValuation:1000,resolutionId:'MISSING'},4);
 reject(s,'RESOLUTION_NOT_APPROVED');
});
test('AUD-07 later invalid capital operation rolls back an earlier valid contract; corrected batch posts exactly once',()=>{
 const baseline=run(initial()),s=initial();
 stageContract(s,'customer_service',customer(),{deliveredUnits:100},'GOOD-C');
 QT.stageCapitalAction(s.transactions,'capitalIncrease',{companyId:'T1',investorId:'T2',amount:10,preMoneyValuation:1000,id:'BAD-CAP',resolutionId:'MISSING'},1);
 reject(s,'RESOLUTION_NOT_APPROVED');
 // Corrected isolated retry removes the intentionally invalid staged operation.
 s.transactions.pending.capitalActions=[];
 const ok=run(s),tx=ok.transactions;
 a.equal(tx.contracts['GOOD-C'].settledPeriods.join(','),'Y1Q1');
 const journals=tx.ledger.journals.filter(j=>j.id.startsWith('GOOD-C:'));
 a.equal(journals.length,1);
 a.equal(journals[0].id,'GOOD-C:Y1Q1:revenue');
 a.deepEqual(journals[0].entries.map(({teamId,account,side,amount})=>({teamId,account,side,amount})),[
  {teamId:'T1',account:'AccountsReceivable',side:'debit',amount:10},
  {teamId:'T1',account:'ContractServiceRevenue',side:'credit',amount:10}
 ]);
 a.deepEqual(Ledger.validateJournal(journals[0]),{debit:10,credit:10});
 a.equal(new Set(tx.ledger.journalIds).size,tx.ledger.journalIds.length);
 const baseRow=baseline.league.history[0].rows.find(r=>r.teamId==='T1'),row=ok.league.history[0].rows.find(r=>r.teamId==='T1');
 a.equal(Math.round((row.statements.incomeStatement.revenue-baseRow.statements.incomeStatement.revenue)*100)/100,10);
 a.deepEqual(row.byBusiness.filter(b=>b.id==='fastbus'),baseRow.byBusiness.filter(b=>b.id==='fastbus'));
 a.ok(row.statements.reconciliation.ok);
 a.equal(row.financialCloseAudit.status,'reconciled');
 a.equal(tx.pending.periodId,null);
 a.ok(!tx.ledger.journals.some(j=>j.id.includes('BAD-CAP')));
});
